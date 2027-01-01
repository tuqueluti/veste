"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, TrendingUp, ShoppingBag, Wallet } from "lucide-react";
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
  };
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

export function HojeClient({ sessao }: { sessao: ContextoSessao }) {
  const [dados, setDados] = useState<PainelHojeDados | null>(null);

  useEffect(() => {
    apiFetch<PainelHojeDados>("/api/hoje").then(setDados).catch(() => undefined);
  }, []);

  return (
    <AppShell
      sessao={sessao}
      titulo="Hoje na Loja"
      subtitulo={
        dados
          ? `Resumo operacional de ${formatarDataCurta(dados.dataReferencia)} · ${sessao.lojaNome}`
          : sessao.lojaNome
      }
      acoesCabecalho={
        <Link
          href="/vender"
          className="btn-touch inline-flex items-center gap-1.5 rounded-xl bg-[#0F5C5E] px-4 py-2 text-xs font-bold text-white"
        >
          <ShoppingBag className="h-4 w-4" />
          <span>Ir para o caixa</span>
        </Link>
      }
    >
      {!dados ? (
        <p className="py-10 text-center text-sm text-[#565E66]">Carregando painel do dia...</p>
      ) : (
        <div className="mx-auto max-w-6xl space-y-5">
          {/* KPIs principais */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/vendas"
              className="rounded-2xl border border-[#E5E2DB] bg-white p-4 transition hover:border-[#0F5C5E]"
            >
              <p className="text-xs font-semibold text-[#565E66]">Vendas líquidas hoje</p>
              <p className="tabular-nums mt-1 text-2xl font-bold text-[#0F5C5E]">
                {formatarReais(dados.indicadores.vendasLiquidasCentavos)}
              </p>
              <p className="mt-1 text-[11px] text-[#565E66]">
                Bruto {formatarReais(dados.indicadores.vendasBrutasCentavos)} · Desc.{" "}
                {formatarReais(dados.indicadores.descontosCentavos)}
              </p>
            </Link>

            <Link
              href="/vendas"
              className="rounded-2xl border border-[#E5E2DB] bg-white p-4 transition hover:border-[#0F5C5E]"
            >
              <p className="text-xs font-semibold text-[#565E66]">Vendas concluídas</p>
              <p className="tabular-nums mt-1 text-2xl font-bold text-[#1C2024]">
                {dados.indicadores.numeroVendasConcluidas}
              </p>
              <p className="mt-1 text-[11px] text-[#565E66]">
                Devoluções hoje: {formatarReais(dados.indicadores.devolucoesCentavos)}
              </p>
            </Link>

            <div className="rounded-2xl border border-[#E5E2DB] bg-white p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#565E66]">Ticket médio / Peças</p>
                <TrendingUp className="h-4 w-4 text-[#0F5C5E]" />
              </div>
              <p className="tabular-nums mt-1 text-2xl font-bold text-[#1C2024]">
                {formatarReais(dados.indicadores.ticketMedioCentavos)}
              </p>
              <p className="mt-1 text-[11px] text-[#565E66]">
                {dados.indicadores.pecasPorVenda} peça(s) por venda ({dados.indicadores.pecasVendidas}{" "}
                no total)
              </p>
            </div>

            <Link
              href="/caixa"
              className="rounded-2xl border border-[#E5E2DB] bg-white p-4 transition hover:border-[#0F5C5E]"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#565E66]">Esperado físico na gaveta</p>
                <Wallet className="h-4 w-4 text-[#0F5C5E]" />
              </div>
              <p className="tabular-nums mt-1 text-2xl font-bold text-[#1C2024]">
                {dados.indicadores.esperadoCaixaCentavos !== null
                  ? formatarReais(dados.indicadores.esperadoCaixaCentavos)
                  : "Restrito"}
              </p>
              <p className="mt-1 text-[11px] text-[#565E66]">
                {dados.indicadores.esperadoCaixaCentavos !== null
                  ? "Clique para abrir conferência do turno"
                  : "Visível apenas para gerência/proprietário"}
              </p>
            </Link>
          </div>

          {/* Alertas acionáveis */}
          <section className="rounded-2xl border border-[#E5E2DB] bg-white p-5">
            <h2 className="mb-3 text-base font-bold">Pendências e alertas do dia</h2>
            {dados.alertas.length === 0 ? (
              <p className="text-sm text-[#166534]">
                Tudo em dia por aqui — sem pagamentos incertos, reservas atrasadas ou pendências fiscais.
              </p>
            ) : (
              <div className="grid gap-2.5 md:grid-cols-2">
                {dados.alertas.map((a, idx) => (
                  <Link
                    key={idx}
                    href={a.rota}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E5E2DB] bg-[#F8F7F4] p-3.5 transition hover:border-[#0F5C5E]"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          a.prioridade === "alta" ? "text-[#991B1B]" : "text-[#92400E]"
                        }`}
                      />
                      <div>
                        <p className="text-sm font-bold text-[#1C2024]">{a.titulo}</p>
                        <p className="text-xs text-[#565E66]">{a.detalhe}</p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[#565E66]" />
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Ruptura de grade */}
          <section className="rounded-2xl border border-[#E5E2DB] bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold">Ruptura e reposição sugerida</h2>
              <Link href="/mais?secao=relatorios" className="text-xs font-bold text-[#0F5C5E] underline">
                Ver relatórios completos
              </Link>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {dados.rupturas.map((r) => (
                <div
                  key={r.variante_id}
                  className="rounded-xl border border-[#E5E2DB] bg-[#F8F7F4] p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{r.referencia}</span>
                    <StatusBadge
                      tipo={r.disponivel === 0 ? "erro" : "aviso"}
                      texto={r.disponivel === 0 ? "Esgotada" : `${r.disponivel} livre`}
                    />
                  </div>
                  <p className="mt-1 font-semibold text-[#1C2024]">{r.nome}</p>
                  <p className="text-[#565E66]">
                    {r.cor_nome} · Tam {r.tamanho} (mín. {r.estoque_minimo})
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
