import type { VesteDatabase } from "../db/client";
import type { ContextoSessao } from "../auth/session";
import { exigirPermissao } from "../auth/rbac";
import { executarIdempotente } from "../db/idempotency";
import { ErroDominio } from "../domain/errors";
import { dataLocalHoje, formatarDataBR, gerarId } from "../domain/format";
import { formatarMoeda } from "../domain/money";
import { exigirTurnoHojeTx, emitirOuReemitirFiscalVenda } from "./vendas";
import type { MeioPagamento } from "../integrations/pagamentos";

/**
 * Cria reserva ou separação de provador bloqueando o saldo em `reservada` (subconjunto de `fisica_apta`).
 * Nunca lança receita nem baixa `fisica_apta` até a conversão em venda (Caso 02).
 */
export async function criarReservaOuProvador(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: {
    tipo: "reserva" | "provador";
    clienteId?: string | null;
    nomeContato: string;
    telefoneContato?: string;
    validadeHoras?: number;
    sinalCentavos?: number;
    observacoes?: string;
    itens: Array<{ varianteId: string; quantidade: number }>;
    chaveIdempotencia?: string;
  }
) {
  exigirPermissao(sessao.papel, "reserva:gerenciar", sessao.permissoesExtras);
  if (!input.nomeContato.trim()) {
    throw new ErroDominio("CONTATO_OBRIGATORIO", "Informe o nome da cliente para separar a peça.", 400);
  }
  if (!input.itens || input.itens.length === 0) {
    throw new ErroDominio("SEM_ITENS", "Escolha ao menos uma peça para reservar.", 400);
  }

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const { resultado } = await executarIdempotente(
      tx,
      sessao.empresaId,
      "reservarPecas",
      input.chaveIdempotencia,
      input,
      async () => {
        const reservaId = gerarId("res");
        const prefixo = input.tipo === "provador" ? "PRV" : "RES";
        const codigoCurto = `${prefixo}-${Math.floor(100 + Math.random() * 899)}`;
        const validadeHoras = input.validadeHoras ?? (input.tipo === "provador" ? 2 : 24);
        const sinal = input.sinalCentavos ?? 0;

        await tx.query(
          `INSERT INTO reservas (
             id, empresa_id, loja_id, local_id, tipo, codigo_curto, cliente_id,
             nome_contato, telefone_contato, responsavel_id, sinal_centavos,
             validade_em, status, observacoes
           ) VALUES (
             $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
             NOW() + ($12 || ' hours')::interval, 'ativa', $13
           )`,
          [
            reservaId,
            sessao.empresaId,
            sessao.lojaId,
            sessao.localPadraoId,
            input.tipo,
            codigoCurto,
            input.clienteId || null,
            input.nomeContato.trim(),
            input.telefoneContato?.trim() || null,
            sessao.usuarioId,
            sinal,
            String(validadeHoras),
            input.observacoes?.trim() || null,
          ]
        );

        const itensCriados: Array<{ reservaItemId: string; varianteId: string; quantidade: number }> = [];
        const ordenados = [...input.itens].sort((a, b) => a.varianteId.localeCompare(b.varianteId));

        for (const item of ordenados) {
          if (!Number.isInteger(item.quantidade) || item.quantidade <= 0) {
            throw new ErroDominio("QUANTIDADE_INVALIDA", "Quantidade da reserva deve ser inteira positiva.", 400);
          }

          const sRes = await tx.query<{
            fisica_apta: number;
            reservada: number;
            bloqueada: number;
            preco_centavos: string;
            nome_modelo: string;
          }>(
            `SELECT s.fisica_apta, s.reservada, s.bloqueada, v.preco_centavos, m.nome AS nome_modelo
             FROM saldos_estoque s
             JOIN variantes v ON v.empresa_id = s.empresa_id AND v.id = s.variante_id
             JOIN modelos m ON m.empresa_id = v.empresa_id AND m.id = v.modelo_id
             WHERE s.loja_id = $1 AND s.local_id = $2 AND s.variante_id = $3
             FOR UPDATE OF s`,
            [sessao.lojaId, sessao.localPadraoId, item.varianteId]
          );
          const s = sRes.rows[0];
          const disponivel = s ? s.fisica_apta - s.reservada - s.bloqueada : 0;
          if (!s || disponivel < item.quantidade) {
            throw new ErroDominio(
              "ESTOQUE_INSUFICIENTE_RESERVA",
              `Não há saldo livre suficiente para reservar ${s?.nome_modelo ?? "esta peça"} (disponível: ${disponivel}).`,
              409
            );
          }

          await tx.query(
            `UPDATE saldos_estoque SET reservada = reservada + $4, atualizado_em = NOW()
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
            [sessao.lojaId, sessao.localPadraoId, item.varianteId, item.quantidade]
          );

          const reservaItemId = gerarId("rit");
          await tx.query(
            `INSERT INTO reserva_itens (id, empresa_id, reserva_id, variante_id, quantidade, preco_referencia_centavos)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [
              reservaItemId,
              sessao.empresaId,
              reservaId,
              item.varianteId,
              item.quantidade,
              Number(s.preco_centavos),
            ]
          );

          await tx.query(
            `INSERT INTO movimentos_estoque (
               id, empresa_id, loja_id, local_origem_id, local_destino_id, variante_id, quantidade,
               natureza, saldo_anterior, saldo_final, motivo, documento_tipo, documento_id, autor_id
             ) VALUES ($1,$2,$3,$4,$4,$5,$6,'reserva_criada',$7,$7,$8,'reserva',$9,$10)`,
            [
              gerarId("mov"),
              sessao.empresaId,
              sessao.lojaId,
              sessao.localPadraoId,
              item.varianteId,
              item.quantidade,
              s.fisica_apta,
              `${input.tipo === "provador" ? "Separação provador" : "Reserva"} ${codigoCurto} (${input.nomeContato.trim()})`,
              reservaId,
              sessao.usuarioId,
            ]
          );

          itensCriados.push({
            reservaItemId,
            varianteId: item.varianteId,
            quantidade: item.quantidade,
          });
        }

        // Se houve sinal pago em dinheiro, lança no turno ativo sem virar faturamento de venda
        if (sinal > 0) {
          const { turnoId } = await exigirTurnoHojeTx(tx, sessao.terminalId);
          await tx.query(
            `INSERT INTO eventos_caixa
               (id, empresa_id, turno_id, tipo, valor_centavos, sinal, motivo, documento_tipo, documento_id, operador_id)
             VALUES ($1,$2,$3,'sinal_reserva',$4,1,$5,'reserva',$6,$7)`,
            [
              gerarId("evc"),
              sessao.empresaId,
              turnoId,
              sinal,
              `Sinal da reserva ${codigoCurto} (${input.nomeContato.trim()})`,
              reservaId,
              sessao.usuarioId,
            ]
          );
        }

        return {
          reservaId,
          codigoCurto,
          tipo: input.tipo,
          itens: itensCriados,
        };
      }
    );
    return resultado;
  });
}

/** Libera ou expira uma reserva ativa uma única vez, devolvendo o saldo comprometido ao disponível. */
export async function liberarOuExpirarReserva(
  db: VesteDatabase,
  sessao: ContextoSessao,
  reservaId: string,
  motivo: "liberada" | "expirada" = "liberada"
) {
  exigirPermissao(sessao.papel, "reserva:gerenciar", sessao.permissoesExtras);

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const rRes = await tx.query<{ id: string; loja_id: string; local_id: string; codigo_curto: string; status: string }>(
      `SELECT id, loja_id, local_id, codigo_curto, status FROM reservas WHERE id = $1 FOR UPDATE`,
      [reservaId]
    );
    const reserva = rRes.rows[0];
    if (!reserva) throw new ErroDominio("RESERVA_NAO_ENCONTRADA", "Reserva não encontrada.", 404);
    if (reserva.status !== "ativa") {
      return { reservaId, status: reserva.status, jaProcessada: true };
    }

    const itens = await tx.query<{
      id: string;
      variante_id: string;
      quantidade: number;
      quantidade_convertida: number;
      quantidade_liberada: number;
    }>(
      `SELECT id, variante_id, quantidade, quantidade_convertida, quantidade_liberada
       FROM reserva_itens WHERE reserva_id = $1 FOR UPDATE`,
      [reservaId]
    );

    for (const item of itens.rows) {
      const restante = item.quantidade - item.quantidade_convertida - item.quantidade_liberada;
      if (restante <= 0) continue;

      const sRes = await tx.query<{ fisica_apta: number }>(
        `SELECT fisica_apta FROM saldos_estoque
         WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3 FOR UPDATE`,
        [reserva.loja_id, reserva.local_id, item.variante_id]
      );

      await tx.query(
        `UPDATE saldos_estoque SET reservada = reservada - $4, atualizado_em = NOW()
         WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
        [reserva.loja_id, reserva.local_id, item.variante_id, restante]
      );
      await tx.query(
        `UPDATE reserva_itens SET quantidade_liberada = quantidade_liberada + $2 WHERE id = $1`,
        [item.id, restante]
      );
      await tx.query(
        `INSERT INTO movimentos_estoque (
           id, empresa_id, loja_id, local_origem_id, local_destino_id, variante_id, quantidade,
           natureza, saldo_anterior, saldo_final, motivo, documento_tipo, documento_id, autor_id
         ) VALUES ($1,$2,$3,$4,$4,$5,$6,'reserva_liberada',$7,$7,$8,'reserva',$9,$10)`,
        [
          gerarId("mov"),
          sessao.empresaId,
          reserva.loja_id,
          reserva.local_id,
          item.variante_id,
          restante,
          sRes.rows[0]?.fisica_apta ?? 0,
          `Reserva ${reserva.codigo_curto} ${motivo}`,
          reservaId,
          sessao.usuarioId,
        ]
      );
    }

    await tx.query(
      `UPDATE reservas SET status = $2, atualizado_em = NOW() WHERE id = $1`,
      [reservaId, motivo]
    );
    return { reservaId, status: motivo, jaProcessada: false };
  });
}

/**
 * Saída física de condicional ("malinha"): transfere peças de `fisica_apta` para `com_cliente`.
 * Nunca confunde reserva interna com circulação física da mercadoria (Caso 10).
 */
export async function criarCondicional(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: {
    clienteId: string;
    dataRetornoPrevista: string; // YYYY-MM-DD
    termoEntrega?: string;
    documentoAuxiliarRef?: string;
    itens: Array<{ varianteId: string; quantidade: number }>;
    chaveIdempotencia?: string;
  }
) {
  exigirPermissao(sessao.papel, "condicional:gerenciar", sessao.permissoesExtras);
  if (!input.clienteId) {
    throw new ErroDominio(
      "CLIENTE_OBRIGATORIO_CONDICIONAL",
      "Condicional (malinha) exige cliente identificada no cadastro.",
      400
    );
  }
  if (!input.itens || input.itens.length === 0) {
    throw new ErroDominio("SEM_ITENS", "Inclua ao menos uma peça na condicional.", 400);
  }

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const { resultado } = await executarIdempotente(
      tx,
      sessao.empresaId,
      "criarCondicional",
      input.chaveIdempotencia,
      input,
      async () => {
        const condId = gerarId("cnd");
        const codigo = `MLN-${Math.floor(1000 + Math.random() * 8999)}`;

        const termo =
          input.termoEntrega?.trim() ||
          `Termo de entrega em condicional ${codigo} • Devolução prevista em ${formatarDataBR(
            input.dataRetornoPrevista
          )}. Sujeito à conferência física e documentação fiscal aplicável.`;

        await tx.query(
          `INSERT INTO condicionais (
             id, empresa_id, loja_id, local_id, codigo, cliente_id, vendedor_id,
             data_retorno_prevista, termo_entrega, documento_auxiliar_ref, status
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9,$10,'aberta')`,
          [
            condId,
            sessao.empresaId,
            sessao.lojaId,
            sessao.localPadraoId,
            codigo,
            input.clienteId,
            sessao.usuarioId,
            input.dataRetornoPrevista,
            termo,
            input.documentoAuxiliarRef?.trim() || "SIMULACAO-REMESSA-CONDICIONAL",
          ]
        );

        const itensCriados: Array<{ condicionalItemId: string; varianteId: string; quantidade: number }> = [];
        const ordenados = [...input.itens].sort((a, b) => a.varianteId.localeCompare(b.varianteId));

        for (const item of ordenados) {
          const sRes = await tx.query<{
            fisica_apta: number;
            reservada: number;
            bloqueada: number;
            preco_centavos: string;
            custo_centavos: string;
          }>(
            `SELECT s.fisica_apta, s.reservada, s.bloqueada, v.preco_centavos, v.custo_centavos
             FROM saldos_estoque s
             JOIN variantes v ON v.empresa_id = s.empresa_id AND v.id = s.variante_id
             WHERE s.loja_id = $1 AND s.local_id = $2 AND s.variante_id = $3
             FOR UPDATE OF s`,
            [sessao.lojaId, sessao.localPadraoId, item.varianteId]
          );
          const s = sRes.rows[0];
          const disponivel = s ? s.fisica_apta - s.reservada - s.bloqueada : 0;
          if (!s || disponivel < item.quantidade) {
            throw new ErroDominio(
              "ESTOQUE_INSUFICIENTE_CONDICIONAL",
              `Saldo livre insuficiente para enviar em condicional (disponível: ${disponivel}).`,
              409
            );
          }

          const novoFisico = s.fisica_apta - item.quantidade;
          await tx.query(
            `UPDATE saldos_estoque
             SET fisica_apta = fisica_apta - $4,
                 com_cliente = com_cliente + $4,
                 atualizado_em = NOW()
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
            [sessao.lojaId, sessao.localPadraoId, item.varianteId, item.quantidade]
          );

          const cItemId = gerarId("cit");
          await tx.query(
            `INSERT INTO condicional_itens (id, empresa_id, condicional_id, variante_id, quantidade_enviada, preco_referencia_centavos)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [cItemId, sessao.empresaId, condId, item.varianteId, item.quantidade, Number(s.preco_centavos)]
          );

          await tx.query(
            `INSERT INTO movimentos_estoque (
               id, empresa_id, loja_id, local_origem_id, variante_id, quantidade, natureza,
               saldo_anterior, saldo_final, custo_unitario_centavos, motivo, documento_tipo, documento_id, autor_id
             ) VALUES ($1,$2,$3,$4,$5,$6,'condicional_saida',$7,$8,$9,$10,'condicional',$11,$12)`,
            [
              gerarId("mov"),
              sessao.empresaId,
              sessao.lojaId,
              sessao.localPadraoId,
              item.varianteId,
              item.quantidade,
              s.fisica_apta,
              novoFisico,
              Number(s.custo_centavos),
              `Saída condicional ${codigo}`,
              condId,
              sessao.usuarioId,
            ]
          );

          itensCriados.push({
            condicionalItemId: cItemId,
            varianteId: item.varianteId,
            quantidade: item.quantidade,
          });
        }

        return { condicionalId: condId, codigo, itens: itensCriados };
      }
    );
    return resultado;
  });
}

/**
 * Acerto de condicional (Caso 10):
 * Permite marcar item a item quantas peças ficaram (vendidas), voltaram (íntegras),
 * vieram avariadas (quarentena) ou continuam pendentes fora da loja.
 * Cobra apenas as vendidas saindo diretamente de `com_cliente`, sem baixar da arara uma segunda vez.
 */
export async function acertarCondicional(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: {
    condicionalId: string;
    meioPagamento?: MeioPagamento;
    decisoes: Array<{
      condicionalItemId: string;
      vendida?: number;
      devolvida?: number;
      avariada?: number;
    }>;
    chaveIdempotencia?: string;
  }
) {
  exigirPermissao(sessao.papel, "condicional:gerenciar", sessao.permissoesExtras);

  const acerto = await db.withTenantTx(sessao.empresaId, async (tx) => {
    const { resultado } = await executarIdempotente(
      tx,
      sessao.empresaId,
      "acertarCondicional",
      input.chaveIdempotencia,
      input,
      async () => {
        const cRes = await tx.query<{
          id: string;
          loja_id: string;
          local_id: string;
          codigo: string;
          cliente_id: string;
          vendedor_id: string;
          status: string;
        }>(
          `SELECT id, loja_id, local_id, codigo, cliente_id, vendedor_id, status
           FROM condicionais WHERE id = $1 FOR UPDATE`,
          [input.condicionalId]
        );
        const cond = cRes.rows[0];
        if (!cond) throw new ErroDominio("CONDICIONAL_NAO_ENCONTRADA", "Condicional não encontrada.", 404);

        const itensVendidos: Array<{
          varianteId: string;
          quantidade: number;
          precoCentavos: number;
          custoCentavos: number;
          referencia: string;
          nome: string;
          cor: string;
          tamanho: string;
          codigoInterno: string;
        }> = [];

        let totalFaturado = 0;

        for (const dec of input.decisoes) {
          const qtdVendida = dec.vendida ?? 0;
          const qtdDevolvida = dec.devolvida ?? 0;
          const qtdAvariada = dec.avariada ?? 0;
          const totalMover = qtdVendida + qtdDevolvida + qtdAvariada;
          if (totalMover <= 0) continue;

          const ciRes = await tx.query<{
            id: string;
            variante_id: string;
            quantidade_enviada: number;
            quantidade_vendida: number;
            quantidade_devolvida: number;
            quantidade_avariada: number;
            preco_referencia_centavos: string;
            custo_centavos: string;
            referencia: string;
            modelo_nome: string;
            cor_nome: string;
            tamanho: string;
            codigo_interno: string;
          }>(
            `SELECT ci.*, v.custo_centavos, m.referencia, m.nome AS modelo_nome,
                    v.cor_nome, v.tamanho, v.codigo_interno
             FROM condicional_itens ci
             JOIN variantes v ON v.empresa_id = ci.empresa_id AND v.id = ci.variante_id
             JOIN modelos m ON m.empresa_id = v.empresa_id AND m.id = v.modelo_id
             WHERE ci.id = $1 AND ci.condicional_id = $2
             FOR UPDATE OF ci`,
            [dec.condicionalItemId, cond.id]
          );
          const ci = ciRes.rows[0];
          if (!ci) throw new ErroDominio("ITEM_CONDICIONAL_NAO_ENCONTRADO", "Item da condicional não encontrado.", 404);

          const pendenteAtual =
            ci.quantidade_enviada - ci.quantidade_vendida - ci.quantidade_devolvida - ci.quantidade_avariada;
          if (totalMover > pendenteAtual) {
            throw new ErroDominio(
              "QUANTIDADE_EXCEDE_PENDENTE",
              `Quantidade informada (${totalMover}) excede o saldo ainda com a cliente (${pendenteAtual}).`,
              409
            );
          }

          const sRes = await tx.query<{ fisica_apta: number; com_cliente: number }>(
            `SELECT fisica_apta, com_cliente FROM saldos_estoque
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3 FOR UPDATE`,
            [cond.loja_id, cond.local_id, ci.variante_id]
          );
          const saldo = sRes.rows[0]!;

          // Atualiza `saldos_estoque` tirando de `com_cliente`:
          // - vendida: sai de `com_cliente` (NÃO subtrai de `fisica_apta`!)
          // - devolvida: sai de `com_cliente` e VOLTA para `fisica_apta`
          // - avariada: sai de `com_cliente` e vai para `defeituosa` (quarentena)
          await tx.query(
            `UPDATE saldos_estoque
             SET com_cliente = com_cliente - $4,
                 fisica_apta = fisica_apta + $5,
                 defeituosa = defeituosa + $6,
                 atualizado_em = NOW()
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
            [cond.loja_id, cond.local_id, ci.variante_id, totalMover, qtdDevolvida, qtdAvariada]
          );

          await tx.query(
            `UPDATE condicional_itens
             SET quantidade_vendida = quantidade_vendida + $2,
                 quantidade_devolvida = quantidade_devolvida + $3,
                 quantidade_avariada = quantidade_avariada + $4
             WHERE id = $1`,
            [ci.id, qtdVendida, qtdDevolvida, qtdAvariada]
          );

          if (qtdDevolvida > 0) {
            await tx.query(
              `INSERT INTO movimentos_estoque (
                 id, empresa_id, loja_id, local_destino_id, variante_id, quantidade, natureza,
                 saldo_anterior, saldo_final, custo_unitario_centavos, motivo, documento_tipo, documento_id, autor_id
               ) VALUES ($1,$2,$3,$4,$5,$6,'condicional_retorno',$7,$8,$9,$10,'condicional',$11,$12)`,
              [
                gerarId("mov"),
                sessao.empresaId,
                cond.loja_id,
                cond.local_id,
                ci.variante_id,
                qtdDevolvida,
                saldo.fisica_apta,
                saldo.fisica_apta + qtdDevolvida,
                Number(ci.custo_centavos),
                `Retorno íntegro condicional ${cond.codigo}`,
                cond.id,
                sessao.usuarioId,
              ]
            );
          }

          if (qtdAvariada > 0) {
            await tx.query(
              `INSERT INTO movimentos_estoque (
                 id, empresa_id, loja_id, local_destino_id, variante_id, quantidade, natureza,
                 saldo_anterior, saldo_final, custo_unitario_centavos, motivo, documento_tipo, documento_id, autor_id
               ) VALUES ($1,$2,$3,$4,$5,$6,'avaria_quarentena',$7,$7,$8,$9,'condicional',$10,$11)`,
              [
                gerarId("mov"),
                sessao.empresaId,
                cond.loja_id,
                cond.local_id,
                ci.variante_id,
                qtdAvariada,
                saldo.fisica_apta + qtdDevolvida,
                Number(ci.custo_centavos),
                `Retorno avariado condicional ${cond.codigo} (quarentena)`,
                cond.id,
                sessao.usuarioId,
              ]
            );
          }

          if (qtdVendida > 0) {
            const preco = Number(ci.preco_referencia_centavos);
            totalFaturado += preco * qtdVendida;
            itensVendidos.push({
              varianteId: ci.variante_id,
              quantidade: qtdVendida,
              precoCentavos: preco,
              custoCentavos: Number(ci.custo_centavos),
              referencia: ci.referencia,
              nome: ci.modelo_nome,
              cor: ci.cor_nome,
              tamanho: ci.tamanho,
              codigoInterno: ci.codigo_interno,
            });
          }
        }

        // Verifica se restou algum item com cliente
        const restRes = await tx.query<{ pendente: string }>(
          `SELECT COALESCE(SUM(quantidade_enviada - quantidade_vendida - quantidade_devolvida - quantidade_avariada), 0)::text AS pendente
           FROM condicional_itens WHERE condicional_id = $1`,
          [cond.id]
        );
        const pendentes = Number(restRes.rows[0]?.pendente ?? 0);
        const novoStatus = pendentes === 0 ? "encerrada" : "parcial";
        await tx.query(
          `UPDATE condicionais SET status = $2, atualizado_em = NOW() WHERE id = $1`,
          [cond.id, novoStatus]
        );

        let vendaGeradaId: string | null = null;
        if (itensVendidos.length > 0) {
          exigirPermissao(sessao.papel, "venda:cobrar", sessao.permissoesExtras);
          const { turnoId } = await exigirTurnoHojeTx(tx, sessao.terminalId);
          const seqRes = await tx.query<{ prox: number }>(
            `SELECT COALESCE(MAX(numero_sequencial), 0) + 1 AS prox FROM vendas WHERE loja_id = $1`,
            [cond.loja_id]
          );
          const numeroSeq = Number(seqRes.rows[0]?.prox ?? 1);
          const empRes = await tx.query<{ ambiente: "treinamento" | "homologacao" | "producao" }>(
            `SELECT ambiente FROM empresas WHERE id = $1`,
            [sessao.empresaId]
          );

          vendaGeradaId = gerarId("vnd");
          const meio = input.meioPagamento || "pix_manual";

          await tx.query(
            `INSERT INTO vendas (
               id, empresa_id, loja_id, local_id, terminal_id, turno_id, numero_sequencial,
               canal, ambiente, cliente_id, vendedor_id, operador_caixa_id, condicional_origem_id,
               status_venda, status_pagamento, status_fiscal, subtotal_centavos, desconto_total_centavos,
               total_centavos, troco_centavos, concluida_em
             ) VALUES (
               $1,$2,$3,$4,$5,$6,$7,'condicional',$8,$9,$10,$11,$12,
               'concluida','pago','pendente',$13,0,$13,0,NOW()
             )`,
            [
              vendaGeradaId,
              sessao.empresaId,
              cond.loja_id,
              cond.local_id,
              sessao.terminalId,
              turnoId,
              numeroSeq,
              empRes.rows[0]?.ambiente ?? "treinamento",
              cond.cliente_id,
              cond.vendedor_id,
              sessao.usuarioId,
              cond.id,
              totalFaturado,
            ]
          );

          for (let i = 0; i < itensVendidos.length; i++) {
            const iv = itensVendidos[i]!;
            const totalLinha = iv.precoCentavos * iv.quantidade;
            await tx.query(
              `INSERT INTO venda_itens (
                 id, empresa_id, venda_id, variante_id, ordem, referencia_snapshot, nome_snapshot,
                 cor_snapshot, tamanho_snapshot, codigo_interno_snapshot, quantidade,
                 preco_tabela_centavos, preco_aplicado_centavos, total_liquido_centavos,
                 valor_unitario_liquido_centavos, rateio_unidades_json, custo_unitario_snapshot
               ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12,$13,$12,$14::jsonb,$15)`,
              [
                gerarId("vit"),
                sessao.empresaId,
                vendaGeradaId,
                iv.varianteId,
                i + 1,
                iv.referencia,
                iv.nome,
                iv.cor,
                iv.tamanho,
                iv.codigoInterno,
                iv.quantidade,
                iv.precoCentavos,
                totalLinha,
                JSON.stringify(Array.from({ length: iv.quantidade }, () => iv.precoCentavos)),
                iv.custoCentavos,
              ]
            );

            // Movimento de baixa definitiva de `com_cliente` (não mexe em `fisica_apta`)
            const sAtual = await tx.query<{ fisica_apta: number }>(
              `SELECT fisica_apta FROM saldos_estoque WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
              [cond.loja_id, cond.local_id, iv.varianteId]
            );
            await tx.query(
              `INSERT INTO movimentos_estoque (
                 id, empresa_id, loja_id, local_origem_id, variante_id, quantidade, natureza,
                 saldo_anterior, saldo_final, custo_unitario_centavos, motivo, documento_tipo, documento_id, autor_id
               ) VALUES ($1,$2,$3,$4,$5,$6,'condicional_venda',$7,$7,$8,$9,'venda',$10,$11)`,
              [
                gerarId("mov"),
                sessao.empresaId,
                cond.loja_id,
                cond.local_id,
                iv.varianteId,
                iv.quantidade,
                sAtual.rows[0]?.fisica_apta ?? 0,
                iv.custoCentavos,
                `Venda de condicional ${cond.codigo} (Venda #${numeroSeq})`,
                vendaGeradaId,
                sessao.usuarioId,
              ]
            );
          }

          await tx.query(
            `INSERT INTO tentativas_pagamento (
               id, empresa_id, venda_id, meio, valor_centavos, valor_recebido_centavos,
               troco_centavos, parcelas, modo_confirmacao, status, status_liquidacao, chave_idempotencia
             ) VALUES ($1,$2,$3,$4,$5,$5,0,1,$6,'aprovada','liquidado',$7)`,
            [
              gerarId("pgt"),
              sessao.empresaId,
              vendaGeradaId,
              meio,
              totalFaturado,
              meio === "dinheiro" ? "dinheiro" : "manual_conferido",
              `cond_pgto_${vendaGeradaId}`,
            ]
          );

          if (meio === "dinheiro") {
            await tx.query(
              `INSERT INTO eventos_caixa
                 (id, empresa_id, turno_id, tipo, valor_centavos, sinal, motivo, documento_tipo, documento_id, operador_id)
               VALUES ($1,$2,$3,'venda_especie',$4,1,$5,'venda',$6,$7)`,
              [
                gerarId("evc"),
                sessao.empresaId,
                turnoId,
                totalFaturado,
                `Acerto condicional ${cond.codigo} (Venda #${numeroSeq})`,
                vendaGeradaId,
                sessao.usuarioId,
              ]
            );
          }
        }

        return {
          condicionalId: cond.id,
          status: novoStatus,
          pecasAindaComCliente: pendentes,
          vendaGeradaId,
          totalFaturadoCentavos: totalFaturado,
        };
      }
    );
    return resultado;
  });

  if (acerto.vendaGeradaId) {
    await emitirOuReemitirFiscalVenda(db, sessao, acerto.vendaGeradaId);
  }

  return acerto;
}

export async function listarReservasECondicionais(db: VesteDatabase, sessao: ContextoSessao) {
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const reservas = await tx.query(
      `SELECT r.id, r.tipo, r.codigo_curto, r.nome_contato, r.telefone_contato,
              r.sinal_centavos, r.validade_em, r.status, r.observacoes, r.criado_em,
              u.nome AS responsavel_nome,
              (r.status = 'ativa' AND r.validade_em < NOW()) AS vencida,
              (r.status = 'ativa' AND r.validade_em::date = CURRENT_DATE) AS vence_hoje,
              (SELECT json_agg(json_build_object(
                 'id', ri.id, 'varianteId', ri.variante_id, 'quantidade', ri.quantidade,
                 'quantidadeConvertida', ri.quantidade_convertida,
                 'quantidadeLiberada', ri.quantidade_liberada,
                 'precoCentavos', ri.preco_referencia_centavos,
                 'nome', m.nome, 'cor', v.cor_nome, 'tamanho', v.tamanho, 'codigoInterno', v.codigo_interno
              ))
              FROM reserva_itens ri
              JOIN variantes v ON v.empresa_id = ri.empresa_id AND v.id = ri.variante_id
              JOIN modelos m ON m.empresa_id = v.empresa_id AND m.id = v.modelo_id
              WHERE ri.reserva_id = r.id) AS itens
       FROM reservas r
       JOIN usuarios u ON u.id = r.responsavel_id
       ORDER BY CASE WHEN r.status = 'ativa' THEN 0 ELSE 1 END, r.validade_em ASC
       LIMIT 60`
    );

    const condicionais = await tx.query(
      `SELECT c.id, c.codigo, c.status, to_char(c.data_retorno_prevista, 'YYYY-MM-DD') AS data_retorno_prevista,
              c.termo_entrega, c.criado_em,
              cl.id AS cliente_id, cl.nome AS cliente_nome, cl.telefone AS cliente_telefone,
              cl.aceite_whatsapp, u.nome AS vendedor_nome,
              (c.status IN ('aberta','parcial') AND c.data_retorno_prevista < CURRENT_DATE) AS atrasada,
              (SELECT json_agg(json_build_object(
                 'id', ci.id, 'varianteId', ci.variante_id,
                 'quantidadeEnviada', ci.quantidade_enviada,
                 'quantidadeVendida', ci.quantidade_vendida,
                 'quantidadeDevolvida', ci.quantidade_devolvida,
                 'quantidadeAvariada', ci.quantidade_avariada,
                 'pendente', ci.quantidade_enviada - ci.quantidade_vendida - ci.quantidade_devolvida - ci.quantidade_avariada,
                 'precoCentavos', ci.preco_referencia_centavos,
                 'nome', m.nome, 'cor', v.cor_nome, 'tamanho', v.tamanho, 'codigoInterno', v.codigo_interno
              ))
              FROM condicional_itens ci
              JOIN variantes v ON v.empresa_id = ci.empresa_id AND v.id = ci.variante_id
              JOIN modelos m ON m.empresa_id = v.empresa_id AND m.id = v.modelo_id
              WHERE ci.condicional_id = c.id) AS itens
       FROM condicionais c
       JOIN clientes cl ON cl.empresa_id = c.empresa_id AND cl.id = c.cliente_id
       JOIN usuarios u ON u.id = c.vendedor_id
       ORDER BY CASE WHEN c.status <> 'encerrada' THEN 0 ELSE 1 END, c.data_retorno_prevista ASC
       LIMIT 60`
    );

    // Monta prévia segura para WhatsApp (somente texto pronto para ação humana)
    const hojeStr = dataLocalHoje();
    return {
      hoje: hojeStr,
      reservas: reservas.rows.map((r) => ({
        ...r,
        textoWhatsapp: `Olá ${r.nome_contato}! Aqui é da loja. Suas peças da reserva ${r.codigo_curto} estão separadas aguardando você.`,
      })),
      condicionais: condicionais.rows.map((c) => ({
        ...c,
        textoWhatsapp: `Olá ${c.cliente_nome}! Passando para combinar o acerto da sua malinha ${c.codigo}, prevista para ${formatarDataBR(
          String(c.data_retorno_prevista)
        )}.`,
      })),
    };
  });
}

export function formatarResumoSinal(centavos: number): string {
  return centavos > 0 ? `Sinal de ${formatarMoeda(centavos)}` : "Sem sinal";
}
