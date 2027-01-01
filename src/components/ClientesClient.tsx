"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, UserPlus, CheckCircle2, ShieldAlert, X } from "lucide-react";
import type { ContextoSessao } from "@/lib/auth/session";
import { AppShell } from "./AppShell";
import { BannerFeedback, StatusBadge } from "./UiPrimitives";
import {
  apiFetch,
  ErroApiCliente,
  formatarDataCurta,
  formatarReais,
  parseValorInputBR,
} from "@/lib/client/api";

interface ClienteRow {
  id: string;
  nome: string;
  telefone: string | null;
  tamanhos_preferidos: string | null;
  aceite_whatsapp: boolean;
  limite_crediario_centavos: string;
  credito_disponivel_centavos: string;
  crediario_aberto_centavos: string;
  total_compras: string;
  anonimizado_em: string | null;
}

interface ParcelaRow {
  id: string;
  cliente_id: string;
  cliente_nome: string;
  numero_sequencial: number;
  numero_parcela: number;
  total_parcelas: number;
  valor_original_centavos: string;
  valor_pago_centavos: string;
  vencimento: string;
  status: string;
}

export function ClientesClient({ sessao }: { sessao: ContextoSessao }) {
  const [busca, setBusca] = useState("");
  const [clientes, setClientes] = useState<ClienteRow[]>([]);
  const [parcelas, setParcelas] = useState<ParcelaRow[]>([]);
  const [modalNovo, setModalNovo] = useState(false);
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [tamanhos, setTamanhos] = useState("");
  const [limiteInput, setLimiteInput] = useState("500,00");
  const [aceiteWpp, setAceiteWpp] = useState(false);
  const [feedback, setFeedback] = useState<{
    tipo: "ok" | "erro" | "aviso" | "info";
    titulo: string;
    detalhe?: string;
  } | null>(null);

  const carregar = useCallback(async (q = busca) => {
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
      const res = await apiFetch<{ clientes: ClienteRow[]; parcelas: ParcelaRow[] }>(
        `/api/clientes${qs}`
      );
      setClientes(res.clientes);
      setParcelas(res.parcelas);
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message });
      }
    }
  }, [busca]);

  useEffect(() => {
    carregar("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function cadastrar(e: React.FormEvent) {
    e.preventDefault();
    try {
      const limite = limiteInput.trim() ? parseValorInputBR(limiteInput) : 0;
      await apiFetch("/api/clientes", {
        method: "POST",
        body: JSON.stringify({
          acao: "cadastrar",
          nome,
          telefone,
          tamanhosPreferidos: tamanhos,
          aceiteWhatsapp: aceiteWpp,
          limiteCrediarioCentavos: limite,
        }),
      });
      setModalNovo(false);
      setNome("");
      setTelefone("");
      setTamanhos("");
      await carregar("");
      setFeedback({ tipo: "ok", titulo: "Cliente cadastrada com sucesso." });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    }
  }

  async function receberParcela(p: ParcelaRow, meio: "dinheiro" | "pix_manual") {
    const saldo = Number(p.valor_original_centavos) - Number(p.valor_pago_centavos);
    try {
      await apiFetch("/api/clientes", {
        method: "POST",
        body: JSON.stringify({
          acao: "baixar_parcela",
          parcelaId: p.id,
          valorCentavos: saldo,
          meio,
        }),
      });
      await carregar();
      setFeedback({
        tipo: "ok",
        titulo: `Parcela ${p.numero_parcela}/${p.total_parcelas} recebida (${formatarReais(saldo)}).`,
      });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    }
  }

  async function anonimizarLgpd(clienteId: string) {
    try {
      await apiFetch("/api/clientes", {
        method: "POST",
        body: JSON.stringify({ acao: "anonimizar_lgpd", clienteId }),
      });
      await carregar();
      setFeedback({
        tipo: "ok",
        titulo: "Dados pessoais anonimizados (LGPD), preservando documentos fiscais obrigatórios.",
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
      titulo="Clientes e Crediário"
      subtitulo="Busca por nome ou telefone, tamanhos preferidos, créditos de troca e parcelas"
      acoesCabecalho={
        <button
          type="button"
          onClick={() => setModalNovo(true)}
          className="inline-flex items-center gap-2 rounded-full bg-[#630FFF] px-4 py-2.5 text-xs font-bold text-white"
        >
          <UserPlus className="h-4 w-4" />
          <span>Cadastrar cliente</span>
        </button>
      }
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

        <form
          onSubmit={(e) => {
            e.preventDefault();
            carregar(busca);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/70" />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar cliente por nome ou telefone..."
              className="w-full rounded-xl border border-white/25 bg-[#251B4C] pl-10 pr-4 text-sm"
            />
          </div>
          <button type="submit" className="rounded-full bg-[#630FFF] px-4 text-sm font-semibold text-white">
            Buscar
          </button>
        </form>

        <div className="grid gap-3 md:grid-cols-2">
          {clientes.map((c) => (
            <article key={c.id} className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">{c.nome}</h2>
                  <p className="text-xs text-white/70">
                    {c.telefone ?? "Sem telefone"} · {c.tamanhos_preferidos ?? "Tamanhos não informados"}
                  </p>
                </div>
                <StatusBadge
                  tipo={c.aceite_whatsapp ? "ok" : "neutro"}
                  texto={c.aceite_whatsapp ? "WhatsApp autorizado" : "Sem aceite marketing"}
                />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[#140E2B] p-3 text-xs">
                <div>
                  <p className="text-white/70">Compras</p>
                  <p className="tabular-nums font-bold">{c.total_compras}</p>
                </div>
                <div>
                  <p className="text-white/70">Crédito loja</p>
                  <p className="tabular-nums font-bold text-[#6EE7B7]">
                    {formatarReais(Number(c.credito_disponivel_centavos))}
                  </p>
                </div>
                <div>
                  <p className="text-white/70">Crediário aberto</p>
                  <p className="tabular-nums font-bold text-[#FCD34D]">
                    {formatarReais(Number(c.crediario_aberto_centavos))}
                  </p>
                </div>
              </div>
              {!c.anonimizado_em && (sessao.papel === "gerente" || sessao.papel === "proprietario") && (
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => anonimizarLgpd(c.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white/70 hover:bg-[#4A1428] hover:text-[#FDA4AF]"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>Anonimizar (LGPD)</span>
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>

        {/* Parcelas do crediário */}
        <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
          <h2 className="mb-3 text-base font-bold">Parcelas do crediário da loja</h2>
          {parcelas.length === 0 ? (
            <p className="text-xs text-white/70">Nenhuma parcela de crediário lançada ainda.</p>
          ) : (
            <div className="space-y-2">
              {parcelas.map((p) => {
                const saldo = Number(p.valor_original_centavos) - Number(p.valor_pago_centavos);
                return (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#140E2B] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold">
                        {p.cliente_nome} · Venda #{p.numero_sequencial} (Parcela {p.numero_parcela}/
                        {p.total_parcelas})
                      </p>
                      <p className="text-white/70">
                        Vencimento: {formatarDataCurta(p.vencimento)} · Valor:{" "}
                        <strong className="tabular-nums">
                          {formatarReais(Number(p.valor_original_centavos))}
                        </strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        tipo={p.status === "paga" ? "ok" : "aviso"}
                        texto={p.status}
                      />
                      {p.status !== "paga" && saldo > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => receberParcela(p, "pix_manual")}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#630FFF] px-2.5 text-xs font-bold text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Receber Pix</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => receberParcela(p, "dinheiro")}
                            className="min-h-[36px] rounded-lg border border-white/25 bg-[#251B4C] px-2.5 text-xs font-bold"
                          >
                            Dinheiro
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {modalNovo && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <form onSubmit={cadastrar} className="w-full max-w-md space-y-3 rounded-2xl bg-[#251B4C] p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Cadastro rápido de cliente</h3>
              <button type="button" onClick={() => setModalNovo(false)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Nome completo"
              className="w-full rounded-xl border border-white/25 px-3 text-sm"
            />
            <input
              value={telefone}
              onChange={(e) => setTelefone(e.target.value)}
              placeholder="Telefone / WhatsApp (ex.: (48) 99999-0000)"
              className="w-full rounded-xl border border-white/25 px-3 text-sm"
            />
            <input
              value={tamanhos}
              onChange={(e) => setTamanhos(e.target.value)}
              placeholder="Tamanhos preferidos (ex.: Calça 40 · Blusa M)"
              className="w-full rounded-xl border border-white/25 px-3 text-sm"
            />
            <div>
              <label className="mb-1 block text-xs font-semibold">Limite crediário (R$)</label>
              <input
                value={limiteInput}
                onChange={(e) => setLimiteInput(e.target.value)}
                className="tabular-nums w-full rounded-xl border border-white/25 px-3 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={aceiteWpp}
                onChange={(e) => setAceiteWpp(e.target.checked)}
                className="h-4 w-4 min-h-0"
              />
              <span>Cliente autorizou contato por WhatsApp (separado da identificação fiscal)</span>
            </label>
            <button
              type="submit"
              className="w-full rounded-full bg-[#630FFF] py-3 text-sm font-bold text-white"
            >
              Salvar cliente
            </button>
          </form>
        </div>
      )}
    </AppShell>
  );
}
