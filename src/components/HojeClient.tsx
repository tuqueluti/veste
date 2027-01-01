"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Download,
  ShoppingBag,
  Plus,
  Calendar,
  MoreHorizontal,
  Check,
  X,
  ArrowUpRight,
  AlertTriangle,
  Wallet,
} from "lucide-react";
import type { ContextoSessao } from "@/lib/auth/session";
import { AppShell } from "./AppShell";
import { PearEyebrow, StatusBadge } from "./UiPrimitives";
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

/** Anel circular estilo Pear ("My Vibe 88" / medidor central "87" em fundo preto com arco neon #FF00B4 -> #ED2BFE) */
function AnelVibePear({
  percentual,
  valorCentral,
  rotulo,
  tamanho = 186,
}: {
  percentual: number;
  valorCentral: string;
  rotulo: string;
  tamanho?: number;
}) {
  const pct = Math.max(0, Math.min(100, percentual));
  const r = 72;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;

  return (
    <div
      className="relative mx-auto flex items-center justify-center rounded-full bg-black shadow-[0_0_32px_rgba(99,15,255,0.45)]"
      style={{ width: tamanho, height: tamanho }}
    >
      <svg viewBox="0 0 180 180" className="h-full w-full" role="img" aria-label={`${valorCentral} ${rotulo}`}>
        <defs>
          <linearGradient id="pearRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FF00B4" />
            <stop offset="55%" stopColor="#ED2BFE" />
            <stop offset="100%" stopColor="#38D9F5" />
          </linearGradient>
        </defs>
        <circle cx="90" cy="90" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="9" />
        <circle
          cx="90"
          cy="90"
          r={r}
          fill="none"
          stroke="url(#pearRingGrad)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circ}`}
          transform="rotate(-90 90 90)"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-display tabular-nums text-4xl leading-none text-[#F4F3F1]">
          {valorCentral}
        </span>
        <span className="mt-1.5 text-[11px] font-semibold text-white/75">{rotulo}</span>
      </div>
    </div>
  );
}

export function HojeClient({ sessao }: { sessao: ContextoSessao }) {
  const [dados, setDados] = useState<PainelHojeDados | null>(null);
  const [destaqueDispensado, setDestaqueDispensado] = useState(false);

  useEffect(() => {
    apiFetch<PainelHojeDados>("/api/hoje").then(setDados).catch(() => undefined);
  }, []);

  if (!dados) {
    return (
      <AppShell sessao={sessao} titulo="Hoje na Loja" subtitulo={sessao.lojaNome}>
        <p className="py-12 text-center text-sm text-white/70">Carregando painel do dia...</p>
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
      : [42, 20, 48, 22, 74, 24, Math.max(38, Math.round(pctMeta) || 68), 46, 26, 78, 30, 52, 28][idx]!;
    return { idx, altura: baseAltura, ehHoje };
  });

  const alertaDestaque = dados.alertas[0];

  return (
    <AppShell
      sessao={sessao}
      titulo="Hoje na Loja"
      subtitulo={`${formatarDataCurta(dados.dataReferencia)} · ${sessao.lojaNome}`}
      acoesCabecalho={
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/hoje?tipo=exportar_csv"
            className="btn-touch inline-flex items-center gap-2 rounded-full border border-white/80 bg-transparent px-4 py-2 text-xs font-semibold text-white transition hover:bg-white hover:text-[#630FFF]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Baixar Relatório</span>
          </a>
          <Link
            href="/vender"
            className="btn-touch inline-flex items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-bold text-[#630FFF] transition hover:bg-[#40077C] hover:text-white"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>Abrir Caixa / Vender</span>
          </Link>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-5 lg:grid-cols-12">
          {/* COLUNA ESQUERDA (5 cols): Card Hero #630FFF com cantos 42px estilo Pear */}
          <section className="pear-hero-bg flex flex-col justify-between rounded-[36px] border border-white/15 p-6 shadow-[0_12px_36px_rgba(0,0,0,0.3)] lg:col-span-5">
            <div>
              <div className="flex items-start justify-between">
                <div>
                  <PearEyebrow texto="Resumo de Vendas" />
                  <h2 className="font-display mt-1 text-3xl text-[#F4F3F1]">
                    Ritmo do dia
                  </h2>
                </div>
                <Link
                  href="/vendas"
                  aria-label="Abrir histórico de vendas"
                  className="btn-touch flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-[#110B24]/60 text-white transition hover:bg-white hover:text-[#630FFF]"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Link>
              </div>

              <div className="my-6">
                <AnelVibePear
                  percentual={ind.vendasLiquidasCentavos > 0 ? pctMeta : 68}
                  valorCentral={
                    ind.vendasLiquidasCentavos > 0 ? `${pctMeta.toFixed(0)}%` : "Hoje"
                  }
                  rotulo={
                    ind.vendasLiquidasCentavos > 0
                      ? `Meta ${formatarReais(ind.metaDiariaCentavos)}`
                      : `Meta ${formatarReais(ind.metaDiariaCentavos)}`
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Link
                href="/vendas"
                className="flex flex-col justify-between rounded-[22px] border border-white/15 bg-[#110B24]/75 p-4 transition hover:border-white/40"
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-xs font-medium text-white/75">
                    Vendas
                    <br />
                    concluídas
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#630FFF] px-2.5 py-0.5 text-[10px] font-bold text-white">
                    {ind.pecasPorVenda} pç
                    <ArrowUpRight className="h-3 w-3" />
                  </span>
                </div>
                <p className="tabular-nums mt-4 text-3xl font-bold text-white">
                  {ind.numeroVendasConcluidas}
                </p>
              </Link>

              <Link
                href="/caixa"
                className="flex flex-col justify-between rounded-[22px] border border-white/15 bg-[#110B24]/75 p-4 transition hover:border-white/40"
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-xs font-medium text-white/75">
                    Total
                    <br />
                    líquido
                  </span>
                  <span className="rounded-full border border-white/25 px-2 py-0.5 text-[10px] font-semibold text-white">
                    Ticket {formatarReais(ind.ticketMedioCentavos)}
                  </span>
                </div>
                <p className="tabular-nums mt-4 text-xl font-bold text-[#F4F3F1] sm:text-2xl">
                  {formatarReais(ind.vendasLiquidasCentavos)}
                </p>
              </Link>
            </div>
          </section>

          {/* COLUNA DIREITA (7 cols) */}
          <div className="flex flex-col gap-5 lg:col-span-7">
            {/* Barra de equipe em pills (estilo Team do Pear) */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-full border border-white/15 bg-[#110B24] px-3 py-2">
              <div className="flex items-center gap-2">
                <div className="flex -space-x-2">
                  {dados.equipeResumo.slice(0, 4).map((m) => (
                    <div
                      key={m.id}
                      title={`${m.nome} (${m.papel})`}
                      className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#110B24] bg-black text-xs font-bold text-white ring-1 ring-[#630FFF]"
                    >
                      {m.nome
                        .split(" ")
                        .slice(0, 2)
                        .map((p) => p[0])
                        .join("")}
                    </div>
                  ))}
                </div>
                <Link
                  href="/mais?secao=equipe"
                  className="btn-touch inline-flex items-center gap-1.5 rounded-full bg-[#630FFF] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#762BFF]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Convidar</span>
                </Link>
              </div>

              <div className="flex items-center gap-2">
                {ind.esperadoCaixaCentavos !== null && (
                  <Link
                    href="/caixa"
                    className="btn-touch inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#251B4C] px-4 py-2 text-xs font-bold text-white hover:border-[#630FFF]"
                  >
                    <Wallet className="h-3.5 w-3.5 text-[#38D9F5]" />
                    <span className="tabular-nums">
                      Gaveta: {formatarReais(ind.esperadoCaixaCentavos)}
                    </span>
                  </Link>
                )}
                <Link
                  href="/caixa"
                  aria-label="Abrir turnos de caixa"
                  className="btn-touch flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-[#1C1539] text-white hover:bg-white hover:text-[#630FFF]"
                >
                  <Calendar className="h-4 w-4" />
                </Link>
              </div>
            </div>

            {/* Índice de Disponibilidade & Giro + Anel Grade Ativa */}
            <div className="grid gap-5 sm:grid-cols-12">
              <section className="flex flex-col justify-between rounded-[32px] border border-white/15 bg-[#251B4C] p-5 sm:col-span-8">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <PearEyebrow texto="Grade em tempo real" />
                    <h3 className="font-display mt-1 text-2xl text-[#F4F3F1]">
                      Índice de Disponibilidade
                    </h3>
                    <p className="text-xs text-white/70">
                      {ind.variantesDisponiveis} de {ind.totalVariantesAtivas} variações livres na arara
                    </p>
                  </div>
                  <p className="tabular-nums text-2xl font-bold text-[#38D9F5]">
                    {ind.disponibilidadeGradePct.toFixed(1)}%
                  </p>
                </div>

                <div className="mt-4 rounded-2xl border border-white/10 bg-[#110B24] px-4 pb-3 pt-7">
                  <div className="relative flex h-24 items-end justify-between gap-1.5">
                    {barrasRitmo.map((b) => (
                      <div key={b.idx} className="relative flex flex-1 flex-col items-center">
                        {b.ehHoje && (
                          <span className="pear-glow absolute -top-7 whitespace-nowrap rounded-full bg-[#630FFF] px-2.5 py-0.5 text-[10px] font-bold text-white">
                            {formatarDataCurta(dados.dataReferencia)}
                          </span>
                        )}
                        <div
                          className={`w-2.5 rounded-full transition-all ${
                            b.ehHoje
                              ? "bg-gradient-to-t from-[#630FFF] to-[#FF00B4] shadow-[0_0_12px_#630FFF]"
                              : "bg-white/20"
                          }`}
                          style={{ height: `${Math.max(16, Math.round((b.altura / 100) * 86))}px` }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              <section className="flex items-center justify-center rounded-[32px] border border-white/15 bg-[#40077C] p-4 sm:col-span-4">
                <AnelVibePear
                  percentual={ind.disponibilidadeGradePct}
                  valorCentral={`${ind.disponibilidadeGradePct.toFixed(0)}%`}
                  rotulo="Grade Ativa"
                  tamanho={154}
                />
              </section>
            </div>

            {/* Reserva em Destaque (#630FFF) + Receita por Meio (#251B4C) */}
            <div className="grid gap-5 sm:grid-cols-12">
              <section className="flex flex-col justify-between rounded-[32px] bg-[#630FFF] p-5 text-white shadow-[0_10px_30px_rgba(99,15,255,0.3)] sm:col-span-5">
                <div>
                  <PearEyebrow
                    texto={dados.reservaDestaque ? "Reserva ativa" : "Foco do balcão"}
                  />
                  <h3 className="font-display mt-1 text-2xl text-[#F4F3F1]">
                    {dados.reservaDestaque ? dados.reservaDestaque.codigo_curto : "Tudo em ordem"}
                  </h3>
                  <p className="text-xs text-white/85">
                    {dados.reservaDestaque
                      ? "Peça separada aguardando a cliente"
                      : alertaDestaque?.titulo ?? "Sem pendências críticas agora"}
                  </p>
                </div>

                {!destaqueDispensado ? (
                  <div className="mt-4 rounded-[22px] bg-[#110B24] p-3.5 text-white">
                    <div className="flex items-center gap-2">
                      <Link
                        href={dados.reservaDestaque ? "/reservas" : alertaDestaque?.rota ?? "/vender"}
                        className="btn-touch flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#630FFF] transition hover:bg-[#40077C] hover:text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Atender</span>
                      </Link>
                      <button
                        type="button"
                        aria-label="Ocultar destaque"
                        onClick={() => setDestaqueDispensado(true)}
                        className="flex h-11 w-11 items-center justify-center rounded-full border border-white/25 text-white hover:bg-white/10"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-3 rounded-xl bg-white/5 px-3 py-2">
                      <p className="truncate text-sm font-bold">
                        {dados.reservaDestaque?.nome_contato ?? "Operação em dia"}
                      </p>
                      <p className="truncate text-xs text-white/70">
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
                    className="mt-4 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#630FFF]"
                  >
                    Mostrar novamente
                  </button>
                )}
              </section>

              <section className="flex flex-col justify-between rounded-[32px] border border-white/15 bg-[#251B4C] p-5 sm:col-span-7">
                <div className="flex items-start justify-between">
                  <div>
                    <PearEyebrow texto="Receita por meio" />
                    <p className="font-display tabular-nums mt-1 text-3xl text-[#F4F3F1]">
                      {formatarReais(totalMeios || ind.vendasLiquidasCentavos)}
                    </p>
                  </div>
                  <Link
                    href="/mais?secao=relatorios"
                    aria-label="Ver relatórios financeiros"
                    className="btn-touch flex h-10 w-10 items-center justify-center rounded-full border border-white/20 text-white hover:bg-white hover:text-[#630FFF]"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Link>
                </div>

                <div className="mt-4 grid grid-cols-4 gap-2.5">
                  {dados.receitaPorMeio.map((m) => {
                    const pct = totalMeios > 0 ? Math.round((m.valorCentavos / totalMeios) * 100) : 0;
                    const alturaPct =
                      totalMeios > 0 ? Math.max(24, Math.round((m.valorCentavos / maxMeio) * 100)) : 28;
                    const ehPrincipal = m.nome === maiorMeioNome && m.valorCentavos > 0;
                    return (
                      <div key={m.nome} className="flex flex-col items-center">
                        <span className="tabular-nums mb-1.5 text-[11px] font-semibold text-white/75">
                          {pct}%
                        </span>
                        <div className="relative flex h-24 w-full items-end overflow-hidden rounded-2xl border border-white/10 bg-[#110B24]">
                          <div
                            className={`w-full rounded-2xl transition-all ${
                              ehPrincipal
                                ? "bg-gradient-to-t from-[#630FFF] to-[#ED2BFE]"
                                : "bg-[#40077C]"
                            }`}
                            style={{ height: `${alturaPct}%` }}
                          />
                          <span className="tabular-nums absolute left-1/2 -translate-x-1/2 rounded-full bg-white px-2 py-0.5 text-[9px] font-bold text-[#630FFF]" style={{ bottom: `calc(${Math.min(70, alturaPct)}% - 10px)` }}>
                            {m.valorCentavos >= 100000
                              ? `${(m.valorCentavos / 100000).toFixed(1)}k`
                              : formatarReais(m.valorCentavos).replace("R$ ", "")}
                          </span>
                        </div>
                        <span className="mt-1.5 truncate text-[11px] font-medium text-white/80">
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

        {/* Faixa inferior: Alertas + Ruptura */}
        <div className="grid gap-5 lg:grid-cols-12">
          <section className="rounded-[28px] border border-white/15 bg-[#251B4C] p-5 lg:col-span-5">
            <PearEyebrow texto="Alertas acionáveis" />
            <h3 className="font-display mb-3 mt-1 text-2xl text-[#F4F3F1]">Pendências do dia</h3>
            {dados.alertas.length === 0 ? (
              <p className="text-sm text-[#6EE7B7]">
                Tudo em dia por aqui — sem pagamentos incertos, reservas atrasadas ou pendências fiscais.
              </p>
            ) : (
              <div className="space-y-2">
                {dados.alertas.map((a, idx) => (
                  <Link
                    key={idx}
                    href={a.rota}
                    className="flex items-start gap-2.5 rounded-2xl border border-white/10 bg-[#110B24] p-3 text-xs transition hover:border-[#630FFF]"
                  >
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        a.prioridade === "alta" ? "text-[#FDA4AF]" : "text-[#FCD34D]"
                      }`}
                    />
                    <div>
                      <p className="font-bold text-white">{a.titulo}</p>
                      <p className="text-white/70">{a.detalhe}</p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-[28px] border border-white/15 bg-[#40077C] p-5 lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <PearEyebrow texto="Estoque mínimo" />
                <h3 className="font-display mt-1 text-2xl text-[#F4F3F1]">
                  Ruptura e reposição de grade
                </h3>
              </div>
              <Link
                href="/estoque"
                className="btn-touch inline-flex items-center rounded-full bg-white px-4 py-2 text-xs font-bold text-[#630FFF]"
              >
                Abrir grade
              </Link>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {dados.rupturas.slice(0, 4).map((r) => (
                <div
                  key={r.variante_id}
                  className="rounded-2xl border border-white/15 bg-[#1C1539]/90 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{r.referencia}</span>
                    <StatusBadge
                      tipo={r.disponivel === 0 ? "erro" : "aviso"}
                      texto={r.disponivel === 0 ? "Esgotada" : `${r.disponivel} livre`}
                    />
                  </div>
                  <p className="mt-1.5 truncate font-semibold text-white">{r.nome}</p>
                  <p className="text-white/70">
                    {r.cor_nome} · Tam {r.tamanho}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
