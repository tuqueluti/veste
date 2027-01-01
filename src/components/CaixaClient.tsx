"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Wallet, ArrowDownCircle, ArrowUpCircle, Lock, AlertTriangle } from "lucide-react";
import type { ContextoSessao } from "@/lib/auth/session";
import type { ResumoTurnoCaixa } from "@/lib/services/caixa";
import { AppShell } from "./AppShell";
import { BannerFeedback, StatusBadge } from "./UiPrimitives";
import {
  apiFetch,
  ErroApiCliente,
  formatarDataCurta,
  formatarDataHoraLocal,
  formatarReais,
  parseValorInputBR,
} from "@/lib/client/api";

const DENOMINACOES = [
  { label: "R$ 200", centavos: 20000 },
  { label: "R$ 100", centavos: 10000 },
  { label: "R$ 50", centavos: 5000 },
  { label: "R$ 20", centavos: 2000 },
  { label: "R$ 10", centavos: 1000 },
  { label: "R$ 5", centavos: 500 },
  { label: "R$ 2", centavos: 200 },
  { label: "R$ 1", centavos: 100 },
  { label: "R$ 0,50", centavos: 50 },
  { label: "R$ 0,25", centavos: 25 },
  { label: "R$ 0,10", centavos: 10 },
  { label: "R$ 0,05", centavos: 5 },
];

export function CaixaClient({ sessao }: { sessao: ContextoSessao }) {
  const [turno, setTurno] = useState<ResumoTurnoCaixa | null>(null);
  const [podeVerEsperado, setPodeVerEsperado] = useState(false);
  const [historico, setHistorico] = useState<Array<Record<string, unknown>>>([]);
  const [carregando, setCarregando] = useState(true);
  const [feedback, setFeedback] = useState<{
    tipo: "ok" | "erro" | "aviso" | "info";
    titulo: string;
    detalhe?: string;
  } | null>(null);

  // Abertura
  const [fundoInput, setFundoInput] = useState("100,00");

  // Evento (suprimento / sangria / despesa)
  const [eventoTipo, setEventoTipo] = useState<"suprimento" | "sangria" | "despesa_gaveta">("sangria");
  const [eventoValor, setEventoValor] = useState("");
  const [eventoMotivo, setEventoMotivo] = useState("");

  // Fechamento (contagem de notas/moedas ou valor direto)
  const [notas, setNotas] = useState<Record<string, number>>({});
  const [contadoManual, setContadoManual] = useState("");
  const [justificativa, setJustificativa] = useState("");
  const [aprovadorEmail, setAprovadorEmail] = useState("");
  const [aprovadorSenha, setAprovadorSenha] = useState("");
  const [diferencaDetectada, setDiferencaDetectada] = useState<{
    esperado: number;
    contado: number;
    diferenca: number;
  } | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await apiFetch<{
        turnoAtivo: ResumoTurnoCaixa | null;
        podeVerEsperado: boolean;
        historico: Array<Record<string, unknown>>;
      }>("/api/caixa");
      setTurno(res.turnoAtivo);
      setPodeVerEsperado(res.podeVerEsperado);
      setHistorico(res.historico);
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const totalNotasCentavos = DENOMINACOES.reduce(
    (acc, d) => acc + (notas[d.label] ?? 0) * d.centavos,
    0
  );

  async function abrirNovoTurno(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      const fundo = parseValorInputBR(fundoInput);
      await apiFetch("/api/caixa", {
        method: "POST",
        body: JSON.stringify({ acao: "abrir", fundoAberturaCentavos: fundo }),
      });
      await carregar();
      setFeedback({ tipo: "ok", titulo: "Turno aberto com sucesso. Caixa liberado para vendas." });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      } else if (err instanceof Error) {
        setFeedback({ tipo: "erro", titulo: err.message });
      }
    }
  }

  async function lancarMovimento(e: React.FormEvent) {
    e.preventDefault();
    if (!turno) return;
    setFeedback(null);
    try {
      const valor = parseValorInputBR(eventoValor);
      await apiFetch("/api/caixa", {
        method: "POST",
        body: JSON.stringify({
          acao: "evento",
          turnoId: turno.turnoId,
          tipo: eventoTipo,
          valorCentavos: valor,
          motivo: eventoMotivo,
        }),
      });
      setEventoValor("");
      setEventoMotivo("");
      await carregar();
      setFeedback({ tipo: "ok", titulo: "Movimentação de gaveta registrada." });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      } else if (err instanceof Error) {
        setFeedback({ tipo: "erro", titulo: err.message });
      }
    }
  }

  async function enviarFechamento(e: React.FormEvent) {
    e.preventDefault();
    if (!turno) return;
    setFeedback(null);
    try {
      const contado = contadoManual.trim()
        ? parseValorInputBR(contadoManual)
        : totalNotasCentavos;

      const res = await apiFetch<ResumoTurnoCaixa>("/api/caixa", {
        method: "POST",
        body: JSON.stringify({
          acao: "fechar",
          turnoId: turno.turnoId,
          contadoEspecieCentavos: contado,
          contagemNotas: notas,
          justificativaDiferenca: justificativa || undefined,
          aprovadorEmail: aprovadorEmail || undefined,
          aprovadorSenhaOuPin: aprovadorSenha || undefined,
        }),
      });

      setDiferencaDetectada(null);
      setContadoManual("");
      setNotas({});
      setJustificativa("");
      await carregar();
      setFeedback({
        tipo: "ok",
        titulo: `Caixa fechado! Esperado ${formatarReais(
          res.esperadoEspecieCentavos
        )} · Contado ${formatarReais(res.contadoEspecieCentavos ?? 0)} · Diferença ${formatarReais(
          res.diferencaEspecieCentavos ?? 0
        )}.`,
        detalhe: "Relatório imutável gravado no histórico abaixo.",
      });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        if (err.codigo === "JUSTIFICATIVA_DIFERENCA_OBRIGATORIA" && err.detalhes) {
          setDiferencaDetectada({
            esperado: Number(err.detalhes.esperadoEspecieCentavos ?? 0),
            contado: Number(err.detalhes.contadoEspecieCentavos ?? 0),
            diferenca: Number(err.detalhes.diferencaEspecieCentavos ?? 0),
          });
        }
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      } else if (err instanceof Error) {
        setFeedback({ tipo: "erro", titulo: err.message });
      }
    }
  }

  return (
    <AppShell
      sessao={sessao}
      titulo="Caixa e Conferência"
      subtitulo={`${sessao.terminalNome} · Fórmula física transparente e fechamento imutável`}
    >
      <div className="mx-auto max-w-6xl space-y-5">
        {feedback && (
          <BannerFeedback
            tipo={feedback.tipo}
            titulo={feedback.titulo}
            detalhe={feedback.detalhe}
            onFechar={() => setFeedback(null)}
          />
        )}

        {carregando ? (
          <p className="py-10 text-center text-sm text-white/70">Carregando situação do caixa...</p>
        ) : !turno ? (
          <form
            onSubmit={abrirNovoTurno}
            className="max-w-md space-y-4 rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-6"
          >
            <div className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-[#38D9F5]" />
              <h2 className="text-lg font-bold">Abrir turno de caixa</h2>
            </div>
            <p className="text-xs text-white/70">
              Informe o dinheiro físico que começa na gaveta (fundo de troco).
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold">Fundo de troco (R$)</label>
              <input
                required
                value={fundoInput}
                onChange={(e) => setFundoInput(e.target.value)}
                className="tabular-nums w-full rounded-xl border border-white/25 px-3 text-base font-bold"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-full bg-white py-3 text-sm font-bold text-[#630FFF] transition hover:bg-[#630FFF] hover:text-white"
            >
              Abrir caixa agora
            </button>
          </form>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Coluna 1: Resumo do turno e movimentações de gaveta */}
            <div className="space-y-4">
              {turno.deDiaAnterior && (
                <BannerFeedback
                  tipo="aviso"
                  titulo={`Turno aberto do dia anterior (${formatarDataCurta(turno.dataReferencia)})`}
                  detalhe="Confira e feche este turno antes de realizar vendas de hoje."
                />
              )}

              <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold">Turno aberto</h2>
                    <p className="text-xs text-white/70">
                      Operador: {turno.operadorNome} · Data {formatarDataCurta(turno.dataReferencia)}
                    </p>
                  </div>
                  <StatusBadge tipo="ok" texto="Em operação" />
                </div>

                {/* Detalhamento da gaveta (Pergunta 4: Por que o dinheiro está diferente?) */}
                <dl className="space-y-2 rounded-xl bg-[#140E2B] p-3.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-white/70">(+) Fundo de abertura</dt>
                    <dd className="tabular-nums font-semibold">
                      {formatarReais(turno.fundoAberturaCentavos)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-white/70">(+) Vendas líquidas em espécie</dt>
                    <dd className="tabular-nums font-semibold">
                      {formatarReais(turno.vendasEspecieLiquidoCentavos)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-white/70">(+) Suprimentos</dt>
                    <dd className="tabular-nums font-semibold">
                      {formatarReais(turno.suprimentosCentavos)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-white/70">(-) Sangrias e despesas</dt>
                    <dd className="tabular-nums font-semibold text-[#FDA4AF]">
                      -{formatarReais(turno.sangriasCentavos + turno.despesasGavetaCentavos)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-white/70">(-) Devoluções em dinheiro</dt>
                    <dd className="tabular-nums font-semibold text-[#FDA4AF]">
                      -{formatarReais(turno.devolucoesEspecieCentavos)}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-white/15 pt-2 text-sm font-bold">
                    <dt>Esperado em dinheiro na gaveta</dt>
                    <dd className="tabular-nums text-[#38D9F5]">
                      {podeVerEsperado && turno.esperadoEspecieCentavos !== null
                        ? formatarReais(turno.esperadoEspecieCentavos)
                        : "Contagem cega (revelado ao enviar)"}
                    </dd>
                  </div>
                </dl>

                {/* Outros meios separados — recebível de cartão/Pix não é gaveta */}
                <div className="mt-4">
                  <p className="mb-2 text-xs font-bold text-white/90">
                    Outros meios no turno (separados da gaveta)
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {Object.entries(turno.totaisPorMeio)
                      .filter(([k]) => k !== "dinheiro")
                      .map(([meio, val]) => (
                        <div
                          key={meio}
                          className="flex justify-between rounded-lg border border-white/15 px-2.5 py-1.5"
                        >
                          <span className="capitalize text-white/70">
                            {meio.replace(/_/g, " ")}
                          </span>
                          <span className="tabular-nums font-semibold">{formatarReais(val)}</span>
                        </div>
                      ))}
                  </div>
                </div>
              </section>

              {/* Suprimento / Sangria / Despesa */}
              <form
                onSubmit={lancarMovimento}
                className="space-y-3 rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5"
              >
                <h3 className="text-sm font-bold">Reforçar ou retirar da gaveta</h3>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setEventoTipo("suprimento")}
                    className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold ${
                      eventoTipo === "suprimento"
                        ? "border-[#630FFF] bg-[#40077C] text-white"
                        : "border-white/25"
                    }`}
                  >
                    <ArrowUpCircle className="h-3.5 w-3.5" />
                    <span>Reforço</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEventoTipo("sangria")}
                    className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold ${
                      eventoTipo === "sangria"
                        ? "border-[#630FFF] bg-[#40077C] text-white"
                        : "border-white/25"
                    }`}
                  >
                    <ArrowDownCircle className="h-3.5 w-3.5" />
                    <span>Sangria</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEventoTipo("despesa_gaveta")}
                    className={`rounded-xl border py-2 text-xs font-bold ${
                      eventoTipo === "despesa_gaveta"
                        ? "border-[#630FFF] bg-[#40077C] text-white"
                        : "border-white/25"
                    }`}
                  >
                    Despesa
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    required
                    value={eventoValor}
                    onChange={(e) => setEventoValor(e.target.value)}
                    placeholder="Valor (ex.: 50,00)"
                    className="tabular-nums rounded-xl border border-white/25 px-3 text-sm"
                  />
                  <input
                    required
                    value={eventoMotivo}
                    onChange={(e) => setEventoMotivo(e.target.value)}
                    placeholder="Motivo (ex.: Depósito cofre)"
                    className="rounded-xl border border-white/25 px-3 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-full bg-[#630FFF] py-2.5 text-xs font-bold text-white"
                >
                  Registrar movimentação
                </button>
              </form>
            </div>

            {/* Coluna 2: Fechamento cego com contagem de notas e moedas */}
            <form
              onSubmit={enviarFechamento}
              className="space-y-4 rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold">Conferir e fechar caixa</h2>
                <Lock className="h-4 w-4 text-[#38D9F5]" />
              </div>

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {DENOMINACOES.map((d) => (
                  <div key={d.label} className="rounded-xl border border-white/15 bg-[#140E2B] p-2">
                    <label className="block text-[11px] font-bold text-white/90">{d.label}</label>
                    <input
                      type="number"
                      min={0}
                      value={notas[d.label] ?? ""}
                      onChange={(e) =>
                        setNotas((prev) => ({
                          ...prev,
                          [d.label]: Math.max(0, parseInt(e.target.value || "0", 10)),
                        }))
                      }
                      placeholder="0"
                      className="tabular-nums mt-1 w-full rounded-lg border border-white/25 bg-[#251B4C] px-2 text-sm"
                    />
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-white/15 bg-[#140E2B] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span>Soma das notas e moedas:</span>
                  <span className="tabular-nums text-sm font-bold text-[#38D9F5]">
                    {formatarReais(totalNotasCentavos)}
                  </span>
                </div>
                <div className="mt-2">
                  <label className="mb-1 block text-xs font-semibold">
                    Ou digite o total contado em dinheiro (R$)
                  </label>
                  <input
                    value={contadoManual}
                    onChange={(e) => setContadoManual(e.target.value)}
                    placeholder={(totalNotasCentavos / 100).toFixed(2).replace(".", ",")}
                    className="tabular-nums w-full rounded-xl border border-white/25 bg-[#251B4C] px-3 text-sm font-bold"
                  />
                </div>
              </div>

              {diferencaDetectada && (
                <div className="rounded-xl border border-[#8A5A1A] bg-[#3F2A10] p-3 text-xs text-[#FCD34D]">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="h-4 w-4" />
                    <span>
                      Diferença detectada: {formatarReais(diferencaDetectada.diferenca)}
                    </span>
                  </div>
                  <p className="mt-1">
                    Esperado {formatarReais(diferencaDetectada.esperado)} vs Contado{" "}
                    {formatarReais(diferencaDetectada.contado)}. Explique o motivo abaixo (nunca zeramos
                    a diferença artificialmente).
                  </p>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Justificativa de diferença (obrigatória se sobrar ou faltar dinheiro)
                </label>
                <input
                  value={justificativa}
                  onChange={(e) => setJustificativa(e.target.value)}
                  placeholder="Ex.: Troco dado a mais / moeda faltante"
                  className="w-full rounded-xl border border-white/25 px-3 text-sm"
                />
              </div>

              <details className="rounded-xl border border-white/15 bg-[#140E2B] p-3">
                <summary className="cursor-pointer text-xs font-semibold">
                  Aprovação gerencial (acima do limite de diferença)
                </summary>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <input
                    type="email"
                    value={aprovadorEmail}
                    onChange={(e) => setAprovadorEmail(e.target.value)}
                    placeholder="E-mail da gerência"
                    className="rounded-lg border border-white/25 bg-[#251B4C] px-3 text-xs"
                  />
                  <input
                    type="password"
                    value={aprovadorSenha}
                    onChange={(e) => setAprovadorSenha(e.target.value)}
                    placeholder="Senha ou PIN"
                    className="rounded-lg border border-white/25 bg-[#251B4C] px-3 text-xs"
                  />
                </div>
              </details>

              <button
                type="submit"
                className="w-full rounded-full bg-white py-3.5 text-sm font-bold text-[#630FFF] transition hover:bg-[#630FFF] hover:text-white"
              >
                Conferir e fechar caixa
              </button>
            </form>
          </div>
        )}

        {/* Histórico imutável de fechamentos */}
        <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
          <h2 className="mb-3 text-base font-bold">Histórico de turnos</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/15 text-white/70">
                  <th className="py-2">Data</th>
                  <th className="py-2">Terminal / Operador</th>
                  <th className="py-2">Status</th>
                  <th className="py-2 text-right">Esperado</th>
                  <th className="py-2 text-right">Contado</th>
                  <th className="py-2 text-right">Diferença</th>
                </tr>
              </thead>
              <tbody>
                {historico.map((h) => (
                  <tr key={String(h.id)} className="border-b border-white/10">
                    <td className="py-2.5">{formatarDataCurta(String(h.data_referencia))}</td>
                    <td className="py-2.5">
                      <p className="font-semibold">{String(h.terminal_nome)}</p>
                      <p className="text-[11px] text-white/70">
                        {String(h.operador_nome)} · {formatarDataHoraLocal(String(h.aberto_em))}
                      </p>
                    </td>
                    <td className="py-2.5">
                      <StatusBadge
                        tipo={h.status === "aberto" ? "ok" : "neutro"}
                        texto={String(h.status)}
                      />
                    </td>
                    <td className="tabular-nums py-2.5 text-right">
                      {h.esperado_especie_centavos !== null
                        ? formatarReais(Number(h.esperado_especie_centavos))
                        : "—"}
                    </td>
                    <td className="tabular-nums py-2.5 text-right">
                      {h.contado_especie_centavos !== null
                        ? formatarReais(Number(h.contado_especie_centavos))
                        : "—"}
                    </td>
                    <td className="tabular-nums py-2.5 text-right font-bold">
                      {h.diferenca_especie_centavos !== null
                        ? formatarReais(Number(h.diferenca_especie_centavos))
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
