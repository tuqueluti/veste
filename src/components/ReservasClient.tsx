"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bookmark, PackageCheck, MessageSquare, Plus, X } from "lucide-react";
import type { ContextoSessao } from "@/lib/auth/session";
import type { VarianteComSaldo } from "@/lib/services/catalogo";
import { AppShell } from "./AppShell";
import { BannerFeedback, EstadoVazio, StatusBadge } from "./UiPrimitives";
import {
  apiFetch,
  ErroApiCliente,
  formatarDataCurta,
  formatarDataHoraLocal,
  formatarReais,
} from "@/lib/client/api";

interface ReservaItem {
  id: string;
  varianteId: string;
  quantidade: number;
  nome: string;
  cor: string;
  tamanho: string;
  precoCentavos: number;
}

interface ReservaRow {
  id: string;
  tipo: string;
  codigo_curto: string;
  nome_contato: string;
  telefone_contato: string | null;
  validade_em: string;
  status: string;
  observacoes: string | null;
  responsavel_nome: string;
  vencida: boolean;
  vence_hoje: boolean;
  itens: ReservaItem[] | null;
  textoWhatsapp: string;
}

interface CondicionalItem {
  id: string;
  varianteId: string;
  quantidadeEnviada: number;
  quantidadeVendida: number;
  quantidadeDevolvida: number;
  quantidadeAvariada: number;
  pendente: number;
  precoCentavos: number;
  nome: string;
  cor: string;
  tamanho: string;
}

interface CondicionalRow {
  id: string;
  codigo: string;
  status: string;
  data_retorno_prevista: string;
  termo_entrega: string;
  cliente_nome: string;
  cliente_telefone: string | null;
  aceite_whatsapp: boolean;
  vendedor_nome: string;
  atrasada: boolean;
  itens: CondicionalItem[] | null;
  textoWhatsapp: string;
}

export function ReservasClient({ sessao }: { sessao: ContextoSessao }) {
  const [aba, setAba] = useState<"reservas" | "condicional">("reservas");
  const [reservas, setReservas] = useState<ReservaRow[]>([]);
  const [condicionais, setCondicionais] = useState<CondicionalRow[]>([]);
  const [catalogo, setCatalogo] = useState<VarianteComSaldo[]>([]);
  const [clientes, setClientes] = useState<Array<{ id: string; nome: string }>>([]);
  const [carregando, setCarregando] = useState(true);
  const [feedback, setFeedback] = useState<{
    tipo: "ok" | "erro" | "aviso" | "info";
    titulo: string;
    detalhe?: string;
  } | null>(null);

  // Modal nova condicional
  const [modalCond, setModalCond] = useState(false);
  const [condClienteId, setCondClienteId] = useState("");
  const [condVarianteId, setCondVarianteId] = useState("");
  const [condQtd, setCondQtd] = useState(2);
  const [condDataRetorno, setCondDataRetorno] = useState("2027-01-05");

  // Modal acerto de condicional
  const [condAcerto, setCondAcerto] = useState<CondicionalRow | null>(null);
  const [decisoesAcerto, setDecisoesAcerto] = useState<
    Record<string, { vendida: number; devolvida: number; avariada: number }>
  >({});

  // Prévia WhatsApp (apenas texto pronto para ação humana)
  const [whatsappPrevia, setWhatsappPrevia] = useState<{
    nome: string;
    telefone: string | null;
    texto: string;
  } | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [res, cat, cli] = await Promise.all([
        apiFetch<{ reservas: ReservaRow[]; condicionais: CondicionalRow[] }>("/api/reservas"),
        apiFetch<{ variantes: VarianteComSaldo[] }>("/api/catalogo?disponiveis=1"),
        apiFetch<{ clientes: Array<{ id: string; nome: string }> }>("/api/clientes"),
      ]);
      setReservas(res.reservas);
      setCondicionais(res.condicionais);
      setCatalogo(cat.variantes);
      setClientes(cli.clientes);
      if (cli.clientes[0] && !condClienteId) setCondClienteId(cli.clientes[0].id);
      if (cat.variantes[0] && !condVarianteId) setCondVarianteId(cat.variantes[0].varianteId);
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    } finally {
      setCarregando(false);
    }
  }, [condClienteId, condVarianteId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function liberarReserva(reservaId: string) {
    try {
      await apiFetch("/api/reservas", {
        method: "POST",
        body: JSON.stringify({ acao: "liberar_reserva", reservaId, motivo: "liberada" }),
      });
      await carregar();
      setFeedback({ tipo: "ok", titulo: "Peça devolvida ao estoque disponível na arara." });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message });
      }
    }
  }

  async function criarNovaCondicional(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ codigo: string }>("/api/reservas", {
        method: "POST",
        body: JSON.stringify({
          acao: "criar_condicional",
          clienteId: condClienteId,
          dataRetornoPrevista: condDataRetorno,
          itens: [{ varianteId: condVarianteId, quantidade: condQtd }],
        }),
      });
      setModalCond(false);
      await carregar();
      setFeedback({
        tipo: "ok",
        titulo: `Condicional ${res.codigo} registrada.`,
        detalhe: "As peças saíram para 'Com cliente' com termo de entrega.",
      });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    }
  }

  async function confirmarAcertoCondicional(e: React.FormEvent) {
    e.preventDefault();
    if (!condAcerto) return;
    try {
      const decisoes = Object.entries(decisoesAcerto).map(([condicionalItemId, d]) => ({
        condicionalItemId,
        vendida: d.vendida,
        devolvida: d.devolvida,
        avariada: d.avariada,
      }));
      const res = await apiFetch<{
        status: string;
        pecasAindaComCliente: number;
        totalFaturadoCentavos: number;
      }>("/api/reservas", {
        method: "POST",
        body: JSON.stringify({
          acao: "acertar_condicional",
          condicionalId: condAcerto.id,
          meioPagamento: "pix_manual",
          decisoes,
        }),
      });
      setCondAcerto(null);
      await carregar();
      setFeedback({
        tipo: "ok",
        titulo: `Acerto registrado! Faturado ${formatarReais(res.totalFaturadoCentavos)} · Ainda com cliente: ${res.pecasAindaComCliente}.`,
      });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    }
  }

  return (
    <AppShell
      sessao={sessao}
      titulo="Reservas, Provador e Condicional"
      subtitulo="Acompanhe peças separadas na loja e malinhas com clientes sem perder o controle da grade"
      acoesCabecalho={
        <button
          type="button"
          onClick={() => setModalCond(true)}
          className="inline-flex items-center gap-2 rounded-full bg-[#630FFF] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#762BFF]"
        >
          <Plus className="h-4 w-4" />
          <span>Nova condicional (malinha)</span>
        </button>
      }
    >
      <div className="mx-auto max-w-6xl space-y-4">
        {feedback && (
          <BannerFeedback
            tipo={feedback.tipo}
            titulo={feedback.titulo}
            detalhe={feedback.detalhe}
            onFechar={() => setFeedback(null)}
          />
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setAba("reservas")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold ${
              aba === "reservas"
                ? "bg-[#630FFF] text-white"
                : "border border-white/15 bg-[#251B4C] text-white/90"
            }`}
          >
            <Bookmark className="h-4 w-4" />
            <span>Reservas e Provador ({reservas.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setAba("condicional")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold ${
              aba === "condicional"
                ? "bg-[#630FFF] text-white"
                : "border border-white/15 bg-[#251B4C] text-white/90"
            }`}
          >
            <PackageCheck className="h-4 w-4" />
            <span>Condicional / Malinha ({condicionais.length})</span>
          </button>
        </div>

        {carregando ? (
          <p className="py-10 text-center text-sm text-white/70">Carregando...</p>
        ) : aba === "reservas" ? (
          reservas.length === 0 ? (
            <EstadoVazio
              titulo="Nenhuma reserva ativa"
              descricao="Você pode separar peças diretamente pela sacola em Vender."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {reservas.map((r) => (
                <article key={r.id} className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#630FFF] px-2 py-0.5 text-xs font-bold text-white">
                          {r.codigo_curto}
                        </span>
                        <h2 className="text-sm font-bold">{r.nome_contato}</h2>
                        <StatusBadge
                          tipo={
                            r.status !== "ativa"
                              ? "neutro"
                              : r.vencida
                                ? "erro"
                                : r.vence_hoje
                                  ? "aviso"
                                  : "ok"
                          }
                          texto={
                            r.status !== "ativa"
                              ? r.status
                              : r.vencida
                                ? "Vencida"
                                : r.vence_hoje
                                  ? "Vence hoje"
                                  : "Ativa"
                          }
                        />
                      </div>
                      <p className="mt-1 text-xs text-white/70">
                        Validade: {formatarDataHoraLocal(r.validade_em)} · Resp.: {r.responsavel_nome}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 rounded-xl bg-[#140E2B] p-3 text-xs">
                    {(r.itens ?? []).map((it) => (
                      <div key={it.id} className="flex justify-between">
                        <span>
                          {it.quantidade}x {it.nome} ({it.cor} · {it.tamanho})
                        </span>
                        <span className="tabular-nums font-semibold">
                          {formatarReais(it.precoCentavos * it.quantidade)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {r.status === "ativa" && (
                      <button
                        type="button"
                        onClick={() => liberarReserva(r.id)}
                        className="rounded-xl border border-white/25 bg-[#251B4C] px-3 py-2 text-xs font-bold text-white hover:bg-white/10"
                      >
                        Devolver ao estoque
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setWhatsappPrevia({
                          nome: r.nome_contato,
                          telefone: r.telefone_contato,
                          texto: r.textoWhatsapp,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-[#251B4C] px-3 py-2 text-xs font-semibold"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Texto WhatsApp</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )
        ) : condicionais.length === 0 ? (
          <EstadoVazio
            titulo="Nenhuma condicional aberta"
            descricao="Clique em 'Nova condicional (malinha)' para registrar peças saindo com uma cliente."
          />
        ) : (
          <div className="space-y-3">
            {condicionais.map((c) => (
              <article key={c.id} className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-[#630FFF] px-2 py-0.5 text-xs font-bold text-white">
                        {c.codigo}
                      </span>
                      <h2 className="text-sm font-bold">{c.cliente_nome}</h2>
                      <StatusBadge
                        tipo={c.status === "encerrada" ? "ok" : c.atrasada ? "erro" : "aviso"}
                        texto={c.atrasada ? "Atrasada" : c.status}
                      />
                    </div>
                    <p className="mt-0.5 text-xs text-white/70">
                      Retorno previsto: {formatarDataCurta(c.data_retorno_prevista)} · Vendedora:{" "}
                      {c.vendedor_nome}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {c.status !== "encerrada" && (
                      <button
                        type="button"
                        onClick={() => {
                          setCondAcerto(c);
                          const init: Record<
                            string,
                            { vendida: number; devolvida: number; avariada: number }
                          > = {};
                          for (const it of c.itens ?? []) {
                            init[it.id] = { vendida: 0, devolvida: 0, avariada: 0 };
                          }
                          setDecisoesAcerto(init);
                        }}
                        className="rounded-full bg-[#630FFF] px-3.5 py-2 text-xs font-bold text-white"
                      >
                        Acertar condicional
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setWhatsappPrevia({
                          nome: c.cliente_nome,
                          telefone: c.cliente_telefone,
                          texto: c.textoWhatsapp,
                        })
                      }
                      className="rounded-xl border border-white/25 bg-[#251B4C] px-3 py-2 text-xs font-semibold"
                    >
                      Texto WhatsApp
                    </button>
                  </div>
                </div>

                <div className="mt-3 space-y-1 rounded-xl bg-[#140E2B] p-3 text-xs">
                  {(c.itens ?? []).map((it) => (
                    <div key={it.id} className="flex flex-wrap justify-between gap-2">
                      <span>
                        {it.nome} ({it.cor} · {it.tamanho}) — Enviadas: {it.quantidadeEnviada}
                      </span>
                      <span className="font-semibold text-white/90">
                        Ficou: {it.quantidadeVendida} · Voltou: {it.quantidadeDevolvida} · Avariada:{" "}
                        {it.quantidadeAvariada} · Pendente: {it.pendente}
                      </span>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Modal Nova Condicional */}
      {modalCond && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <form onSubmit={criarNovaCondicional} className="w-full max-w-md space-y-3 rounded-2xl bg-[#251B4C] p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Registrar saída em condicional</h3>
              <button type="button" onClick={() => setModalCond(false)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Cliente identificada</label>
              <select
                required
                value={condClienteId}
                onChange={(e) => setCondClienteId(e.target.value)}
                className="w-full rounded-xl border border-white/25 bg-[#251B4C] px-3 text-sm"
              >
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Peça</label>
              <select
                required
                value={condVarianteId}
                onChange={(e) => setCondVarianteId(e.target.value)}
                className="w-full rounded-xl border border-white/25 bg-[#251B4C] px-3 text-sm"
              >
                {catalogo.map((v) => (
                  <option key={v.varianteId} value={v.varianteId}>
                    {v.modeloNome} ({v.corNome} · {v.tamanho}) — {v.disponivel} livre
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Quantidade</label>
                <input
                  type="number"
                  min={1}
                  value={condQtd}
                  onChange={(e) => setCondQtd(Math.max(1, Number(e.target.value)))}
                  className="w-full rounded-xl border border-white/25 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Data combinada</label>
                <input
                  type="date"
                  required
                  value={condDataRetorno}
                  onChange={(e) => setCondDataRetorno(e.target.value)}
                  className="w-full rounded-xl border border-white/25 px-3 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full rounded-full bg-[#630FFF] py-3 text-sm font-bold text-white"
            >
              Emitir termo e transferir para &quot;Com cliente&quot;
            </button>
          </form>
        </div>
      )}

      {/* Modal Acerto de Condicional */}
      {condAcerto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <form
            onSubmit={confirmarAcertoCondicional}
            className="w-full max-w-lg space-y-3 rounded-2xl bg-[#251B4C] p-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                Acertar malinha {condAcerto.codigo} · {condAcerto.cliente_nome}
              </h3>
              <button type="button" onClick={() => setCondAcerto(null)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            {(condAcerto.itens ?? [])
              .filter((it) => it.pendente > 0)
              .map((it) => {
                const d = decisoesAcerto[it.id] ?? { vendida: 0, devolvida: 0, avariada: 0 };
                return (
                  <div key={it.id} className="rounded-xl border border-white/15 bg-[#140E2B] p-3 text-xs">
                    <p className="font-bold">
                      {it.nome} ({it.cor} · {it.tamanho}) — {it.pendente} pendente(s)
                    </p>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold">Ficou (vender)</label>
                        <input
                          type="number"
                          min={0}
                          max={it.pendente}
                          value={d.vendida}
                          onChange={(e) =>
                            setDecisoesAcerto((p) => ({
                              ...p,
                              [it.id]: { ...d, vendida: Number(e.target.value) },
                            }))
                          }
                          className="w-full rounded-lg border border-white/25 bg-[#251B4C] px-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold">Voltou (arara)</label>
                        <input
                          type="number"
                          min={0}
                          max={it.pendente}
                          value={d.devolvida}
                          onChange={(e) =>
                            setDecisoesAcerto((p) => ({
                              ...p,
                              [it.id]: { ...d, devolvida: Number(e.target.value) },
                            }))
                          }
                          className="w-full rounded-lg border border-white/25 bg-[#251B4C] px-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold">Avariada</label>
                        <input
                          type="number"
                          min={0}
                          max={it.pendente}
                          value={d.avariada}
                          onChange={(e) =>
                            setDecisoesAcerto((p) => ({
                              ...p,
                              [it.id]: { ...d, avariada: Number(e.target.value) },
                            }))
                          }
                          className="w-full rounded-lg border border-white/25 bg-[#251B4C] px-2 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            <button
              type="submit"
              className="w-full rounded-full bg-[#630FFF] py-3 text-sm font-bold text-white"
            >
              Confirmar acerto
            </button>
          </form>
        </div>
      )}

      {/* Modal Prévia WhatsApp (sem disparo automático!) */}
      {whatsappPrevia && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-[#251B4C] p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Prévia para WhatsApp</h3>
              <button type="button" onClick={() => setWhatsappPrevia(null)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-white/70">
              O Veste não envia mensagens sozinho. Copie o texto abaixo para falar com{" "}
              <strong>{whatsappPrevia.nome}</strong> ({whatsappPrevia.telefone ?? "sem telefone"}).
            </p>
            <textarea
              readOnly
              rows={4}
              value={whatsappPrevia.texto}
              className="w-full rounded-xl border border-white/25 bg-[#140E2B] p-3 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(whatsappPrevia.texto);
                setFeedback({ tipo: "ok", titulo: "Mensagem copiada para a área de transferência." });
                setWhatsappPrevia(null);
              }}
              className="w-full rounded-full bg-[#630FFF] py-3 text-sm font-bold text-white"
            >
              Copiar mensagem
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
