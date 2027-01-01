"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  Barcode,
  History,
  Tag,
  X,
  Printer,
  ShieldAlert,
} from "lucide-react";
import type { ContextoSessao } from "@/lib/auth/session";
import type { VarianteComSaldo } from "@/lib/services/catalogo";
import { AppShell } from "./AppShell";
import { BannerFeedback, StatusBadge } from "./UiPrimitives";
import {
  apiFetch,
  ErroApiCliente,
  formatarDataHoraLocal,
  formatarReais,
  parseValorInputBR,
} from "@/lib/client/api";

const TAMANHOS_PADRAO: Record<string, string[]> = {
  "Calças 36 ao 44": ["36", "38", "40", "42", "44"],
  "Letras PP ao GG": ["PP", "P", "M", "G", "GG"],
  "Tamanho Único": ["U"],
};

export function EstoqueClient({ sessao }: { sessao: ContextoSessao }) {
  const [busca, setBusca] = useState("");
  const [variantes, setVariantes] = useState<VarianteComSaldo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [feedback, setFeedback] = useState<{
    tipo: "ok" | "erro" | "aviso" | "info";
    titulo: string;
    detalhe?: string;
  } | null>(null);

  // Cadastro de novo modelo em grade
  const [modalNovo, setModalNovo] = useState(false);
  const [refInput, setRefInput] = useState("");
  const [nomeInput, setNomeInput] = useState("");
  const [categoriaInput, setCategoriaInput] = useState("Calças");
  const [precoInput, setPrecoInput] = useState("179,90");
  const [custoInput, setCustoInput] = useState("88,00");
  const [ncmInput, setNcmInput] = useState("62046200");
  const [gradeEscolhida, setGradeEscolhida] = useState("Calças 36 ao 44");
  const [coresTexto, setCoresTexto] = useState("Azul médio, Preto");
  const [saldosGrade, setSaldosGrade] = useState<Record<string, number>>({});

  // Modal etiqueta Code 128
  const [etiquetaModal, setEtiquetaModal] = useState<{
    nome: string;
    referencia: string;
    cor_nome: string;
    tamanho: string;
    codigo_interno: string;
    precoCentavos: number;
    svgCode128: string;
  } | null>(null);

  // Modal movimentos da variante
  const [movModal, setMovModal] = useState<{
    variante: VarianteComSaldo;
    movimentos: Array<{
      id: string;
      natureza: string;
      quantidade: number;
      saldo_anterior: number;
      saldo_final: number;
      motivo: string;
      criado_em: string;
      autor_nome: string;
    }>;
  } | null>(null);

  // Modal alterar preço
  const [precoModal, setPrecoModal] = useState<{
    variante: VarianteComSaldo;
    novoPreco: string;
    motivo: string;
  } | null>(null);

  const carregar = useCallback(async (termo = busca) => {
    setCarregando(true);
    try {
      const qs = termo.trim() ? `?q=${encodeURIComponent(termo.trim())}` : "";
      const res = await apiFetch<{ variantes: VarianteComSaldo[] }>(`/api/catalogo${qs}`);
      setVariantes(res.variantes);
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

  // Agrupa por modelo para exibir tabela de grade (cor × tamanho)
  const modelos = useMemo(() => {
    const mapa = new Map<
      string,
      {
        modeloId: string;
        referencia: string;
        nome: string;
        categoria: string;
        precoCentavos: number;
        tamanhos: string[];
        cores: string[];
        mapaCelulas: Map<string, VarianteComSaldo>;
        totalFisico: number;
        totalDisponivel: number;
        totalDefeituosa: number;
      }
    >();

    for (const v of variantes) {
      let m = mapa.get(v.referencia);
      if (!m) {
        m = {
          modeloId: v.modeloId,
          referencia: v.referencia,
          nome: v.modeloNome,
          categoria: v.categoria,
          precoCentavos: v.precoCentavos,
          tamanhos: [],
          cores: [],
          mapaCelulas: new Map(),
          totalFisico: 0,
          totalDisponivel: 0,
          totalDefeituosa: 0,
        };
        mapa.set(v.referencia, m);
      }
      if (!m.tamanhos.includes(v.tamanho)) m.tamanhos.push(v.tamanho);
      if (!m.cores.includes(v.corNome)) m.cores.push(v.corNome);
      m.mapaCelulas.set(`${v.corNome}::${v.tamanho}`, v);
      m.totalFisico += v.fisicaApta;
      m.totalDisponivel += v.disponivel;
      m.totalDefeituosa += v.defeituosa;
    }

    return [...mapa.values()];
  }, [variantes]);

  const tamanhosForm = TAMANHOS_PADRAO[gradeEscolhida] ?? ["P", "M", "G"];
  const coresForm = coresTexto
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);

  const totalPecasForm = coresForm.reduce(
    (acc, cor) =>
      acc + tamanhosForm.reduce((s, tam) => s + (saldosGrade[`${cor}::${tam}`] ?? 0), 0),
    0
  );

  async function salvarNovoModelo(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      const precoCentavos = parseValorInputBR(precoInput);
      const custoCentavos = custoInput.trim() ? parseValorInputBR(custoInput) : null;
      const celulas = coresForm.flatMap((cor) =>
        tamanhosForm.map((tam, idx) => ({
          corNome: cor,
          tamanho: tam,
          ordemTamanho: idx + 1,
          quantidadeInicial: saldosGrade[`${cor}::${tam}`] ?? 0,
        }))
      );

      const res = await apiFetch<{ referencia: string; totalPecas: number }>("/api/catalogo", {
        method: "POST",
        body: JSON.stringify({
          referencia: refInput,
          nome: nomeInput,
          categoria: categoriaInput,
          precoBaseCentavos: precoCentavos,
          custoCentavos,
          ncm: ncmInput || undefined,
          celulas,
        }),
      });

      setModalNovo(false);
      setRefInput("");
      setNomeInput("");
      setSaldosGrade({});
      await carregar("");
      setFeedback({
        tipo: "ok",
        titulo: `Modelo ${res.referencia} cadastrado com ${res.totalPecas} peça(s) em grade.`,
      });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      } else if (err instanceof Error) {
        setFeedback({ tipo: "erro", titulo: err.message });
      }
    }
  }

  async function abrirEtiqueta(v: VarianteComSaldo) {
    try {
      const data = await apiFetch<{
        nome: string;
        referencia: string;
        cor_nome: string;
        tamanho: string;
        codigo_interno: string;
        precoCentavos: number;
        svgCode128: string;
      }>(`/api/catalogo/${v.varianteId}?modo=etiqueta`);
      setEtiquetaModal(data);
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message });
      }
    }
  }

  async function abrirMovimentos(v: VarianteComSaldo) {
    try {
      const res = await apiFetch<{
        movimentos: Array<{
          id: string;
          natureza: string;
          quantidade: number;
          saldo_anterior: number;
          saldo_final: number;
          motivo: string;
          criado_em: string;
          autor_nome: string;
        }>;
      }>(`/api/catalogo/${v.varianteId}`);
      setMovModal({ variante: v, movimentos: res.movimentos });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message });
      }
    }
  }

  async function salvarAlteracaoPreco(e: React.FormEvent) {
    e.preventDefault();
    if (!precoModal) return;
    try {
      const novo = parseValorInputBR(precoModal.novoPreco);
      await apiFetch(`/api/catalogo/${precoModal.variante.varianteId}`, {
        method: "PATCH",
        body: JSON.stringify({
          novoPrecoCentavos: novo,
          motivo: precoModal.motivo || "Reajuste de tabela",
        }),
      });
      setPrecoModal(null);
      await carregar();
      setFeedback({
        tipo: "ok",
        titulo: "Preço atualizado. Vendas históricas permanecem com o valor original.",
      });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      } else if (err instanceof Error) {
        setFeedback({ tipo: "erro", titulo: err.message });
      }
    }
  }

  async function liberarQuarentena(v: VarianteComSaldo, destino: "liberar_venda" | "baixar_perda") {
    try {
      await apiFetch("/api/trocas", {
        method: "POST",
        body: JSON.stringify({
          acao: "quarentena",
          varianteId: v.varianteId,
          quantidade: 1,
          destino,
          motivo:
            destino === "liberar_venda"
              ? "Peça revisada e liberada para venda"
              : "Peça baixada como perda por defeito irreparável",
        }),
      });
      await carregar();
      setFeedback({
        tipo: "ok",
        titulo:
          destino === "liberar_venda"
            ? "1 peça devolvida da quarentena para o estoque disponível."
            : "1 peça baixada como perda definitiva.",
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
      titulo="Estoque e Grade"
      subtitulo="Consulte cor, tamanho, peças separadas, etiquetas Code 128 e movimentações"
      acoesCabecalho={
        <button
          type="button"
          onClick={() => setModalNovo(true)}
          className="inline-flex items-center gap-2 rounded-full bg-[#8C4A2F] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#723A23]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Cadastrar peça em grade</span>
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

        <form
          onSubmit={(e) => {
            e.preventDefault();
            carregar(busca);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5B53]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar por referência (CJ101), peça, cor, tamanho ou barras (0078912345601)..."
              className="w-full rounded-xl border border-[#C9BEB2] bg-white pl-10 pr-4 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-full bg-[#231815] px-4 text-sm font-semibold text-white"
          >
            Filtrar
          </button>
        </form>

        {carregando ? (
          <p className="py-10 text-center text-sm text-[#6B5B53]">Carregando grade de estoque...</p>
        ) : (
          <div className="space-y-4">
            {modelos.map((m) => (
              <section
                key={m.referencia}
                className="overflow-hidden rounded-[24px] bg-white shadow-[0_1px_4px_rgba(0,0,0,0.04)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2D7CA] bg-[#EFE7DD] px-4 py-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-[#231815] px-2 py-0.5 text-xs font-bold text-white">
                        {m.referencia}
                      </span>
                      <h2 className="text-base font-bold text-[#231815]">{m.nome}</h2>
                      <StatusBadge tipo="neutro" texto={m.categoria} />
                    </div>
                    <p className="mt-0.5 text-xs text-[#6B5B53]">
                      {m.totalFisico} na loja · {m.totalDisponivel} disponíveis
                      {m.totalDefeituosa > 0 ? ` · ${m.totalDefeituosa} em quarentena` : ""}
                    </p>
                  </div>
                  <p className="tabular-nums text-base font-bold text-[#8C4A2F]">
                    {formatarReais(m.precoCentavos)}
                  </p>
                </div>

                {/* Grade tabular com rolagem horizontal isolada dentro do card */}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2D7CA] bg-white text-[#6B5B53]">
                        <th className="sticky left-0 bg-white px-4 py-2.5 font-semibold">
                          Cor / Tamanho
                        </th>
                        {m.tamanhos.map((tam) => (
                          <th key={tam} className="px-3 py-2.5 text-center font-bold">
                            {tam}
                          </th>
                        ))}
                        <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {m.cores.map((cor) => {
                        let totalCor = 0;
                        return (
                          <tr key={cor} className="border-b border-[#E7DDD0] last:border-b-0">
                            <td className="sticky left-0 bg-white px-4 py-3 font-semibold text-[#231815]">
                              {cor}
                            </td>
                            {m.tamanhos.map((tam) => {
                              const cel = m.mapaCelulas.get(`${cor}::${tam}`);
                              if (!cel) {
                                return (
                                  <td
                                    key={tam}
                                    className="px-3 py-3 text-center text-[#9AA1A8]"
                                  >
                                    —
                                  </td>
                                );
                              }
                              totalCor += cel.fisicaApta;
                              return (
                                <td key={tam} className="px-2 py-2 text-center">
                                  <div className="inline-flex flex-col items-center gap-1 rounded-xl border border-[#E2D7CA] bg-[#EFE7DD] px-2.5 py-1.5">
                                    <span
                                      className={`tabular-nums text-sm font-bold ${
                                        cel.disponivel > 0 ? "text-[#231815]" : "text-[#991B1B]"
                                      }`}
                                    >
                                      {cel.disponivel}
                                    </span>
                                    <span className="text-[10px] text-[#6B5B53]">
                                      {cel.fisicaApta} loja
                                      {cel.reservada > 0 ? ` · ${cel.reservada} sep` : ""}
                                      {cel.comCliente > 0 ? ` · ${cel.comCliente} cond` : ""}
                                    </span>
                                    {cel.defeituosa > 0 && (
                                      <div className="flex items-center gap-1">
                                        <span className="rounded bg-[#FDF0EE] px-1.5 py-0.5 text-[10px] font-bold text-[#991B1B]">
                                          {cel.defeituosa} quarentena
                                        </span>
                                        <button
                                          type="button"
                                          title="Liberar 1 peça da quarentena"
                                          onClick={() => liberarQuarentena(cel, "liberar_venda")}
                                          className="min-h-[26px] rounded border border-[#C9BEB2] bg-white px-1.5 text-[10px] font-semibold"
                                        >
                                          Liberar
                                        </button>
                                      </div>
                                    )}
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        title="Visualizar etiqueta Code 128"
                                        onClick={() => abrirEtiqueta(cel)}
                                        className="min-h-[28px] rounded-md border border-[#E2D7CA] bg-white p-1 text-[#3B2D28] hover:border-[#8C4A2F]"
                                      >
                                        <Barcode className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Ver movimentações"
                                        onClick={() => abrirMovimentos(cel)}
                                        className="min-h-[28px] rounded-md border border-[#E2D7CA] bg-white p-1 text-[#3B2D28] hover:border-[#8C4A2F]"
                                      >
                                        <History className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Alterar preço"
                                        onClick={() =>
                                          setPrecoModal({
                                            variante: cel,
                                            novoPreco: (cel.precoCentavos / 100)
                                              .toFixed(2)
                                              .replace(".", ","),
                                            motivo: "",
                                          })
                                        }
                                        className="min-h-[28px] rounded-md border border-[#E2D7CA] bg-white p-1 text-[#3B2D28] hover:border-[#8C4A2F]"
                                      >
                                        <Tag className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </td>
                              );
                            })}
                            <td className="tabular-nums px-4 py-3 text-right font-bold text-[#231815]">
                              {totalCor}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {/* Modal Cadastrar Novo Modelo em Grade */}
      {modalNovo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cadastrar peça em grade"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={salvarNovoModelo}
            className="max-h-[92vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Cadastrar peça com grade</h3>
              <button type="button" onClick={() => setModalNovo(false)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Referência</label>
                <input
                  required
                  value={refInput}
                  onChange={(e) => setRefInput(e.target.value)}
                  placeholder="Ex.: CJ105"
                  className="w-full rounded-xl border border-[#C9BEB2] px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Nome do modelo</label>
                <input
                  required
                  value={nomeInput}
                  onChange={(e) => setNomeInput(e.target.value)}
                  placeholder="Ex.: Calça Alfaiataria Reta"
                  className="w-full rounded-xl border border-[#C9BEB2] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Preço de venda (R$)</label>
                <input
                  required
                  value={precoInput}
                  onChange={(e) => setPrecoInput(e.target.value)}
                  className="tabular-nums w-full rounded-xl border border-[#C9BEB2] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Custo unitário (R$)</label>
                <input
                  value={custoInput}
                  onChange={(e) => setCustoInput(e.target.value)}
                  className="tabular-nums w-full rounded-xl border border-[#C9BEB2] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Categoria</label>
                <select
                  value={categoriaInput}
                  onChange={(e) => setCategoriaInput(e.target.value)}
                  className="w-full rounded-xl border border-[#C9BEB2] bg-white px-3 text-sm"
                >
                  {["Calças", "Blusas", "Saias", "Vestidos", "Casacos", "Básicos"].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Cores (separadas por vírgula)</label>
                <input
                  value={coresTexto}
                  onChange={(e) => setCoresTexto(e.target.value)}
                  className="w-full rounded-xl border border-[#C9BEB2] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Grade de tamanhos</label>
                <select
                  value={gradeEscolhida}
                  onChange={(e) => setGradeEscolhida(e.target.value)}
                  className="w-full rounded-xl border border-[#C9BEB2] bg-white px-3 text-sm"
                >
                  {Object.keys(TAMANHOS_PADRAO).map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Planilha de entrada rápida por célula */}
            <div className="overflow-x-auto rounded-xl border border-[#E2D7CA]">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-[#EFE7DD]">
                    <th className="px-3 py-2 text-left font-semibold">Cor</th>
                    {tamanhosForm.map((t) => (
                      <th key={t} className="px-2 py-2 text-center font-bold">
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {coresForm.map((cor) => (
                    <tr key={cor} className="border-t border-[#E2D7CA]">
                      <td className="px-3 py-2 font-semibold">{cor}</td>
                      {tamanhosForm.map((tam) => (
                        <td key={tam} className="p-1.5 text-center">
                          <input
                            type="number"
                            min={0}
                            value={saldosGrade[`${cor}::${tam}`] ?? 0}
                            onChange={(e) =>
                              setSaldosGrade((prev) => ({
                                ...prev,
                                [`${cor}::${tam}`]: Math.max(0, parseInt(e.target.value || "0", 10)),
                              }))
                            }
                            className="tabular-nums w-14 rounded-lg border border-[#C9BEB2] text-center text-sm"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <details className="rounded-xl border border-[#E2D7CA] bg-[#EFE7DD] p-3">
              <summary className="cursor-pointer text-xs font-semibold">
                Mais detalhes (NCM fiscal)
              </summary>
              <div className="mt-2">
                <label className="mb-1 block text-xs font-semibold">NCM (8 dígitos, validar com contador)</label>
                <input
                  value={ncmInput}
                  onChange={(e) => setNcmInput(e.target.value)}
                  className="w-full rounded-lg border border-[#C9BEB2] bg-white px-3 text-xs"
                />
              </div>
            </details>

            <div className="flex items-center justify-between pt-2">
              <p className="tabular-nums text-sm font-bold text-[#231815]">
                Total a abrir no estoque: {totalPecasForm} peça(s)
              </p>
              <button
                type="submit"
                className="rounded-full bg-[#8C4A2F] px-5 py-3 text-sm font-bold text-white"
              >
                Salvar grade e abrir estoque
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Etiqueta Code 128 */}
      {etiquetaModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Prévia da etiqueta"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">Prévia da etiqueta (Code 128)</h3>
              <button type="button" onClick={() => setEtiquetaModal(null)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="keep-light rounded-xl border-2 border-dashed border-[#C9BEB2] bg-[#FCF9F5] p-5 text-center">
              <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center">
                <img
                  src="/marca/bella-veste-monograma-bv-espresso.svg"
                  alt="BV"
                  className="h-full w-full object-contain"
                />
              </div>
              <p className="font-display text-xs font-semibold uppercase tracking-[0.22em] text-[#231815]">
                BELLA VESTE
              </p>
              <p className="font-arch text-[9px] uppercase tracking-[0.22em] text-[#6B5B53]">
                Moda Feminina &amp; Masculina
              </p>
              <div className="mx-auto my-2 h-px w-12 bg-[#B89768]" />
              <p className="text-sm font-bold text-[#231815]">{etiquetaModal.nome}</p>
              <p className="text-xs text-[#6B5B53]">
                {etiquetaModal.cor_nome} · Tam {etiquetaModal.tamanho}
              </p>
              <p className="tabular-nums my-2 text-lg font-bold text-[#8C4A2F]">
                {formatarReais(etiquetaModal.precoCentavos)}
              </p>
              <div
                className="mx-auto max-w-[260px]"
                dangerouslySetInnerHTML={{ __html: etiquetaModal.svgCode128 }}
              />
              <p className="font-display mt-2 text-[10px] italic text-[#6B5B53]">
                Estilo, conforto e elegância
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#8C4A2F] py-3 text-sm font-bold text-white"
            >
              <Printer className="h-4 w-4" />
              <span>Imprimir etiqueta de teste</span>
            </button>
          </div>
        </div>
      )}

      {/* Modal Linha do Tempo de Movimentações */}
      {movModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Linha do tempo de movimentações"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">
                  {movModal.variante.modeloNome} ({movModal.variante.corNome} ·{" "}
                  {movModal.variante.tamanho})
                </h3>
                <p className="text-xs text-[#6B5B53]">
                  Código interno: {movModal.variante.codigoInterno}
                </p>
              </div>
              <button type="button" onClick={() => setMovModal(null)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2">
              {movModal.movimentos.map((mv) => (
                <div
                  key={mv.id}
                  className="rounded-xl border border-[#E2D7CA] bg-[#EFE7DD] p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold uppercase text-[#8C4A2F]">
                      {mv.natureza.replace(/_/g, " ")}
                    </span>
                    <span className="tabular-nums font-semibold">
                      Saldo: {mv.saldo_anterior} → {mv.saldo_final} (qtd {mv.quantidade})
                    </span>
                  </div>
                  <p className="mt-1 text-[#231815]">{mv.motivo}</p>
                  <p className="mt-0.5 text-[11px] text-[#6B5B53]">
                    {mv.autor_nome} · {formatarDataHoraLocal(mv.criado_em)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal Alterar Preço */}
      {precoModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Alterar preço da peça"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form onSubmit={salvarAlteracaoPreco} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Alterar preço cadastrado</h3>
              <button type="button" onClick={() => setPrecoModal(null)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-[#6B5B53]">
              {precoModal.variante.modeloNome} ({precoModal.variante.corNome} ·{" "}
              {precoModal.variante.tamanho}) — atual{" "}
              {formatarReais(precoModal.variante.precoCentavos)}
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold">Novo preço (R$)</label>
              <input
                required
                value={precoModal.novoPreco}
                onChange={(e) => setPrecoModal({ ...precoModal, novoPreco: e.target.value })}
                className="tabular-nums w-full rounded-xl border border-[#C9BEB2] px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Motivo do reajuste</label>
              <input
                required
                value={precoModal.motivo}
                onChange={(e) => setPrecoModal({ ...precoModal, motivo: e.target.value })}
                placeholder="Ex.: Nova tabela de coleção"
                className="w-full rounded-xl border border-[#C9BEB2] px-3 text-sm"
              />
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-[#FEF5E7] p-2.5 text-xs text-[#92400E]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Requer perfil de gerente ou proprietário. Vendas antigas não são alteradas.</span>
            </div>
            <button
              type="submit"
              className="w-full rounded-full bg-[#8C4A2F] py-3 text-sm font-bold text-white"
            >
              Confirmar novo preço
            </button>
          </form>
        </div>
      )}
    </AppShell>
  );
}
