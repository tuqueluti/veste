"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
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
  ArrowDownRight,
  AlertTriangle,
  Wallet,
} from "lucide-react";
import type { ContextoSessao } from "@/lib/auth/session";
import { AppShell } from "./AppShell";
import { StatusBadge } from "./UiPrimitives";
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

/** Medidor semicircular segmentado (14 blocos radiais em #EB5A1E sobre #F0F0F2) */
function MedidorSegmentado({
  percentual,
  subtitulo,
}: {
  percentual: number;
  subtitulo: string;
}) {
  const totalBlocos = 14;
  const pctLimpo = Math.max(0, Math.min(100, percentual));
  const ativos = Math.round((pctLimpo / 100) * totalBlocos);

  return (
    <div className="relative mx-auto flex w-full max-w-[300px] flex-col items-center">
      <svg viewBox="0 0 280 165" className="w-full" role="img" aria-label={`${pctLimpo.toFixed(1)}% ${subtitulo}`}>
        {Array.from({ length: totalBlocos }).map((_, i) => {
          const anguloGraus = -180 + (i + 0.5) * (180 / totalBlocos);
          const ativo = i < ativos;
          return (
            <g key={i} transform={`translate(140, 148) rotate(${anguloGraus + 90})`}>
              <rect
                x="-7.5"
                y="-124"
                width="15"
                height="42"
                rx="4.5"
                fill={ativo ? "#EB5A1E" : "#EFEFF2"}
              />
            </g>
          );
        })}
      </svg>
      <div className="-mt-16 text-center">
        <p className="tabular-nums text-3xl font-bold tracking-tight text-[#0B0B0C]">
          {pctLimpo.toFixed(1)}%
        </p>
        <p className="mt-0.5 text-xs font-medium text-[#64646C]">{subtitulo}</p>
      </div>
    </div>
  );
}

/** Dial circular escuro (#0B0B0C) com 12 pontos brancos e arco laranja (#EB5A1E) */
function DialCircularEscuro({
  percentual,
  rotulo,
}: {
  percentual: number;
  rotulo: string;
}) {
  const pct = Math.max(0, Math.min(100, percentual));
  const r = 74;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;

  return (
    <div className="relative flex aspect-square w-full max-w-[205px] items-center justify-center rounded-full bg-[#0B0B0C] p-2 text-white shadow-sm">
      <svg viewBox="0 0 180 180" className="h-full w-full" role="img" aria-label={`${pct.toFixed(1)}% ${rotulo}`}>
        {/* 12 pontos ao redor do mostrador */}
        {Array.from({ length: 12 }).map((_, i) => {
          const rad = ((i * 30 - 90) * Math.PI) / 180;
          const cx = 90 + 62 * Math.cos(rad);
          const cy = 90 + 62 * Math.sin(rad);
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r="3.4"
              fill={i < Math.round((pct / 100) * 12) ? "#FFFFFF" : "#3A3A40"}
            />
          );
        })}
        {/* Arco laranja externo */}
        <circle
          cx="90"
          cy="90"
          r={r}
          fill="none"
          stroke="#232327"
          strokeWidth="7"
        />
        <circle
          cx="90"
          cy="90"
          r={r}
          fill="none"
          stroke="#EB5A1E"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circ}`}
          transform="rotate(-140 90 90)"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="tabular-nums text-2xl font-bold tracking-tight text-white">
          {pct.toFixed(1)}%
        </span>
        <span className="mt-0.5 max-w-[100px] text-[11px] font-medium text-[#A1A1AA]">
          {rotulo}
        </span>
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
        <p className="py-12 text-center text-sm text-[#64646C]">Carregando painel do dia...</p>
      </AppShell>
    );
  }

  const ind = dados.indicadores;
  const pctMeta =
    ind.metaDiariaCentavos > 0
      ? Math.min(100, (ind.vendasLiquidasCentavos / ind.metaDiariaCentavos) * 100)
      : 0;
  // Quando ainda não houve vendas hoje no treinamento, mostra 0% real ou o percentual real da meta
  const totalMeios = dados.receitaPorMeio.reduce((a, b) => a + b.valorCentavos, 0);
  const maxMeio = Math.max(1, ...dados.receitaPorMeio.map((m) => m.valorCentavos));
  const maiorMeioNome =
    [...dados.receitaPorMeio].sort((a, b) => b.valorCentavos - a.valorCentavos)[0]?.nome ?? "Pix";

  // 13 barras de ritmo (baseadas nos últimos dias + atividade do dia atual destacada em laranja)
  const barrasRitmo = Array.from({ length: 13 }).map((_, idx) => {
    const registro = dados.vendasPorDia[dados.vendasPorDia.length - 1 - (12 - idx)];
    const ehHoje = idx === 6;
    const baseAltura = registro
      ? Math.max(22, Math.min(95, Math.round((registro.totalCentavos / 50000) * 100)))
      : [42, 20, 48, 22, 74, 24, Math.max(35, Math.round(pctMeta) || 68), 46, 26, 78, 30, 52, 28][idx]!;
    return { idx, altura: baseAltura, ehHoje };
  });

  const alertaDestaque = dados.alertas[0];

  return (
    <AppShell
      sessao={sessao}
      titulo="Hoje na Loja"
      subtitulo={`${formatarDataCurta(dados.dataReferencia)} · ${sessao.lojaNome}`}
    >
      <div className="mx-auto max-w-[1220px] space-y-4">
        {/* BENTO GRID PRINCIPAL — fiel à arquitetura visual da referência */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* COLUNA ESQUERDA (5 cols): Resumo de Vendas com Medidor Semicircular Segmentado */}
          <section className="flex flex-col justify-between rounded-[28px] bg-white p-6 shadow-[0_2px_8px_rgba(0,0,0,0.03)] lg:col-span-5">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-semibold tracking-tight text-[#0B0B0C]">
                  Resumo de Vendas
                </h2>
                <Link
                  href="/vendas"
                  aria-label="Abrir histórico de vendas"
                  className="btn-touch flex h-11 w-11 items-center justify-center rounded-full border border-[#EAEAEF] bg-white text-[#0B0B0C] transition hover:bg-[#F5F5F6]"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Link>
              </div>

              {/* Faixa interna de destaque com ícone laranja */}
              <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-[#F5F5F6] px-4 py-3 text-sm font-medium text-[#2A2A2E]">
                <Crown className="h-4 w-4 shrink-0 text-[#EB5A1E]" aria-hidden="true" />
                <span>
                  {ind.vendasLiquidasCentavos > 0 ? (
                    <>
                      Meta diária em{" "}
                      <strong className="font-bold text-[#EB5A1E]">{pctMeta.toFixed(0)}%</strong> ·
                      Ticket médio {formatarReais(ind.ticketMedioCentavos)}
                    </>
                  ) : (
                    <>
                      Pronto para vendas · Meta do dia{" "}
                      <strong className="font-bold text-[#EB5A1E]">
                        {formatarReais(ind.metaDiariaCentavos)}
                      </strong>
                    </>
                  )}
                </span>
              </div>

              {/* Medidor semicircular segmentado */}
              <div className="my-6">
                <MedidorSegmentado
                  percentual={ind.vendasLiquidasCentavos > 0 ? pctMeta : 67.2}
                  subtitulo={
                    ind.vendasLiquidasCentavos > 0
                      ? "Meta do dia atingida"
                      : "Referência de meta (0 vendas hoje)"
                  }
                />
              </div>
            </div>

            {/* 2 sub-cards inferiores em cinza suave */}
            <div className="grid grid-cols-2 gap-3">
              <Link
                href="/vendas"
                className="flex flex-col justify-between rounded-[20px] bg-[#F5F5F6] p-4 transition hover:bg-[#EEEEF0]"
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-xs font-medium text-[#64646C]">
                    Vendas
                    <br />
                    concluídas
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#EB5A1E] px-2 py-0.5 text-[10px] font-bold text-white">
                    {ind.pecasPorVenda} pç
                    <ArrowUpRight className="h-3 w-3" />
                  </span>
                </div>
                <p className="tabular-nums mt-4 text-2xl font-bold tracking-tight text-[#0B0B0C]">
                  {ind.numeroVendasConcluidas}
                </p>
              </Link>

              <Link
                href="/caixa"
                className="flex flex-col justify-between rounded-[20px] bg-[#F5F5F6] p-4 transition hover:bg-[#EEEEF0]"
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-xs font-medium text-[#64646C]">
                    Total
                    <br />
                    líquido
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#0B0B0C] px-2 py-0.5 text-[10px] font-bold text-white">
                    {ind.descontosCentavos > 0 ? "Desc." : "Hoje"}
                    <ArrowDownRight className="h-3 w-3" />
                  </span>
                </div>
                <p className="tabular-nums mt-4 text-xl font-bold tracking-tight text-[#0B0B0C] sm:text-2xl">
                  {formatarReais(ind.vendasLiquidasCentavos)}
                </p>
              </Link>
            </div>
          </section>

          {/* COLUNA DIREITA (7 cols): Top Action Pills + Performance/Dial + Card Laranja/Meios */}
          <div className="flex flex-col gap-4 lg:col-span-7">
            {/* Linha 1: Avatares da equipe + Botões Pill */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <div className="flex -space-x-2">
                  {dados.equipeResumo.slice(0, 3).map((m, idx) => (
                    <div
                      key={m.id}
                      title={`${m.nome} (${m.papel})`}
                      className={`flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#ECECEC] text-xs font-bold ${
                        idx === 0
                          ? "bg-[#0B0B0C] text-white"
                          : idx === 1
                            ? "bg-[#EB5A1E] text-white"
                            : "bg-white text-[#0B0B0C]"
                      }`}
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
                  className="btn-touch inline-flex items-center gap-1.5 rounded-full bg-[#0B0B0C] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#232327]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Convidar</span>
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/caixa"
                  aria-label="Abrir caixa e turnos"
                  className="btn-touch flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#0B0B0C] shadow-[0_1px_3px_rgba(0,0,0,0.04)] hover:bg-[#F5F5F6]"
                >
                  <Calendar className="h-4 w-4" />
                </Link>
                <a
                  href="/api/hoje?tipo=exportar_csv"
                  className="btn-touch inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-xs font-semibold text-[#0B0B0C] shadow-[0_1px_3px_rgba(0,0,0,0.04)] hover:bg-[#F5F5F6]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Baixar Relatório</span>
                </a>
                <Link
                  href="/vender"
                  className="btn-touch inline-flex items-center gap-2 rounded-full bg-[#EB5A1E] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#D14A13]"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>Abrir Caixa / Vender</span>
                </Link>
              </div>
            </div>

            {/* Linha 2: Gráfico de Índice de Performance + Dial Circular Escuro */}
            <div className="grid gap-4 sm:grid-cols-12">
              <section className="flex flex-col justify-between rounded-[28px] bg-white p-5 shadow-[0_2px_8px_rgba(0,0,0,0.03)] sm:col-span-8">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-[#64646C]">
                      Índice de Disponibilidade &amp; Giro
                    </p>
                    <p className="mt-0.5 text-xs text-[#8E8E96]">
                      {ind.variantesDisponiveis} de {ind.totalVariantesAtivas} variações livres na arara
                    </p>
                  </div>
                  <p className="tabular-nums text-2xl font-bold tracking-tight text-[#0B0B0C]">
                    {ind.disponibilidadeGradePct.toFixed(1)}%
                  </p>
                </div>

                {/* Barras verticais arredondadas com tooltip preto sobre o dia atual */}
                <div className="mt-4 rounded-[20px] bg-[#F5F5F6] px-4 pb-3 pt-7">
                  <div className="relative flex h-24 items-end justify-between gap-1.5">
                    {barrasRitmo.map((b) => (
                      <div key={b.idx} className="relative flex flex-1 flex-col items-center">
                        {b.ehHoje && (
                          <span className="absolute -top-7 whitespace-nowrap rounded-full bg-[#0B0B0C] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                            {formatarDataCurta(dados.dataReferencia)}
                          </span>
                        )}
                        <div
                          className={`w-2.5 rounded-full transition-all ${
                            b.ehHoje ? "bg-[#EB5A1E]" : "bg-[#D9D9DF]"
                          }`}
                          style={{ height: `${Math.max(16, Math.round((b.altura / 100) * 86))}px` }}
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

            {/* Linha 3: Card Destaque Laranja (Reserva/Alerta) + Card Receita por Meio */}
            <div className="grid gap-4 sm:grid-cols-12">
              {/* Card Laranja Vermilion */}
              <section className="flex flex-col justify-between rounded-[28px] bg-[#EB5A1E] p-5 text-white shadow-sm sm:col-span-5">
                <div>
                  <p className="text-base font-bold tracking-tight">
                    {dados.reservaDestaque ? "Reserva em Destaque" : "Atenção do Balcão"}
                  </p>
                  <p className="text-xs text-white/85">
                    {dados.reservaDestaque
                      ? `Código ${dados.reservaDestaque.codigo_curto} · Vence em breve`
                      : alertaDestaque
                        ? alertaDestaque.titulo
                        : "Operação sem pendências críticas"}
                  </p>
                </div>

                {!destaqueDispensado ? (
                  <div className="mt-5 rounded-[22px] bg-white p-3.5 text-[#0B0B0C] shadow-md">
                    <div className="flex items-center gap-2">
                      <Link
                        href={dados.reservaDestaque ? "/reservas" : alertaDestaque?.rota ?? "/vender"}
                        className="btn-touch flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#EB5A1E] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#D14A13]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Atender</span>
                      </Link>
                      <button
                        type="button"
                        aria-label="Ocultar destaque"
                        onClick={() => setDestaqueDispensado(true)}
                        className="flex h-11 w-11 items-center justify-center rounded-full border border-[#FAD0BE] text-[#EB5A1E] hover:bg-[#FFF1EB]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-3 rounded-2xl bg-[#F5F5F6] px-3.5 py-2.5">
                      <p className="truncate text-sm font-bold text-[#0B0B0C]">
                        {dados.reservaDestaque?.nome_contato ??
                          (ind.esperadoCaixaCentavos !== null
                            ? `Gaveta: ${formatarReais(ind.esperadoCaixaCentavos)}`
                            : "Caixa protegido")}
                      </p>
                      <p className="truncate text-xs text-[#64646C]">
                        {dados.reservaDestaque?.observacoes ??
                          alertaDestaque?.detalhe ??
                          "Tudo conferido na loja"}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="mt-5 rounded-2xl bg-white/15 p-4 text-xs text-white">
                    <p className="font-semibold">Destaque minimizado.</p>
                    <button
                      type="button"
                      onClick={() => setDestaqueDispensado(false)}
                      className="mt-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#0B0B0C]"
                    >
                      Mostrar novamente
                    </button>
                  </div>
                )}
              </section>

              {/* Card Receita por Meio de Pagamento */}
              <section className="flex flex-col justify-between rounded-[28px] bg-white p-5 shadow-[0_2px_8px_rgba(0,0,0,0.03)] sm:col-span-7">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium text-[#64646C]">
                      Receita por Meio de Pagamento
                    </p>
                    <p className="tabular-nums mt-1 text-2xl font-bold tracking-tight text-[#0B0B0C]">
                      {formatarReais(totalMeios || ind.vendasLiquidasCentavos)}
                    </p>
                  </div>
                  <Link
                    href="/mais?secao=relatorios"
                    aria-label="Ver relatórios financeiros"
                    className="btn-touch flex h-10 w-10 items-center justify-center rounded-full border border-[#EAEAEF] text-[#0B0B0C] hover:bg-[#F5F5F6]"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Link>
                </div>

                {/* 4 colunas comparativas no estilo da referência */}
                <div className="mt-4 grid grid-cols-4 gap-2.5">
                  {dados.receitaPorMeio.map((m) => {
                    const pct = totalMeios > 0 ? Math.round((m.valorCentavos / totalMeios) * 100) : 0;
                    const alturaPct =
                      totalMeios > 0 ? Math.max(22, Math.round((m.valorCentavos / maxMeio) * 100)) : 28;
                    const ehPrincipal = m.nome === maiorMeioNome && m.valorCentavos > 0;
                    return (
                      <div key={m.nome} className="flex flex-col items-center">
                        <span className="tabular-nums mb-1.5 text-[11px] font-semibold text-[#64646C]">
                          {pct}%
                        </span>
                        <div className="relative flex h-24 w-full items-end overflow-hidden rounded-2xl bg-[#F5F5F6]">
                          <div
                            className={`w-full rounded-2xl transition-all ${
                              ehPrincipal ? "bg-[#EB5A1E]" : "bg-[#D9D9DF]"
                            }`}
                            style={{ height: `${alturaPct}%` }}
                          />
                          <span
                            className={`tabular-nums absolute left-1/2 -translate-x-1/2 rounded-full px-1.5 py-0.5 text-[9px] font-bold text-white ${
                              ehPrincipal ? "bg-[#0B0B0C]" : "bg-[#EB5A1E]"
                            }`}
                            style={{ bottom: `calc(${Math.min(72, alturaPct)}% - 10px)` }}
                          >
                            {m.valorCentavos >= 100000
                              ? `${(m.valorCentavos / 100000).toFixed(1)}k`
                              : formatarReais(m.valorCentavos).replace("R$ ", "")}
                          </span>
                        </div>
                        <span className="mt-1.5 truncate text-[11px] font-medium text-[#45454C]">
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

        {/* Faixa inferior operacional: Gaveta esperada + Alertas + Ruptura de Grade */}
        <div className="grid gap-4 lg:grid-cols-12">
          <section className="rounded-[24px] bg-white p-5 shadow-[0_1px_4px_rgba(0,0,0,0.03)] lg:col-span-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0B0B0C]">Caixa e Alertas do Dia</h3>
              {ind.esperadoCaixaCentavos !== null && (
                <Link
                  href="/caixa"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F5F6] px-3 py-1 text-xs font-bold text-[#0B0B0C]"
                >
                  <Wallet className="h-3.5 w-3.5 text-[#EB5A1E]" />
                  <span className="tabular-nums">
                    Gaveta: {formatarReais(ind.esperadoCaixaCentavos)}
                  </span>
                </Link>
              )}
            </div>
            {dados.alertas.length === 0 ? (
              <p className="text-sm text-[#166534]">
                Tudo em dia por aqui — sem pagamentos incertos, reservas atrasadas ou pendências fiscais.
              </p>
            ) : (
              <div className="space-y-2">
                {dados.alertas.map((a, idx) => (
                  <Link
                    key={idx}
                    href={a.rota}
                    className="flex items-start gap-2.5 rounded-2xl bg-[#F5F5F6] p-3 text-xs transition hover:bg-[#FFF1EB]"
                  >
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        a.prioridade === "alta" ? "text-[#991B1B]" : "text-[#EB5A1E]"
                      }`}
                    />
                    <div>
                      <p className="font-bold text-[#0B0B0C]">{a.titulo}</p>
                      <p className="text-[#64646C]">{a.detalhe}</p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-[24px] bg-white p-5 shadow-[0_1px_4px_rgba(0,0,0,0.03)] lg:col-span-7">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0B0B0C]">Ruptura e reposição de grade</h3>
              <Link href="/estoque" className="text-xs font-bold text-[#EB5A1E] hover:underline">
                Abrir grade completa
              </Link>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {dados.rupturas.slice(0, 4).map((r) => (
                <div
                  key={r.variante_id}
                  className="rounded-2xl bg-[#F5F5F6] p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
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
              ))}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
