import type { VesteDatabase } from "../db/client";
import type { ContextoSessao } from "../auth/session";
import { exigirPermissao, temPermissao, type Papel } from "../auth/rbac";
import { executarIdempotente } from "../db/idempotency";
import { ErroDominio } from "../domain/errors";
import { dataLocalHoje, gerarId, normalizarTelefone } from "../domain/format";
import { formatarMoeda } from "../domain/money";
import { exigirTurnoHojeTx } from "./vendas";
import { hashSenha } from "../auth/crypto";

// ============================================================================
// CLIENTES, CREDIÁRIO E LGPD
// ============================================================================

export async function listarClientes(
  db: VesteDatabase,
  sessao: ContextoSessao,
  busca?: string
) {
  exigirPermissao(sessao.papel, "cliente:ver", sessao.permissoesExtras);
  const termo = busca?.trim() ?? "";
  const telNorm = normalizarTelefone(termo);

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const res = await tx.query(
      `SELECT c.id, c.nome, c.telefone, c.cpf_cnpj, c.email, c.tamanhos_preferidos,
              c.observacoes, c.aceite_whatsapp, c.aceite_marketing,
              c.limite_crediario_centavos, c.anonimizado_em, c.criado_em,
              COALESCE((SELECT SUM(saldo_centavos) FROM creditos_cliente cr WHERE cr.cliente_id = c.id AND cr.status = 'ativo'), 0) AS credito_disponivel_centavos,
              COALESCE((SELECT SUM(valor_original_centavos - valor_pago_centavos) FROM parcelas_crediario pc WHERE pc.cliente_id = c.id AND pc.status IN ('aberta','parcial')), 0) AS crediario_aberto_centavos,
              (SELECT COUNT(*) FROM vendas v WHERE v.cliente_id = c.id AND v.status_venda = 'concluida') AS total_compras
       FROM clientes c
       WHERE c.ativo = TRUE
         AND ($1 = '' OR LOWER(c.nome) LIKE '%' || LOWER($1) || '%' OR ($2::text IS NOT NULL AND c.telefone_normalizado LIKE '%' || $2 || '%'))
       ORDER BY c.nome ASC
       LIMIT 100`,
      [termo, telNorm]
    );
    return res.rows;
  });
}

export async function cadastrarCliente(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: {
    nome: string;
    telefone?: string;
    cpfCnpj?: string;
    email?: string;
    tamanhosPreferidos?: string;
    observacoes?: string;
    aceiteWhatsapp?: boolean;
    aceiteMarketing?: boolean;
    limiteCrediarioCentavos?: number;
  }
) {
  exigirPermissao(sessao.papel, "cliente:cadastrar", sessao.permissoesExtras);
  if (!input.nome.trim()) {
    throw new ErroDominio("NOME_OBRIGATORIO", "Informe o nome da cliente.", 400);
  }
  const telNorm = normalizarTelefone(input.telefone);

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    if (telNorm) {
      const dup = await tx.query<{ id: string; nome: string }>(
        `SELECT id, nome FROM clientes WHERE telefone_normalizado = $1 AND ativo = TRUE LIMIT 1`,
        [telNorm]
      );
      if (dup.rows[0]) {
        throw new ErroDominio(
          "CLIENTE_TELEFONE_DUPLICADO",
          `Já existe uma cliente cadastrada com este telefone: ${dup.rows[0].nome}.`,
          409,
          "Selecione o cadastro existente ou peça ao gerente para unificar cadastros."
        );
      }
    }

    const id = gerarId("cli");
    await tx.query(
      `INSERT INTO clientes (
         id, empresa_id, nome, telefone, telefone_normalizado, cpf_cnpj, email,
         tamanhos_preferidos, observacoes, aceite_whatsapp, aceite_marketing, limite_crediario_centavos
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        id,
        sessao.empresaId,
        input.nome.trim(),
        input.telefone?.trim() || null,
        telNorm,
        input.cpfCnpj?.trim() || null,
        input.email?.trim() || null,
        input.tamanhosPreferidos?.trim() || null,
        input.observacoes?.trim() || null,
        Boolean(input.aceiteWhatsapp),
        Boolean(input.aceiteMarketing),
        input.limiteCrediarioCentavos ?? 0,
      ]
    );
    return { id, nome: input.nome.trim() };
  });
}

/**
 * Baixa integral ou parcial de parcela do crediário (Caso 11).
 * Liquida o título e registra no meio escolhido (e na gaveta se em dinheiro), sem gerar outra venda.
 */
export async function baixarParcelaCrediario(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: {
    parcelaId: string;
    valorCentavos: number;
    meio: "dinheiro" | "pix_manual" | "debito_externo" | "credito_externo";
    chaveIdempotencia?: string;
  }
) {
  exigirPermissao(sessao.papel, "crediario:receber", sessao.permissoesExtras);
  if (!Number.isInteger(input.valorCentavos) || input.valorCentavos <= 0) {
    throw new ErroDominio("VALOR_INVALIDO", "Informe um valor maior que R$ 0,00.", 400);
  }

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const { resultado } = await executarIdempotente(
      tx,
      sessao.empresaId,
      "baixarParcela",
      input.chaveIdempotencia,
      input,
      async () => {
        const pRes = await tx.query<{
          id: string;
          cliente_id: string;
          venda_id: string;
          numero_parcela: number;
          total_parcelas: number;
          valor_original_centavos: string;
          valor_pago_centavos: string;
          status: string;
        }>(
          `SELECT * FROM parcelas_crediario WHERE id = $1 FOR UPDATE`,
          [input.parcelaId]
        );
        const parcela = pRes.rows[0];
        if (!parcela) throw new ErroDominio("PARCELA_NAO_ENCONTRADA", "Parcela não encontrada.", 404);
        if (parcela.status === "paga" || parcela.status === "cancelada") {
          throw new ErroDominio("PARCELA_JA_QUITADA", "Esta parcela já foi liquidada.", 409);
        }

        const original = Number(parcela.valor_original_centavos);
        const jaPago = Number(parcela.valor_pago_centavos);
        const saldoParcela = original - jaPago;
        if (input.valorCentavos > saldoParcela) {
          throw new ErroDominio(
            "VALOR_MAIOR_QUE_SALDO",
            `O saldo desta parcela é ${formatarMoeda(saldoParcela)}.`,
            400
          );
        }

        const { turnoId } = await exigirTurnoHojeTx(tx, sessao.terminalId);
        const novoPago = jaPago + input.valorCentavos;
        const novoStatus = novoPago >= original ? "paga" : "parcial";

        await tx.query(
          `UPDATE parcelas_crediario SET valor_pago_centavos = $2, status = $3 WHERE id = $1`,
          [parcela.id, novoPago, novoStatus]
        );

        const baixaId = gerarId("bxc");
        await tx.query(
          `INSERT INTO baixas_crediario (id, empresa_id, parcela_id, turno_id, meio, valor_centavos, operador_id, chave_idempotencia)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            baixaId,
            sessao.empresaId,
            parcela.id,
            turnoId,
            input.meio,
            input.valorCentavos,
            sessao.usuarioId,
            input.chaveIdempotencia || null,
          ]
        );

        if (input.meio === "dinheiro") {
          await tx.query(
            `INSERT INTO eventos_caixa
               (id, empresa_id, turno_id, tipo, valor_centavos, sinal, motivo, documento_tipo, documento_id, operador_id)
             VALUES ($1,$2,$3,'recebimento_parcela',$4,1,$5,'parcela_crediario',$6,$7)`,
            [
              gerarId("evc"),
              sessao.empresaId,
              turnoId,
              input.valorCentavos,
              `Recebimento parcela ${parcela.numero_parcela}/${parcela.total_parcelas} do crediário`,
              parcela.id,
              sessao.usuarioId,
            ]
          );
        }

        const abertoVenda = await tx.query<{ restante: string }>(
          `SELECT COALESCE(SUM(valor_original_centavos - valor_pago_centavos), 0)::text AS restante
           FROM parcelas_crediario WHERE venda_id = $1 AND status IN ('aberta','parcial')`,
          [parcela.venda_id]
        );

        return {
          baixaId,
          parcelaId: parcela.id,
          statusParcela: novoStatus,
          saldoRestanteVendaCentavos: Number(abertoVenda.rows[0]?.restante ?? 0),
        };
      }
    );
    return resultado;
  });
}

export async function listarParcelasCliente(
  db: VesteDatabase,
  sessao: ContextoSessao,
  clienteId?: string
) {
  exigirPermissao(sessao.papel, "cliente:ver", sessao.permissoesExtras);
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const res = await tx.query(
      `SELECT p.id, p.cliente_id, c.nome AS cliente_nome, p.venda_id, v.numero_sequencial,
              p.numero_parcela, p.total_parcelas, p.valor_original_centavos, p.valor_pago_centavos,
              to_char(p.vencimento, 'YYYY-MM-DD') AS vencimento, p.status
       FROM parcelas_crediario p
       JOIN clientes c ON c.empresa_id = p.empresa_id AND c.id = p.cliente_id
       JOIN vendas v ON v.empresa_id = p.empresa_id AND v.id = p.venda_id
       WHERE ($1::text IS NULL OR p.cliente_id = $1)
       ORDER BY CASE WHEN p.status IN ('aberta','parcial') THEN 0 ELSE 1 END, p.vencimento ASC`,
      [clienteId || null]
    );
    return res.rows;
  });
}

/** Anonimização LGPD preservando integridade de vendas e guarda fiscal obrigatória. */
export async function anonimizarClienteLgpd(
  db: VesteDatabase,
  sessao: ContextoSessao,
  clienteId: string
) {
  exigirPermissao(sessao.papel, "cliente:unificar", sessao.permissoesExtras);
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    await tx.query(
      `UPDATE clientes
       SET nome = 'Titular anonimizado (LGPD)',
           telefone = NULL,
           telefone_normalizado = NULL,
           cpf_cnpj = NULL,
           email = NULL,
           observacoes = NULL,
           aceite_whatsapp = FALSE,
           aceite_marketing = FALSE,
           anonimizado_em = NOW(),
           atualizado_em = NOW()
       WHERE id = $1`,
      [clienteId]
    );
    await tx.query(
      `INSERT INTO auditoria (id, empresa_id, usuario_id, acao, entidade, entidade_id, detalhes_json)
       VALUES ($1,$2,$3,'lgpd_anonimizacao','cliente',$4,'{"preservou_documentos_fiscais":true}'::jsonb)`,
      [gerarId("aud"), sessao.empresaId, sessao.usuarioId, clienteId]
    );
    return { ok: true, clienteId };
  });
}

// ============================================================================
// PAINEL HOJE, RELATÓRIOS E FINANCEIRO
// ============================================================================

export async function obterPainelHoje(db: VesteDatabase, sessao: ContextoSessao) {
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const hoje = dataLocalHoje();

    const vendasHoje = await tx.query<{
      qtd_vendas: string;
      bruto: string;
      descontos: string;
      liquido: string;
      pecas: string;
    }>(
      `SELECT COUNT(DISTINCT v.id)::text AS qtd_vendas,
              COALESCE(SUM(v.subtotal_centavos), 0)::text AS bruto,
              COALESCE(SUM(v.desconto_total_centavos), 0)::text AS descontos,
              COALESCE(SUM(v.total_centavos), 0)::text AS liquido,
              COALESCE((SELECT SUM(vi.quantidade) FROM venda_itens vi JOIN vendas v2 ON v2.empresa_id = vi.empresa_id AND v2.id = vi.venda_id WHERE v2.status_venda = 'concluida' AND (v2.concluida_em AT TIME ZONE 'America/Sao_Paulo')::date = $1::date), 0)::text AS pecas
       FROM vendas v
       WHERE v.status_venda = 'concluida'
         AND (v.concluida_em AT TIME ZONE 'America/Sao_Paulo')::date = $1::date`,
      [hoje]
    );

    const devolucoesHoje = await tx.query<{ total: string }>(
      `SELECT COALESCE(SUM(total_retornado_centavos), 0)::text AS total
       FROM trocas_devolucoes
       WHERE (criado_em AT TIME ZONE 'America/Sao_Paulo')::date = $1::date`,
      [hoje]
    );

    const row = vendasHoje.rows[0]!;
    const qtdVendas = Number(row.qtd_vendas);
    const vendasBrutas = Number(row.bruto);
    const descontos = Number(row.descontos);
    const vendasLiquidas = Number(row.liquido);
    const devolucoes = Number(devolucoesHoje.rows[0]?.total ?? 0);
    const pecasVendidas = Number(row.pecas);

    // Mesma população para ticket médio e peças por venda; trata denominador zero
    const ticketMedio = qtdVendas > 0 ? Math.round(vendasLiquidas / qtdVendas) : 0;
    const pecasPorVenda = qtdVendas > 0 ? Number((pecasVendidas / qtdVendas).toFixed(2)) : 0;

    // Alertas acionáveis
    const pgtoIncerto = await tx.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM tentativas_pagamento WHERE status = 'incerto'`
    );
    const fiscalRejeitado = await tx.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM vendas WHERE status_venda = 'concluida' AND status_fiscal IN ('rejeitado','resultado_incerto')`
    );
    const reservasVencendo = await tx.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM reservas WHERE status = 'ativa' AND validade_em <= NOW() + INTERVAL '24 hours'`
    );
    const rupturas = await tx.query<{
      variante_id: string;
      referencia: string;
      nome: string;
      cor_nome: string;
      tamanho: string;
      disponivel: number;
      estoque_minimo: number;
    }>(
      `SELECT v.id AS variante_id, m.referencia, m.nome, v.cor_nome, v.tamanho,
              (COALESCE(s.fisica_apta, 0) - COALESCE(s.reservada, 0) - COALESCE(s.bloqueada, 0)) AS disponivel,
              v.estoque_minimo
       FROM variantes v
       JOIN modelos m ON m.empresa_id = v.empresa_id AND m.id = v.modelo_id
       LEFT JOIN saldos_estoque s ON s.empresa_id = v.empresa_id AND s.variante_id = v.id AND s.loja_id = $1 AND s.local_id = $2
       WHERE v.ativa = TRUE AND m.situacao = 'ativo' AND v.fabricada = TRUE
         AND (COALESCE(s.fisica_apta, 0) - COALESCE(s.reservada, 0) - COALESCE(s.bloqueada, 0)) <= v.estoque_minimo
       ORDER BY disponivel ASC, m.referencia ASC
       LIMIT 8`,
      [sessao.lojaId, sessao.localPadraoId]
    );

    const podeVerCaixa = temPermissao(sessao.papel, "caixa:ver_esperado", sessao.permissoesExtras);
    let esperadoCaixaCentavos: number | null = null;
    if (podeVerCaixa) {
      const turnoRes = await tx.query<{ id: string }>(
        `SELECT id FROM turnos_caixa WHERE loja_id = $1 AND status = 'aberto' ORDER BY aberto_em DESC LIMIT 1`,
        [sessao.lojaId]
      );
      if (turnoRes.rows[0]) {
        const { calcularResumoTurnoTx } = await import("./caixa");
        const rTurno = await calcularResumoTurnoTx(tx, sessao.empresaId, turnoRes.rows[0].id);
        esperadoCaixaCentavos = rTurno.esperadoEspecieCentavos;
      }
    }

    const alertas: Array<{ prioridade: "alta" | "media"; titulo: string; detalhe: string; rota: string }> = [];
    const nIncertos = Number(pgtoIncerto.rows[0]?.total ?? 0);
    if (nIncertos > 0) {
      alertas.push({
        prioridade: "alta",
        titulo: `Conferir ${nIncertos} pagamento(s) em análise`,
        detalhe: "Não cobre novamente antes de consultar o retorno do provedor.",
        rota: "/vendas",
      });
    }
    const nFiscal = Number(fiscalRejeitado.rows[0]?.total ?? 0);
    if (nFiscal > 0) {
      alertas.push({
        prioridade: "alta",
        titulo: `Resolver ${nFiscal} pendência(s) fiscal(is)`,
        detalhe: "Pagamento preservado; corrija o cadastro apontado e retransmita.",
        rota: "/fiscal",
      });
    }
    const nRes = Number(reservasVencendo.rows[0]?.total ?? 0);
    if (nRes > 0) {
      alertas.push({
        prioridade: "media",
        titulo: `${nRes} reserva(s) vence(m) nas próximas 24h`,
        detalhe: "Confirme a retirada com a cliente ou libere a peça para a arara.",
        rota: "/reservas",
      });
    }
    if (rupturas.rows.length > 0) {
      const p = rupturas.rows[0]!;
      alertas.push({
        prioridade: "media",
        titulo: `Repor ${p.nome} (${p.tamanho} ${p.cor_nome})`,
        detalhe: `${rupturas.rows.length} variação(ões) no estoque mínimo ou esgotadas.`,
        rota: "/estoque",
      });
    }

    const equipeRes = await tx.query<{ id: string; nome: string; papel: string }>(
      `SELECT u.id, u.nome, v.papel
       FROM vinculos_usuario v
       JOIN usuarios u ON u.id = v.usuario_id
       WHERE v.ativo = TRUE AND v.papel <> 'suporte'
       ORDER BY u.nome ASC
       LIMIT 5`
    );

    const meiosRes = await tx.query<{ meio: string; total: string }>(
      `SELECT p.meio, COALESCE(SUM(p.valor_centavos), 0)::text AS total
       FROM tentativas_pagamento p
       JOIN vendas v ON v.empresa_id = p.empresa_id AND v.id = p.venda_id
       WHERE v.status_venda = 'concluida' AND p.status = 'aprovada'
       GROUP BY p.meio`
    );

    let totalPix = 0;
    let totalCartao = 0;
    let totalDinheiro = 0;
    let totalOutros = 0;
    for (const m of meiosRes.rows) {
      const val = Number(m.total);
      if (m.meio === "pix_manual" || m.meio === "pix_integrado") totalPix += val;
      else if (
        m.meio === "debito_externo" ||
        m.meio === "credito_externo" ||
        m.meio === "cartao_integrado"
      )
        totalCartao += val;
      else if (m.meio === "dinheiro") totalDinheiro += val;
      else totalOutros += val;
    }

    const dispRes = await tx.query<{ total: string; com_saldo: string }>(
      `SELECT COUNT(*)::text AS total,
              COUNT(*) FILTER (WHERE (COALESCE(s.fisica_apta,0) - COALESCE(s.reservada,0) - COALESCE(s.bloqueada,0)) > 0)::text AS com_saldo
       FROM variantes v
       LEFT JOIN saldos_estoque s ON s.empresa_id = v.empresa_id AND s.variante_id = v.id AND s.loja_id = $1 AND s.local_id = $2
       WHERE v.ativa = TRUE AND v.fabricada = TRUE`,
      [sessao.lojaId, sessao.localPadraoId]
    );
    const totalVar = Number(dispRes.rows[0]?.total ?? 0);
    const comSaldoVar = Number(dispRes.rows[0]?.com_saldo ?? 0);
    const disponibilidadeGradePct =
      totalVar > 0 ? Number(((comSaldoVar / totalVar) * 100).toFixed(1)) : 0;

    const reservaDestaqueRes = await tx.query<{
      id: string;
      codigo_curto: string;
      nome_contato: string;
      observacoes: string | null;
      validade_em: string;
    }>(
      `SELECT id, codigo_curto, nome_contato, observacoes, validade_em
       FROM reservas
       WHERE status = 'ativa'
       ORDER BY validade_em ASC
       LIMIT 1`
    );

    const vendasSemanaRes = await tx.query<{ dia: string; total: string }>(
      `SELECT to_char((concluida_em AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS dia,
              COALESCE(SUM(total_centavos), 0)::text AS total
       FROM vendas
       WHERE status_venda = 'concluida'
         AND concluida_em >= NOW() - INTERVAL '10 days'
       GROUP BY 1
       ORDER BY 1 ASC`
    );

    const vitrineRes = await tx.query<{
      id: string;
      referencia: string;
      nome: string;
      categoria: string;
      preco_base_centavos: string;
      foto_principal: string | null;
      total_disponivel: string;
    }>(
      `SELECT m.id, m.referencia, m.nome, m.categoria,
              m.preco_base_centavos::text AS preco_base_centavos,
              m.foto_principal,
              COALESCE(SUM(GREATEST(0, COALESCE(s.fisica_apta, 0) - COALESCE(s.reservada, 0) - COALESCE(s.bloqueada, 0))), 0)::text AS total_disponivel
       FROM modelos m
       LEFT JOIN variantes v ON v.empresa_id = m.empresa_id AND v.modelo_id = m.id AND v.ativa = TRUE
       LEFT JOIN saldos_estoque s ON s.empresa_id = v.empresa_id AND s.variante_id = v.id AND s.loja_id = $1 AND s.local_id = $2
       WHERE m.situacao = 'ativo'
       GROUP BY m.id, m.referencia, m.nome, m.categoria, m.preco_base_centavos, m.foto_principal
       ORDER BY m.referencia ASC
       LIMIT 6`,
      [sessao.lojaId, sessao.localPadraoId]
    );

    return {
      dataReferencia: hoje,
      indicadores: {
        vendasBrutasCentavos: vendasBrutas,
        descontosCentavos: descontos,
        devolucoesCentavos: devolucoes,
        vendasLiquidasCentavos: vendasLiquidas,
        numeroVendasConcluidas: qtdVendas,
        ticketMedioCentavos: ticketMedio,
        pecasVendidas,
        pecasPorVenda,
        esperadoCaixaCentavos,
        metaDiariaCentavos: 250000,
        disponibilidadeGradePct,
        totalVariantesAtivas: totalVar,
        variantesDisponiveis: comSaldoVar,
      },
      equipeResumo: equipeRes.rows,
      receitaPorMeio: [
        { nome: "Pix", valorCentavos: totalPix },
        { nome: "Cartão", valorCentavos: totalCartao },
        { nome: "Dinheiro", valorCentavos: totalDinheiro },
        { nome: "Crediário", valorCentavos: totalOutros },
      ],
      reservaDestaque: reservaDestaqueRes.rows[0] ?? null,
      vendasPorDia: vendasSemanaRes.rows.map((r) => ({
        dia: r.dia,
        totalCentavos: Number(r.total),
      })),
      vitrinePecas: vitrineRes.rows.map((p) => ({
        id: p.id,
        referencia: p.referencia,
        nome: p.nome,
        categoria: p.categoria,
        precoCentavos: Number(p.preco_base_centavos),
        fotoUrl: p.foto_principal || "/pecas/blusa-trico.svg",
        totalDisponivel: Number(p.total_disponivel),
      })),
      alertas,
      rupturas: rupturas.rows,
    };
  });
}

export async function obterRelatoriosGerenciais(db: VesteDatabase, sessao: ContextoSessao) {
  exigirPermissao(sessao.papel, "relatorios:ver", sessao.permissoesExtras);
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const porModelo = await tx.query<{
      referencia: string;
      nome: string;
      pecas_vendidas: string;
      receita_liquida: string;
      custo_total: string;
    }>(
      `SELECT vi.referencia_snapshot AS referencia, vi.nome_snapshot AS nome,
              SUM(vi.quantidade - vi.quantidade_devolvida)::text AS pecas_vendidas,
              SUM(vi.total_liquido_centavos)::text AS receita_liquida,
              ROUND(SUM(vi.custo_unitario_snapshot * (vi.quantidade - vi.quantidade_devolvida)))::text AS custo_total
       FROM venda_itens vi
       JOIN vendas v ON v.empresa_id = vi.empresa_id AND v.id = vi.venda_id
       WHERE v.status_venda = 'concluida'
       GROUP BY vi.referencia_snapshot, vi.nome_snapshot
       ORDER BY SUM(vi.total_liquido_centavos) DESC
       LIMIT 30`
    );

    const porTamanho = await tx.query<{ tamanho: string; pecas: string; receita: string }>(
      `SELECT vi.tamanho_snapshot AS tamanho,
              SUM(vi.quantidade - vi.quantidade_devolvida)::text AS pecas,
              SUM(vi.total_liquido_centavos)::text AS receita
       FROM venda_itens vi
       JOIN vendas v ON v.empresa_id = vi.empresa_id AND v.id = vi.venda_id
       WHERE v.status_venda = 'concluida'
       GROUP BY vi.tamanho_snapshot
       ORDER BY SUM(vi.quantidade - vi.quantidade_devolvida) DESC`
    );

    const comissoes = await tx.query(
      `SELECT u.nome AS vendedor_nome,
              COUNT(l.id)::text AS lancamentos,
              COALESCE(SUM(l.base_centavos), 0)::text AS base_centavos,
              COALESCE(SUM(l.valor_centavos), 0)::text AS comissao_centavos
       FROM lancamentos_comissao l
       JOIN usuarios u ON u.id = l.vendedor_id
       GROUP BY u.nome
       ORDER BY SUM(l.valor_centavos) DESC`
    );

    const titulos = await tx.query(
      `SELECT id, tipo, categoria, descricao, valor_centavos, valor_pago_centavos,
              to_char(vencimento, 'YYYY-MM-DD') AS vencimento,
              to_char(competencia, 'YYYY-MM-DD') AS competencia,
              recorrente, status
       FROM titulos_financeiros
       ORDER BY vencimento ASC
       LIMIT 60`
    );

    const conciliacao = await tx.query(
      `SELECT meio, modo_confirmacao, status, status_liquidacao,
              COUNT(*)::text AS qtd,
              COALESCE(SUM(valor_centavos), 0)::text AS bruto_centavos,
              COALESCE(SUM(taxa_prevista_centavos), 0)::text AS taxas_centavos,
              COALESCE(SUM(valor_liquido_esperado_centavos), 0)::text AS liquido_centavos
       FROM tentativas_pagamento
       WHERE status = 'aprovada'
       GROUP BY meio, modo_confirmacao, status, status_liquidacao
       ORDER BY bruto_centavos DESC`
    );

    // Curva ABC com explicação simples
    const receitaTotal = porModelo.rows.reduce((acc, m) => acc + Number(m.receita_liquida), 0);
    let acum = 0;
    const curvaAbc = porModelo.rows.map((m) => {
      const rec = Number(m.receita_liquida);
      const custo = Number(m.custo_total);
      acum += rec;
      const pctAcum = receitaTotal > 0 ? (acum / receitaTotal) * 100 : 0;
      const classe = pctAcum <= 80 ? "A" : pctAcum <= 95 ? "B" : "C";
      const margemBrutaPct =
        rec > 0 && custo > 0 ? Number((((rec - custo) / rec) * 100).toFixed(1)) : null;
      return {
        referencia: m.referencia,
        nome: m.nome,
        pecasVendidas: Number(m.pecas_vendidas),
        receitaLiquidaCentavos: rec,
        custoConhecidoCentavos: custo,
        margemBrutaPct,
        classeAbc: classe,
      };
    });

    return {
      definicoesIndicadores: {
        ticketMedio: "Vendas líquidas concluídas divididas pelo número de vendas concluídas no mesmo período.",
        margemBruta: "(Receita líquida − Custo das peças com custo conhecido) ÷ Receita líquida. Não equivale a lucro líquido (não deduz aluguel, impostos ou taxas).",
        devolucoes: "Devoluções são contabilizadas separadamente no período do evento de retorno.",
      },
      curvaAbc,
      porTamanho: porTamanho.rows,
      comissoes: comissoes.rows,
      titulosFinanceiros: titulos.rows,
      conciliacaoPagamentos: conciliacao.rows,
    };
  });
}

// ============================================================================
// EQUIPE, CONFIGURAÇÃO, SUPORTE AUDITADO E ASSINATURA
// ============================================================================

export async function listarEquipeEConvites(db: VesteDatabase, sessao: ContextoSessao) {
  exigirPermissao(sessao.papel, "equipe:gerenciar", sessao.permissoesExtras);
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const membros = await tx.query(
      `SELECT v.id, u.id AS usuario_id, u.nome, u.email, v.papel, v.ativo, l.nome AS loja_nome
       FROM vinculos_usuario v
       JOIN usuarios u ON u.id = v.usuario_id
       LEFT JOIN lojas l ON l.empresa_id = v.empresa_id AND l.id = v.loja_id
       ORDER BY u.nome ASC`
    );
    const convites = await tx.query(
      `SELECT id, nome, email, papel, expira_em, aceito_em, criado_em
       FROM convites ORDER BY criado_em DESC LIMIT 20`
    );
    const lojas = await tx.query(
      `SELECT id, nome, codigo, cidade, uf, ativa FROM lojas ORDER BY criado_em ASC`
    );
    return { membros: membros.rows, convites: convites.rows, lojas: lojas.rows };
  });
}

export async function criarUsuarioOuConvite(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: { nome: string; email: string; papel: Exclude<Papel, "suporte">; senhaTemporaria?: string }
) {
  exigirPermissao(sessao.papel, "equipe:gerenciar", sessao.permissoesExtras);
  const email = input.email.trim().toLowerCase();
  if (!input.nome.trim() || !email.includes("@")) {
    throw new ErroDominio("DADOS_INVALIDOS", "Informe nome e um e-mail válido.", 400);
  }

  return db.withSystemTx(async (tx) => {
    const conviteId = gerarId("cnv");
    const token = gerarId("tok");
    await tx.query(
      `INSERT INTO convites (id, empresa_id, email, nome, papel, loja_id, token_hash, expira_em, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7, NOW() + INTERVAL '48 hours', $8)`,
      [
        conviteId,
        sessao.empresaId,
        email,
        input.nome.trim(),
        input.papel,
        sessao.lojaId,
        hashSenha(token),
        sessao.usuarioId,
      ]
    );

    if (input.senhaTemporaria && input.senhaTemporaria.length >= 6) {
      const existe = await tx.query<{ id: string }>(
        `SELECT id FROM usuarios WHERE LOWER(email) = $1`,
        [email]
      );
      const userId = existe.rows[0]?.id ?? gerarId("usr");
      if (!existe.rows[0]) {
        await tx.query(
          `INSERT INTO usuarios (id, nome, email, senha_hash) VALUES ($1,$2,$3,$4)`,
          [userId, input.nome.trim(), email, hashSenha(input.senhaTemporaria)]
        );
      }
      await tx.query(
        `INSERT INTO vinculos_usuario (id, empresa_id, usuario_id, loja_id, papel)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (empresa_id, usuario_id) DO UPDATE SET papel = EXCLUDED.papel, ativo = TRUE`,
        [gerarId("vin"), sessao.empresaId, userId, sessao.lojaId, input.papel]
      );
      await tx.query(`UPDATE convites SET aceito_em = NOW() WHERE id = $1`, [conviteId]);
    }

    return { conviteId, email, papel: input.papel };
  });
}

export async function abrirChamadoSuporte(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: {
    categoria: "caixa_parado" | "pagamento_duplicado" | "falha_fiscal" | "estoque" | "duvida" | "outro";
    titulo: string;
    descricao: string;
  }
) {
  exigirPermissao(sessao.papel, "suporte:abrir_chamado", sessao.permissoesExtras);
  const critica =
    input.categoria === "caixa_parado" ||
    input.categoria === "pagamento_duplicado" ||
    input.categoria === "falha_fiscal";
  const prioridade = critica ? "critica" : "normal";
  const slaMin = critica ? 15 : 120;
  const protocolo = `VST-${Date.now().toString().slice(-6)}`;

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const id = gerarId("chm");
    // Diagnóstico sanitizado: apenas metadados técnicos, zero dados pessoais ou vendas
    const diagnostico = {
      ambiente: sessao.empresaAmbiente,
      lojaId: sessao.lojaId,
      terminalId: sessao.terminalId,
      papelSolicitante: sessao.papel,
      horarioUtc: new Date().toISOString(),
    };
    await tx.query(
      `INSERT INTO chamados_suporte
         (id, empresa_id, protocolo, categoria, prioridade, titulo, descricao, diagnostico_sanitizado_json, sla_primeira_resposta_min, aberto_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10)`,
      [
        id,
        sessao.empresaId,
        protocolo,
        input.categoria,
        prioridade,
        input.titulo.trim(),
        input.descricao.trim(),
        JSON.stringify(diagnostico),
        slaMin,
        sessao.usuarioId,
      ]
    );
    return { id, protocolo, prioridade, slaPrimeiraRespostaMin: slaMin };
  });
}

export async function autorizarAcessoSuporteTemporario(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: { motivo: string; duracaoMinutos?: number }
) {
  exigirPermissao(sessao.papel, "suporte:autorizar_acesso", sessao.permissoesExtras);
  const mins = Math.min(Math.max(input.duracaoMinutos ?? 60, 15), 240);
  return db.withSystemTx(async (tx) => {
    const sup = await tx.query<{ id: string }>(
      `SELECT id FROM usuarios WHERE suporte_plataforma = TRUE AND ativo = TRUE LIMIT 1`
    );
    const suporteId = sup.rows[0]?.id;
    if (!suporteId) {
      throw new ErroDominio("SUPORTE_NAO_CONFIGURADO", "Conta de suporte da plataforma não encontrada.", 404);
    }
    const id = gerarId("acs");
    await tx.query(
      `INSERT INTO acessos_suporte_temporario
         (id, empresa_id, suporte_usuario_id, autorizado_por, motivo, escopo, expira_em)
       VALUES ($1,$2,$3,$4,$5,'leitura', NOW() + ($6 || ' minutes')::interval)`,
      [id, sessao.empresaId, suporteId, sessao.usuarioId, input.motivo.trim(), String(mins)]
    );
    await tx.query(
      `INSERT INTO auditoria (id, empresa_id, usuario_id, acao, entidade, entidade_id, detalhes_json)
       VALUES ($1,$2,$3,'autorizar_acesso_suporte','acesso_suporte',$4,$5::jsonb)`,
      [gerarId("aud"), sessao.empresaId, sessao.usuarioId, id, JSON.stringify({ duracaoMinutos: mins, escopo: "leitura" })]
    );
    return { acessoId: id, duracaoMinutos: mins, escopo: "leitura" };
  });
}

export async function revogarAcessoSuporte(
  db: VesteDatabase,
  sessao: ContextoSessao,
  acessoId: string
) {
  exigirPermissao(sessao.papel, "suporte:autorizar_acesso", sessao.permissoesExtras);
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    await tx.query(
      `UPDATE acessos_suporte_temporario SET revogado_em = NOW() WHERE id = $1`,
      [acessoId]
    );
    return { ok: true, acessoId };
  });
}

/** Painel separado do fornecedor/suporte: exibe saúde técnica e assinaturas SEM conteúdo de vendas por padrão. */
export async function obterPainelSuportePlataforma(db: VesteDatabase, sessao: ContextoSessao) {
  exigirPermissao(sessao.papel, "suporte:painel_plataforma", sessao.permissoesExtras);
  return db.withSystemTx(async (tx) => {
    const empresas = await tx.query(
      `SELECT e.id, e.nome_fantasia, e.cidade, e.uf, e.ambiente, e.plano,
              e.status_assinatura, to_char(e.assinatura_vence_em, 'YYYY-MM-DD') AS assinatura_vence_em,
              (SELECT COUNT(*) FROM lojas l WHERE l.empresa_id = e.id AND l.ativa = TRUE) AS lojas_ativas,
              (SELECT COUNT(*) FROM chamados_suporte ch WHERE ch.empresa_id = e.id AND ch.status <> 'resolvido') AS chamados_abertos,
              (SELECT COUNT(*) FROM acessos_suporte_temporario ac WHERE ac.empresa_id = e.id AND ac.revogado_em IS NULL AND ac.expira_em > NOW()) AS acesso_autorizado_ativo
       FROM empresas e
       ORDER BY e.criado_em ASC`
    );
    const chamados = await tx.query(
      `SELECT ch.id, ch.protocolo, ch.categoria, ch.prioridade, ch.titulo, ch.status,
              ch.sla_primeira_resposta_min, ch.criado_em, e.nome_fantasia AS empresa_nome
       FROM chamados_suporte ch
       JOIN empresas e ON e.id = ch.empresa_id
       ORDER BY CASE ch.prioridade WHEN 'critica' THEN 0 WHEN 'alta' THEN 1 ELSE 2 END, ch.criado_em DESC
       LIMIT 50`
    );
    return {
      avisoPrivacidade:
        "Painel da plataforma exibe apenas saúde técnica, assinatura e chamados. Conteúdo comercial de vendas permanece oculto salvo acesso temporário autorizado pela loja.",
      empresas: empresas.rows,
      chamados: chamados.rows,
    };
  });
}
