"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Truck,
  BarChart3,
  FileCheck2,
  Users,
  LifeBuoy,
  Settings,
  Download,
  Upload,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  Clock,
} from "lucide-react";
import type { ContextoSessao } from "@/lib/auth/session";
import { AppShell } from "./AppShell";
import { BannerFeedback, StatusBadge } from "./UiPrimitives";
import {
  apiFetch,
  ErroApiCliente,
  formatarDataCurta,
  formatarDataHoraLocal,
  formatarReais,
} from "@/lib/client/api";

type SecaoMais = "menu" | "compras" | "relatorios" | "fiscal" | "equipe" | "ajuda" | "configuracoes";

const MODELO_CSV = `referencia;nome;cor;tamanho;codigo_interno;codigo_barras;quantidade;custo;preco;local
CJ101;Calça Jeans Wide Leg;Azul médio;40;CJ101-AZ-40;;3;88,00;179,90;Arara 2
CJ101;Calça Jeans Wide Leg;Preto;40;CJ101-PT-40;;2;88,00;179,90;Arara 2`;

export function MaisClient({
  sessao,
  secaoInicial,
}: {
  sessao: ContextoSessao;
  secaoInicial?: string;
}) {
  const [secao, setSecao] = useState<SecaoMais>(
    (secaoInicial as SecaoMais) || "compras"
  );
  const [feedback, setFeedback] = useState<{
    tipo: "ok" | "erro" | "aviso" | "info";
    titulo: string;
    detalhe?: string;
  } | null>(null);

  // Compras / CSV / XML
  const [csvTexto, setCsvTexto] = useState(MODELO_CSV);
  const [previaCsv, setPreviaCsv] = useState<{
    validas: Array<Record<string, unknown>>;
    erros: Array<{ linhaNumero: number; erro: string }>;
    totalPecas: number;
    totalCustoCentavos: number;
  } | null>(null);
  const [lotes, setLotes] = useState<Array<Record<string, unknown>>>([]);

  // Relatórios / Financeiro
  const [relatorios, setRelatorios] = useState<{
    definicoesIndicadores: Record<string, string>;
    curvaAbc: Array<{
      referencia: string;
      nome: string;
      pecasVendidas: number;
      receitaLiquidaCentavos: number;
      custoConhecidoCentavos: number;
      margemBrutaPct: number | null;
      classeAbc: string;
    }>;
    comissoes: Array<Record<string, unknown>>;
    titulosFinanceiros: Array<Record<string, unknown>>;
    conciliacaoPagamentos: Array<Record<string, unknown>>;
  } | null>(null);

  // Fiscal
  const [fiscal, setFiscal] = useState<{
    configuracao: Record<string, unknown> | null;
    documentos: Array<Record<string, unknown>>;
  } | null>(null);
  const [regimeInput, setRegimeInput] = useState("nao_validado");
  const [ieInput, setIeInput] = useState("");
  const [contadorInput, setContadorInput] = useState("");

  // Equipe
  const [equipe, setEquipe] = useState<{
    membros: Array<Record<string, unknown>>;
    convites: Array<Record<string, unknown>>;
    lojas: Array<Record<string, unknown>>;
  } | null>(null);
  const [novoNome, setNovoNome] = useState("");
  const [novoEmail, setNovoEmail] = useState("");
  const [novoPapel, setNovoPapel] = useState("vendedor");
  const [novaSenha, setNovaSenha] = useState("Veste@2026");

  // Ajuda / Suporte
  const [ajuda, setAjuda] = useState<{
    chamados: Array<Record<string, unknown>>;
    acessosSuporte: Array<Record<string, unknown>>;
  } | null>(null);
  const [chamadoCat, setChamadoCat] = useState("duvida");
  const [chamadoTitulo, setChamadoTitulo] = useState("");
  const [chamadoDesc, setChamadoDesc] = useState("");

  // Configurações
  const [config, setConfig] = useState<{
    empresa: Record<string, unknown> | null;
    lojas: Array<Record<string, unknown>>;
    terminais: Array<Record<string, unknown>>;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState("");

  const carregarSecao = useCallback(async (alvo: SecaoMais) => {
    setFeedback(null);
    try {
      if (alvo === "compras") {
        const res = await apiFetch<{ lotes: Array<Record<string, unknown>> }>("/api/compras");
        setLotes(res.lotes);
      } else if (alvo === "relatorios") {
        const res = await apiFetch<NonNullable<typeof relatorios>>("/api/hoje?tipo=relatorios");
        setRelatorios(res);
      } else if (alvo === "fiscal") {
        const res = await apiFetch<NonNullable<typeof fiscal>>("/api/operacao?area=fiscal");
        setFiscal(res);
        if (res.configuracao) {
          setRegimeInput(String(res.configuracao.regime_tributario ?? "nao_validado"));
          setIeInput(String(res.configuracao.inscricao_estadual ?? ""));
          setContadorInput(String(res.configuracao.validado_por_contador ?? ""));
        }
      } else if (alvo === "equipe") {
        const res = await apiFetch<NonNullable<typeof equipe>>("/api/operacao?area=equipe");
        setEquipe(res);
      } else if (alvo === "ajuda") {
        const res = await apiFetch<NonNullable<typeof ajuda>>("/api/operacao?area=ajuda");
        setAjuda(res);
      } else if (alvo === "configuracoes") {
        const res = await apiFetch<NonNullable<typeof config>>("/api/operacao?area=configuracoes");
        setConfig(res);
      }
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "aviso", titulo: err.message, detalhe: err.proximaAcao });
      }
    }
  }, []);

  useEffect(() => {
    carregarSecao(secao);
  }, [secao, carregarSecao]);

  const ABAS: Array<{ id: SecaoMais; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "compras", label: "Compras e Inventário", icon: Truck },
    { id: "relatorios", label: "Financeiro e Relatórios", icon: BarChart3 },
    { id: "fiscal", label: "Fiscal (SC)", icon: FileCheck2 },
    { id: "equipe", label: "Equipe e Filiais", icon: Users },
    { id: "ajuda", label: "Ajuda e Suporte", icon: LifeBuoy },
    { id: "configuracoes", label: "Configurações", icon: Settings },
  ];

  return (
    <AppShell
      sessao={sessao}
      titulo="Mais opções da loja"
      subtitulo="Compras, financeiro, fiscal SC, equipe, suporte auditado e configuração guiada"
      acoesCabecalho={
        <Link
          href="/configuracao-inicial"
          className="btn-touch inline-flex items-center gap-1.5 rounded-xl border border-[#630FFF] bg-[#40077C] px-3.5 py-2 text-xs font-bold text-white"
        >
          <Sparkles className="h-4 w-4" />
          <span>Assistente 6 passos</span>
        </Link>
      }
    >
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Atalhos rápidos no celular para páginas que ficam fora da barra inferior */}
        <div className="grid grid-cols-3 gap-2 lg:hidden">
          <Link href="/hoje" className="btn-touch flex items-center justify-center rounded-xl border border-white/15 bg-[#251B4C] text-xs font-bold">
            Hoje
          </Link>
          <Link href="/reservas" className="btn-touch flex items-center justify-center rounded-xl border border-white/15 bg-[#251B4C] text-xs font-bold">
            Reservas
          </Link>
          <Link href="/caixa" className="btn-touch flex items-center justify-center rounded-xl border border-white/15 bg-[#251B4C] text-xs font-bold">
            Caixa
          </Link>
          <Link href="/clientes" className="btn-touch flex items-center justify-center rounded-xl border border-white/15 bg-[#251B4C] text-xs font-bold">
            Clientes
          </Link>
        </div>

        {/* Navegação de módulos */}
        <div className="flex flex-wrap gap-2">
          {ABAS.map((a) => {
            const Icon = a.icon;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setSecao(a.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${
                  secao === a.id
                    ? "bg-[#630FFF] text-white"
                    : "border border-white/15 bg-[#251B4C] text-white/90 hover:bg-white/10"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{a.label}</span>
              </button>
            );
          })}
        </div>

        {feedback && (
          <BannerFeedback
            tipo={feedback.tipo}
            titulo={feedback.titulo}
            detalhe={feedback.detalhe}
            onFechar={() => setFeedback(null)}
          />
        )}

        {/* SEÇÃO 1: COMPRAS, CSV E INVENTÁRIO */}
        {secao === "compras" && (
          <div className="space-y-4">
            <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
              <h2 className="text-base font-bold">Entrada de mercadoria via CSV (com prévia segura)</h2>
              <p className="mt-1 text-xs text-white/70">
                Nada altera o estoque durante a prévia. Ao confirmar, o lote entra em transação única com chave de idempotência.
              </p>
              <textarea
                rows={5}
                value={csvTexto}
                onChange={(e) => setCsvTexto(e.target.value)}
                className="mt-3 w-full rounded-xl border border-white/25 bg-[#140E2B] p-3 font-mono text-xs"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await apiFetch<{ previa: NonNullable<typeof previaCsv> }>(
                        "/api/compras",
                        {
                          method: "POST",
                          body: JSON.stringify({ acao: "previa_csv", conteudoCsv: csvTexto }),
                        }
                      );
                      setPreviaCsv(res.previa);
                      setFeedback({
                        tipo: "info",
                        titulo: `Prévia calculada: ${res.previa.totalPecas} peça(s) válidas, ${res.previa.erros.length} erro(s). Estoque ainda não alterado.`,
                      });
                    } catch (err) {
                      if (err instanceof ErroApiCliente) {
                        setFeedback({ tipo: "erro", titulo: err.message });
                      }
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#630FFF] px-4 py-2.5 text-xs font-bold text-white"
                >
                  <Upload className="h-4 w-4" />
                  <span>Gerar prévia sem gravar</span>
                </button>
                {previaCsv && previaCsv.validas.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await apiFetch<{ mensagem: string }>("/api/compras", {
                          method: "POST",
                          body: JSON.stringify({
                            acao: "confirmar_lote",
                            origem: "csv",
                            itens: previaCsv.validas,
                          }),
                        });
                        setPreviaCsv(null);
                        await carregarSecao("compras");
                        setFeedback({ tipo: "ok", titulo: res.mensagem });
                      } catch (err) {
                        if (err instanceof ErroApiCliente) {
                          setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
                        }
                      }
                    }}
                    className="rounded-full bg-[#630FFF] px-4 py-2.5 text-xs font-bold text-white"
                  >
                    Confirmar entrada ({previaCsv.totalPecas} peças ·{" "}
                    {formatarReais(previaCsv.totalCustoCentavos)})
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await apiFetch<{ inventarioId: string; totalVariantes: number }>(
                        "/api/compras",
                        {
                          method: "POST",
                          body: JSON.stringify({
                            acao: "iniciar_inventario",
                            escopo: "Contagem cega do salão",
                          }),
                        }
                      );
                      setFeedback({
                        tipo: "ok",
                        titulo: `Inventário cego iniciado (${res.totalVariantes} variações fotografadas).`,
                        detalhe: `Protocolo: ${res.inventarioId}. Vendas ocorridas durante a contagem são reconciliadas automaticamente.`,
                      });
                    } catch (err) {
                      if (err instanceof ErroApiCliente) {
                        setFeedback({ tipo: "erro", titulo: err.message });
                      }
                    }
                  }}
                  className="rounded-xl border border-white/25 bg-[#251B4C] px-4 py-2.5 text-xs font-bold"
                >
                  Iniciar inventário cego
                </button>
              </div>
            </section>

            <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
              <h3 className="mb-3 text-sm font-bold">Lotes de entrada registrados</h3>
              {lotes.length === 0 ? (
                <p className="text-xs text-white/70">Nenhum lote importado ainda.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {lotes.map((l) => (
                    <div
                      key={String(l.id)}
                      className="flex flex-wrap justify-between rounded-xl border border-white/15 bg-[#140E2B] px-3 py-2"
                    >
                      <span>
                        <strong>{String(l.origem).toUpperCase()}</strong> · {String(l.total_pecas)} peça(s) ·{" "}
                        {String(l.operador_nome)}
                      </span>
                      <span className="tabular-nums font-semibold">
                        {formatarReais(Number(l.total_custo_centavos))} ·{" "}
                        {formatarDataHoraLocal(String(l.criado_em))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* SEÇÃO 2: FINANCEIRO E RELATÓRIOS */}
        {secao === "relatorios" && relatorios && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-4">
              <div className="text-xs text-white/70">
                <p className="font-bold text-white">Critérios transparentes</p>
                <p>{relatorios.definicoesIndicadores.margemBruta}</p>
              </div>
              <a
                href="/api/hoje?tipo=exportar_csv"
                className="btn-touch inline-flex items-center gap-1.5 rounded-full bg-[#630FFF] px-4 py-2 text-xs font-bold text-white"
              >
                <Download className="h-4 w-4" />
                <span>Exportar CSV seguro</span>
              </a>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
                <h2 className="mb-3 text-base font-bold">Curva ABC e margem bruta por modelo</h2>
                {relatorios.curvaAbc.length === 0 ? (
                  <p className="text-xs text-white/70">Conclua vendas para popular a curva ABC.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {relatorios.curvaAbc.map((m) => (
                      <div
                        key={m.referencia}
                        className="flex items-center justify-between rounded-xl border border-white/15 bg-[#140E2B] p-3"
                      >
                        <div>
                          <span className="mr-2 rounded bg-[#630FFF] px-1.5 py-0.5 font-bold text-white">
                            {m.classeAbc}
                          </span>
                          <strong>{m.nome}</strong> ({m.pecasVendidas} un.)
                        </div>
                        <div className="text-right">
                          <p className="tabular-nums font-bold text-[#38D9F5]">
                            {formatarReais(m.receitaLiquidaCentavos)}
                          </p>
                          <p className="text-[11px] text-white/70">
                            Margem bruta:{" "}
                            {m.margemBrutaPct !== null ? `${m.margemBrutaPct}%` : "Custo pendente"}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
                <h2 className="mb-3 text-base font-bold">Contas a pagar / receber e conciliação</h2>
                <div className="space-y-2 text-xs">
                  {relatorios.titulosFinanceiros.map((t) => (
                    <div
                      key={String(t.id)}
                      className="flex items-center justify-between rounded-xl border border-white/15 bg-[#140E2B] px-3 py-2"
                    >
                      <div>
                        <p className="font-bold">{String(t.descricao)}</p>
                        <p className="text-[11px] text-white/70">
                          {String(t.categoria)} · Vence {formatarDataCurta(String(t.vencimento))}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="tabular-nums font-bold">
                          {formatarReais(Number(t.valor_centavos))}
                        </p>
                        <StatusBadge
                          tipo={t.status === "liquidado" ? "ok" : "aviso"}
                          texto={String(t.status)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* SEÇÃO 3: FISCAL SC (PAF-NFC-e / Ato DIAT 54/2026) */}
        {secao === "fiscal" && fiscal && (
          <div className="space-y-4">
            <BannerFeedback
              tipo="aviso"
              titulo="Produção fiscal em Santa Catarina bloqueada até homologação formal"
              detalhe="Ato DIAT 54/2026 (SEF/SC) exige credenciamento da desenvolvedora (DTEC + SAT), Especificação PAF-NFC-e v03.00.00, Laudo LCL, certificado e validação contábil. Ver docs/fiscal-sc.md."
            />

            <div className="grid gap-4 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiFetch("/api/operacao", {
                      method: "POST",
                      body: JSON.stringify({
                        acao: "atualizar_fiscal",
                        regimeTributario: regimeInput,
                        inscricaoEstadual: ieInput,
                        validadoPorContador: contadorInput,
                      }),
                    });
                    await carregarSecao("fiscal");
                    setFeedback({ tipo: "ok", titulo: "Parâmetros fiscais de treinamento/homologação salvos." });
                  } catch (err) {
                    if (err instanceof ErroApiCliente) {
                      setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
                    }
                  }
                }}
                className="space-y-3 rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5"
              >
                <h2 className="text-base font-bold">Configuração fiscal assistida (UF: SC)</h2>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Regime tributário (validar com contador)</label>
                  <select
                    value={regimeInput}
                    onChange={(e) => setRegimeInput(e.target.value)}
                    className="w-full rounded-xl border border-white/25 bg-[#251B4C] px-3 text-sm"
                  >
                    <option value="nao_validado">Ainda não validado pelo contador</option>
                    <option value="simples_nacional">Simples Nacional</option>
                    <option value="lucro_presumido">Lucro Presumido</option>
                    <option value="lucro_real">Lucro Real</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Inscrição Estadual (SC)</label>
                  <input
                    value={ieInput}
                    onChange={(e) => setIeInput(e.target.value)}
                    placeholder="Preencher quando obtida na SEF/SC"
                    className="w-full rounded-xl border border-white/25 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Contador responsável pela validação</label>
                  <input
                    value={contadorInput}
                    onChange={(e) => setContadorInput(e.target.value)}
                    placeholder="Nome e CRC do contador"
                    className="w-full rounded-xl border border-white/25 px-3 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-full bg-[#630FFF] py-3 text-sm font-bold text-white"
                >
                  Salvar cadastro fiscal
                </button>
              </form>

              <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
                <h2 className="mb-3 text-base font-bold">Documentos emitidos (Simulação)</h2>
                {fiscal.documentos.length === 0 ? (
                  <p className="text-xs text-white/70">Nenhum documento simulado emitido ainda.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {fiscal.documentos.map((d) => (
                      <div
                        key={String(d.id)}
                        className="rounded-xl border border-white/15 bg-[#140E2B] p-3"
                      >
                        <div className="flex items-center justify-between">
                          <strong>
                            {String(d.modelo_doc)} nº {String(d.numero)} (Série {String(d.serie)})
                          </strong>
                          <StatusBadge
                            tipo={d.status === "autorizado" ? "ok" : "erro"}
                            texto={String(d.status)}
                          />
                        </div>
                        <p className="mt-1 text-white/70">{String(d.mensagem_retorno ?? "")}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* SEÇÃO 4: EQUIPE E FILIAIS */}
        {secao === "equipe" && equipe && (
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
              <h2 className="mb-3 text-base font-bold">Equipe da loja</h2>
              <div className="space-y-2 text-xs">
                {equipe.membros.map((m) => (
                  <div
                    key={String(m.id)}
                    className="flex items-center justify-between rounded-xl border border-white/15 bg-[#140E2B] px-3 py-2.5"
                  >
                    <div>
                      <p className="font-bold">{String(m.nome)}</p>
                      <p className="text-white/70">{String(m.email)}</p>
                    </div>
                    <StatusBadge tipo="petroleo" texto={String(m.papel)} />
                  </div>
                ))}
              </div>
            </section>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch("/api/operacao", {
                    method: "POST",
                    body: JSON.stringify({
                      acao: "convidar_equipe",
                      nome: novoNome,
                      email: novoEmail,
                      papel: novoPapel,
                      senhaTemporaria: novaSenha,
                    }),
                  });
                  setNovoNome("");
                  setNovoEmail("");
                  await carregarSecao("equipe");
                  setFeedback({ tipo: "ok", titulo: "Convite e acesso individual criados." });
                } catch (err) {
                  if (err instanceof ErroApiCliente) {
                    setFeedback({ tipo: "erro", titulo: err.message });
                  }
                }
              }}
              className="space-y-3 rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5"
            >
              <h2 className="text-base font-bold">Convidar pessoa da equipe</h2>
              <input
                required
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
                placeholder="Nome completo"
                className="w-full rounded-xl border border-white/25 px-3 text-sm"
              />
              <input
                required
                type="email"
                value={novoEmail}
                onChange={(e) => setNovoEmail(e.target.value)}
                placeholder="E-mail individual"
                className="w-full rounded-xl border border-white/25 px-3 text-sm"
              />
              <select
                value={novoPapel}
                onChange={(e) => setNovoPapel(e.target.value)}
                className="w-full rounded-xl border border-white/25 bg-[#251B4C] px-3 text-sm"
              >
                <option value="vendedor">Vendedor (balcão, reserva e cliente)</option>
                <option value="caixa">Caixa (cobrança, turno e troca)</option>
                <option value="estoquista">Estoquista (grade, entrada e inventário)</option>
                <option value="gerente">Gerente (aprovações, custos e relatórios)</option>
                <option value="contabilidade">Contabilidade (somente leitura/exportação)</option>
              </select>
              <input
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                placeholder="Senha inicial (treinamento)"
                className="w-full rounded-xl border border-white/25 px-3 text-sm"
              />
              <button
                type="submit"
                className="w-full rounded-full bg-[#630FFF] py-3 text-sm font-bold text-white"
              >
                Enviar convite individual
              </button>
            </form>
          </div>
        )}

        {/* SEÇÃO 5: AJUDA E SUPORTE AUDITADO */}
        {secao === "ajuda" && ajuda && (
          <div className="grid gap-4 lg:grid-cols-2">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await apiFetch<{
                    protocolo: string;
                    prioridade: string;
                    slaPrimeiraRespostaMin: number;
                  }>("/api/operacao", {
                    method: "POST",
                    body: JSON.stringify({
                      acao: "abrir_chamado",
                      categoria: chamadoCat,
                      titulo: chamadoTitulo,
                      descricao: chamadoDesc,
                    }),
                  });
                  setChamadoTitulo("");
                  setChamadoDesc("");
                  await carregarSecao("ajuda");
                  setFeedback({
                    tipo: "ok",
                    titulo: `Chamado ${res.protocolo} aberto (prioridade ${res.prioridade}, 1ª resposta em até ${res.slaPrimeiraRespostaMin} min).`,
                    detalhe: "Apenas diagnóstico técnico sanitizado foi anexado.",
                  });
                } catch (err) {
                  if (err instanceof ErroApiCliente) {
                    setFeedback({ tipo: "erro", titulo: err.message });
                  }
                }
              }}
              className="space-y-3 rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5"
            >
              <h2 className="text-base font-bold">Abrir chamado de suporte</h2>
              <select
                value={chamadoCat}
                onChange={(e) => setChamadoCat(e.target.value)}
                className="w-full rounded-xl border border-white/25 bg-[#251B4C] px-3 text-sm"
              >
                <option value="caixa_parado">Caixa parado (Prioridade crítica · 15 min)</option>
                <option value="pagamento_duplicado">Pagamento duplicado (Crítica · 15 min)</option>
                <option value="falha_fiscal">Falha fiscal (Crítica · 15 min)</option>
                <option value="estoque">Dúvida de estoque / grade</option>
                <option value="duvida">Dúvida operacional</option>
              </select>
              <input
                required
                value={chamadoTitulo}
                onChange={(e) => setChamadoTitulo(e.target.value)}
                placeholder="Resumo do que aconteceu"
                className="w-full rounded-xl border border-white/25 px-3 text-sm"
              />
              <textarea
                required
                rows={3}
                value={chamadoDesc}
                onChange={(e) => setChamadoDesc(e.target.value)}
                placeholder="Descreva a tela e o passo em que travou..."
                className="w-full rounded-xl border border-white/25 p-3 text-sm"
              />
              <button
                type="submit"
                className="w-full rounded-full bg-[#630FFF] py-3 text-sm font-bold text-white"
              >
                Abrir chamado com protocolo
              </button>
            </form>

            <div className="space-y-4">
              <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
                <h2 className="text-base font-bold">Acesso remoto temporário ao suporte</h2>
                <p className="mt-1 text-xs text-white/70">
                  Por padrão o suporte não vê vendas nem dados da loja. Você pode autorizar leitura temporária (60 min) e revogar na hora.
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch("/api/operacao", {
                        method: "POST",
                        body: JSON.stringify({
                          acao: "autorizar_suporte",
                          motivo: "Atendimento técnico solicitado pela loja",
                          duracaoMinutos: 60,
                        }),
                      });
                      await carregarSecao("ajuda");
                      setFeedback({ tipo: "ok", titulo: "Acesso temporário de leitura autorizado por 60 minutos." });
                    } catch (err) {
                      if (err instanceof ErroApiCliente) {
                        setFeedback({ tipo: "erro", titulo: err.message });
                      }
                    }
                  }}
                  className="mt-3 rounded-xl border border-[#630FFF] bg-[#40077C] px-4 py-2.5 text-xs font-bold text-white"
                >
                  Autorizar leitura por 60 minutos
                </button>

                <div className="mt-3 space-y-2 text-xs">
                  {ajuda.acessosSuporte.map((a) => (
                    <div
                      key={String(a.id)}
                      className="flex items-center justify-between rounded-xl border border-white/15 bg-[#140E2B] p-2.5"
                    >
                      <div>
                        <p className="font-semibold">{String(a.motivo)}</p>
                        <p className="text-[11px] text-white/70">
                          Expira: {formatarDataHoraLocal(String(a.expira_em))}
                        </p>
                      </div>
                      {a.revogado_em ? (
                        <StatusBadge tipo="neutro" texto="Revogado" />
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch("/api/operacao", {
                              method: "POST",
                              body: JSON.stringify({ acao: "revogar_suporte", acessoId: String(a.id) }),
                            });
                            await carregarSecao("ajuda");
                          }}
                          className="min-h-[32px] rounded-lg bg-[#991B1B] px-2.5 text-xs font-bold text-white"
                        >
                          Revogar agora
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
                <h3 className="mb-2 text-sm font-bold">Chamados recentes</h3>
                {ajuda.chamados.length === 0 ? (
                  <p className="text-xs text-white/70">Nenhum chamado aberto.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {ajuda.chamados.map((c) => (
                      <div key={String(c.id)} className="rounded-xl border border-white/15 bg-[#140E2B] p-2.5">
                        <div className="flex justify-between">
                          <strong>{String(c.protocolo)} · {String(c.titulo)}</strong>
                          <StatusBadge tipo="aviso" texto={String(c.status)} />
                        </div>
                        <p className="mt-0.5 text-white/70">{String(c.descricao)}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* SEÇÃO 6: CONFIGURAÇÕES E TREINAMENTO */}
        {secao === "configuracoes" && config && (
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5 text-xs">
              <h2 className="text-base font-bold">Assinatura e unidades</h2>
              <p className="mt-1 text-white/70">
                A mensalidade do software é administrativa e nunca entra na gaveta ou no caixa da loja.
              </p>
              {config.empresa && (
                <dl className="mt-3 space-y-1.5 rounded-xl bg-[#140E2B] p-3">
                  <div className="flex justify-between">
                    <dt>Loja</dt>
                    <dd className="font-bold">{String(config.empresa.nome_fantasia)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Cidade / UF</dt>
                    <dd className="font-bold">
                      {String(config.empresa.cidade)} / {String(config.empresa.uf)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Ambiente</dt>
                    <dd className="font-bold uppercase">{String(config.empresa.ambiente)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Plano / Status</dt>
                    <dd className="font-bold">
                      {String(config.empresa.plano)} ({String(config.empresa.status_assinatura)})
                    </dd>
                  </div>
                </dl>
              )}
              <div className="mt-3 space-y-1.5">
                <p className="font-bold">Requisitos de produção</p>
                {[
                  { item: "Banco PostgreSQL com RLS e backup testado", ok: true },
                  { item: "Credenciamento PAF-NFC-e SEF/SC (Ato DIAT 54/2026)", ok: false },
                  { item: "Certificado A1/A3 + CSC oficial da loja", ok: false },
                  { item: "Validação tributária pelo contador + política de trocas", ok: false },
                ].map((r) => (
                  <div key={r.item} className="flex items-center gap-2">
                    {r.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-[#6EE7B7]" />
                    ) : (
                      <Clock className="h-4 w-4 text-[#FCD34D]" />
                    )}
                    <span>{r.item}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-[#9F2B50] bg-[#251B4C] p-5">
              <div className="flex items-center gap-2 text-[#FDA4AF]">
                <ShieldAlert className="h-5 w-5" />
                <h2 className="text-base font-bold">Reiniciar dados de treinamento</h2>
              </div>
              <p className="mt-1 text-xs text-white/70">
                Afeta exclusivamente o ambiente de treinamento. Digite{" "}
                <strong>LIMPAR TREINAMENTO</strong> para restaurar as peças fictícias iniciais.
              </p>
              <input
                value={confirmReset}
                onChange={(e) => setConfirmReset(e.target.value)}
                placeholder="LIMPAR TREINAMENTO"
                className="mt-3 w-full rounded-xl border border-white/25 px-3 text-sm"
              />
              <button
                type="button"
                disabled={confirmReset !== "LIMPAR TREINAMENTO"}
                onClick={async () => {
                  try {
                    const res = await apiFetch<{ mensagem: string }>("/api/operacao", {
                      method: "POST",
                      body: JSON.stringify({
                        acao: "reset_treinamento",
                        confirmacao: "LIMPAR TREINAMENTO",
                      }),
                    });
                    setConfirmReset("");
                    setFeedback({ tipo: "ok", titulo: res.mensagem });
                  } catch (err) {
                    if (err instanceof ErroApiCliente) {
                      setFeedback({ tipo: "erro", titulo: err.message });
                    }
                  }
                }}
                className="mt-3 w-full rounded-xl bg-[#991B1B] py-3 text-xs font-bold text-white disabled:opacity-40"
              >
                Confirmar limpeza do treinamento
              </button>
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
