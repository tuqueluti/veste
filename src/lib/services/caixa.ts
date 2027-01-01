import type { VesteDatabase, SqlExecutor } from "../db/client";
import type { ContextoSessao } from "../auth/session";
import { validarAprovacaoGerencial } from "../auth/session";
import { exigirPermissao, temPermissao } from "../auth/rbac";
import { executarIdempotente } from "../db/idempotency";
import { ErroDominio } from "../domain/errors";
import { dataLocalHoje, formatarDataBR, gerarId } from "../domain/format";
import { formatarMoeda } from "../domain/money";

export interface ResumoTurnoCaixa {
  turnoId: string;
  terminalId: string;
  terminalNome: string;
  operadorId: string;
  operadorNome: string;
  dataReferencia: string;
  deDiaAnterior: boolean;
  status: "aberto" | "fechado";
  fundoAberturaCentavos: number;
  vendasEspecieLiquidoCentavos: number;
  suprimentosCentavos: number;
  sangriasCentavos: number;
  despesasGavetaCentavos: number;
  devolucoesEspecieCentavos: number;
  recebimentoParcelasEspecieCentavos: number;
  esperadoEspecieCentavos: number;
  totaisPorMeio: Record<string, number>;
  pagamentosIncertosPendentes: number;
  documentosFiscaisPendentes: number;
  contadoEspecieCentavos: number | null;
  diferencaEspecieCentavos: number | null;
  justificativaDiferenca: string | null;
  abertoEm: string;
  fechadoEm: string | null;
}

export async function calcularResumoTurnoTx(
  tx: SqlExecutor,
  empresaId: string,
  turnoId: string
): Promise<ResumoTurnoCaixa> {
  const tRes = await tx.query<{
    id: string;
    terminal_id: string;
    terminal_nome: string;
    operador_id: string;
    operador_nome: string;
    data_referencia: string;
    fundo_abertura_centavos: string;
    status: "aberto" | "fechado";
    aberto_em: string;
    fechado_em: string | null;
    contado_especie_centavos: string | null;
    diferenca_especie_centavos: string | null;
    justificativa_diferenca: string | null;
  }>(
    `SELECT t.id, t.terminal_id, term.nome AS terminal_nome,
            t.operador_id, u.nome AS operador_nome,
            to_char(t.data_referencia, 'YYYY-MM-DD') AS data_referencia,
            t.fundo_abertura_centavos, t.status, t.aberto_em, t.fechado_em,
            t.contado_especie_centavos, t.diferenca_especie_centavos, t.justificativa_diferenca
     FROM turnos_caixa t
     JOIN terminais term ON term.empresa_id = t.empresa_id AND term.id = t.terminal_id
     JOIN usuarios u ON u.id = t.operador_id
     WHERE t.id = $1`,
    [turnoId]
  );

  const turno = tRes.rows[0];
  if (!turno) {
    throw new ErroDominio("TURNO_NAO_ENCONTRADO", "Turno de caixa não encontrado.", 404);
  }

  const evRes = await tx.query<{ tipo: string; total: string }>(
    `SELECT tipo, COALESCE(SUM(valor_centavos), 0)::text AS total
     FROM eventos_caixa
     WHERE turno_id = $1
     GROUP BY tipo`,
    [turnoId]
  );
  const mapaEventos = new Map(evRes.rows.map((r) => [r.tipo, Number(r.total)]));

  const fundo = Number(turno.fundo_abertura_centavos);
  const vendasEspecie = mapaEventos.get("venda_especie") ?? 0;
  const suprimentos = mapaEventos.get("suprimento") ?? 0;
  const sangrias = mapaEventos.get("sangria") ?? 0;
  const despesas = mapaEventos.get("despesa_gaveta") ?? 0;
  const devolucoes = mapaEventos.get("devolucao_especie") ?? 0;
  const recebParcelas = mapaEventos.get("recebimento_parcela") ?? 0;
  const sinais = mapaEventos.get("sinal_reserva") ?? 0;

  // Fórmula exata especificada na Seção 5 e Caso 12:
  // Esperado em espécie = abertura + entradas líquidas em dinheiro + suprimentos - sangrias - demais saídas em dinheiro
  const esperadoEspecie =
    fundo +
    vendasEspecie +
    recebParcelas +
    sinais +
    suprimentos -
    sangrias -
    despesas -
    devolucoes;

  // Totais por meio de pagamento das vendas concluídas neste turno
  const meiosRes = await tx.query<{ meio: string; total: string }>(
    `SELECT p.meio, COALESCE(SUM(p.valor_centavos), 0)::text AS total
     FROM tentativas_pagamento p
     JOIN vendas v ON v.empresa_id = p.empresa_id AND v.id = p.venda_id
     WHERE v.turno_id = $1
       AND v.status_venda = 'concluida'
       AND p.status = 'aprovada'
     GROUP BY p.meio`,
    [turnoId]
  );

  const totaisPorMeio: Record<string, number> = {
    dinheiro: 0,
    pix_manual: 0,
    pix_integrado: 0,
    debito_externo: 0,
    credito_externo: 0,
    cartao_integrado: 0,
    credito_loja: 0,
    crediario: 0,
  };
  for (const m of meiosRes.rows) {
    totaisPorMeio[m.meio] = Number(m.total);
  }

  const pendPgtoRes = await tx.query<{ total: string }>(
    `SELECT COUNT(*)::text AS total
     FROM tentativas_pagamento p
     JOIN vendas v ON v.empresa_id = p.empresa_id AND v.id = p.venda_id
     WHERE v.turno_id = $1 AND p.status = 'incerto'`,
    [turnoId]
  );
  const pendFiscalRes = await tx.query<{ total: string }>(
    `SELECT COUNT(*)::text AS total
     FROM vendas
     WHERE turno_id = $1
       AND status_venda = 'concluida'
       AND status_fiscal IN ('rejeitado', 'resultado_incerto', 'pendente')`,
    [turnoId]
  );

  const hoje = dataLocalHoje();
  return {
    turnoId: turno.id,
    terminalId: turno.terminal_id,
    terminalNome: turno.terminal_nome,
    operadorId: turno.operador_id,
    operadorNome: turno.operador_nome,
    dataReferencia: turno.data_referencia,
    deDiaAnterior: turno.status === "aberto" && turno.data_referencia < hoje,
    status: turno.status,
    fundoAberturaCentavos: fundo,
    vendasEspecieLiquidoCentavos: vendasEspecie,
    suprimentosCentavos: suprimentos,
    sangriasCentavos: sangrias,
    despesasGavetaCentavos: despesas,
    devolucoesEspecieCentavos: devolucoes,
    recebimentoParcelasEspecieCentavos: recebParcelas,
    esperadoEspecieCentavos: esperadoEspecie,
    totaisPorMeio,
    pagamentosIncertosPendentes: Number(pendPgtoRes.rows[0]?.total ?? 0),
    documentosFiscaisPendentes: Number(pendFiscalRes.rows[0]?.total ?? 0),
    contadoEspecieCentavos:
      turno.contado_especie_centavos !== null ? Number(turno.contado_especie_centavos) : null,
    diferencaEspecieCentavos:
      turno.diferenca_especie_centavos !== null ? Number(turno.diferenca_especie_centavos) : null,
    justificativaDiferenca: turno.justificativa_diferenca,
    abertoEm: turno.aberto_em,
    fechadoEm: turno.fechado_em,
  };
}

export async function obterTurnoAtivoTerminal(
  db: VesteDatabase,
  sessao: ContextoSessao,
  terminalId = sessao.terminalId
): Promise<ResumoTurnoCaixa | null> {
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const res = await tx.query<{ id: string }>(
      `SELECT id FROM turnos_caixa WHERE terminal_id = $1 AND status = 'aberto' LIMIT 1`,
      [terminalId]
    );
    const id = res.rows[0]?.id;
    if (!id) return null;
    return calcularResumoTurnoTx(tx, sessao.empresaId, id);
  });
}

export async function abrirTurno(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: {
    fundoAberturaCentavos: number;
    terminalId?: string;
    dataReferencia?: string;
    observacao?: string;
    chaveIdempotencia?: string;
  }
) {
  exigirPermissao(sessao.papel, "caixa:operar_turno", sessao.permissoesExtras);
  if (!Number.isInteger(input.fundoAberturaCentavos) || input.fundoAberturaCentavos < 0) {
    throw new ErroDominio("FUNDO_INVALIDO", "Informe o fundo de troco inicial (>= R$ 0,00).", 400);
  }

  const terminalId = input.terminalId || sessao.terminalId;
  const dataRef = input.dataReferencia || dataLocalHoje();

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const { resultado } = await executarIdempotente(
      tx,
      sessao.empresaId,
      "abrirTurno",
      input.chaveIdempotencia,
      { terminalId, fundo: input.fundoAberturaCentavos, dataRef },
      async () => {
        const aberto = await tx.query<{ id: string; data_referencia: string }>(
          `SELECT id, to_char(data_referencia, 'YYYY-MM-DD') AS data_referencia
           FROM turnos_caixa
           WHERE terminal_id = $1 AND status = 'aberto'
           FOR UPDATE`,
          [terminalId]
        );
        if (aberto.rows[0]) {
          throw new ErroDominio(
            "TURNO_JA_ABERTO",
            `Este caixa já possui um turno aberto de ${formatarDataBR(aberto.rows[0].data_referencia)}.`,
            409,
            "Confira e feche o turno aberto antes de abrir um novo."
          );
        }

        const turnoId = gerarId("tur");
        await tx.query(
          `INSERT INTO turnos_caixa
             (id, empresa_id, loja_id, terminal_id, operador_id, data_referencia, fundo_abertura_centavos, status)
           VALUES ($1, $2, $3, $4, $5, $6::date, $7, 'aberto')`,
          [
            turnoId,
            sessao.empresaId,
            sessao.lojaId,
            terminalId,
            sessao.usuarioId,
            dataRef,
            input.fundoAberturaCentavos,
          ]
        );

        await tx.query(
          `INSERT INTO eventos_caixa
             (id, empresa_id, turno_id, tipo, valor_centavos, sinal, motivo, operador_id)
           VALUES ($1, $2, $3, 'abertura', $4, 1, $5, $6)`,
          [
            gerarId("evc"),
            sessao.empresaId,
            turnoId,
            input.fundoAberturaCentavos,
            input.observacao?.trim() || "Abertura de turno com fundo de troco",
            sessao.usuarioId,
          ]
        );

        return calcularResumoTurnoTx(tx, sessao.empresaId, turnoId);
      }
    );
    return resultado;
  });
}

export async function registrarEventoCaixa(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: {
    turnoId: string;
    tipo: "suprimento" | "sangria" | "despesa_gaveta";
    valorCentavos: number;
    motivo: string;
    chaveIdempotencia?: string;
  }
) {
  exigirPermissao(sessao.papel, "caixa:operar_turno", sessao.permissoesExtras);
  if (!Number.isInteger(input.valorCentavos) || input.valorCentavos <= 0) {
    throw new ErroDominio("VALOR_INVALIDO", "Informe um valor maior que R$ 0,00.", 400);
  }
  if (!input.motivo.trim()) {
    throw new ErroDominio(
      "MOTIVO_OBRIGATORIO",
      "Informe o motivo da movimentação de caixa.",
      400
    );
  }

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const { resultado } = await executarIdempotente(
      tx,
      sessao.empresaId,
      "registrarEventoCaixa",
      input.chaveIdempotencia,
      input,
      async () => {
        const t = await tx.query<{ status: string }>(
          `SELECT status FROM turnos_caixa WHERE id = $1 FOR UPDATE`,
          [input.turnoId]
        );
        if (!t.rows[0] || t.rows[0].status !== "aberto") {
          throw new ErroDominio("TURNO_FECHADO", "Não é possível lançar em um turno fechado.", 409);
        }

        const sinal = input.tipo === "suprimento" ? 1 : -1;
        const eventoId = gerarId("evc");
        await tx.query(
          `INSERT INTO eventos_caixa
             (id, empresa_id, turno_id, tipo, valor_centavos, sinal, motivo, operador_id, chave_idempotencia)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            eventoId,
            sessao.empresaId,
            input.turnoId,
            input.tipo,
            input.valorCentavos,
            sinal,
            input.motivo.trim(),
            sessao.usuarioId,
            input.chaveIdempotencia || null,
          ]
        );

        // Despesa paga pela gaveta entra no financeiro já liquidada sem baixar a gaveta duas vezes
        if (input.tipo === "despesa_gaveta") {
          const hoje = dataLocalHoje();
          await tx.query(
            `INSERT INTO titulos_financeiros
               (id, empresa_id, loja_id, tipo, categoria, descricao, origem_tipo, origem_id,
                valor_centavos, valor_pago_centavos, vencimento, competencia, status, pago_em)
             VALUES ($1,$2,$3,'pagar','Despesa de loja',$4,'evento_caixa',$5,$6,$6,$7::date,$7::date,'liquidado',NOW())`,
            [
              gerarId("tit"),
              sessao.empresaId,
              sessao.lojaId,
              input.motivo.trim(),
              eventoId,
              input.valorCentavos,
              hoje,
            ]
          );
        }

        return calcularResumoTurnoTx(tx, sessao.empresaId, input.turnoId);
      }
    );
    return resultado;
  });
}

/**
 * Fechamento de turno (preferencialmente contagem cega para o caixa).
 * Exige justificativa para qualquer diferença e aprovação gerencial acima do limite da empresa.
 */
export async function fecharTurno(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: {
    turnoId: string;
    contadoEspecieCentavos: number;
    contagemNotas?: Record<string, number>;
    justificativaDiferenca?: string;
    aprovadorEmail?: string;
    aprovadorSenhaOuPin?: string;
    chaveIdempotencia?: string;
  }
) {
  exigirPermissao(sessao.papel, "caixa:operar_turno", sessao.permissoesExtras);
  if (!Number.isInteger(input.contadoEspecieCentavos) || input.contadoEspecieCentavos < 0) {
    throw new ErroDominio(
      "CONTAGEM_INVALIDA",
      "Informe o valor contado em dinheiro na gaveta.",
      400
    );
  }

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const { resultado } = await executarIdempotente(
      tx,
      sessao.empresaId,
      "fecharTurno",
      input.chaveIdempotencia,
      { turnoId: input.turnoId, contado: input.contadoEspecieCentavos },
      async () => {
        const lock = await tx.query<{ status: string }>(
          `SELECT status FROM turnos_caixa WHERE id = $1 FOR UPDATE`,
          [input.turnoId]
        );
        if (!lock.rows[0]) {
          throw new ErroDominio("TURNO_NAO_ENCONTRADO", "Turno não encontrado.", 404);
        }
        if (lock.rows[0].status === "fechado") {
          throw new ErroDominio(
            "TURNO_JA_FECHADO",
            "Este turno já foi fechado e seu relatório é imutável.",
            409
          );
        }

        const resumo = await calcularResumoTurnoTx(tx, sessao.empresaId, input.turnoId);
        if (resumo.pagamentosIncertosPendentes > 0) {
          throw new ErroDominio(
            "PAGAMENTO_INCERTO_PENDENTE",
            `Existem ${resumo.pagamentosIncertosPendentes} pagamento(s) com resultado incerto neste turno.`,
            409,
            "Consulte e concilie os pagamentos pendentes antes de fechar o caixa."
          );
        }

        const diferenca = input.contadoEspecieCentavos - resumo.esperadoEspecieCentavos;
        const empRes = await tx.query<{ limite_diferenca_caixa_centavos: string }>(
          `SELECT limite_diferenca_caixa_centavos FROM empresas WHERE id = $1`,
          [sessao.empresaId]
        );
        const limite = Number(empRes.rows[0]?.limite_diferenca_caixa_centavos ?? 1000);

        if (diferenca !== 0 && !input.justificativaDiferenca?.trim()) {
          const tipoDif = diferenca < 0 ? "falta" : "sobra";
          throw new ErroDominio(
            "JUSTIFICATIVA_DIFERENCA_OBRIGATORIA",
            `Há uma ${tipoDif} de ${formatarMoeda(Math.abs(diferenca))} na gaveta (esperado ${formatarMoeda(
              resumo.esperadoEspecieCentavos
            )}, contado ${formatarMoeda(input.contadoEspecieCentavos)}).`,
            422,
            "Explique o motivo da diferença no campo de justificativa antes de concluir o fechamento.",
            {
              esperadoEspecieCentavos: resumo.esperadoEspecieCentavos,
              contadoEspecieCentavos: input.contadoEspecieCentavos,
              diferencaEspecieCentavos: diferenca,
            }
          );
        }

        let aprovadorId: string | null = null;
        if (Math.abs(diferenca) > limite) {
          if (temPermissao(sessao.papel, "caixa:aprovar_diferenca", sessao.permissoesExtras)) {
            aprovadorId = sessao.usuarioId;
          } else {
            const apr = await validarAprovacaoGerencial(tx, {
              empresaId: sessao.empresaId,
              solicitanteId: sessao.usuarioId,
              aprovadorEmail: input.aprovadorEmail ?? "",
              aprovadorSenhaOuPin: input.aprovadorSenhaOuPin ?? "",
              tipo: "diferenca_fechamento_caixa",
              entidadeTipo: "turno_caixa",
              entidadeId: input.turnoId,
              motivo: input.justificativaDiferenca ?? "Diferença no fechamento",
              valorAnterior: formatarMoeda(resumo.esperadoEspecieCentavos),
              valorPosterior: formatarMoeda(input.contadoEspecieCentavos),
            });
            aprovadorId = apr.aprovadorId;
          }
        }

        const resumoImutavel = {
          ...resumo,
          status: "fechado",
          contadoEspecieCentavos: input.contadoEspecieCentavos,
          diferencaEspecieCentavos: diferenca,
          justificativaDiferenca: input.justificativaDiferenca?.trim() || null,
          fechadoPorId: sessao.usuarioId,
          fechadoPorNome: sessao.usuarioNome,
        };

        await tx.query(
          `UPDATE turnos_caixa
           SET status = 'fechado',
               fechado_em = NOW(),
               esperado_especie_centavos = $2,
               contado_especie_centavos = $3,
               diferenca_especie_centavos = $4,
               contagem_notas_json = $5::jsonb,
               justificativa_diferenca = $6,
               aprovado_por = $7,
               resumo_fechamento_json = $8::jsonb
           WHERE id = $1`,
          [
            input.turnoId,
            resumo.esperadoEspecieCentavos,
            input.contadoEspecieCentavos,
            diferenca,
            input.contagemNotas ? JSON.stringify(input.contagemNotas) : null,
            input.justificativaDiferenca?.trim() || null,
            aprovadorId,
            JSON.stringify(resumoImutavel),
          ]
        );

        await tx.query(
          `INSERT INTO auditoria (id, empresa_id, usuario_id, acao, entidade, entidade_id, detalhes_json)
           VALUES ($1, $2, $3, 'fechar_turno', 'turno_caixa', $4, $5::jsonb)`,
          [
            gerarId("aud"),
            sessao.empresaId,
            sessao.usuarioId,
            input.turnoId,
            JSON.stringify({
              esperado: resumo.esperadoEspecieCentavos,
              contado: input.contadoEspecieCentavos,
              diferenca,
            }),
          ]
        );

        return calcularResumoTurnoTx(tx, sessao.empresaId, input.turnoId);
      }
    );
    return resultado;
  });
}

export async function listarHistoricoTurnos(
  db: VesteDatabase,
  sessao: ContextoSessao,
  limite = 20
) {
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const res = await tx.query(
      `SELECT t.id, to_char(t.data_referencia, 'YYYY-MM-DD') AS data_referencia,
              t.status, t.fundo_abertura_centavos, t.esperado_especie_centavos,
              t.contado_especie_centavos, t.diferenca_especie_centavos,
              t.justificativa_diferenca, t.aberto_em, t.fechado_em,
              u.nome AS operador_nome, term.nome AS terminal_nome
       FROM turnos_caixa t
       JOIN usuarios u ON u.id = t.operador_id
       JOIN terminais term ON term.empresa_id = t.empresa_id AND term.id = t.terminal_id
       ORDER BY t.aberto_em DESC
       LIMIT $1`,
      [limite]
    );
    return res.rows;
  });
}
