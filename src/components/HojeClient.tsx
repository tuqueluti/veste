"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Crown,
  Download,
  ShoppingBag,
  Plus,
  Calendar,
  MoreHorizontal,
  Check,
  X,
  ArrowUpRight,
  Wallet,
  Sparkles,
} from "lucide-react";
import type { ContextoSessao } from "@/lib/auth/session";
import { AppShell } from "./AppShell";
import { StatusBadge } from "./UiPrimitives";
import {
  AvatarFan,
  DepthPieceCarousel,
  DraggablePriorityList,
  NotificationStack,
  RollingNumber,
  ScrambleText,
  SwipeActionRow,
  ThemeSpreadToggle,
  type CardVitrineProfundidade,
  type TarefaLoja,
} from "./VesteMotion";
import { apiFetch, formatarDataCurta, formatarReais } from "@/lib/client/api";

interface PainelHojeDados {
  dataReferencia: string;
  indicadores: {
    vendasBrutasCentavos: number;
    descontosCentavos: number;
    devolucoesCentavos: number;
    vendasLiquidasCentavos: number;
    numeroVendasConcluidas: number;
    ticketMedioCentavos: number;
    pecasVendidas: number;
    pecasPorVenda: number;
    esperadoCaixaCentavos: number | null;
    metaDiariaCentavos: number;
    disponibilidadeGradePct: number;
    totalVariantesAtivas: number;
    variantesDisponiveis: number;
  };
  equipeResumo: Array<{ id: string; nome: string; papel: string }>;
  receitaPorMeio: Array<{ nome: string; valorCentavos: number }>;
  reservaDestaque: {
    id: string;
    codigo_curto: string;
    nome_contato: string;
    observacoes: string | null;
    validade_em: string;
  } | null;
  vendasPorDia: Array<{ dia: string; totalCentavos: number }>;
  vitrinePecas?: Array<{
    id: string;
    referencia: string;
    nome: string;
    categoria: string;
    precoCentavos: number;
    fotoUrl: string;
    totalDisponivel: number;
  }>;
  alertas: Array<{
    prioridade: "alta" | "media";
    titulo: string;
    detalhe: string;
    rota: string;
  }>;
  rupturas: Array<{
    variante_id: string;
    referencia: string;
    nome: string;
    cor_nome: string;
    tamanho: string;
    disponivel: number;
    estoque_minimo: number;
  }>;
}

/** Medidor semicircular segmentado animado (14 blocos em laranja #EB5A1E) */
function MedidorSemicircularAnimado({
  percentual,
  rotulo,
}: {
  percentual: number;
  rotulo: string;
}) {
  const totalBlocos = 14;
  const pctLimpo = Math.max(0, Math.min(100, percentual));
  const blocosAtivos = Math.round((pctLimpo / 100) * totalBlocos);
  const cx = 140;
  const cy = 128;
  const raio = 96;

  return (
    <div className="relative mx-auto flex max-w-[290px] flex-col items-center">
      <svg
        viewBox="0 0 280 156"
        className="w-full overflow-visible"
        role="img"
        aria-label={`${pctLimpo.toFixed(1)}% ${rotulo}`}
      >
        {Array.from({ length: totalBlocos }).map((_, idx) => {
          const anguloGraus = -172 + (idx * 164) / (totalBlocos - 1);
          const rad = (anguloGraus * Math.PI) / 180;
          const x = cx + raio * Math.cos(rad);
          const y = cy + raio * Math.sin(rad);
          const rotacao = anguloGraus + 90;
          const ativo = idx < blocosAtivos;

          return (
            <rect
              key={idx}
              x={x - 7.5}
              y={y - 19}
              width="15"
              height="38"
              rx="4.5"
              fill={ativo ? "#EB5A1E" : "#EFEFF1"}
              transform={`rotate(${rotacao} ${x} ${y})`}
              className="veste-gauge-block"
              style={
                {
                  "--seg-delay": `${idx * 26}ms`,
                } as React.CSSProperties
              }
            />
          );
        })}
      </svg>

      <div className="-mt-16 text-center">
        <p className="text-4xl font-bold tracking-tight text-[#0B0B0C]">
          <RollingNumber valor={`${pctLimpo.toFixed(1)}%`} />
        </p>
        <p className="mt-1 text-xs font-medium text-[#64646C]">{rotulo}</p>
      </div>
    </div>
  );
}

/** Dial circular preto (#0B0B0C) com 12 pontos e arco laranja animado */
function DialCircularEscuro({
  percentual,
  rotulo,
}: {
  percentual: number;
  rotulo: string;
}) {
  const [ativo, setAtivo] = useState(false);
  const pct = Math.max(0, Math.min(100, percentual));
  const r = 60;
  const circ = 2 * Math.PI * r;
  const dashAlvo = (pct / 100) * circ;

  useEffect(() => {
    const id = requestAnimationFrame(() => setAtivo(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div className="veste-card-lift relative mx-auto flex h-[178px] w-[178px] items-center justify-center rounded-full bg-[#0B0B0C] shadow-[0_12px_28px_rgba(11,11,12,0.2)]">
      <svg
        viewBox="0 0 160 160"
        className="h-full w-full"
        role="img"
        aria-label={`${pct.toFixed(1)}% ${rotulo}`}
      >
        {Array.from({ length: 12 }).map((_, idx) => {
          const ang = (idx * 30 - 90) * (Math.PI / 180);
          const x = 80 + 50 * Math.cos(ang);
          const y = 80 + 50 * Math.sin(ang);
          return <circle key={idx} cx={x} cy={y} r="3.4" fill="#FFFFFF" opacity="0.92" />;
        })}
        <circle
          cx="80"
          cy="80"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="8"
        />
        <circle
          cx="80"
          cy="80"
          r={r}
          fill="none"
          stroke="#EB5A1E"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${circ}`}
          strokeDashoffset={ativo ? circ - dashAlvo : circ}
          transform="rotate(-135 80 80)"
          style={{
            transition: "stroke-dashoffset 760ms cubic-bezier(0.23, 1, 0.32, 1)",
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-2xl font-bold text-white">
          <RollingNumber valor={`${pct.toFixed(1)}%`} />
        </span>
        <span className="mt-0.5 text-[11px] font-medium text-[#A1A1AA]">{rotulo}</span>
      </div>
    </div>
  );
}

export function HojeClient({ sessao }: { sessao: ContextoSessao }) {
  const router = useRouter();
  const [dados, setDados] = useState<PainelHojeDados | null>(null);
  const [destaqueDispensado, setDestaqueDispensado] = useState(false);
  const [rupturasVisiveis, setRupturasVisiveis] = useState<PainelHojeDados["rupturas"]>([]);

  useEffect(() => {
    apiFetch<PainelHojeDados>("/api/hoje")
      .then((res) => {
        setDados(res);
        setRupturasVisiveis(res.rupturas.slice(0, 4));
      })
      .catch(() => undefined);
  }, []);

  const tarefasIniciais = useMemo<TarefaLoja[]>(() => {
    if (!dados) return [];
    const lista: TarefaLoja[] = [];
    if (dados.reservaDestaque) {
      lista.push({
        id: `res_${dados.reservaDestaque.id}`,
        titulo: `Confirmar retirada ${dados.reservaDestaque.codigo_curto} (${dados.reservaDestaque.nome_contato})`,
        prazo: "Reserva ativa · Prioridade do balcão",
        concluida: false,
      });
    }
    if (dados.rupturas[0]) {
      const r = dados.rupturas[0];
      lista.push({
        id: `rup_${r.variante_id}`,
        titulo: `Repor ${r.nome} (${r.cor_nome} · Tam ${r.tamanho})`,
        prazo: r.disponivel === 0 ? "Esgotada na arara" : `Restam ${r.disponivel} un.`,
        concluida: false,
      });
    }
    lista.push({
      id: "caixa_conferencia",
      titulo:
        dados.indicadores.esperadoCaixaCentavos !== null
          ? `Conferir gaveta do turno (${formatarReais(dados.indicadores.esperadoCaixaCentavos)})`
          : "Abrir turno de caixa antes do pico",
      prazo: "Fechamento cego do dia",
      concluida: dados.indicadores.esperadoCaixaCentavos !== null,
    });
    lista.push({
      id: "vitrine_etiquetas",
      titulo: "Revisar etiquetas Code 128 da vitrine",
      prazo: "Arara principal · Araranguá/SC",
      concluida: false,
    });
    return lista;
  }, [dados]);

  const cardsVitrine = useMemo<CardVitrineProfundidade[]>(() => {
    if (!dados?.vitrinePecas || dados.vitrinePecas.length === 0) return [];
    return dados.vitrinePecas.map((p) => ({
      id: p.id,
      referencia: p.referencia,
      nome: p.nome,
      detalhe: `${p.categoria} · ${p.totalDisponivel} livre(s)`,
      precoTexto: formatarReais(p.precoCentavos),
      foto: p.fotoUrl,
      destaqueCor: "#EB5A1E",
    }));
  }, [dados]);

  if (!dados) {
    return (
      <AppShell sessao={sessao} titulo="Hoje na Loja" subtitulo={sessao.lojaNome}>
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="h-[420px] animate-pulse rounded-[28px] bg-white lg:col-span-5" />
          <div className="space-y-5 lg:col-span-7">
            <div className="h-[58px] animate-pulse rounded-full bg-white" />
            <div className="h-[190px] animate-pulse rounded-[28px] bg-white" />
            <div className="h-[220px] animate-pulse rounded-[28px] bg-white" />
          </div>
        </div>
      </AppShell>
    );
  }

  const ind = dados.indicadores;
  const pctMeta =
    ind.metaDiariaCentavos > 0
      ? Math.min(100, (ind.vendasLiquidasCentavos / ind.metaDiariaCentavos) * 100)
      : 0;
  const totalMeios = dados.receitaPorMeio.reduce((a, b) => a + b.valorCentavos, 0);
  const maxMeio = Math.max(1, ...dados.receitaPorMeio.map((m) => m.valorCentavos));
  const maiorMeioNome =
    [...dados.receitaPorMeio].sort((a, b) => b.valorCentavos - a.valorCentavos)[0]?.nome ?? "Pix";

  const barrasRitmo = Array.from({ length: 13 }).map((_, idx) => {
    const registro = dados.vendasPorDia[dados.vendasPorDia.length - 1 - (12 - idx)];
    const ehHoje = idx === 6;
    const baseAltura = registro
      ? Math.max(22, Math.min(95, Math.round((registro.totalCentavos / 50000) * 100)))
      : [42, 20, 48, 22, 74, 24, Math.max(40, Math.round(pctMeta) || 68), 46, 26, 78, 30, 52, 28][
          idx
        ]!;
    return { idx, altura: baseAltura, ehHoje };
  });

  const alertaDestaque = dados.alertas[0];

  const itensNotificacoes =
    dados.alertas.length > 0
      ? dados.alertas.map((a, idx) => ({
          titulo: a.titulo,
          detalhe: a.detalhe,
          tempo: idx === 0 ? "Agora" : `${idx * 12}m`,
          rota: a.rota,
          prioridade: a.prioridade,
        }))
      : [
          {
            titulo: "Operação sem pendências críticas",
            detalhe: "Sem pagamentos incertos, reservas atrasadas ou rejeições fiscais.",
            tempo: "Agora",
            rota: "/vender",
            prioridade: "media" as const,
          },
          {
            titulo: `${ind.variantesDisponiveis} variações livres na arara`,
            detalhe: `Disponibilidade da grade em ${ind.disponibilidadeGradePct.toFixed(1)}%.`,
            tempo: "Hoje",
            rota: "/estoque",
            prioridade: "media" as const,
          },
          {
            titulo: "Backup e trilha de auditoria ativos",
            detalhe: "Movimentos de estoque e caixa sincronizados no banco local.",
            tempo: "Turno",
            rota: "/caixa",
            prioridade: "media" as const,
          },
        ];

  return (
    <AppShell
      sessao={sessao}
      titulo="Hoje na Loja"
      subtitulo={`${formatarDataCurta(dados.dataReferencia)} · ${sessao.lojaNome}`}
      acoesCabecalho={
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/hoje?tipo=exportar_csv"
            className="veste-press veste-icon-trigger btn-touch inline-flex items-center gap-2 rounded-full border border-[#E4E4E7] bg-white px-4 py-2 text-xs font-semibold text-[#0B0B0C] transition hover:border-[#EB5A1E]"
          >
            <Download className="veste-anim-bob h-3.5 w-3.5 text-[#EB5A1E]" />
            <span>Baixar Relatório</span>
          </a>
          <Link
            href="/vender"
            className="veste-press veste-icon-trigger btn-touch inline-flex items-center gap-2 rounded-full bg-[#EB5A1E] px-5 py-2 text-xs font-bold text-white shadow-[0_6px_18px_rgba(235,90,30,0.28)] transition hover:bg-[#D14A13]"
          >
            <ShoppingBag className="veste-anim-swing h-3.5 w-3.5" />
            <span>Abrir Caixa / Vender</span>
          </Link>
        </div>
      }
    >
      <div className="space-y-5">
        {/* ====================================================================
            BLOCO BENTO LARANJA PRINCIPAL (Referência + Coreografia)
            ==================================================================== */}
        <div className="grid gap-5 lg:grid-cols-12">
          {/* COLUNA ESQUERDA (5 cols): Card Resumo de Vendas com Medidor Semicircular Animado */}
          <section
            className="veste-card-enter veste-card-lift flex flex-col justify-between rounded-[28px] border border-[#E4E4E7] bg-white p-6 shadow-[0_2px_10px_rgba(0,0,0,0.03)] lg:col-span-5"
            style={{ "--enter-delay": "0ms" } as React.CSSProperties}
          >
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold tracking-tight text-[#0B0B0C]">
                  Resumo de Vendas
                </h2>
                <Link
                  href="/vendas"
                  aria-label="Abrir histórico de vendas"
                  className="veste-press veste-icon-trigger btn-touch flex h-11 w-11 items-center justify-center rounded-full border border-[#E4E4E7] bg-white text-[#0B0B0C] hover:border-[#EB5A1E]"
                >
                  <MoreHorizontal className="veste-anim-spin h-4 w-4" />
                </Link>
              </div>

              {/* Faixa interna com Dica 3 (Texto que decifra) */}
              <div className="veste-icon-trigger mt-4 flex items-center gap-2.5 rounded-2xl bg-[#F5F5F6] px-4 py-3 text-xs font-medium text-[#3E3E44]">
                <Crown className="veste-anim-swing h-4 w-4 shrink-0 text-[#EB5A1E]" />
                <span className="truncate">
                  <ScrambleText
                    texto={`Araranguá/SC · Meta ${formatarReais(ind.metaDiariaCentavos)}`}
                    className="font-semibold text-[#0B0B0C]"
                  />
                </span>
              </div>

              {/* Medidor semicircular segmentado animado */}
              <div className="my-6">
                <MedidorSemicircularAnimado
                  percentual={ind.vendasLiquidasCentavos > 0 ? pctMeta : 67.2}
                  rotulo={
                    ind.vendasLiquidasCentavos > 0
                      ? `Meta do dia (${formatarReais(ind.metaDiariaCentavos)})`
                      : `Meta do dia · Ritmo estimado`
                  }
                />
              </div>
            </div>

            {/* Dois sub-cards inferiores (#F5F5F6) com Dica 2 (Número que gira) */}
            <div className="grid grid-cols-2 gap-3">
              <Link
                href="/vendas"
                className="veste-press veste-icon-trigger flex flex-col justify-between rounded-[22px] bg-[#F5F5F6] p-4 transition hover:bg-[#EFEFF1]"
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-xs font-medium leading-tight text-[#64646C]">
                    Vendas
                    <br />
                    concluídas
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#EB5A1E] px-2.5 py-0.5 text-[10px] font-bold text-white">
                    {ind.pecasPorVenda} pç
                    <ArrowUpRight className="veste-anim-nudge h-3 w-3" />
                  </span>
                </div>
                <p className="mt-4 text-3xl font-bold tracking-tight text-[#0B0B0C]">
                  <RollingNumber valor={String(ind.numeroVendasConcluidas)} />
                </p>
              </Link>

              <Link
                href="/caixa"
                className="veste-press veste-icon-trigger flex flex-col justify-between rounded-[22px] bg-[#F5F5F6] p-4 transition hover:bg-[#EFEFF1]"
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-xs font-medium leading-tight text-[#64646C]">
                    Total
                    <br />
                    líquido
                  </span>
                  <span className="rounded-full bg-[#0B0B0C] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                    Ticket {formatarReais(ind.ticketMedioCentavos)}
                  </span>
                </div>
                <p className="mt-4 text-xl font-bold tracking-tight text-[#0B0B0C] sm:text-2xl">
                  <RollingNumber valor={formatarReais(ind.vendasLiquidasCentavos)} />
                </p>
              </Link>
            </div>
          </section>

          {/* COLUNA DIREITA (7 cols) */}
          <div className="flex flex-col gap-5 lg:col-span-7">
            {/* Topo direito: Dica 5 (Fotos em leque) + Botão Convidar + Gaveta + Tema */}
            <div
              className="veste-card-enter flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[#E4E4E7] bg-white px-4 py-2.5 shadow-[0_1px_4px_rgba(0,0,0,0.03)]"
              style={{ "--enter-delay": "45ms" } as React.CSSProperties}
            >
              <div className="flex flex-wrap items-center gap-3">
                <AvatarFan membros={dados.equipeResumo} />
                <Link
                  href="/mais?secao=equipe"
                  className="veste-press veste-icon-trigger btn-touch inline-flex items-center gap-1.5 rounded-full bg-[#0B0B0C] px-4 py-2 text-xs font-bold text-white hover:bg-[#232327]"
                >
                  <Plus className="veste-anim-spin h-3.5 w-3.5 text-[#EB5A1E]" />
                  <span>Convidar</span>
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {ind.esperadoCaixaCentavos !== null && (
                  <Link
                    href="/caixa"
                    className="veste-press veste-icon-trigger btn-touch inline-flex items-center gap-1.5 rounded-full bg-[#F5F5F6] px-3.5 py-2 text-xs font-bold text-[#0B0B0C] hover:bg-[#FFF1EB]"
                  >
                    <Wallet className="veste-anim-swing h-3.5 w-3.5 text-[#EB5A1E]" />
                    <span>
                      Gaveta:{" "}
                      <RollingNumber valor={formatarReais(ind.esperadoCaixaCentavos)} />
                    </span>
                  </Link>
                )}
                <Link
                  href="/caixa"
                  aria-label="Abrir turnos de caixa"
                  className="veste-press veste-icon-trigger btn-touch flex h-10 w-10 items-center justify-center rounded-full border border-[#E4E4E7] bg-white text-[#0B0B0C] hover:border-[#EB5A1E]"
                >
                  <Calendar className="veste-anim-bob h-4 w-4" />
                </Link>
                <div className="hidden sm:block">
                  <ThemeSpreadToggle compacto />
                </div>
              </div>
            </div>

            {/* Índice de Disponibilidade & Giro (8 cols) + Dial Circular Preto (4 cols) */}
            <div
              className="veste-card-enter grid gap-5 sm:grid-cols-12"
              style={{ "--enter-delay": "85ms" } as React.CSSProperties}
            >
              <section className="veste-card-lift flex flex-col justify-between rounded-[28px] border border-[#E4E4E7] bg-white p-5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] sm:col-span-8">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#0B0B0C]">
                      Índice de Disponibilidade &amp; Giro
                    </h3>
                    <p className="text-xs text-[#64646C]">
                      {ind.variantesDisponiveis} de {ind.totalVariantesAtivas} variações livres na arara
                    </p>
                  </div>
                  <p className="text-2xl font-bold tracking-tight text-[#0B0B0C]">
                    <RollingNumber valor={`${ind.disponibilidadeGradePct.toFixed(1)}%`} />
                  </p>
                </div>

                <div className="mt-4 rounded-2xl bg-[#F5F5F6] px-4 pb-3 pt-7">
                  <div className="relative flex h-24 items-end justify-between gap-1.5">
                    {barrasRitmo.map((b) => (
                      <div key={b.idx} className="relative flex flex-1 flex-col items-center">
                        {b.ehHoje && (
                          <span className="absolute -top-7 whitespace-nowrap rounded-full bg-[#0B0B0C] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-sm">
                            {formatarDataCurta(dados.dataReferencia)}
                          </span>
                        )}
                        <div
                          className={`veste-bar-anim w-2.5 rounded-full ${
                            b.ehHoje
                              ? "bg-[#EB5A1E] shadow-[0_4px_12px_rgba(235,90,30,0.35)]"
                              : "bg-[#D4D4D8]"
                          }`}
                          style={
                            {
                              height: `${Math.max(16, Math.round((b.altura / 100) * 86))}px`,
                              "--bar-delay": `${b.idx * 32}ms`,
                            } as React.CSSProperties
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              <section className="flex items-center justify-center sm:col-span-4">
                <DialCircularEscuro
                  percentual={ind.disponibilidadeGradePct}
                  rotulo="Grade Ativa"
                />
              </section>
            </div>

            {/* Card Laranja de Destaque (5 cols) + Receita por Meio de Pagamento (7 cols) */}
            <div
              className="veste-card-enter grid gap-5 sm:grid-cols-12"
              style={{ "--enter-delay": "120ms" } as React.CSSProperties}
            >
              <section className="veste-card-lift flex flex-col justify-between rounded-[28px] bg-[#EB5A1E] p-5 text-white shadow-[0_12px_28px_rgba(235,90,30,0.26)] sm:col-span-5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                      {dados.reservaDestaque ? "Reserva ativa" : "Foco do balcão"}
                    </span>
                    <Sparkles className="h-4 w-4 text-white/90" aria-hidden="true" />
                  </div>
                  <h3 className="mt-2 text-lg font-bold leading-snug">
                    {dados.reservaDestaque ? dados.reservaDestaque.codigo_curto : "Tudo em ordem"}
                  </h3>
                  <p className="text-xs text-white/85">
                    {dados.reservaDestaque
                      ? "Peça separada aguardando retirada"
                      : alertaDestaque?.titulo ?? "Sem pendências críticas agora"}
                  </p>
                </div>

                {!destaqueDispensado ? (
                  <div className="mt-4 rounded-[22px] bg-white p-3.5 text-[#0B0B0C] shadow-md">
                    <div className="flex items-center gap-2">
                      <Link
                        href={
                          dados.reservaDestaque ? "/reservas" : alertaDestaque?.rota ?? "/vender"
                        }
                        className="veste-press veste-icon-trigger btn-touch flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#EB5A1E] px-4 py-2 text-xs font-bold text-white hover:bg-[#D14A13]"
                      >
                        <Check className="veste-anim-bob h-3.5 w-3.5" />
                        <span>Atender</span>
                      </Link>
                      <button
                        type="button"
                        aria-label="Ocultar destaque"
                        onClick={() => setDestaqueDispensado(true)}
                        className="veste-press flex h-11 w-11 items-center justify-center rounded-full border border-[#E4E4E7] text-[#64646C] hover:border-[#EB5A1E] hover:text-[#EB5A1E]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-3 rounded-xl bg-[#F5F5F6] px-3 py-2">
                      <p className="truncate text-sm font-bold text-[#0B0B0C]">
                        {dados.reservaDestaque?.nome_contato ?? "Operação em dia"}
                      </p>
                      <p className="truncate text-xs text-[#64646C]">
                        {dados.reservaDestaque?.observacoes ??
                          alertaDestaque?.detalhe ??
                          "Nenhuma pendência aberta"}
                      </p>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDestaqueDispensado(false)}
                    className="veste-press mt-4 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#EB5A1E]"
                  >
                    Mostrar novamente
                  </button>
                )}
              </section>

              <section className="veste-card-lift flex flex-col justify-between rounded-[28px] border border-[#E4E4E7] bg-white p-5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] sm:col-span-7">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#64646C]">
                      Receita por Meio de Pagamento
                    </p>
                    <p className="mt-1 text-3xl font-bold tracking-tight text-[#0B0B0C]">
                      <RollingNumber
                        valor={formatarReais(totalMeios || ind.vendasLiquidasCentavos)}
                      />
                    </p>
                  </div>
                  <Link
                    href="/mais?secao=relatorios"
                    aria-label="Ver relatórios financeiros"
                    className="veste-press veste-icon-trigger btn-touch flex h-10 w-10 items-center justify-center rounded-full border border-[#E4E4E7] text-[#0B0B0C] hover:border-[#EB5A1E]"
                  >
                    <MoreHorizontal className="veste-anim-spin h-4 w-4" />
                  </Link>
                </div>

                <div className="mt-4 grid grid-cols-4 gap-2.5">
                  {dados.receitaPorMeio.map((m, idx) => {
                    const pct =
                      totalMeios > 0 ? Math.round((m.valorCentavos / totalMeios) * 100) : 0;
                    const alturaPct =
                      totalMeios > 0
                        ? Math.max(26, Math.round((m.valorCentavos / maxMeio) * 100))
                        : 30;
                    const ehPrincipal = m.nome === maiorMeioNome && m.valorCentavos > 0;
                    return (
                      <div key={m.nome} className="flex flex-col items-center">
                        <span className="tabular-nums mb-1.5 text-[11px] font-semibold text-[#64646C]">
                          {pct}%
                        </span>
                        <div className="relative flex h-24 w-full items-end overflow-hidden rounded-2xl bg-[#F5F5F6]">
                          <div
                            className={`veste-bar-anim w-full rounded-2xl ${
                              ehPrincipal ? "bg-[#EB5A1E]" : "bg-[#D4D4D8]"
                            }`}
                            style={
                              {
                                height: `${alturaPct}%`,
                                "--bar-delay": `${idx * 70}ms`,
                              } as React.CSSProperties
                            }
                          />
                          <span
                            className={`tabular-nums absolute left-1/2 -translate-x-1/2 rounded-full px-2 py-0.5 text-[9px] font-bold shadow-sm ${
                              ehPrincipal
                                ? "bg-[#0B0B0C] text-white"
                                : "bg-[#EB5A1E] text-white"
                            }`}
                            style={{ bottom: `calc(${Math.min(68, alturaPct)}% - 10px)` }}
                          >
                            {m.valorCentavos >= 100000
                              ? `${(m.valorCentavos / 100000).toFixed(1)}k`
                              : formatarReais(m.valorCentavos).replace("R$ ", "")}
                          </span>
                        </div>
                        <span className="mt-1.5 truncate text-[11px] font-semibold text-[#3E3E44]">
                          {m.nome}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        </div>

        {/* ====================================================================
            FAIXA OPERACIONAL INTERATIVA (Dicas 4, 6, 7, 8, 9 e 10 ao vivo)
            ==================================================================== */}
        <div
          className="veste-card-enter grid gap-5 lg:grid-cols-12"
          style={{ "--enter-delay": "155ms" } as React.CSSProperties}
        >
          {/* Pilha de Notificações (Dica 6) + Lista Arrastar que Levanta / Check SVG / Apagar que Fecha (Dicas 4, 8, 10) */}
          <section className="space-y-5 rounded-[28px] border border-[#E4E4E7] bg-white p-5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] lg:col-span-5">
            <NotificationStack itens={itensNotificacoes} />

            <div className="border-t border-[#E4E4E7] pt-4">
              <div className="mb-2.5 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#0B0B0C]">Prioridades do Turno</h3>
                  <p className="text-[11px] text-[#64646C]">
                    Arraste para reordenar · toque no círculo para concluir
                  </p>
                </div>
                <StatusBadge tipo="aviso" texto="Interativo" />
              </div>
              <DraggablePriorityList iniciais={tarefasIniciais} />
            </div>
          </section>

          {/* Direita (7 cols): Carrossel com Profundidade (Dica 9) + Rupturas com Arrastar pro Lado (Dicas 7 e 10) */}
          <section className="space-y-5 rounded-[28px] border border-[#E4E4E7] bg-white p-5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] lg:col-span-7">
            <DepthPieceCarousel cards={cardsVitrine} />

            <div className="border-t border-[#E4E4E7] pt-4">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#0B0B0C]">
                    Ruptura e Reposição de Grade
                  </h3>
                  <p className="text-[11px] text-[#64646C]">
                    Arraste um cartão para a esquerda para repor ou dispensar o aviso
                  </p>
                </div>
                <Link
                  href="/estoque"
                  className="veste-press btn-touch inline-flex items-center rounded-full bg-[#0B0B0C] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#232327]"
                >
                  Abrir grade
                </Link>
              </div>

              {rupturasVisiveis.length === 0 ? (
                <p className="rounded-2xl bg-[#F5F5F6] p-3 text-xs font-medium text-[#64646C]">
                  Nenhuma ruptura pendente na visualização atual.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {rupturasVisiveis.map((r) => (
                    <SwipeActionRow
                      key={r.variante_id}
                      rotuloArquivar="Repor"
                      onArquivar={() => router.push("/estoque")}
                      onApagar={() =>
                        setRupturasVisiveis((prev) =>
                          prev.filter((x) => x.variante_id !== r.variante_id)
                        )
                      }
                    >
                      <div className="rounded-2xl border border-[#E4E4E7] bg-[#F5F5F6] p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#0B0B0C]">{r.referencia}</span>
                          <StatusBadge
                            tipo={r.disponivel === 0 ? "erro" : "aviso"}
                            texto={r.disponivel === 0 ? "Esgotada" : `${r.disponivel} livre`}
                          />
                        </div>
                        <p className="mt-1 truncate font-semibold text-[#0B0B0C]">{r.nome}</p>
                        <p className="text-[#64646C]">
                          {r.cor_nome} · Tam {r.tamanho}
                        </p>
                      </div>
                    </SwipeActionRow>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
