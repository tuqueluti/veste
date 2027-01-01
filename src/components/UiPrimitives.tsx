"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from "lucide-react";

export function StatusBadge({
  tipo,
  texto,
}: {
  tipo: "ok" | "aviso" | "erro" | "neutro" | "petroleo";
  texto: string;
}) {
  const estilos = {
    ok: "bg-[#EAF6EE] text-[#166534] border-[#BBE5C8]",
    aviso: "bg-[#FEF5E7] text-[#92400E] border-[#F6D6A4]",
    erro: "bg-[#FDF0EE] text-[#991B1B] border-[#F3C2BC]",
    neutro: "bg-[#F1EFEA] text-[#454D54] border-[#DDD9D0]",
    petroleo: "bg-[#E9F4F4] text-[#0B4749] border-[#B8DADB]",
  }[tipo];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-tight ${estilos}`}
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
      box: "bg-[#EAF6EE] border-[#BBE5C8] text-[#166534]",
      Icon: CheckCircle2,
    },
    erro: {
      box: "bg-[#FDF0EE] border-[#F3C2BC] text-[#991B1B]",
      Icon: AlertCircle,
    },
    aviso: {
      box: "bg-[#FEF5E7] border-[#F6D6A4] text-[#92400E]",
      Icon: AlertTriangle,
    },
    info: {
      box: "bg-[#E9F4F4] border-[#B8DADB] text-[#0B4749]",
      Icon: Info,
    },
  }[tipo];

  const Icon = cfg.Icon;

  return (
    <div
      role={tipo === "erro" ? "alert" : "status"}
      className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${cfg.box}`}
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
            className="min-h-[36px] rounded-lg px-2.5 text-xs font-semibold underline hover:opacity-80"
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
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6D2C9] bg-white px-6 py-12 text-center">
      <p className="text-base font-semibold text-[#1C2024]">{titulo}</p>
      <p className="mt-1 max-w-md text-sm text-[#565E66]">{descricao}</p>
      {acao && <div className="mt-4">{acao}</div>}
    </div>
  );
}
