"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Search,
  ArrowLeftRight,
  Printer,
  Gift,
  FileWarning,
  X,
  Plus,
  Trash2,
} from "lucide-react";
import type { ContextoSessao } from "@/lib/auth/session";
import type { VarianteComSaldo } from "@/lib/services/catalogo";
import { AppShell } from "./AppShell";
import { BannerFeedback, EstadoVazio, StatusBadge } from "./UiPrimitives";
import {
  apiFetch,
  ErroApiCliente,
  formatarDataHoraLocal,
  formatarReais,
} from "@/lib/client/api";

interface VendaListaItem {
  id: string;
  varianteId: string;
  referencia: string;
  nome: string;
  cor: string;
  tamanho: string;
  codigoInterno: string;
  quantidade: number;
  quantidadeDevolvida: number;
  precoTabelaCentavos: number;
  precoAplicadoCentavos: number;
  totalLiquidoCentavos: number;
  valorUnitarioLiquidoCentavos: number;
}

interface VendaHistorico {
  id: string;
  numero_sequencial: number;
  status_venda: string;
  status_pagamento: string;
  status_fiscal: string;
  subtotal_centavos: string;
  desconto_total_centavos: string;
  total_centavos: string;
  troco_centavos: string;
  criado_em: string;
  vendedor_nome: string;
  cliente_nome: string | null;
  itens: VendaListaItem[] | null;
  pagamentos: Array<{ meio: string; valorCentavos: number; status: string }> | null;
  documento_fiscal: {
    modeloDoc: string;
    numero: number;
    status: string;
    mensagem: string;
  } | null;
}

export function VendasTrocasClient({ sessao }: { sessao: ContextoSessao }) {
  const [busca, setBusca] = useState("");
  const [vendas, setVendas] = useState<VendaHistorico[]>([]);
  const [catalogo, setCatalogo] = useState<VarianteComSaldo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [feedback, setFeedback] = useState<{
    tipo: "ok" | "erro" | "aviso" | "info";
    titulo: string;
    detalhe?: string;
  } | null>(null);

  // Comprovante reimpressão
  const [comprovanteTexto, setComprovanteTexto] = useState<string | null>(null);

  // Modal Troca / Devolução (duas listas: "O que voltou" e "O que a cliente vai levar")
  const [vendaTroca, setVendaTroca] = useState<VendaHistorico | null>(null);
  const [retornosSel, setRetornosSel] = useState<
    Array<{
      vendaItemId: string;
      varianteId: string;
      nome: string;
      cor: string;
      tamanho: string;
      valorUnitarioCentavos: number;
      quantidade: number;
      estadoPeca: "integra" | "defeito";
    }>
  >([]);
  const [saidasSel, setSaidasSel] = useState<
    Array<{
      varianteId: string;
      nome: string;
      cor: string;
      tamanho: string;
      precoCentavos: number;
      quantidade: number;
    }>
  >([]);
  const [buscaNovaPeca, setBuscaNovaPeca] = useState("");
  const [motivoTroca, setMotivoTroca] = useState("Troca de tamanho/modelo");
  const [preferenciaSaldo, setPreferenciaSaldo] = useState<"credito_loja" | "reembolso_dinheiro">("credito_loja");
  const [meioDif, setMeioDif] = useState<"pix_manual" | "dinheiro" | "debito_externo">("pix_manual");

  const carregar = useCallback(async (termo = busca) => {
    setCarregando(true);
    try {
      const qs = termo.trim() ? `?q=${encodeURIComponent(termo.trim())}` : "";
      const [vRes, cRes] = await Promise.all([
        apiFetch<{ vendas: VendaHistorico[] }>(`/api/vendas${qs}`),
        apiFetch<{ variantes: VarianteComSaldo[] }>("/api/catalogo"),
      ]);
      setVendas(vRes.vendas);
      setCatalogo(cRes.variantes);
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    } finally {
      setCarregando(false);
    }
  }, [busca]);

  useEffect(() => {
    carregar("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function reimprimir(vendaId: string, modoPresente = false) {
    try {
      const res = await apiFetch<{ textoComprovante: string }>("/api/vendas", {
        method: "POST",
        body: JSON.stringify({ acao: "reimprimir", vendaId, modoPresente }),
      });
      setComprovanteTexto(res.textoComprovante);
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message });
      }
    }
  }

  async function reemitirFiscal(vendaId: string) {
    try {
      const res = await apiFetch<{ status: string; mensagem: string }>("/api/vendas", {
        method: "POST",
        body: JSON.stringify({ acao: "reemitir_fiscal", vendaId }),
      });
      setFeedback({
        tipo: res.status === "autorizado" ? "ok" : "aviso",
        titulo: res.mensagem,
      });
      await carregar();
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    }
  }

  function abrirModalTroca(v: VendaHistorico) {
    setVendaTroca(v);
    setRetornosSel([]);
    setSaidasSel([]);
    setBuscaNovaPeca("");
    setMotivoTroca("Troca de tamanho/modelo");
  }

  const totalRetornado = retornosSel.reduce(
    (a, r) => a + r.valorUnitarioCentavos * r.quantidade,
    0
  );
  const totalNovo = saidasSel.reduce((a, s) => a + s.precoCentavos * s.quantidade, 0);
  const diferenca = totalNovo - totalRetornado;

  const textoAcaoRodape =
    diferenca > 0
      ? `Cobrar ${formatarReais(diferenca)}`
      : diferenca === 0
        ? "Sem diferença"
        : `Resolver saldo de ${formatarReais(Math.abs(diferenca))}`;

  async function confirmarTroca() {
    if (!vendaTroca || retornosSel.length === 0) return;
    setFeedback(null);
    try {
      const res = await apiFetch<{
        resumoPrincipal: string;
        creditoGerado: { codigo: string; valorCentavos: number } | null;
      }>("/api/trocas", {
        method: "POST",
        body: JSON.stringify({
          acao: "processar",
          vendaOriginalId: vendaTroca.id,
          motivo: motivoTroca,
          retornos: retornosSel.map((r) => ({
            vendaItemId: r.vendaItemId,
            varianteId: r.varianteId,
            quantidade: r.quantidade,
            estadoPeca: r.estadoPeca,
            motivo: r.estadoPeca === "defeito" ? "Defeito informado pela cliente" : motivoTroca,
          })),
          saidas: saidasSel.map((s) => ({
            varianteId: s.varianteId,
            quantidade: s.quantidade,
          })),
          preferenciaSaldoAFavor: preferenciaSaldo,
          meioPagamentoDiferenca: meioDif,
        }),
      });
      setVendaTroca(null);
      await carregar();
      setFeedback({
        tipo: "ok",
        titulo: `Troca/devolução registrada: ${res.resumoPrincipal}`,
        detalhe: res.creditoGerado
          ? `Vale gerado: ${res.creditoGerado.codigo} (${formatarReais(res.creditoGerado.valorCentavos)})`
          : "Estoque e financeiro atualizados automaticamente.",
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
      titulo="Vendas e Trocas"
      subtitulo="Consulte vendas, reimprima comprovantes e resolva trocas sem calculadora"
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
              placeholder="Buscar por número da venda ou nome da cliente..."
              className="w-full rounded-xl border border-white/25 bg-[#251B4C] pl-10 pr-4 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-full bg-[#630FFF] px-4 text-sm font-semibold text-white"
          >
            Buscar
          </button>
        </form>

        {carregando ? (
          <p className="py-10 text-center text-sm text-white/70">Carregando vendas...</p>
        ) : vendas.length === 0 ? (
          <EstadoVazio
            titulo="Nenhuma venda registrada ainda"
            descricao="Conclua sua primeira venda em Vender para vê-la aqui com opção de troca e reimpressão."
          />
        ) : (
          <div className="space-y-3">
            {vendas.map((v) => (
              <article
                key={v.id}
                className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold">Venda #{v.numero_sequencial}</h2>
                      <StatusBadge
                        tipo={v.status_venda === "concluida" ? "ok" : "aviso"}
                        texto={v.status_venda}
                      />
                      <StatusBadge
                        tipo={v.status_pagamento === "pago" ? "ok" : "aviso"}
                        texto={`Pgto: ${v.status_pagamento}`}
                      />
                      <StatusBadge
                        tipo={v.status_fiscal === "autorizado" ? "petroleo" : "erro"}
                        texto={`Fiscal: ${v.status_fiscal}`}
                      />
                    </div>
                    <p className="mt-1 text-xs text-white/70">
                      {formatarDataHoraLocal(v.criado_em)} · Atendimento: {v.vendedor_nome}
                      {v.cliente_nome ? ` · Cliente: ${v.cliente_nome}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="tabular-nums text-lg font-bold text-[#38D9F5]">
                      {formatarReais(Number(v.total_centavos))}
                    </p>
                    {Number(v.desconto_total_centavos) > 0 && (
                      <p className="tabular-nums text-xs text-[#6EE7B7]">
                        Desconto: -{formatarReais(Number(v.desconto_total_centavos))}
                      </p>
                    )}
                  </div>
                </div>

                {/* Itens da venda */}
                {v.itens && v.itens.length > 0 && (
                  <div className="mt-3 divide-y divide-white/10 rounded-xl border border-white/10 bg-[#140E2B] px-3">
                    {v.itens.map((it) => (
                      <div key={it.id} className="flex flex-wrap items-center justify-between py-2 text-xs">
                        <div>
                          <span className="font-semibold">
                            {it.quantidade}x {it.nome}
                          </span>{" "}
                          <span className="text-white/70">
                            ({it.cor} · Tam {it.tamanho})
                          </span>
                          {it.quantidadeDevolvida > 0 && (
                            <span className="ml-2 font-semibold text-[#FCD34D]">
                              · {it.quantidadeDevolvida} devolvida(s)
                            </span>
                          )}
                        </div>
                        <span className="tabular-nums font-semibold">
                          Líquido pago: {formatarReais(it.totalLiquidoCentavos)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  {v.status_venda === "concluida" && (
                    <button
                      type="button"
                      onClick={() => abrirModalTroca(v)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#630FFF] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#762BFF]"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      <span>Trocar ou devolver</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => reimprimir(v.id, false)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-[#251B4C] px-3 py-2 text-xs font-semibold hover:bg-white/10"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>2ª via</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => reimprimir(v.id, true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-[#251B4C] px-3 py-2 text-xs font-semibold hover:bg-white/10"
                  >
                    <Gift className="h-3.5 w-3.5" />
                    <span>Cupom presente</span>
                  </button>
                  {v.status_fiscal !== "autorizado" && v.status_venda === "concluida" && (
                    <button
                      type="button"
                      onClick={() => reemitirFiscal(v.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#9F2B50] bg-[#4A1428] px-3 py-2 text-xs font-bold text-[#FDA4AF]"
                    >
                      <FileWarning className="h-3.5 w-3.5" />
                      <span>Retransmitir fiscal</span>
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Modal Troca/Devolução em Duas Listas (Pergunta 3) */}
      {vendaTroca && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Troca ou devolução de peças"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4"
        >
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-[#251B4C]">
            <div className="flex items-center justify-between border-b border-white/15 px-5 py-3.5">
              <div>
                <h3 className="text-base font-bold">
                  Troca / Devolução · Venda #{vendaTroca.numero_sequencial}
                </h3>
                <p className="text-xs text-white/70">
                  Crédito calculado pelo valor líquido realmente pago (após descontos).
                </p>
              </div>
              <button type="button" onClick={() => setVendaTroca(null)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid flex-1 gap-4 overflow-y-auto p-5 lg:grid-cols-2">
              {/* Lista 1: O que voltou */}
              <div className="space-y-3 rounded-xl border border-white/15 bg-[#140E2B] p-4">
                <h4 className="text-sm font-bold text-white">1. O que voltou</h4>
                <div className="space-y-2">
                  {(vendaTroca.itens ?? []).map((it) => {
                    const saldoDev = it.quantidade - it.quantidadeDevolvida;
                    const jaAdicionado = retornosSel.find((r) => r.vendaItemId === it.id);
                    return (
                      <div key={it.id} className="rounded-xl border border-white/15 bg-[#251B4C] p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <p className="font-bold">
                            {it.nome} ({it.cor} · {it.tamanho})
                          </p>
                          <span className="tabular-nums font-semibold text-[#38D9F5]">
                            {formatarReais(it.valorUnitarioLiquidoCentavos)}/un
                          </span>
                        </div>
                        <p className="mt-0.5 text-white/70">
                          Ainda devolvível: {saldoDev} de {it.quantidade}
                        </p>
                        {saldoDev > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={Boolean(jaAdicionado)}
                              onClick={() =>
                                setRetornosSel((prev) => [
                                  ...prev,
                                  {
                                    vendaItemId: it.id,
                                    varianteId: it.varianteId,
                                    nome: it.nome,
                                    cor: it.cor,
                                    tamanho: it.tamanho,
                                    valorUnitarioCentavos: it.valorUnitarioLiquidoCentavos,
                                    quantidade: 1,
                                    estadoPeca: "integra",
                                  },
                                ])
                              }
                              className="min-h-[34px] rounded-lg border border-[#630FFF] bg-[#40077C] px-2.5 text-xs font-bold text-white disabled:opacity-40"
                            >
                              + Voltar íntegra
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(jaAdicionado)}
                              onClick={() =>
                                setRetornosSel((prev) => [
                                  ...prev,
                                  {
                                    vendaItemId: it.id,
                                    varianteId: it.varianteId,
                                    nome: it.nome,
                                    cor: it.cor,
                                    tamanho: it.tamanho,
                                    valorUnitarioCentavos: it.valorUnitarioLiquidoCentavos,
                                    quantidade: 1,
                                    estadoPeca: "defeito",
                                  },
                                ])
                              }
                              className="min-h-[34px] rounded-lg border border-[#9F2B50] bg-[#4A1428] px-2.5 text-xs font-bold text-[#FDA4AF] disabled:opacity-40"
                            >
                              + Voltar com defeito (quarentena)
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {retornosSel.length > 0 && (
                  <div className="space-y-1.5 border-t border-white/15 pt-2">
                    <p className="text-xs font-bold">Selecionadas para retorno:</p>
                    {retornosSel.map((r) => (
                      <div
                        key={r.vendaItemId}
                        className="flex items-center justify-between rounded-lg bg-[#251B4C] px-3 py-2 text-xs"
                      >
                        <span>
                          {r.nome} ({r.tamanho}) ·{" "}
                          <strong>{r.estadoPeca === "defeito" ? "Quarentena" : "Íntegra"}</strong>
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="tabular-nums font-bold">
                            {formatarReais(r.valorUnitarioCentavos)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRetornosSel((prev) =>
                                prev.filter((x) => x.vendaItemId !== r.vendaItemId)
                              )
                            }
                            className="min-h-[28px] text-[#FDA4AF]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Lista 2: O que a cliente vai levar */}
              <div className="space-y-3 rounded-xl border border-white/15 bg-[#140E2B] p-4">
                <h4 className="text-sm font-bold text-white">2. O que a cliente vai levar</h4>
                <input
                  value={buscaNovaPeca}
                  onChange={(e) => setBuscaNovaPeca(e.target.value)}
                  placeholder="Buscar nova peça ou tamanho (ex.: blusa G, saia)..."
                  className="w-full rounded-xl border border-white/25 bg-[#251B4C] px-3 text-xs"
                />
                <div className="max-h-44 space-y-1.5 overflow-y-auto">
                  {catalogo
                    .filter(
                      (c) =>
                        c.disponivel > 0 &&
                        (!buscaNovaPeca.trim() ||
                          `${c.modeloNome} ${c.corNome} ${c.tamanho} ${c.codigoInterno}`
                            .toLowerCase()
                            .includes(buscaNovaPeca.toLowerCase()))
                    )
                    .slice(0, 12)
                    .map((c) => (
                      <div
                        key={c.varianteId}
                        className="flex items-center justify-between rounded-lg border border-white/15 bg-[#251B4C] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold">
                            {c.modeloNome} · {c.corNome} · Tam {c.tamanho}
                          </p>
                          <p className="tabular-nums text-white/70">
                            {formatarReais(c.precoCentavos)} ({c.disponivel} livre)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setSaidasSel((prev) => [
                              ...prev,
                              {
                                varianteId: c.varianteId,
                                nome: c.modeloNome,
                                cor: c.corNome,
                                tamanho: c.tamanho,
                                precoCentavos: c.precoCentavos,
                                quantidade: 1,
                              },
                            ])
                          }
                          className="min-h-[34px] rounded-lg bg-[#630FFF] px-2.5 text-xs font-bold text-white"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                </div>

                {saidasSel.length > 0 && (
                  <div className="space-y-1.5 border-t border-white/15 pt-2">
                    <p className="text-xs font-bold">Peças escolhidas:</p>
                    {saidasSel.map((s, idx) => (
                      <div
                        key={`${s.varianteId}_${idx}`}
                        className="flex items-center justify-between rounded-lg bg-[#251B4C] px-3 py-2 text-xs"
                      >
                        <span>
                          {s.nome} ({s.cor} · {s.tamanho})
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="tabular-nums font-bold">
                            {formatarReais(s.precoCentavos)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setSaidasSel((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="min-h-[28px] text-[#FDA4AF]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2 border-t border-white/15 pt-2">
                  <input
                    value={motivoTroca}
                    onChange={(e) => setMotivoTroca(e.target.value)}
                    placeholder="Motivo da troca"
                    className="w-full rounded-xl border border-white/25 bg-[#251B4C] px-3 text-xs"
                  />
                  {diferenca > 0 && (
                    <select
                      value={meioDif}
                      onChange={(e) =>
                        setMeioDif(e.target.value as "pix_manual" | "dinheiro" | "debito_externo")
                      }
                      className="w-full rounded-xl border border-white/25 bg-[#251B4C] px-3 text-xs"
                    >
                      <option value="pix_manual">Receber diferença via Pix manual</option>
                      <option value="dinheiro">Receber diferença em Dinheiro</option>
                      <option value="debito_externo">Receber diferença no Débito</option>
                    </select>
                  )}
                  {diferenca < 0 && (
                    <select
                      value={preferenciaSaldo}
                      onChange={(e) =>
                        setPreferenciaSaldo(
                          e.target.value as "credito_loja" | "reembolso_dinheiro"
                        )
                      }
                      className="w-full rounded-xl border border-white/25 bg-[#251B4C] px-3 text-xs"
                    >
                      <option value="credito_loja">Gerar crédito em loja (vale)</option>
                      <option value="reembolso_dinheiro">Reembolsar em dinheiro pela gaveta</option>
                    </select>
                  )}
                </div>
              </div>
            </div>

            {/* Rodapé com exatamente UM resultado principal */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 bg-[#251B4C] px-5 py-4">
              <div className="text-xs text-white/70">
                Crédito retorno: <strong className="tabular-nums">{formatarReais(totalRetornado)}</strong> ·
                Novas peças: <strong className="tabular-nums">{formatarReais(totalNovo)}</strong>
              </div>
              <button
                type="button"
                disabled={retornosSel.length === 0}
                onClick={confirmarTroca}
                className="tabular-nums rounded-full bg-[#630FFF] px-6 py-3 text-sm font-bold text-white hover:bg-[#762BFF] disabled:opacity-40"
              >
                {textoAcaoRodape}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2ª via / Comprovante */}
      {comprovanteTexto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Comprovante"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#251B4C] p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">Comprovante</h3>
              <button type="button" onClick={() => setComprovanteTexto(null)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-white/20 bg-white p-3 font-mono text-[11px] text-[#111827]">
              {comprovanteTexto}
            </pre>
            <button
              type="button"
              onClick={() => window.print()}
              className="mt-3 w-full rounded-full bg-[#630FFF] py-3 text-sm font-bold text-white"
            >
              Imprimir
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
