import type { VesteDatabase, SqlExecutor } from "../db/client";
import type { ContextoSessao } from "../auth/session";
import { validarAprovacaoGerencial } from "../auth/session";
import { exigirPermissao, temPermissao } from "../auth/rbac";
import { executarIdempotente } from "../db/idempotency";
import { ErroDominio } from "../domain/errors";
import { dataLocalHoje, formatarDataBR, gerarId } from "../domain/format";
import {
  aplicarPercentualBps,
  dividirEmParcelas,
  formatarMoeda,
  ratearCentavos,
  ratearPorUnidade,
} from "../domain/money";
import {
  estimarTaxaELiquidacao,
  obterProvedorPagamento,
  type MeioPagamento,
} from "../integrations/pagamentos";
import { emitirDocumentoFiscal } from "../integrations/fiscal";
import { imprimirComprovanteTermico } from "../integrations/impressora";

export interface ItemSacolaInput {
  varianteId: string;
  quantidade: number;
  descontoItemCentavos?: number;
  precoManualCentavos?: number;
  motivoPrecoManual?: string;
  reservaItemId?: string;
}

export interface PagamentoVendaInput {
  meio: MeioPagamento;
  valorCentavos: number;
  valorRecebidoCentavos?: number;
  parcelas?: number;
  bandeira?: string;
  adquirente?: string;
  codigoAutorizacao?: string;
  nsu?: string;
  creditoCodigo?: string;
  conferidoManualmente?: boolean;
  chaveIdempotencia?: string;
  simularFalha?: "timeout_pos_aprovacao" | "recusado" | "indisponivel";
}

export interface IniciarCobrancaInput {
  itens: ItemSacolaInput[];
  clienteId?: string | null;
  vendedorId?: string;
  vendedorSecundarioId?: string | null;
  reservaOrigemId?: string | null;
  descontoGeralTipo?: "valor" | "percentual";
  descontoGeralValor?: number; // centavos ou bps (ex.: 1000 = 10%)
  motivoDesconto?: string;
  aprovadorEmail?: string;
  aprovadorSenhaOuPin?: string;
  aplicarPromocoes?: boolean;
  observacoes?: string;
  chaveIdempotencia?: string;
}

export interface CotacaoCalculada {
  itens: Array<{
    varianteId: string;
    ordem: number;
    referencia: string;
    nome: string;
    categoria: string;
    cor: string;
    tamanho: string;
    codigoInterno: string;
    fotoUrl: string | null;
    ncm: string | null;
    quantidade: number;
    precoTabelaCentavos: number;
    precoAplicadoCentavos: number;
    custoUnitarioCentavos: number;
    subtotalBrutoCentavos: number;
    descontoItemCentavos: number;
    descontoPromocaoCentavos: number;
    descontoRateadoCentavos: number;
    totalLiquidoCentavos: number;
    valorUnitarioLiquidoCentavos: number;
    rateioUnidadesCentavos: number[];
    motivoPrecoManual?: string;
    regraPromocaoNome?: string;
    reservaItemId?: string;
  }>;
  subtotalCentavos: number;
  descontoPromocoesCentavos: number;
  descontoManualTotalCentavos: number;
  descontoTotalCentavos: number;
  totalCentavos: number;
  percentualDescontoEfetivoBps: number;
  promocoesAplicadas: string[];
}

/**
 * Recalcula todos os preços, promoções e rateios exclusivamente no servidor.
 * Nunca confia em subtotal, preço ou desconto vindo do navegador.
 */
export async function calcularCotacaoServidorTx(
  tx: SqlExecutor,
  empresaId: string,
  input: {
    itens: ItemSacolaInput[];
    descontoGeralTipo?: "valor" | "percentual";
    descontoGeralValor?: number;
    aplicarPromocoes?: boolean;
  }
): Promise<CotacaoCalculada> {
  if (!input.itens || input.itens.length === 0) {
    throw new ErroDominio("SACOLA_VAZIA", "Adicione ao menos uma peça na sacola.", 400);
  }

  // Agrupa mesma variante se enviada repetida sem preço manual divergente
  const ids = [...new Set(input.itens.map((i) => i.varianteId))];
  const varRes = await tx.query<{
    id: string;
    referencia: string;
    modelo_nome: string;
    categoria: string;
    cor_nome: string;
    tamanho: string;
    codigo_interno: string;
    foto_url: string | null;
    ncm: string | null;
    preco_centavos: string;
    custo_centavos: string;
  }>(
    `SELECT v.id, m.referencia, m.nome AS modelo_nome, m.categoria,
            v.cor_nome, v.tamanho, v.codigo_interno,
            COALESCE(v.foto_url, m.foto_principal) AS foto_url,
            m.ncm, v.preco_centavos, v.custo_centavos
     FROM variantes v
     JOIN modelos m ON m.empresa_id = v.empresa_id AND m.id = v.modelo_id
     WHERE v.id = ANY($1::text[]) AND v.ativa = TRUE`,
    [ids]
  );

  const mapaVar = new Map(varRes.rows.map((r) => [r.id, r]));

  const linhas = input.itens.map((item, idx) => {
    if (!Number.isInteger(item.quantidade) || item.quantidade <= 0) {
      throw new ErroDominio("QUANTIDADE_INVALIDA", "Quantidade deve ser inteira positiva.", 400);
    }
    const v = mapaVar.get(item.varianteId);
    if (!v) {
      throw new ErroDominio(
        "PECA_NAO_ENCONTRADA",
        "Uma das peças da sacola não foi encontrada ou foi inativada.",
        404
      );
    }
    const precoTabela = Number(v.preco_centavos);
    const precoAplicado =
      item.precoManualCentavos !== undefined ? item.precoManualCentavos : precoTabela;
    const subtotalBruto = precoAplicado * item.quantidade;
    const descontoItem = item.descontoItemCentavos ?? 0;
    if (descontoItem < 0 || descontoItem > subtotalBruto) {
      throw new ErroDominio("DESCONTO_INVALIDO", "Desconto do item excede o subtotal da peça.", 400);
    }

    return {
      key: `l_${idx}`,
      varianteId: v.id,
      ordem: idx + 1,
      referencia: v.referencia,
      nome: v.modelo_nome,
      categoria: v.categoria,
      cor: v.cor_nome,
      tamanho: v.tamanho,
      codigoInterno: v.codigo_interno,
      fotoUrl: v.foto_url,
      ncm: v.ncm,
      quantidade: item.quantidade,
      precoTabelaCentavos: precoTabela,
      precoAplicadoCentavos: precoAplicado,
      custoUnitarioCentavos: Number(v.custo_centavos ?? 0),
      subtotalBrutoCentavos: subtotalBruto,
      descontoItemCentavos: descontoItem,
      descontoPromocaoCentavos: 0,
      descontoRateadoCentavos: 0,
      totalLiquidoCentavos: subtotalBruto - descontoItem,
      valorUnitarioLiquidoCentavos: 0,
      rateioUnidadesCentavos: [] as number[],
      motivoPrecoManual: item.motivoPrecoManual,
      regraPromocaoNome: undefined as string | undefined,
      reservaItemId: item.reservaItemId,
    };
  });

  // Avalia promoções ativas da empresa (ex.: "3 por R$ 150", "20% na 2ª peça")
  const promocoesAplicadas: string[] = [];
  if (input.aplicarPromocoes !== false) {
    const promRes = await tx.query<{
      id: string;
      nome: string;
      tipo: string;
      categoria_alvo: string | null;
      quantidade_minima: number;
      valor_alvo_centavos: string | null;
      desconto_bps: number | null;
    }>(
      `SELECT id, nome, tipo, categoria_alvo, quantidade_minima, valor_alvo_centavos, desconto_bps
       FROM regras_promocao
       WHERE ativa = TRUE
         AND inicio_em <= NOW()
         AND (fim_em IS NULL OR fim_em >= NOW())
       ORDER BY criado_em ASC`
    );

    for (const promo of promRes.rows) {
      const elegiveis = linhas.filter(
        (l) => !promo.categoria_alvo || l.categoria === promo.categoria_alvo
      );
      const qtdTotal = elegiveis.reduce((acc, l) => acc + l.quantidade, 0);

      if (promo.tipo === "leve_x_por_y" && promo.valor_alvo_centavos && qtdTotal >= promo.quantidade_minima) {
        const combos = Math.floor(qtdTotal / promo.quantidade_minima);
        const pecasNoCombo = combos * promo.quantidade_minima;
        const precoAlvo = combos * Number(promo.valor_alvo_centavos);

        // Calcula preço atual das peças elegíveis mais baratas/em ordem
        const precosUnit: number[] = [];
        for (const l of elegiveis) {
          for (let q = 0; q < l.quantidade; q++) precosUnit.push(l.precoAplicadoCentavos);
        }
        const somaAtualCombo = precosUnit.slice(0, pecasNoCombo).reduce((a, b) => a + b, 0);
        const descontoCombo = Math.max(0, somaAtualCombo - precoAlvo);

        if (descontoCombo > 0) {
          const mapaRateio = ratearCentavos(
            descontoCombo,
            elegiveis.map((l) => ({ id: l.key, peso: l.subtotalBrutoCentavos }))
          );
          for (const l of elegiveis) {
            const desc = mapaRateio.get(l.key) ?? 0;
            l.descontoPromocaoCentavos += desc;
            l.regraPromocaoNome = promo.nome;
          }
          promocoesAplicadas.push(promo.nome);
        }
      } else if (promo.tipo === "desconto_segunda_peca" && promo.desconto_bps && qtdTotal >= 2) {
        const precosUnit: Array<{ linha: (typeof linhas)[number]; preco: number }> = [];
        for (const l of elegiveis) {
          for (let q = 0; q < l.quantidade; q++) precosUnit.push({ linha: l, preco: l.precoAplicadoCentavos });
        }
        precosUnit.sort((a, b) => a.preco - b.preco);
        const pares = Math.floor(precosUnit.length / 2);
        for (let p = 0; p < pares; p++) {
          const alvo = precosUnit[p];
          if (alvo) {
            alvo.linha.descontoPromocaoCentavos += aplicarPercentualBps(
              alvo.preco,
              promo.desconto_bps
            );
            alvo.linha.regraPromocaoNome = promo.nome;
          }
        }
        if (pares > 0) promocoesAplicadas.push(promo.nome);
      }
    }
  }

  const subtotalCentavos = linhas.reduce((acc, l) => acc + l.subtotalBrutoCentavos, 0);
  const descontoPromocoesCentavos = linhas.reduce((acc, l) => acc + l.descontoPromocaoCentavos, 0);
  const descontoItensCentavos = linhas.reduce((acc, l) => acc + l.descontoItemCentavos, 0);
  const baseAposItensEPromo = Math.max(0, subtotalCentavos - descontoPromocoesCentavos - descontoItensCentavos);

  // Desconto geral do carrinho
  let descontoGeralCentavos = 0;
  if (input.descontoGeralValor && input.descontoGeralValor > 0) {
    if (input.descontoGeralTipo === "percentual") {
      descontoGeralCentavos = aplicarPercentualBps(baseAposItensEPromo, input.descontoGeralValor);
    } else {
      descontoGeralCentavos = Math.min(input.descontoGeralValor, baseAposItensEPromo);
    }
  }

  // Rateia o desconto geral entre os itens pelo maior resto (Hamilton) com desempate estável
  const mapaRateioGeral = ratearCentavos(
    descontoGeralCentavos,
    linhas.map((l) => ({
      id: l.key,
      peso: Math.max(0, l.subtotalBrutoCentavos - l.descontoItemCentavos - l.descontoPromocaoCentavos),
    }))
  );

  for (const l of linhas) {
    l.descontoRateadoCentavos = mapaRateioGeral.get(l.key) ?? 0;
    const totalDescontoLinha =
      l.descontoItemCentavos + l.descontoPromocaoCentavos + l.descontoRateadoCentavos;
    l.totalLiquidoCentavos = Math.max(0, l.subtotalBrutoCentavos - totalDescontoLinha);
    l.rateioUnidadesCentavos = ratearPorUnidade(l.totalLiquidoCentavos, l.quantidade);
    l.valorUnitarioLiquidoCentavos = l.rateioUnidadesCentavos[0] ?? 0;
  }

  const descontoTotalCentavos =
    descontoPromocoesCentavos + descontoItensCentavos + descontoGeralCentavos;
  const totalCentavos = subtotalCentavos - descontoTotalCentavos;
  const percentualDescontoEfetivoBps =
    subtotalCentavos > 0
      ? Math.round((descontoTotalCentavos * 10000) / subtotalCentavos)
      : 0;

  return {
    itens: linhas,
    subtotalCentavos,
    descontoPromocoesCentavos,
    descontoManualTotalCentavos: descontoItensCentavos + descontoGeralCentavos,
    descontoTotalCentavos,
    totalCentavos,
    percentualDescontoEfetivoBps,
    promocoesAplicadas,
  };
}

/**
 * Valida turno ativo do dia (bloqueia turno de ontem com explicação clara — Caso 19).
 */
export async function exigirTurnoHojeTx(
  tx: SqlExecutor,
  terminalId: string
): Promise<{ turnoId: string; dataReferencia: string }> {
  const res = await tx.query<{ id: string; data_referencia: string }>(
    `SELECT id, to_char(data_referencia, 'YYYY-MM-DD') AS data_referencia
     FROM turnos_caixa
     WHERE terminal_id = $1 AND status = 'aberto'
     LIMIT 1`,
    [terminalId]
  );

  const turno = res.rows[0];
  if (!turno) {
    throw new ErroDominio(
      "CAIXA_FECHADO",
      "O caixa deste terminal está fechado.",
      409,
      "Clique em 'Abrir caixa' para informar o fundo de troco antes de cobrar."
    );
  }

  const hoje = dataLocalHoje();
  if (turno.data_referencia < hoje) {
    throw new ErroDominio(
      "TURNO_DIA_ANTERIOR",
      `Existe um turno aberto do dia anterior (${formatarDataBR(turno.data_referencia)}) neste caixa.`,
      409,
      "Vá em Caixa para conferir e fechar o turno de ontem antes de iniciar vendas de hoje."
    );
  }

  return { turnoId: turno.id, dataReferencia: turno.data_referencia };
}

/**
 * Inicia a cobrança de uma venda:
 * 1. Valida turno de hoje e alçada de desconto (com aprovação gerencial independente se exceder).
 * 2. Bloqueia os saldos de estoque em ordem determinística de varianteId (previne deadlocks e disputa pela última peça — Caso 03).
 * 3. Se vier de reserva, converte reserva -> bloqueio uma única vez sem subtrair duas vezes (Caso 02).
 * 4. Grava venda em status `em_cobranca` e libera a transação antes de qualquer operação externa.
 */
export async function iniciarCobranca(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: IniciarCobrancaInput
) {
  exigirPermissao(sessao.papel, "venda:cobrar", sessao.permissoesExtras);

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const { resultado } = await executarIdempotente(
      tx,
      sessao.empresaId,
      "iniciarCobranca",
      input.chaveIdempotencia,
      {
        itens: input.itens,
        clienteId: input.clienteId ?? null,
        descontoTipo: input.descontoGeralTipo ?? null,
        descontoValor: input.descontoGeralValor ?? 0,
        reservaOrigemId: input.reservaOrigemId ?? null,
      },
      async () => {
        const { turnoId } = await exigirTurnoHojeTx(tx, sessao.terminalId);

        const empRes = await tx.query<{
          ambiente: "treinamento" | "homologacao" | "producao";
          limite_desconto_vendedor_bps: number;
          limite_desconto_caixa_bps: number;
          prazo_troca_dias: number;
          politica_troca_mesmo_preco: boolean;
        }>(
          `SELECT ambiente, limite_desconto_vendedor_bps, limite_desconto_caixa_bps,
                  prazo_troca_dias, politica_troca_mesmo_preco
           FROM empresas WHERE id = $1`,
          [sessao.empresaId]
        );
        const emp = empRes.rows[0]!;

        const cotacao = await calcularCotacaoServidorTx(tx, sessao.empresaId, {
          itens: input.itens,
          descontoGeralTipo: input.descontoGeralTipo,
          descontoGeralValor: input.descontoGeralValor,
          aplicarPromocoes: input.aplicarPromocoes,
        });

        // Verifica alçada de desconto manual (Caso 19)
        const limiteBps =
          sessao.papel === "gerente" || sessao.papel === "proprietario"
            ? 10000
            : sessao.papel === "caixa"
              ? emp.limite_desconto_caixa_bps
              : emp.limite_desconto_vendedor_bps;

        const descontoManualBps =
          cotacao.subtotalCentavos > 0
            ? Math.round((cotacao.descontoManualTotalCentavos * 10000) / cotacao.subtotalCentavos)
            : 0;

        const vendaId = gerarId("vnd");
        let aprovacaoDescontoId: string | null = null;

        if (descontoManualBps > limiteBps) {
          const apr = await validarAprovacaoGerencial(tx, {
            empresaId: sessao.empresaId,
            solicitanteId: sessao.usuarioId,
            aprovadorEmail: input.aprovadorEmail ?? "",
            aprovadorSenhaOuPin: input.aprovadorSenhaOuPin ?? "",
            tipo: "desconto_acima_alcada",
            entidadeTipo: "venda",
            entidadeId: vendaId,
            motivo: input.motivoDesconto ?? "Desconto acima do limite do perfil",
            valorAnterior: `${(limiteBps / 100).toFixed(2)}%`,
            valorPosterior: `${(descontoManualBps / 100).toFixed(2)}%`,
          });
          aprovacaoDescontoId = apr.aprovacaoId;
        }

        // Verifica preço manual alterado no balcão (divergência de etiqueta)
        const temPrecoManual = cotacao.itens.some((i) => i.precoAplicadoCentavos !== i.precoTabelaCentavos);
        if (temPrecoManual && !temPermissao(sessao.papel, "estoque:alterar_preco", sessao.permissoesExtras)) {
          await validarAprovacaoGerencial(tx, {
            empresaId: sessao.empresaId,
            solicitanteId: sessao.usuarioId,
            aprovadorEmail: input.aprovadorEmail ?? "",
            aprovadorSenhaOuPin: input.aprovadorSenhaOuPin ?? "",
            tipo: "preco_etiqueta_divergente",
            entidadeTipo: "venda",
            entidadeId: vendaId,
            motivo: cotacao.itens.find((i) => i.motivoPrecoManual)?.motivoPrecoManual || "Ajuste por etiqueta divergente",
          });
        }

        // Bloqueia estoques em ordem crescente de varianteId para evitar deadlock
        const itensOrdenados = [...cotacao.itens].sort((a, b) =>
          a.varianteId.localeCompare(b.varianteId)
        );

        for (const item of itensOrdenados) {
          // Verifica se esta linha consome uma reserva existente
          let qtdDeReserva = 0;
          if (item.reservaItemId) {
            const riRes = await tx.query<{
              id: string;
              quantidade: number;
              quantidade_convertida: number;
              quantidade_liberada: number;
              status_reserva: string;
            }>(
              `SELECT ri.id, ri.quantidade, ri.quantidade_convertida, ri.quantidade_liberada,
                      r.status AS status_reserva
               FROM reserva_itens ri
               JOIN reservas r ON r.empresa_id = ri.empresa_id AND r.id = ri.reserva_id
               WHERE ri.id = $1 AND ri.variante_id = $2
               FOR UPDATE`,
              [item.reservaItemId, item.varianteId]
            );
            const ri = riRes.rows[0];
            if (!ri || ri.status_reserva !== "ativa") {
              throw new ErroDominio(
                "RESERVA_INDISPONIVEL",
                "A reserva vinculada não está mais ativa.",
                409
              );
            }
            const saldoRes = ri.quantidade - ri.quantidade_convertida - ri.quantidade_liberada;
            qtdDeReserva = Math.min(saldoRes, item.quantidade);
          }

          const qtdLivreNecessaria = item.quantidade - qtdDeReserva;

          // Lock e atualização atômica na tabela saldos_estoque
          const saldoRes = await tx.query<{
            fisica_apta: number;
            reservada: number;
            bloqueada: number;
          }>(
            `SELECT fisica_apta, reservada, bloqueada
             FROM saldos_estoque
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3
             FOR UPDATE`,
            [sessao.lojaId, sessao.localPadraoId, item.varianteId]
          );

          const saldo = saldoRes.rows[0];
          const disponivelLivre = saldo
            ? saldo.fisica_apta - saldo.reservada - saldo.bloqueada
            : 0;

          if (!saldo || disponivelLivre < qtdLivreNecessaria || saldo.reservada < qtdDeReserva) {
            throw new ErroDominio(
              "ESTOQUE_INSUFICIENTE",
              `Sem saldo livre suficiente para ${item.nome} (${item.cor} · ${item.tamanho}). Disponível agora: ${disponivelLivre}.`,
              409,
              "Outra venda pode ter bloqueado a última peça. Verifique outra cor ou unidade."
            );
          }

          // Converte qtdDeReserva (reservada -> bloqueada) + bloqueia qtdLivreNecessaria (livre -> bloqueada)
          await tx.query(
            `UPDATE saldos_estoque
             SET reservada = reservada - $4,
                 bloqueada = bloqueada + $5,
                 atualizado_em = NOW()
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
            [sessao.lojaId, sessao.localPadraoId, item.varianteId, qtdDeReserva, item.quantidade]
          );

          await tx.query(
            `INSERT INTO bloqueios_estoque
               (id, empresa_id, loja_id, local_id, variante_id, quantidade, origem_tipo, origem_id, origem_reserva_item_id, status, operador_id, expira_em)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'ativo',$10, NOW() + INTERVAL '15 minutes')`,
            [
              gerarId("blq"),
              sessao.empresaId,
              sessao.lojaId,
              sessao.localPadraoId,
              item.varianteId,
              item.quantidade,
              qtdDeReserva > 0 ? "reserva_conversao" : "cobranca",
              vendaId,
              qtdDeReserva > 0 ? item.reservaItemId : null,
              sessao.usuarioId,
            ]
          );
        }

        // Próximo número sequencial da venda na loja
        const seqRes = await tx.query<{ prox: number }>(
          `SELECT COALESCE(MAX(numero_sequencial), 0) + 1 AS prox
           FROM vendas WHERE loja_id = $1`,
          [sessao.lojaId]
        );
        const numeroSequencial = Number(seqRes.rows[0]?.prox ?? 1);

        await tx.query(
          `INSERT INTO vendas (
             id, empresa_id, loja_id, local_id, terminal_id, turno_id, numero_sequencial,
             canal, ambiente, cliente_id, vendedor_id, vendedor_secundario_id, operador_caixa_id,
             reserva_origem_id, status_venda, status_pagamento, status_fiscal,
             subtotal_centavos, desconto_total_centavos, total_centavos, troco_centavos,
             motivo_desconto, aprovacao_desconto_id, politica_troca_snapshot_json, observacoes
           ) VALUES (
             $1,$2,$3,$4,$5,$6,$7,'balcao',$8,$9,$10,$11,$12,$13,
             'em_cobranca','pendente','pendente',$14,$15,$16,0,$17,$18,$19::jsonb,$20
           )`,
          [
            vendaId,
            sessao.empresaId,
            sessao.lojaId,
            sessao.localPadraoId,
            sessao.terminalId,
            turnoId,
            numeroSequencial,
            emp.ambiente,
            input.clienteId || null,
            input.vendedorId || sessao.usuarioId,
            input.vendedorSecundarioId || null,
            sessao.usuarioId,
            input.reservaOrigemId || null,
            cotacao.subtotalCentavos,
            cotacao.descontoTotalCentavos,
            cotacao.totalCentavos,
            input.motivoDesconto?.trim() || null,
            aprovacaoDescontoId,
            JSON.stringify({
              prazoTrocaDias: emp.prazo_troca_dias,
              preservaPrecoMesmaReferencia: emp.politica_troca_mesmo_preco,
              dataCompra: dataLocalHoje(),
            }),
            input.observacoes?.trim() || null,
          ]
        );

        for (const item of cotacao.itens) {
          await tx.query(
            `INSERT INTO venda_itens (
               id, empresa_id, venda_id, variante_id, ordem,
               referencia_snapshot, nome_snapshot, cor_snapshot, tamanho_snapshot,
               codigo_interno_snapshot, foto_snapshot, quantidade,
               preco_tabela_centavos, preco_aplicado_centavos,
               desconto_item_centavos, desconto_rateado_centavos,
               total_liquido_centavos, valor_unitario_liquido_centavos,
               rateio_unidades_json, custo_unitario_snapshot,
               motivo_preco_manual, regra_promocao_nome
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb,$20,$21,$22)`,
            [
              gerarId("vit"),
              sessao.empresaId,
              vendaId,
              item.varianteId,
              item.ordem,
              item.referencia,
              item.nome,
              item.cor,
              item.tamanho,
              item.codigoInterno,
              item.fotoUrl,
              item.quantidade,
              item.precoTabelaCentavos,
              item.precoAplicadoCentavos,
              item.descontoItemCentavos + item.descontoPromocaoCentavos,
              item.descontoRateadoCentavos,
              item.totalLiquidoCentavos,
              item.valorUnitarioLiquidoCentavos,
              JSON.stringify(item.rateioUnidadesCentavos),
              item.custoUnitarioCentavos,
              item.motivoPrecoManual || null,
              item.regraPromocaoNome || null,
            ]
          );
        }

        return {
          vendaId,
          numeroSequencial,
          statusVenda: "em_cobranca" as const,
          cotacao,
        };
      }
    );

    return resultado;
  });
}

/**
 * Registra uma tentativa de pagamento em uma venda `em_cobranca`.
 * - Dinheiro: calcula troco apenas sobre espécie; jamais gera troco em Pix/cartão/crédito.
 * - Pix integrado / Cartão integrado: executa fora da transação do banco e trata timeout incerto (Caso 14).
 * - Crédito em loja: valida saldo e trava contra uso duplicado (Caso 19).
 * - Crediário: valida cliente identificado e limite disponível.
 */
export async function registrarPagamentoVenda(
  db: VesteDatabase,
  sessao: ContextoSessao,
  vendaId: string,
  pgto: PagamentoVendaInput
) {
  exigirPermissao(sessao.papel, "venda:cobrar", sessao.permissoesExtras);
  if (!Number.isInteger(pgto.valorCentavos) || pgto.valorCentavos <= 0) {
    throw new ErroDominio("VALOR_PAGAMENTO_INVALIDO", "Informe um valor maior que R$ 0,00.", 400);
  }

  const chaveIdemp = pgto.chaveIdempotencia || gerarId("pgk");
  const parcelas = pgto.parcelas ?? 1;

  // Passo 1: valida saldo restante e prepara registro (transação curta)
  const preparo = await db.withTenantTx(sessao.empresaId, async (tx) => {
    // Se já existe tentativa com essa chave de idempotência, retorna sem cobrar de novo
    const jaExiste = await tx.query<{
      id: string;
      status: string;
      valor_centavos: string;
      troco_centavos: string;
      mensagem_status: string | null;
      provedor_referencia: string | null;
      chave_idempotencia: string;
    }>(
      `SELECT id, status, valor_centavos, troco_centavos, mensagem_status, provedor_referencia, chave_idempotencia
       FROM tentativas_pagamento WHERE chave_idempotencia = $1`,
      [chaveIdemp]
    );
    if (jaExiste.rows[0]) {
      return { jaExistente: jaExiste.rows[0], precisaProvedor: false as const };
    }

    const vRes = await tx.query<{
      id: string;
      status_venda: string;
      total_centavos: string;
      cliente_id: string | null;
    }>(
      `SELECT id, status_venda, total_centavos, cliente_id
       FROM vendas WHERE id = $1 FOR UPDATE`,
      [vendaId]
    );
    const venda = vRes.rows[0];
    if (!venda) {
      throw new ErroDominio("VENDA_NAO_ENCONTRADA", "Venda não encontrada.", 404);
    }
    if (venda.status_venda !== "em_cobranca") {
      throw new ErroDominio(
        "VENDA_NAO_EM_COBRANCA",
        `Esta venda está "${venda.status_venda}" e não aceita novos pagamentos.`,
        409
      );
    }

    const pagosRes = await tx.query<{ total: string }>(
      `SELECT COALESCE(SUM(valor_centavos), 0)::text AS total
       FROM tentativas_pagamento
       WHERE venda_id = $1 AND status IN ('aprovada', 'incerto')`,
      [vendaId]
    );
    const totalVenda = Number(venda.total_centavos);
    const jaPago = Number(pagosRes.rows[0]?.total ?? 0);
    const restante = totalVenda - jaPago;

    if (restante <= 0) {
      throw new ErroDominio(
        "VENDA_JA_QUITADA",
        "O valor total da venda já foi coberto pelos pagamentos registrados.",
        409,
        "Clique em 'Concluir venda'."
      );
    }

    let valorAplicado = pgto.valorCentavos;
    let valorRecebido = pgto.valorRecebidoCentavos ?? pgto.valorCentavos;
    let troco = 0;

    if (pgto.meio === "dinheiro") {
      // Se o caixa informou que recebeu R$ 150,00 para pagar um restante de R$ 142,82:
      if (valorRecebido < valorAplicado) {
        throw new ErroDominio(
          "VALOR_RECEBIDO_MENOR",
          "O valor recebido em dinheiro não pode ser menor que o valor aplicado.",
          400
        );
      }
      if (valorAplicado > restante) {
        // Valor passado como "valor pago em dinheiro" acima do restante vira troco
        valorRecebido = Math.max(valorRecebido, valorAplicado);
        valorAplicado = restante;
      }
      troco = Math.max(0, valorRecebido - valorAplicado);
    } else {
      // Regra estrita: nunca gerar troco em Pix, cartão, crédito ou crediário
      if (valorAplicado > restante || valorRecebido > valorAplicado) {
        throw new ErroDominio(
          "TROCO_PROIBIDO_MEIO_ELETRONICO",
          `Não é permitido gerar troco em ${pgto.meio}. O saldo restante da venda é ${formatarMoeda(restante)}.`,
          400
        );
      }
      valorRecebido = valorAplicado;
    }

    if (pgto.meio === "pix_manual" && pgto.conferidoManualmente === false) {
      throw new ErroDominio(
        "PIX_NAO_CONFERIDO",
        "Confirme que o Pix caiu na conta antes de registrar como 'Conferido manualmente'.",
        400
      );
    }

    if (pgto.meio === "crediario") {
      if (!venda.cliente_id) {
        throw new ErroDominio(
          "CREDIARIO_EXIGE_CLIENTE",
          "Para vender no crediário da loja é obrigatório identificar a cliente.",
          400,
          "Selecione ou cadastre a cliente antes de cobrar no crediário."
        );
      }
      const cliRes = await tx.query<{ limite_crediario_centavos: string }>(
        `SELECT limite_crediario_centavos FROM clientes WHERE id = $1`,
        [venda.cliente_id]
      );
      const limite = Number(cliRes.rows[0]?.limite_crediario_centavos ?? 0);
      const abertoRes = await tx.query<{ total: string }>(
        `SELECT COALESCE(SUM(valor_original_centavos - valor_pago_centavos), 0)::text AS total
         FROM parcelas_crediario WHERE cliente_id = $1 AND status IN ('aberta', 'parcial')`,
        [venda.cliente_id]
      );
      const emAberto = Number(abertoRes.rows[0]?.total ?? 0);
      if (emAberto + valorAplicado > limite) {
        throw new ErroDominio(
          "LIMITE_CREDIARIO_EXCEDIDO",
          `Limite disponível no crediário insuficiente (disponível: ${formatarMoeda(
            Math.max(0, limite - emAberto)
          )}).`,
          409,
          "Receba uma entrada maior ou peça ao gerente para revisar o limite da cliente."
        );
      }
    }

    // Crédito em loja (Caso 19: bloqueia crédito já utilizado)
    if (pgto.meio === "credito_loja") {
      if (!pgto.creditoCodigo?.trim()) {
        throw new ErroDominio(
          "CODIGO_CREDITO_OBRIGATORIO",
          "Informe o código do crédito/vale da cliente.",
          400
        );
      }
      const credRes = await tx.query<{
        id: string;
        saldo_centavos: string;
        status: string;
        validade: string | null;
      }>(
        `SELECT id, saldo_centavos, status, to_char(validade, 'YYYY-MM-DD') AS validade
         FROM creditos_cliente
         WHERE UPPER(codigo) = UPPER($1)
         FOR UPDATE`,
        [pgto.creditoCodigo.trim()]
      );
      const cred = credRes.rows[0];
      if (!cred) {
        throw new ErroDominio("CREDITO_NAO_ENCONTRADO", "Crédito/vale não encontrado.", 404);
      }
      const saldoCred = Number(cred.saldo_centavos);
      if (cred.status !== "ativo" || saldoCred <= 0) {
        throw new ErroDominio(
          "CREDITO_JA_UTILIZADO",
          `O crédito ${pgto.creditoCodigo} já foi utilizado ou está inativo (saldo R$ 0,00).`,
          409,
          "Consulte o histórico de créditos da cliente ou selecione outro meio de pagamento."
        );
      }
      if (cred.validade && cred.validade < dataLocalHoje()) {
        throw new ErroDominio(
          "CREDITO_EXPIRADO",
          `O crédito ${pgto.creditoCodigo} venceu em ${formatarDataBR(cred.validade)}.`,
          409
        );
      }
      if (valorAplicado > saldoCred) {
        throw new ErroDominio(
          "SALDO_CREDITO_INSUFICIENTE",
          `Saldo disponível neste crédito é ${formatarMoeda(saldoCred)}.`,
          400
        );
      }
      const novoSaldo = saldoCred - valorAplicado;
      await tx.query(
        `UPDATE creditos_cliente
         SET saldo_centavos = $2::bigint,
             status = CASE WHEN $2::bigint = 0 THEN 'utilizado' ELSE 'ativo' END
         WHERE id = $1`,
        [cred.id, novoSaldo]
      );
    }

    const taxa = estimarTaxaELiquidacao(pgto.meio, valorAplicado, parcelas);
    const tentativaId = gerarId("pgt");
    const precisaProvedor =
      pgto.meio === "pix_integrado" || pgto.meio === "cartao_integrado";

    const modoConfirmacao =
      pgto.meio === "dinheiro"
        ? "dinheiro"
        : pgto.meio === "pix_manual"
          ? "manual_conferido"
          : pgto.meio === "debito_externo" || pgto.meio === "credito_externo"
            ? "externo_maquininha"
            : pgto.meio === "credito_loja" || pgto.meio === "crediario"
              ? "credito_interno"
              : "integrado";

    await tx.query(
      `INSERT INTO tentativas_pagamento (
         id, empresa_id, venda_id, meio, valor_centavos, valor_recebido_centavos,
         troco_centavos, parcelas, bandeira, adquirente, codigo_autorizacao, nsu,
         taxa_prevista_centavos, valor_liquido_esperado_centavos,
         vencimento_previsto, modo_confirmacao, status, status_liquidacao,
         mensagem_status, chave_idempotencia
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,
         (CURRENT_DATE + ($15 || ' days')::interval)::date,
         $16,$17,$18,$19,$20
       )`,
      [
        tentativaId,
        sessao.empresaId,
        vendaId,
        pgto.meio,
        valorAplicado,
        valorRecebido,
        troco,
        parcelas,
        pgto.bandeira?.trim() || null,
        pgto.adquirente?.trim() || null,
        pgto.codigoAutorizacao?.trim() || null,
        pgto.nsu?.trim() || null,
        taxa.taxaCentavos,
        taxa.liquidoCentavos,
        String(taxa.diasLiquidacao),
        modoConfirmacao,
        precisaProvedor ? "iniciada" : "aprovada",
        pgto.meio === "dinheiro" || pgto.meio === "pix_manual" || pgto.meio === "credito_loja"
          ? "liquidado"
          : "pendente",
        pgto.meio === "pix_manual"
          ? "Conferido manualmente no caixa (não equivale à confirmação automática do banco)"
          : precisaProvedor
            ? "Aguardando retorno do provedor"
            : "Registrado",
        chaveIdemp,
      ]
    );

    if (!precisaProvedor) {
      await atualizarStatusPagamentoVendaTx(tx, vendaId);
    }

    return {
      jaExistente: null,
      precisaProvedor,
      tentativaId,
      valorAplicado,
      troco,
    };
  });

  if (preparo.jaExistente) {
    return {
      tentativaId: preparo.jaExistente.id,
      status: preparo.jaExistente.status,
      valorCentavos: Number(preparo.jaExistente.valor_centavos),
      trocoCentavos: Number(preparo.jaExistente.troco_centavos),
      mensagem: preparo.jaExistente.mensagem_status ?? "Pagamento já registrado.",
      chaveIdempotencia: preparo.jaExistente.chave_idempotencia,
      repetido: true,
    };
  }

  if (!preparo.precisaProvedor) {
    return {
      tentativaId: preparo.tentativaId,
      status: "aprovada",
      valorCentavos: preparo.valorAplicado,
      trocoCentavos: preparo.troco,
      mensagem: "Pagamento registrado com sucesso.",
      chaveIdempotencia: chaveIdemp,
      repetido: false,
    };
  }

  // Passo 2 (FORA da transação do banco!): chama adaptador de pagamento
  const provedor = obterProvedorPagamento();
  const retorno = await provedor.processar({
    empresaId: sessao.empresaId,
    tentativaId: preparo.tentativaId,
    meio: pgto.meio,
    valorCentavos: preparo.valorAplicado,
    parcelas,
    chaveIdempotencia: chaveIdemp,
    simularFalha: pgto.simularFalha,
  });

  // Passo 3: persiste resultado retornado
  await db.withTenantTx(sessao.empresaId, async (tx) => {
    await tx.query(
      `UPDATE tentativas_pagamento
       SET status = $2,
           provedor_referencia = $3,
           codigo_autorizacao = COALESCE($4, codigo_autorizacao),
           nsu = COALESCE($5, nsu),
           qr_code_payload = COALESCE($6, qr_code_payload),
           mensagem_status = $7,
           dono_pendencia_id = CASE WHEN $2 = 'incerto' THEN $8 ELSE NULL END,
           proxima_acao = CASE WHEN $2 = 'incerto' THEN 'Consultar resultado no provedor antes de cobrar novamente' ELSE NULL END,
           status_liquidacao = CASE WHEN $2 = 'aprovada' AND meio = 'pix_integrado' THEN 'liquidado' ELSE status_liquidacao END,
           atualizado_em = NOW()
       WHERE id = $1`,
      [
        preparo.tentativaId,
        retorno.status,
        retorno.referenciaExterna,
        retorno.codigoAutorizacao ?? null,
        retorno.nsu ?? null,
        retorno.qrCodePayload ?? null,
        retorno.mensagem,
        sessao.usuarioId,
      ]
    );
    await atualizarStatusPagamentoVendaTx(tx, vendaId);
  });

  return {
    tentativaId: preparo.tentativaId,
    status: retorno.status,
    valorCentavos: preparo.valorAplicado,
    trocoCentavos: preparo.troco,
    mensagem: retorno.mensagem,
    qrCodePayload: retorno.qrCodePayload,
    chaveIdempotencia: chaveIdemp,
    repetido: false,
  };
}

/**
 * Consulta no provedor o estado real de uma tentativa incerta (Caso 14: queda de conexão pós-aprovação).
 * Recupera a aprovação original sem jamais gerar segunda cobrança.
 */
export async function consultarRecuperarPagamento(
  db: VesteDatabase,
  sessao: ContextoSessao,
  tentativaId: string
) {
  exigirPermissao(sessao.papel, "venda:cobrar", sessao.permissoesExtras);

  const tentativa = await db.withTenantTx(sessao.empresaId, async (tx) => {
    const res = await tx.query<{
      id: string;
      venda_id: string;
      status: string;
      chave_idempotencia: string;
      meio: string;
    }>(
      `SELECT id, venda_id, status, chave_idempotencia, meio
       FROM tentativas_pagamento WHERE id = $1`,
      [tentativaId]
    );
    return res.rows[0] ?? null;
  });

  if (!tentativa) {
    throw new ErroDominio("TENTATIVA_NAO_ENCONTRADA", "Tentativa de pagamento não encontrada.", 404);
  }

  const provedor = obterProvedorPagamento();
  const real = await provedor.consultar(tentativa.chave_idempotencia);
  if (!real) {
    return {
      tentativaId: tentativa.id,
      status: tentativa.status,
      recuperado: false,
      mensagem: "Ainda não há confirmação no provedor. Aguarde antes de cobrar novamente.",
    };
  }

  await db.withTenantTx(sessao.empresaId, async (tx) => {
    await tx.query(
      `UPDATE tentativas_pagamento
       SET status = $2,
           provedor_referencia = $3,
           codigo_autorizacao = COALESCE($4, codigo_autorizacao),
           nsu = COALESCE($5, nsu),
           mensagem_status = $6,
           dono_pendencia_id = NULL,
           proxima_acao = NULL,
           status_liquidacao = CASE WHEN $2 = 'aprovada' AND meio = 'pix_integrado' THEN 'liquidado' ELSE status_liquidacao END,
           atualizado_em = NOW()
       WHERE id = $1`,
      [
        tentativa.id,
        real.status,
        real.referenciaExterna,
        real.codigoAutorizacao ?? null,
        real.nsu ?? null,
        `Recuperado após consulta: ${real.mensagem}`,
      ]
    );
    if (tentativa.venda_id) {
      await atualizarStatusPagamentoVendaTx(tx, tentativa.venda_id);
    }
  });

  return {
    tentativaId: tentativa.id,
    status: real.status,
    recuperado: true,
    codigoAutorizacao: real.codigoAutorizacao,
    mensagem: `Resultado recuperado sem nova cobrança: ${real.mensagem}`,
  };
}

/** Processa webhook de pagamento com deduplicação idempotente em inbox_eventos (Caso 13). */
export async function processarWebhookPagamento(
  db: VesteDatabase,
  empresaId: string,
  evento: {
    provedor: string;
    eventoExternoId: string;
    chaveIdempotenciaTentativa: string;
    novoStatus: "aprovada" | "recusada" | "estornada";
    codigoAutorizacao?: string;
    payload: Record<string, unknown>;
  }
) {
  return db.withTenantTx(empresaId, async (tx) => {
    const ins = await tx.query<{ evento_externo_id: string }>(
      `INSERT INTO inbox_eventos (empresa_id, provedor, evento_externo_id, tipo, payload_json)
       VALUES ($1, $2, $3, 'webhook_pagamento', $4::jsonb)
       ON CONFLICT (empresa_id, provedor, evento_externo_id) DO NOTHING
       RETURNING evento_externo_id`,
      [empresaId, evento.provedor, evento.eventoExternoId, JSON.stringify(evento.payload)]
    );

    if (ins.rows.length === 0) {
      return { processado: false, duplicado: true };
    }

    const upd = await tx.query<{ id: string; venda_id: string | null }>(
      `UPDATE tentativas_pagamento
       SET status = $2,
           codigo_autorizacao = COALESCE($3, codigo_autorizacao),
           mensagem_status = 'Confirmado via notificação autenticada do provedor',
           dono_pendencia_id = NULL,
           proxima_acao = NULL,
           atualizado_em = NOW()
       WHERE chave_idempotencia = $1
       RETURNING id, venda_id`,
      [evento.chaveIdempotenciaTentativa, evento.novoStatus, evento.codigoAutorizacao ?? null]
    );

    if (upd.rows[0]?.venda_id) {
      await atualizarStatusPagamentoVendaTx(tx, upd.rows[0].venda_id);
    }

    return { processado: true, duplicado: false, tentativaId: upd.rows[0]?.id ?? null };
  });
}

async function atualizarStatusPagamentoVendaTx(tx: SqlExecutor, vendaId: string): Promise<void> {
  const vRes = await tx.query<{ total_centavos: string }>(
    `SELECT total_centavos FROM vendas WHERE id = $1`,
    [vendaId]
  );
  const totalVenda = Number(vRes.rows[0]?.total_centavos ?? 0);

  const pRes = await tx.query<{ status: string; soma: string }>(
    `SELECT status, COALESCE(SUM(valor_centavos), 0)::text AS soma
     FROM tentativas_pagamento WHERE venda_id = $1 GROUP BY status`,
    [vendaId]
  );
  const aprovados = Number(pRes.rows.find((r) => r.status === "aprovada")?.soma ?? 0);
  const temIncerto = pRes.rows.some((r) => r.status === "incerto");

  const statusPagamento = temIncerto
    ? "incerto"
    : aprovados >= totalVenda
      ? "pago"
      : aprovados > 0
        ? "parcial"
        : "pendente";

  await tx.query(`UPDATE vendas SET status_pagamento = $2 WHERE id = $1`, [
    vendaId,
    statusPagamento,
  ]);
}

/**
 * Conclui a venda de forma idempotente (Caso 13):
 * - Consome bloqueios de estoque e grava saída definitiva em movimentos_estoque.
 * - Registra líquido em dinheiro na gaveta do turno (Caso 06).
 * - Gera parcelas do crediário (Caso 11) e comissão do vendedor.
 * - Aciona emissão fiscal (em erro fiscal ou impressora desligada, PRESERVA pagamento e venda — Caso 15).
 */
export async function concluirVenda(
  db: VesteDatabase,
  sessao: ContextoSessao,
  vendaId: string,
  opcoes: {
    chaveIdempotencia?: string;
    destinatarioTipo?: "consumidor_final" | "cnpj" | "produtor_rural";
    simularRejeicaoFiscal?: { codigo: string; mensagem: string; varianteId?: string };
    simularImpressoraDesligada?: boolean;
  } = {}
) {
  exigirPermissao(sessao.papel, "venda:cobrar", sessao.permissoesExtras);

  // Fase 1: transação local de conclusão (consumo de estoque, caixa, crediário, comissões)
  const concluida = await db.withTenantTx(sessao.empresaId, async (tx) => {
    const { resultado, repetido } = await executarIdempotente(
      tx,
      sessao.empresaId,
      "concluirVenda",
      opcoes.chaveIdempotencia || `concluir_${vendaId}`,
      { vendaId },
      async () => {
        const vRes = await tx.query<{
          id: string;
          loja_id: string;
          local_id: string;
          turno_id: string;
          numero_sequencial: number;
          ambiente: "treinamento" | "homologacao" | "producao";
          cliente_id: string | null;
          vendedor_id: string;
          vendedor_secundario_id: string | null;
          status_venda: string;
          subtotal_centavos: string;
          desconto_total_centavos: string;
          total_centavos: string;
          reserva_origem_id: string | null;
        }>(
          `SELECT id, loja_id, local_id, turno_id, numero_sequencial, ambiente,
                  cliente_id, vendedor_id, vendedor_secundario_id, status_venda,
                  subtotal_centavos, desconto_total_centavos, total_centavos, reserva_origem_id
           FROM vendas WHERE id = $1 FOR UPDATE`,
          [vendaId]
        );
        const venda = vRes.rows[0];
        if (!venda) {
          throw new ErroDominio("VENDA_NAO_ENCONTRADA", "Venda não encontrada.", 404);
        }
        if (venda.status_venda === "concluida") {
          return { jaEstavaConcluida: true as const, venda };
        }
        if (venda.status_venda !== "em_cobranca") {
          throw new ErroDominio("VENDA_INVALIDA", "Esta venda não está pronta para conclusão.", 409);
        }

        const pgRes = await tx.query<{
          id: string;
          meio: MeioPagamento;
          valor_centavos: string;
          troco_centavos: string;
          parcelas: number;
          status: string;
        }>(
          `SELECT id, meio, valor_centavos, troco_centavos, parcelas, status
           FROM tentativas_pagamento WHERE venda_id = $1`,
          [vendaId]
        );

        const temIncerto = pgRes.rows.some((p) => p.status === "incerto");
        if (temIncerto) {
          throw new ErroDominio(
            "PAGAMENTO_INCERTO",
            "Há um pagamento com status incerto. Estamos conferindo. Não cobre de novo.",
            409,
            "Clique em 'Consultar pagamento' antes de concluir a venda."
          );
        }

        const aprovados = pgRes.rows.filter((p) => p.status === "aprovada");
        const somaAprovada = aprovados.reduce((acc, p) => acc + Number(p.valor_centavos), 0);
        const totalVenda = Number(venda.total_centavos);
        const totalTroco = aprovados.reduce((acc, p) => acc + Number(p.troco_centavos), 0);

        if (somaAprovada < totalVenda) {
          throw new ErroDominio(
            "PAGAMENTO_INCOMPLETO",
            `Faltam ${formatarMoeda(totalVenda - somaAprovada)} para completar o pagamento.`,
            409
          );
        }

        // Consome bloqueios de estoque e registra saída física real no livro de movimentações
        const blqRes = await tx.query<{
          id: string;
          variante_id: string;
          quantidade: number;
          origem_tipo: string;
          origem_reserva_item_id: string | null;
        }>(
          `SELECT id, variante_id, quantidade, origem_tipo, origem_reserva_item_id
           FROM bloqueios_estoque
           WHERE origem_id = $1 AND status = 'ativo'
           ORDER BY variante_id ASC
           FOR UPDATE`,
          [vendaId]
        );

        const itensVenda = await tx.query<{
          id: string;
          variante_id: string;
          nome_snapshot: string;
          cor_snapshot: string;
          tamanho_snapshot: string;
          codigo_interno_snapshot: string;
          quantidade: number;
          total_liquido_centavos: string;
          custo_unitario_snapshot: string;
        }>(
          `SELECT id, variante_id, nome_snapshot, cor_snapshot, tamanho_snapshot,
                  codigo_interno_snapshot, quantidade, total_liquido_centavos, custo_unitario_snapshot
           FROM venda_itens WHERE venda_id = $1 ORDER BY ordem ASC`,
          [vendaId]
        );

        for (const blq of blqRes.rows) {
          const sRes = await tx.query<{ fisica_apta: number; bloqueada: number }>(
            `SELECT fisica_apta, bloqueada FROM saldos_estoque
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3 FOR UPDATE`,
            [venda.loja_id, venda.local_id, blq.variante_id]
          );
          const saldoAtual = sRes.rows[0]!;
          const novoFisico = saldoAtual.fisica_apta - blq.quantidade;

          await tx.query(
            `UPDATE saldos_estoque
             SET fisica_apta = fisica_apta - $4,
                 bloqueada = bloqueada - $4,
                 atualizado_em = NOW()
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
            [venda.loja_id, venda.local_id, blq.variante_id, blq.quantidade]
          );

          await tx.query(
            `UPDATE bloqueios_estoque SET status = 'consumido', atualizado_em = NOW() WHERE id = $1`,
            [blq.id]
          );

          if (blq.origem_reserva_item_id) {
            await tx.query(
              `UPDATE reserva_itens
               SET quantidade_convertida = quantidade_convertida + $2
               WHERE id = $1`,
              [blq.origem_reserva_item_id, blq.quantidade]
            );
          }

          const itemInfo = itensVenda.rows.find((i) => i.variante_id === blq.variante_id);
          await tx.query(
            `INSERT INTO movimentos_estoque (
               id, empresa_id, loja_id, local_origem_id, variante_id, quantidade, natureza,
               saldo_anterior, saldo_final, custo_unitario_centavos, motivo,
               documento_tipo, documento_id, autor_id, chave_idempotencia
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'venda',$12,$13,$14)`,
            [
              gerarId("mov"),
              sessao.empresaId,
              venda.loja_id,
              venda.local_id,
              blq.variante_id,
              blq.quantidade,
              blq.origem_tipo === "reserva_conversao" ? "reserva_convertida" : "venda",
              saldoAtual.fisica_apta,
              novoFisico,
              Number(itemInfo?.custo_unitario_snapshot ?? 0),
              `Venda #${venda.numero_sequencial}`,
              vendaId,
              sessao.usuarioId,
              `venda_${vendaId}_blq_${blq.id}`,
            ]
          );
        }

        // Se originada de reserva, libera eventuais sobras não compradas e marca reserva como convertida
        if (venda.reserva_origem_id) {
          const sobras = await tx.query<{
            id: string;
            variante_id: string;
            quantidade: number;
            quantidade_convertida: number;
            quantidade_liberada: number;
          }>(
            `SELECT id, variante_id, quantidade, quantidade_convertida, quantidade_liberada
             FROM reserva_itens WHERE reserva_id = $1 FOR UPDATE`,
            [venda.reserva_origem_id]
          );
          for (const s of sobras.rows) {
            const sobra = s.quantidade - s.quantidade_convertida - s.quantidade_liberada;
            if (sobra > 0) {
              await tx.query(
                `UPDATE saldos_estoque SET reservada = reservada - $4, atualizado_em = NOW()
                 WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
                [venda.loja_id, venda.local_id, s.variante_id, sobra]
              );
              await tx.query(
                `UPDATE reserva_itens SET quantidade_liberada = quantidade_liberada + $2 WHERE id = $1`,
                [s.id, sobra]
              );
            }
          }
          await tx.query(
            `UPDATE reservas SET status = 'convertida', atualizado_em = NOW() WHERE id = $1`,
            [venda.reserva_origem_id]
          );
        }

        // Dinheiro líquido na gaveta (somente valor aplicado em espécie, já descontando o troco — Caso 06)
        const dinheiroLiquido = aprovados
          .filter((p) => p.meio === "dinheiro")
          .reduce((acc, p) => acc + Number(p.valor_centavos), 0);

        if (dinheiroLiquido > 0) {
          await tx.query(
            `INSERT INTO eventos_caixa
               (id, empresa_id, turno_id, tipo, valor_centavos, sinal, motivo, documento_tipo, documento_id, operador_id, chave_idempotencia)
             VALUES ($1,$2,$3,'venda_especie',$4,1,$5,'venda',$6,$7,$8)`,
            [
              gerarId("evc"),
              sessao.empresaId,
              venda.turno_id,
              dinheiroLiquido,
              `Venda #${venda.numero_sequencial} (líquido em espécie)`,
              vendaId,
              sessao.usuarioId,
              `caixa_venda_${vendaId}`,
            ]
          );
        }

        // Parcelas de crediário (Caso 11: divisão pelo maior resto com desempate estável)
        for (const p of aprovados.filter((x) => x.meio === "crediario")) {
          if (!venda.cliente_id) continue;
          const valoresParcelas = dividirEmParcelas(Number(p.valor_centavos), p.parcelas);
          for (let i = 0; i < valoresParcelas.length; i++) {
            const valParc = valoresParcelas[i]!;
            const dias = (i + 1) * 30;
            await tx.query(
              `INSERT INTO parcelas_crediario
                 (id, empresa_id, cliente_id, venda_id, numero_parcela, total_parcelas, valor_original_centavos, vencimento, status)
               VALUES ($1,$2,$3,$4,$5,$6,$7,(CURRENT_DATE + ($8 || ' days')::interval)::date,'aberta')`,
              [
                gerarId("prc"),
                sessao.empresaId,
                venda.cliente_id,
                vendaId,
                i + 1,
                valoresParcelas.length,
                valParc,
                String(dias),
              ]
            );
          }
        }

        // Comissão sobre venda líquida (com suporte a divisão entre 2 vendedores)
        const comRes = await tx.query<{ percentual_bps: number }>(
          `SELECT percentual_bps FROM regras_comissao
           WHERE ativa = TRUE AND (vendedor_id IS NULL OR vendedor_id = $1)
           ORDER BY CASE WHEN vendedor_id = $1 THEN 0 ELSE 1 END, prioridade ASC
           LIMIT 1`,
          [venda.vendedor_id]
        );
        const comBps = Number(comRes.rows[0]?.percentual_bps ?? 0);
        if (comBps > 0 && totalVenda > 0) {
          const totalComissao = aplicarPercentualBps(totalVenda, comBps);
          const hoje = dataLocalHoje();
          if (venda.vendedor_secundario_id) {
            const partes = dividirEmParcelas(totalComissao, 2);
            await tx.query(
              `INSERT INTO lancamentos_comissao (id, empresa_id, vendedor_id, venda_id, base_centavos, percentual_bps, valor_centavos, competencia)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date), ($9,$2,$10,$4,$5,$6,$11,$8::date)`,
              [
                gerarId("lcm"),
                sessao.empresaId,
                venda.vendedor_id,
                vendaId,
                totalVenda,
                Math.floor(comBps / 2),
                partes[0]!,
                hoje,
                gerarId("lcm"),
                venda.vendedor_secundario_id,
                partes[1]!,
              ]
            );
          } else {
            await tx.query(
              `INSERT INTO lancamentos_comissao (id, empresa_id, vendedor_id, venda_id, base_centavos, percentual_bps, valor_centavos, competencia)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date)`,
              [
                gerarId("lcm"),
                sessao.empresaId,
                venda.vendedor_id,
                vendaId,
                totalVenda,
                comBps,
                totalComissao,
                hoje,
              ]
            );
          }
        }

        await tx.query(
          `UPDATE vendas
           SET status_venda = 'concluida',
               status_pagamento = 'pago',
               troco_centavos = $2,
               concluida_em = NOW()
           WHERE id = $1`,
          [vendaId, totalTroco]
        );

        return { jaEstavaConcluida: false as const, venda };
      }
    );

    return { ...resultado, repetido };
  });

  // Fase 2 (FORA da transação de venda): Emissão fiscal + Impressão (Caso 15: nunca apaga venda/pagamento se falhar)
  const fiscalResult = await emitirOuReemitirFiscalVenda(db, sessao, vendaId, {
    destinatarioTipo: opcoes.destinatarioTipo,
    simularRejeicaoFiscal: opcoes.simularRejeicaoFiscal,
  });

  const comprovante = await gerarImpressaoVenda(db, sessao, vendaId, {
    simularImpressoraDesligada: opcoes.simularImpressoraDesligada,
  });

  return {
    vendaId,
    numeroSequencial: concluida.venda.numero_sequencial,
    repetido: concluida.repetido,
    statusVenda: "concluida" as const,
    fiscal: fiscalResult,
    impressao: comprovante,
  };
}

/**
 * Emite ou retransmite documento fiscal de uma venda já concluída,
 * preservando pagamento, série/numeração única e apontando a peça exata em caso de erro cadastral (Caso 15).
 */
export async function emitirOuReemitirFiscalVenda(
  db: VesteDatabase,
  sessao: ContextoSessao,
  vendaId: string,
  opcoes: {
    destinatarioTipo?: "consumidor_final" | "cnpj" | "produtor_rural";
    simularRejeicaoFiscal?: { codigo: string; mensagem: string; varianteId?: string };
    simularIndisponibilidade?: boolean;
  } = {}
) {
  const dados = await db.withTenantTx(sessao.empresaId, async (tx) => {
    const vRes = await tx.query<{
      id: string;
      loja_id: string;
      ambiente: "treinamento" | "homologacao" | "producao";
      total_centavos: string;
      status_fiscal: string;
    }>(
      `SELECT id, loja_id, ambiente, total_centavos, status_fiscal FROM vendas WHERE id = $1`,
      [vendaId]
    );
    const venda = vRes.rows[0];
    if (!venda) throw new ErroDominio("VENDA_NAO_ENCONTRADA", "Venda não encontrada.", 404);

    // Se já está autorizado, devolve o documento existente sem duplicar numeração
    const docAutorizado = await tx.query<{
      id: string;
      modelo_doc: string;
      serie: number;
      numero: number;
      chave_acesso: string | null;
      protocolo: string | null;
      status: string;
      mensagem_retorno: string | null;
    }>(
      `SELECT id, modelo_doc, serie, numero, chave_acesso, protocolo, status, mensagem_retorno
       FROM documentos_fiscais
       WHERE venda_id = $1 AND status = 'autorizado'
       LIMIT 1`,
      [vendaId]
    );
    if (docAutorizado.rows[0]) {
      return { jaAutorizado: docAutorizado.rows[0] };
    }

    const cfgRes = await tx.query<{
      uf: string;
      serie_nfce: number;
      proximo_numero_nfce: number;
      serie_nfe: number;
      proximo_numero_nfe: number;
      ambiente_fiscal: "treinamento" | "homologacao" | "producao";
    }>(
      `SELECT uf, serie_nfce, proximo_numero_nfce, serie_nfe, proximo_numero_nfe, ambiente_fiscal
       FROM config_fiscal WHERE empresa_id = $1 FOR UPDATE`,
      [sessao.empresaId]
    );
    const cfg = cfgRes.rows[0] ?? {
      uf: "SC",
      serie_nfce: 1,
      proximo_numero_nfce: 1,
      serie_nfe: 1,
      proximo_numero_nfe: 1,
      ambiente_fiscal: "treinamento" as const,
    };

    const itensRes = await tx.query<{
      variante_id: string;
      codigo_interno_snapshot: string;
      nome_snapshot: string;
      quantidade: number;
      total_liquido_centavos: string;
      ncm: string | null;
    }>(
      `SELECT vi.variante_id, vi.codigo_interno_snapshot, vi.nome_snapshot,
              vi.quantidade, vi.total_liquido_centavos, m.ncm
       FROM venda_itens vi
       JOIN variantes v ON v.empresa_id = vi.empresa_id AND v.id = vi.variante_id
       JOIN modelos m ON m.empresa_id = v.empresa_id AND m.id = v.modelo_id
       WHERE vi.venda_id = $1
       ORDER BY vi.ordem ASC`,
      [vendaId]
    );

    const destTipo = opcoes.destinatarioTipo ?? "consumidor_final";
    const ehNfe = destTipo !== "consumidor_final";
    const serie = ehNfe ? cfg.serie_nfe : cfg.serie_nfce;
    const numero = ehNfe ? cfg.proximo_numero_nfe : cfg.proximo_numero_nfce;

    await tx.query(
      ehNfe
        ? `UPDATE config_fiscal SET proximo_numero_nfe = proximo_numero_nfe + 1 WHERE empresa_id = $1`
        : `UPDATE config_fiscal SET proximo_numero_nfce = proximo_numero_nfce + 1 WHERE empresa_id = $1`,
      [sessao.empresaId]
    );

    return {
      jaAutorizado: null,
      venda,
      uf: cfg.uf,
      ambiente: cfg.ambiente_fiscal,
      serie,
      numero,
      destTipo,
      itens: itensRes.rows.map((i) => ({
        varianteId: i.variante_id,
        codigo: i.codigo_interno_snapshot,
        descricao: i.nome_snapshot,
        ncm: i.ncm,
        quantidade: i.quantidade,
        valorTotalCentavos: Number(i.total_liquido_centavos),
      })),
    };
  });

  if (dados.jaAutorizado) {
    return {
      documentoId: dados.jaAutorizado.id,
      modeloDoc: dados.jaAutorizado.modelo_doc,
      status: dados.jaAutorizado.status,
      numero: dados.jaAutorizado.numero,
      chaveAcesso: dados.jaAutorizado.chave_acesso,
      protocolo: dados.jaAutorizado.protocolo,
      mensagem: dados.jaAutorizado.mensagem_retorno ?? "Documento já autorizado.",
    };
  }

  const retorno = await emitirDocumentoFiscal({
    empresaId: sessao.empresaId,
    ambiente: dados.ambiente,
    ufOrigem: dados.uf,
    destinatarioTipo: dados.destTipo,
    operacao: "venda_presencial",
    serie: dados.serie,
    numero: dados.numero,
    totalCentavos: Number(dados.venda.total_centavos),
    itens: dados.itens,
    simularRejeicao: opcoes.simularRejeicaoFiscal,
    simularIndisponibilidade: opcoes.simularIndisponibilidade,
  });

  const documentoId = gerarId("fis");
  await db.withTenantTx(sessao.empresaId, async (tx) => {
    await tx.query(
      `INSERT INTO documentos_fiscais (
         id, empresa_id, loja_id, venda_id, modelo_doc, ambiente, serie, numero,
         chave_acesso, status, codigo_retorno, mensagem_retorno, variante_erro_id,
         protocolo, xml_conteudo
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [
        documentoId,
        sessao.empresaId,
        dados.venda.loja_id,
        vendaId,
        retorno.modeloDoc,
        dados.ambiente,
        dados.serie,
        dados.numero,
        retorno.chaveAcesso ?? null,
        retorno.status,
        retorno.codigoRetorno,
        retorno.mensagemRetorno,
        retorno.varianteErroId ?? null,
        retorno.protocolo ?? null,
        retorno.xmlConteudo ?? null,
      ]
    );

    await tx.query(`UPDATE vendas SET status_fiscal = $2 WHERE id = $1`, [
      vendaId,
      retorno.status,
    ]);
  });

  return {
    documentoId,
    modeloDoc: retorno.modeloDoc,
    status: retorno.status,
    numero: dados.numero,
    chaveAcesso: retorno.chaveAcesso ?? null,
    protocolo: retorno.protocolo ?? null,
    varianteErroId: retorno.varianteErroId ?? null,
    mensagem: retorno.mensagemRetorno,
  };
}

export async function gerarImpressaoVenda(
  db: VesteDatabase,
  sessao: ContextoSessao,
  vendaId: string,
  opcoes: { modoPresente?: boolean; simularImpressoraDesligada?: boolean } = {}
) {
  const dados = await db.withTenantTx(sessao.empresaId, async (tx) => {
    const vRes = await tx.query<{
      numero_sequencial: number;
      criado_em: string;
      ambiente: "treinamento" | "homologacao" | "producao";
      subtotal_centavos: string;
      desconto_total_centavos: string;
      total_centavos: string;
      troco_centavos: string;
      status_fiscal: string;
      vendedor_nome: string;
      cliente_nome: string | null;
      loja_nome: string;
      empresa_nome: string;
    }>(
      `SELECT v.numero_sequencial, v.criado_em, v.ambiente,
              v.subtotal_centavos, v.desconto_total_centavos, v.total_centavos,
              v.troco_centavos, v.status_fiscal,
              u.nome AS vendedor_nome, c.nome AS cliente_nome,
              l.nome AS loja_nome, e.nome_fantasia AS empresa_nome
       FROM vendas v
       JOIN usuarios u ON u.id = v.vendedor_id
       JOIN lojas l ON l.empresa_id = v.empresa_id AND l.id = v.loja_id
       JOIN empresas e ON e.id = v.empresa_id
       LEFT JOIN clientes c ON c.empresa_id = v.empresa_id AND c.id = v.cliente_id
       WHERE v.id = $1`,
      [vendaId]
    );
    const venda = vRes.rows[0];
    if (!venda) throw new ErroDominio("VENDA_NAO_ENCONTRADA", "Venda não encontrada.", 404);

    const itens = await tx.query<{
      nome_snapshot: string;
      cor_snapshot: string;
      tamanho_snapshot: string;
      quantidade: number;
      total_liquido_centavos: string;
    }>(
      `SELECT nome_snapshot, cor_snapshot, tamanho_snapshot, quantidade, total_liquido_centavos
       FROM venda_itens WHERE venda_id = $1 ORDER BY ordem ASC`,
      [vendaId]
    );

    const pgtos = await tx.query<{ meio: string; valor_centavos: string; parcelas: number }>(
      `SELECT meio, valor_centavos, parcelas
       FROM tentativas_pagamento WHERE venda_id = $1 AND status = 'aprovada'`,
      [vendaId]
    );

    const doc = await tx.query<{ chave_acesso: string | null }>(
      `SELECT chave_acesso FROM documentos_fiscais WHERE venda_id = $1 ORDER BY criado_em DESC LIMIT 1`,
      [vendaId]
    );

    return { venda, itens: itens.rows, pgtos: pgtos.rows, chaveFiscal: doc.rows[0]?.chave_acesso ?? null };
  });

  return imprimirComprovanteTermico(
    {
      empresaNome: dados.venda.empresa_nome,
      lojaNome: dados.venda.loja_nome,
      ambiente: dados.venda.ambiente,
      numeroVenda: dados.venda.numero_sequencial,
      dataIso: dados.venda.criado_em,
      vendedorNome: dados.venda.vendedor_nome,
      clienteNome: dados.venda.cliente_nome,
      modoPresente: opcoes.modoPresente,
      itens: dados.itens.map((i) => ({
        nome: i.nome_snapshot,
        cor: i.cor_snapshot,
        tamanho: i.tamanho_snapshot,
        quantidade: i.quantidade,
        totalCentavos: Number(i.total_liquido_centavos),
      })),
      subtotalCentavos: Number(dados.venda.subtotal_centavos),
      descontoCentavos: Number(dados.venda.desconto_total_centavos),
      totalCentavos: Number(dados.venda.total_centavos),
      trocoCentavos: Number(dados.venda.troco_centavos),
      pagamentos: dados.pgtos.map((p) => ({
        meio: p.meio,
        valorCentavos: Number(p.valor_centavos),
        parcelas: p.parcelas,
      })),
      statusFiscal: dados.venda.status_fiscal,
      chaveFiscal: dados.chaveFiscal,
    },
    { simularImpressoraDesligada: opcoes.simularImpressoraDesligada }
  );
}

export async function listarVendas(
  db: VesteDatabase,
  sessao: ContextoSessao,
  filtros: { busca?: string; limite?: number } = {}
) {
  exigirPermissao(sessao.papel, "venda:ver_historico", sessao.permissoesExtras);
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const limite = Math.min(filtros.limite ?? 50, 200);
    const termo = filtros.busca?.trim();
    const res = await tx.query(
      `SELECT v.id, v.numero_sequencial, v.status_venda, v.status_pagamento, v.status_fiscal,
              v.subtotal_centavos, v.desconto_total_centavos, v.total_centavos, v.troco_centavos,
              v.ambiente, v.canal, v.criado_em, v.concluida_em,
              u.nome AS vendedor_nome, c.nome AS cliente_nome,
              (SELECT json_agg(json_build_object(
                 'id', vi.id, 'varianteId', vi.variante_id, 'referencia', vi.referencia_snapshot,
                 'nome', vi.nome_snapshot, 'cor', vi.cor_snapshot, 'tamanho', vi.tamanho_snapshot,
                 'codigoInterno', vi.codigo_interno_snapshot, 'quantidade', vi.quantidade,
                 'quantidadeDevolvida', vi.quantidade_devolvida,
                 'precoTabelaCentavos', vi.preco_tabela_centavos,
                 'precoAplicadoCentavos', vi.preco_aplicado_centavos,
                 'totalLiquidoCentavos', vi.total_liquido_centavos,
                 'valorUnitarioLiquidoCentavos', vi.valor_unitario_liquido_centavos,
                 'rateioUnidades', vi.rateio_unidades_json
              ) ORDER BY vi.ordem) FROM venda_itens vi WHERE vi.venda_id = v.id) AS itens,
              (SELECT json_agg(json_build_object(
                 'id', p.id, 'meio', p.meio, 'valorCentavos', p.valor_centavos,
                 'trocoCentavos', p.troco_centavos, 'parcelas', p.parcelas,
                 'status', p.status, 'mensagem', p.mensagem_status
              )) FROM tentativas_pagamento p WHERE p.venda_id = v.id) AS pagamentos,
              (SELECT json_build_object(
                 'id', d.id, 'modeloDoc', d.modelo_doc, 'numero', d.numero, 'status', d.status,
                 'mensagem', d.mensagem_retorno, 'varianteErroId', d.variante_erro_id
              ) FROM documentos_fiscais d WHERE d.venda_id = v.id ORDER BY d.criado_em DESC LIMIT 1) AS documento_fiscal
       FROM vendas v
       JOIN usuarios u ON u.id = v.vendedor_id
       LEFT JOIN clientes c ON c.empresa_id = v.empresa_id AND c.id = v.cliente_id
       WHERE ($1::text IS NULL OR v.numero_sequencial::text = $1 OR LOWER(COALESCE(c.nome, '')) LIKE '%' || LOWER($1) || '%')
       ORDER BY v.criado_em DESC
       LIMIT $2`,
      [termo || null, limite]
    );
    return res.rows;
  });
}

/**
 * Libera bloqueios de uma venda ainda em_cobranca (sem pagamentos aprovados).
 * Nunca cancela venda já paga apenas apagando a cobrança.
 */
export async function desistirCobranca(
  db: VesteDatabase,
  sessao: ContextoSessao,
  vendaId: string
) {
  exigirPermissao(sessao.papel, "venda:cobrar", sessao.permissoesExtras);
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const pgAprov = await tx.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM tentativas_pagamento
       WHERE venda_id = $1 AND status IN ('aprovada', 'incerto')`,
      [vendaId]
    );
    if (Number(pgAprov.rows[0]?.total ?? 0) > 0) {
      throw new ErroDominio(
        "NAO_PODE_DESCARTAR_COM_PAGAMENTO",
        "Já existe pagamento aprovado ou em conferência nesta cobrança.",
        409,
        "Conclua a cobrança ou execute estorno assistido antes de cancelar."
      );
    }

    const blqs = await tx.query<{
      id: string;
      loja_id: string;
      local_id: string;
      variante_id: string;
      quantidade: number;
      origem_tipo: string;
    }>(
      `SELECT id, loja_id, local_id, variante_id, quantidade, origem_tipo
       FROM bloqueios_estoque WHERE origem_id = $1 AND status = 'ativo' FOR UPDATE`,
      [vendaId]
    );

    for (const b of blqs.rows) {
      await tx.query(
        `UPDATE saldos_estoque
         SET bloqueada = bloqueada - $4,
             reservada = reservada + CASE WHEN $5 = 'reserva_conversao' THEN $4 ELSE 0 END,
             atualizado_em = NOW()
         WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
        [b.loja_id, b.local_id, b.variante_id, b.quantidade, b.origem_tipo]
      );
      await tx.query(
        `UPDATE bloqueios_estoque SET status = 'liberado', atualizado_em = NOW() WHERE id = $1`,
        [b.id]
      );
    }

    await tx.query(
      `UPDATE vendas SET status_venda = 'cancelada', cancelada_em = NOW() WHERE id = $1`,
      [vendaId]
    );

    return { ok: true, vendaId };
  });
}
