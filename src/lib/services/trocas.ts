import type { VesteDatabase } from "../db/client";
import type { ContextoSessao } from "../auth/session";
import { validarAprovacaoGerencial } from "../auth/session";
import { exigirPermissao } from "../auth/rbac";
import { executarIdempotente } from "../db/idempotency";
import { ErroDominio } from "../domain/errors";
import { dataLocalHoje, gerarId } from "../domain/format";
import { formatarMoeda } from "../domain/money";
import { exigirTurnoHojeTx } from "./vendas";
import type { MeioPagamento } from "../integrations/pagamentos";

export interface ItemRetornoTrocaInput {
  vendaItemId?: string;
  varianteId: string;
  quantidade: number;
  estadoPeca: "integra" | "defeito";
  motivo: string;
}

export interface ItemSaidaTrocaInput {
  varianteId: string;
  quantidade: number;
}

export interface ProcessarTrocaInput {
  vendaOriginalId?: string | null;
  clienteId?: string | null;
  tipoDireito?: "troca_comercial" | "defeito_cdc" | "arrependimento_distancia";
  motivo: string;
  retornos: ItemRetornoTrocaInput[];
  saidas: ItemSaidaTrocaInput[];
  /** Quando sobra saldo a favor da cliente: credito_loja | reembolso_dinheiro | reembolso_pix | estorno_cartao */
  preferenciaSaldoAFavor?: "credito_loja" | "reembolso_dinheiro" | "reembolso_pix" | "estorno_cartao";
  /** Quando falta a cliente pagar a diferença */
  meioPagamentoDiferenca?: MeioPagamento;
  aprovadorEmail?: string;
  aprovadorSenhaOuPin?: string;
  chaveIdempotencia?: string;
}

/**
 * Processa troca ou devolução em duas listas ("O que voltou" e "O que vai levar"):
 * - Calcula devolução pelo valor líquido pago após rateio por unidade (Caso 07).
 * - Preserva preço original na troca de tamanho da mesma referência (Caso 08).
 * - Envia peça com defeito para quarentena e recusa devolução duplicada acima do saldo devolvível (Caso 09).
 * - Nunca impõe vale-crédito como única opção em defeito ou arrependimento.
 */
export async function processarTrocaOuDevolucao(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: ProcessarTrocaInput
) {
  exigirPermissao(sessao.papel, "troca:operar", sessao.permissoesExtras);

  if (!input.retornos || input.retornos.length === 0) {
    throw new ErroDominio(
      "SEM_ITENS_RETORNO",
      "Selecione ao menos uma peça em 'O que voltou'.",
      400
    );
  }
  if (!input.motivo?.trim()) {
    throw new ErroDominio("MOTIVO_OBRIGATORIO", "Informe o motivo da troca ou devolução.", 400);
  }

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const { resultado } = await executarIdempotente(
      tx,
      sessao.empresaId,
      "processarTroca",
      input.chaveIdempotencia,
      {
        vendaOriginalId: input.vendaOriginalId ?? null,
        retornos: input.retornos,
        saidas: input.saidas,
        preferenciaSaldoAFavor: input.preferenciaSaldoAFavor ?? null,
      },
      async () => {
        const { turnoId } = await exigirTurnoHojeTx(tx, sessao.terminalId);

        let vendaOriginal: {
          id: string;
          cliente_id: string | null;
          vendedor_id: string;
          politica_troca_snapshot_json: { preservaPrecoMesmaReferencia?: boolean };
        } | null = null;
        let aprovadorId: string | null = null;

        if (input.vendaOriginalId) {
          const vRes = await tx.query<{
            id: string;
            cliente_id: string | null;
            vendedor_id: string;
            status_venda: string;
            politica_troca_snapshot_json: { preservaPrecoMesmaReferencia?: boolean };
          }>(
            `SELECT id, cliente_id, vendedor_id, status_venda, politica_troca_snapshot_json
             FROM vendas WHERE id = $1 FOR UPDATE`,
            [input.vendaOriginalId]
          );
          const v = vRes.rows[0];
          if (!v || v.status_venda !== "concluida") {
            throw new ErroDominio(
              "VENDA_ORIGINAL_INVALIDA",
              "A venda original não foi localizada ou não está concluída.",
              404
            );
          }
          vendaOriginal = v;
        } else {
          // Sem venda localizada exige aprovação gerencial explícita (não cria crédito silencioso)
          const apr = await validarAprovacaoGerencial(tx, {
            empresaId: sessao.empresaId,
            solicitanteId: sessao.usuarioId,
            aprovadorEmail: input.aprovadorEmail ?? "",
            aprovadorSenhaOuPin: input.aprovadorSenhaOuPin ?? "",
            tipo: "troca_sem_venda_localizada",
            entidadeTipo: "troca",
            entidadeId: "sem_venda",
            motivo: input.motivo,
          });
          aprovadorId = apr.aprovadorId;
        }

        const trocaId = gerarId("trc");
        const preservaMesmaRef =
          vendaOriginal?.politica_troca_snapshot_json?.preservaPrecoMesmaReferencia ?? true;

        // 1. Avalia itens retornados e calcula valor exato pago após rateio
        const retornosDetalhados: Array<{
          vendaItemId: string | null;
          varianteId: string;
          modeloId: string;
          quantidade: number;
          valorCreditoTotal: number;
          valorUnitarioCredito: number;
          estadoPeca: "integra" | "defeito";
          destino: "estoque_apto" | "quarentena";
          motivo: string;
        }> = [];

        for (const ret of input.retornos) {
          if (!Number.isInteger(ret.quantidade) || ret.quantidade <= 0) {
            throw new ErroDominio("QUANTIDADE_INVALIDA", "Quantidade de retorno inválida.", 400);
          }

          const varInfo = await tx.query<{
            modelo_id: string;
            preco_centavos: string;
            custo_centavos: string;
          }>(
            `SELECT modelo_id, preco_centavos, custo_centavos FROM variantes WHERE id = $1`,
            [ret.varianteId]
          );
          const vInfo = varInfo.rows[0];
          if (!vInfo) {
            throw new ErroDominio("VARIANTE_NAO_ENCONTRADA", "Peça de retorno não encontrada.", 404);
          }

          let valorCreditoTotal = 0;
          let vendaItemId: string | null = ret.vendaItemId ?? null;

          if (vendaOriginal) {
            const viRes = await tx.query<{
              id: string;
              quantidade: number;
              quantidade_devolvida: number;
              valor_unitario_liquido_centavos: string;
              rateio_unidades_json: number[];
            }>(
              vendaItemId
                ? `SELECT id, quantidade, quantidade_devolvida, valor_unitario_liquido_centavos, rateio_unidades_json
                   FROM venda_itens WHERE id = $1 AND venda_id = $2 FOR UPDATE`
                : `SELECT id, quantidade, quantidade_devolvida, valor_unitario_liquido_centavos, rateio_unidades_json
                   FROM venda_itens WHERE venda_id = $1 AND variante_id = $2 FOR UPDATE`,
              vendaItemId ? [vendaItemId, vendaOriginal.id] : [vendaOriginal.id, ret.varianteId]
            );

            const vi = viRes.rows[0];
            if (!vi) {
              throw new ErroDominio(
                "PECA_NAO_PERTENCE_A_VENDA",
                "Esta peça não faz parte da venda selecionada.",
                400
              );
            }

            const devolvivel = vi.quantidade - vi.quantidade_devolvida;
            if (ret.quantidade > devolvivel) {
              throw new ErroDominio(
                "DEVOLUCAO_DUPLICADA_OU_EXCEDENTE",
                `Esta peça já teve ${vi.quantidade_devolvida} de ${vi.quantidade} unidade(s) devolvida(s). Saldo ainda devolvível: ${devolvivel}.`,
                409,
                "Consulte o histórico de trocas e devoluções desta venda."
              );
            }

            vendaItemId = vi.id;
            const rateio = Array.isArray(vi.rateio_unidades_json) && vi.rateio_unidades_json.length === vi.quantidade
              ? vi.rateio_unidades_json
              : Array.from({ length: vi.quantidade }, () => Number(vi.valor_unitario_liquido_centavos));

            // Soma exatamente os centavos das unidades devolvidas nesta operação (preserva rateio do Caso 05 -> Caso 07)
            for (let i = 0; i < ret.quantidade; i++) {
              valorCreditoTotal += Number(rateio[vi.quantidade_devolvida + i] ?? rateio[0] ?? 0);
            }

            await tx.query(
              `UPDATE venda_itens SET quantidade_devolvida = quantidade_devolvida + $2 WHERE id = $1`,
              [vi.id, ret.quantidade]
            );
          } else {
            valorCreditoTotal = Number(vInfo.preco_centavos) * ret.quantidade;
          }

          retornosDetalhados.push({
            vendaItemId,
            varianteId: ret.varianteId,
            modeloId: vInfo.modelo_id,
            quantidade: ret.quantidade,
            valorCreditoTotal,
            valorUnitarioCredito: Math.round(valorCreditoTotal / ret.quantidade),
            estadoPeca: ret.estadoPeca,
            destino: ret.estadoPeca === "defeito" ? "quarentena" : "estoque_apto",
            motivo: ret.motivo.trim() || input.motivo.trim(),
          });
        }

        const totalRetornado = retornosDetalhados.reduce((acc, r) => acc + r.valorCreditoTotal, 0);

        // 2. Avalia novas peças que a cliente vai levar ("O que vai levar")
        const saidasDetalhadas: Array<{
          varianteId: string;
          quantidade: number;
          precoTabela: number;
          precoAplicado: number;
          preservouPreco: boolean;
        }> = [];

        for (const sai of input.saidas ?? []) {
          if (!Number.isInteger(sai.quantidade) || sai.quantidade <= 0) {
            throw new ErroDominio("QUANTIDADE_INVALIDA", "Quantidade da nova peça inválida.", 400);
          }

          const vRes = await tx.query<{
            modelo_id: string;
            preco_centavos: string;
            nome_modelo: string;
            cor_nome: string;
            tamanho: string;
          }>(
            `SELECT v.modelo_id, v.preco_centavos, m.nome AS nome_modelo, v.cor_nome, v.tamanho
             FROM variantes v
             JOIN modelos m ON m.empresa_id = v.empresa_id AND m.id = v.modelo_id
             WHERE v.id = $1 AND v.ativa = TRUE`,
            [sai.varianteId]
          );
          const v = vRes.rows[0];
          if (!v) throw new ErroDominio("PECA_NAO_ENCONTRADA", "Peça de saída não encontrada.", 404);

          const precoTabela = Number(v.preco_centavos);
          // Regra do Caso 08 / Seção 4: troca de tamanho/cor da MESMA referência preserva o preço pago originalmente
          const retornoMesmoModelo = retornosDetalhados.find(
            (r) => r.modeloId === v.modelo_id && r.estadoPeca === "integra"
          );
          const preservouPreco = Boolean(preservaMesmaRef && retornoMesmoModelo);
          const precoAplicado = preservouPreco
            ? retornoMesmoModelo!.valorUnitarioCredito
            : precoTabela;

          saidasDetalhadas.push({
            varianteId: sai.varianteId,
            quantidade: sai.quantidade,
            precoTabela,
            precoAplicado,
            preservouPreco,
          });
        }

        const totalNovo = saidasDetalhadas.reduce(
          (acc, s) => acc + s.precoAplicado * s.quantidade,
          0
        );
        // diferenca > 0 => cliente paga diferença; diferenca < 0 => saldo a favor da cliente; 0 => sem diferença
        const diferenca = totalNovo - totalRetornado;
        const tipoOperacao: "troca" | "devolucao" = saidasDetalhadas.length > 0 ? "troca" : "devolucao";
        const tipoDireito = input.tipoDireito ?? "troca_comercial";

        let resolucaoSaldo:
          | "sem_diferenca"
          | "cobrar_diferenca"
          | "credito_loja"
          | "reembolso_dinheiro"
          | "reembolso_pix"
          | "estorno_cartao" = "sem_diferenca";

        if (diferenca > 0) {
          resolucaoSaldo = "cobrar_diferenca";
        } else if (diferenca < 0) {
          resolucaoSaldo =
            input.preferenciaSaldoAFavor ??
            (tipoDireito === "troca_comercial" ? "credito_loja" : "reembolso_dinheiro");
        }

        const clienteIdFinal = input.clienteId || vendaOriginal?.cliente_id || null;
        let creditoGerado: { id: string; codigo: string; valorCentavos: number } | null = null;

        if (diferenca < 0 && resolucaoSaldo === "credito_loja") {
          const credId = gerarId("crd");
          const codigoCred = `VALE-${Math.floor(100000 + Math.random() * 899999)}`;
          const valorCred = Math.abs(diferenca);
          await tx.query(
            `INSERT INTO creditos_cliente (
               id, empresa_id, cliente_id, codigo, tipo, origem_tipo, origem_id,
               valor_inicial_centavos, saldo_centavos, validade, status
             ) VALUES ($1,$2,$3,$4,'credito_devolucao','troca',$5,$6,$6,(CURRENT_DATE + INTERVAL '90 days')::date,'ativo')`,
            [credId, sessao.empresaId, clienteIdFinal, codigoCred, trocaId, valorCred]
          );
          creditoGerado = { id: credId, codigo: codigoCred, valorCentavos: valorCred };
        }

        await tx.query(
          `INSERT INTO trocas_devolucoes (
             id, empresa_id, loja_id, local_id, turno_id, venda_original_id, cliente_id,
             operador_id, aprovador_id, tipo, tipo_direito, total_retornado_centavos,
             total_novo_centavos, diferenca_centavos, resolucao_saldo, credito_gerado_id,
             motivo, chave_idempotencia
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
          [
            trocaId,
            sessao.empresaId,
            sessao.lojaId,
            sessao.localPadraoId,
            turnoId,
            vendaOriginal?.id ?? null,
            clienteIdFinal,
            sessao.usuarioId,
            aprovadorId,
            tipoOperacao,
            tipoDireito,
            totalRetornado,
            totalNovo,
            diferenca,
            resolucaoSaldo,
            creditoGerado?.id ?? null,
            input.motivo.trim(),
            input.chaveIdempotencia || null,
          ]
        );

        // 3. Movimenta estoque dos retornos (íntegra -> fisica_apta; defeito -> defeituosa/quarentena!)
        for (const r of retornosDetalhados) {
          await tx.query(
            `INSERT INTO troca_itens_retorno (
               id, empresa_id, troca_id, venda_item_id, variante_id, quantidade,
               valor_credito_centavos, estado_peca, destino, motivo
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [
              gerarId("tir"),
              sessao.empresaId,
              trocaId,
              r.vendaItemId,
              r.varianteId,
              r.quantidade,
              r.valorCreditoTotal,
              r.estadoPeca,
              r.destino,
              r.motivo,
            ]
          );

          const sRes = await tx.query<{ fisica_apta: number; defeituosa: number }>(
            `SELECT fisica_apta, defeituosa FROM saldos_estoque
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3 FOR UPDATE`,
            [sessao.lojaId, sessao.localPadraoId, r.varianteId]
          );
          const saldo = sRes.rows[0]!;

          if (r.destino === "quarentena") {
            // Caso 09: entra em quarentena (defeituosa), NÃO aumenta fisica_apta/disponível!
            await tx.query(
              `UPDATE saldos_estoque SET defeituosa = defeituosa + $4, atualizado_em = NOW()
               WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
              [sessao.lojaId, sessao.localPadraoId, r.varianteId, r.quantidade]
            );
            await tx.query(
              `INSERT INTO movimentos_estoque (
                 id, empresa_id, loja_id, local_destino_id, variante_id, quantidade, natureza,
                 saldo_anterior, saldo_final, motivo, documento_tipo, documento_id, autor_id
               ) VALUES ($1,$2,$3,$4,$5,$6,'avaria_quarentena',$7,$7,$8,'troca',$9,$10)`,
              [
                gerarId("mov"),
                sessao.empresaId,
                sessao.lojaId,
                sessao.localPadraoId,
                r.varianteId,
                r.quantidade,
                saldo.fisica_apta,
                `Devolução com defeito (quarentena): ${r.motivo}`,
                trocaId,
                sessao.usuarioId,
              ]
            );
          } else {
            const novoFisico = saldo.fisica_apta + r.quantidade;
            await tx.query(
              `UPDATE saldos_estoque SET fisica_apta = fisica_apta + $4, atualizado_em = NOW()
               WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
              [sessao.lojaId, sessao.localPadraoId, r.varianteId, r.quantidade]
            );
            await tx.query(
              `INSERT INTO movimentos_estoque (
                 id, empresa_id, loja_id, local_destino_id, variante_id, quantidade, natureza,
                 saldo_anterior, saldo_final, motivo, documento_tipo, documento_id, autor_id
               ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'troca',$11,$12)`,
              [
                gerarId("mov"),
                sessao.empresaId,
                sessao.lojaId,
                sessao.localPadraoId,
                r.varianteId,
                r.quantidade,
                tipoOperacao === "troca" ? "troca_retorno" : "devolucao_cliente",
                saldo.fisica_apta,
                novoFisico,
                `Retorno íntegro: ${r.motivo}`,
                trocaId,
                sessao.usuarioId,
              ]
            );
          }
        }

        // 4. Movimenta estoque das novas peças que saem
        for (const s of saidasDetalhadas) {
          const sRes = await tx.query<{ fisica_apta: number; reservada: number; bloqueada: number }>(
            `SELECT fisica_apta, reservada, bloqueada FROM saldos_estoque
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3 FOR UPDATE`,
            [sessao.lojaId, sessao.localPadraoId, s.varianteId]
          );
          const saldo = sRes.rows[0];
          const disponivel = saldo ? saldo.fisica_apta - saldo.reservada - saldo.bloqueada : 0;
          if (!saldo || disponivel < s.quantidade) {
            throw new ErroDominio(
              "ESTOQUE_INSUFICIENTE_TROCA",
              `Não há saldo livre suficiente para a nova peça escolhida (disponível: ${disponivel}).`,
              409
            );
          }

          await tx.query(
            `INSERT INTO troca_itens_saida (
               id, empresa_id, troca_id, variante_id, quantidade,
               preco_tabela_centavos, preco_aplicado_centavos, preservou_preco_original
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [
              gerarId("tis"),
              sessao.empresaId,
              trocaId,
              s.varianteId,
              s.quantidade,
              s.precoTabela,
              s.precoAplicado,
              s.preservouPreco,
            ]
          );

          const novoFisico = saldo.fisica_apta - s.quantidade;
          await tx.query(
            `UPDATE saldos_estoque SET fisica_apta = fisica_apta - $4, atualizado_em = NOW()
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
            [sessao.lojaId, sessao.localPadraoId, s.varianteId, s.quantidade]
          );
          await tx.query(
            `INSERT INTO movimentos_estoque (
               id, empresa_id, loja_id, local_origem_id, variante_id, quantidade, natureza,
               saldo_anterior, saldo_final, motivo, documento_tipo, documento_id, autor_id
             ) VALUES ($1,$2,$3,$4,$5,$6,'troca_saida',$7,$8,$9,'troca',$10,$11)`,
            [
              gerarId("mov"),
              sessao.empresaId,
              sessao.lojaId,
              sessao.localPadraoId,
              s.varianteId,
              s.quantidade,
              saldo.fisica_apta,
              novoFisico,
              `Saída em troca ${trocaId}`,
              trocaId,
              sessao.usuarioId,
            ]
          );
        }

        // 5. Efeitos financeiros (somente diferença real; troca sem diferença = zero entrada financeira!)
        if (diferenca > 0) {
          const meio = input.meioPagamentoDiferenca || "pix_manual";
          await tx.query(
            `INSERT INTO tentativas_pagamento (
               id, empresa_id, troca_id, meio, valor_centavos, valor_recebido_centavos,
               troco_centavos, parcelas, modo_confirmacao, status, status_liquidacao, chave_idempotencia
             ) VALUES ($1,$2,$3,$4,$5,$5,0,1,$6,'aprovada','liquidado',$7)`,
            [
              gerarId("pgt"),
              sessao.empresaId,
              trocaId,
              meio,
              diferenca,
              meio === "dinheiro" ? "dinheiro" : "manual_conferido",
              `troca_dif_${trocaId}`,
            ]
          );
          if (meio === "dinheiro") {
            await tx.query(
              `INSERT INTO eventos_caixa
                 (id, empresa_id, turno_id, tipo, valor_centavos, sinal, motivo, documento_tipo, documento_id, operador_id)
               VALUES ($1,$2,$3,'venda_especie',$4,1,$5,'troca',$6,$7)`,
              [
                gerarId("evc"),
                sessao.empresaId,
                turnoId,
                diferenca,
                `Diferença recebida em dinheiro na troca ${trocaId}`,
                trocaId,
                sessao.usuarioId,
              ]
            );
          }
        } else if (diferenca < 0 && resolucaoSaldo === "reembolso_dinheiro") {
          const valorDevolvido = Math.abs(diferenca);
          await tx.query(
            `INSERT INTO eventos_caixa
               (id, empresa_id, turno_id, tipo, valor_centavos, sinal, motivo, documento_tipo, documento_id, operador_id)
             VALUES ($1,$2,$3,'devolucao_especie',$4,-1,$5,'troca',$6,$7)`,
            [
              gerarId("evc"),
              sessao.empresaId,
              turnoId,
              valorDevolvido,
              `Reembolso em espécie ao cliente (${input.motivo.trim()})`,
              trocaId,
              sessao.usuarioId,
            ]
          );
        }

        // Ajuste rastreável de comissão quando houver devolução líquida
        if (vendaOriginal && diferenca < 0) {
          const comRes = await tx.query<{ percentual_bps: number }>(
            `SELECT percentual_bps FROM lancamentos_comissao WHERE venda_id = $1 LIMIT 1`,
            [vendaOriginal.id]
          );
          const bps = Number(comRes.rows[0]?.percentual_bps ?? 0);
          if (bps > 0) {
            const ajuste = -Math.round((Math.abs(diferenca) * bps) / 10000);
            await tx.query(
              `INSERT INTO lancamentos_comissao (id, empresa_id, vendedor_id, troca_id, base_centavos, percentual_bps, valor_centavos, competencia)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date)`,
              [
                gerarId("lcm"),
                sessao.empresaId,
                vendaOriginal.vendedor_id,
                trocaId,
                diferenca,
                bps,
                ajuste,
                dataLocalHoje(),
              ]
            );
          }
        }

        const resumoPrincipal =
          diferenca > 0
            ? `Cobrar ${formatarMoeda(diferenca)}`
            : diferenca === 0
              ? "Sem diferença"
              : `Resolver saldo de ${formatarMoeda(Math.abs(diferenca))}`;

        return {
          trocaId,
          tipo: tipoOperacao,
          totalRetornadoCentavos: totalRetornado,
          totalNovoCentavos: totalNovo,
          diferencaCentavos: diferenca,
          resolucaoSaldo,
          resumoPrincipal,
          creditoGerado,
        };
      }
    );

    return resultado;
  });
}

/** Gerente aprova retorno de peça da quarentena (defeituosa -> fisica_apta) ou baixa definitiva (perda). */
export async function resolverQuarentena(
  db: VesteDatabase,
  sessao: ContextoSessao,
  params: {
    varianteId: string;
    quantidade: number;
    destino: "liberar_venda" | "baixar_perda";
    motivo: string;
  }
) {
  exigirPermissao(sessao.papel, "estoque:liberar_quarentena", sessao.permissoesExtras);
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const sRes = await tx.query<{ fisica_apta: number; defeituosa: number }>(
      `SELECT fisica_apta, defeituosa FROM saldos_estoque
       WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3 FOR UPDATE`,
      [sessao.lojaId, sessao.localPadraoId, params.varianteId]
    );
    const s = sRes.rows[0];
    if (!s || s.defeituosa < params.quantidade) {
      throw new ErroDominio(
        "QUARENTENA_INSUFICIENTE",
        "Não há peças suficientes em quarentena para essa quantidade.",
        409
      );
    }

    const voltarApta = params.destino === "liberar_venda" ? params.quantidade : 0;
    await tx.query(
      `UPDATE saldos_estoque
       SET defeituosa = defeituosa - $4,
           fisica_apta = fisica_apta + $5,
           atualizado_em = NOW()
       WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
      [sessao.lojaId, sessao.localPadraoId, params.varianteId, params.quantidade, voltarApta]
    );

    await tx.query(
      `INSERT INTO movimentos_estoque (
         id, empresa_id, loja_id, local_destino_id, variante_id, quantidade, natureza,
         saldo_anterior, saldo_final, motivo, documento_tipo, autor_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'quarentena',$11)`,
      [
        gerarId("mov"),
        sessao.empresaId,
        sessao.lojaId,
        sessao.localPadraoId,
        params.varianteId,
        params.quantidade,
        params.destino === "liberar_venda" ? "quarentena_liberada" : "perda",
        s.fisica_apta,
        s.fisica_apta + voltarApta,
        params.motivo.trim() || "Revisão gerencial de quarentena",
        sessao.usuarioId,
      ]
    );

    return { ok: true, varianteId: params.varianteId, destino: params.destino };
  });
}

export async function listarTrocas(db: VesteDatabase, sessao: ContextoSessao) {
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const res = await tx.query(
      `SELECT t.id, t.tipo, t.tipo_direito, t.total_retornado_centavos, t.total_novo_centavos,
              t.diferenca_centavos, t.resolucao_saldo, t.motivo, t.criado_em,
              u.nome AS operador_nome, c.nome AS cliente_nome,
              cr.codigo AS credito_codigo, cr.saldo_centavos AS credito_saldo
       FROM trocas_devolucoes t
       JOIN usuarios u ON u.id = t.operador_id
       LEFT JOIN clientes c ON c.empresa_id = t.empresa_id AND c.id = t.cliente_id
       LEFT JOIN creditos_cliente cr ON cr.empresa_id = t.empresa_id AND cr.id = t.credito_gerado_id
       ORDER BY t.criado_em DESC
       LIMIT 60`
    );
    return res.rows;
  });
}
