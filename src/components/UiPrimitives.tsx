"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from "lucide-react";

export function PearEyebrow({ texto }: { texto: string }) {
  return (
    <div className="inline-flex items-center gap-2 text-xs font-bold tracking-wide text-white/90">
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="shrink-0">
        <circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      </svg>
      <span>{texto}</span>
    </div>
  );
}

export function StatusBadge({
  tipo,
  texto,
}: {
  tipo: "ok" | "aviso" | "erro" | "neutro" | "petroleo";
  texto: string;
}) {
  const estilos = {
    ok: "bg-[#0F3F32] text-[#6EE7B7] border-[#1F7A61]",
    aviso: "bg-[#3F2A10] text-[#FCD34D] border-[#8A5A1A]",
    erro: "bg-[#4A1428] text-[#FDA4AF] border-[#9F2B50]",
    neutro: "bg-white/10 text-white/90 border-white/20",
    petroleo: "bg-[#630FFF] text-white border-[#8645FF]",
  }[tipo];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-semibold leading-tight ${estilos}`}
    >
      {texto}
    </span>
  );
}

export function BannerFeedback({
  tipo,
  titulo,
  detalhe,
  acao,
  onFechar,
}: {
  tipo: "ok" | "erro" | "aviso" | "info";
  titulo: string;
  detalhe?: string;
  acao?: React.ReactNode;
  onFechar?: () => void;
}) {
  const cfg = {
    ok: {
      box: "bg-[#0E362B] border-[#1F7A61] text-[#D1FAE5]",
      Icon: CheckCircle2,
    },
    erro: {
      box: "bg-[#461326] border-[#9F2B50] text-[#FFE4E6]",
      Icon: AlertCircle,
    },
    aviso: {
      box: "bg-[#3D280E] border-[#9A631B] text-[#FEF3C7]",
      Icon: AlertTriangle,
    },
    info: {
      box: "bg-[#40077C] border-white/20 text-white",
      Icon: Info,
    },
  }[tipo];

  const Icon = cfg.Icon;

  return (
    <div
      role={tipo === "erro" ? "alert" : "status"}
      className={`flex flex-wrap items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${cfg.box}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold">{titulo}</p>
          {detalhe && <p className="mt-0.5 opacity-90">{detalhe}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {acao}
        {onFechar && (
          <button
            type="button"
            onClick={onFechar}
            className="min-h-[36px] rounded-full px-3 text-xs font-semibold underline hover:opacity-80"
          >
            Fechar
          </button>
        )}
      </div>
    </div>
  );
}

export function EstadoVazio({
  titulo,
  descricao,
  acao,
}: {
  titulo: string;
  descricao: string;
  acao?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[28px] border border-white/15 bg-[#251B4C] px-6 py-12 text-center">
      <p className="font-display text-xl text-[#F4F3F1]">{titulo}</p>
      <p className="mt-1.5 max-w-md text-sm text-white/75">{descricao}</p>
      {acao && <div className="mt-4">{acao}</div>}
    </div>
  );
}
