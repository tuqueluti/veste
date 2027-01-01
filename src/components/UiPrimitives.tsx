"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from "lucide-react";
import { AnimatedCheckSvg } from "./VesteMotion";

export function StatusBadge({
  tipo,
  texto,
}: {
  tipo: "ok" | "aviso" | "erro" | "neutro" | "petroleo";
  texto: string;
}) {
  const estilos = {
    ok: "bg-[#EAF4EE] text-[#1E5236] border-[#C5E0CE]",
    aviso: "bg-[#F4EBE2] text-[#723A23] border-[#D8B8AE]",
    erro: "bg-[#FBECE9] text-[#8C2D23] border-[#E4B8B2]",
    neutro: "bg-[#EFE7DD] text-[#3B2D28] border-[#E2D7CA]",
    petroleo: "bg-[#231815] text-[#F5EFE8] border-[#231815]",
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
      box: "bg-[#EAF4EE] border-[#C5E0CE] text-[#1E5236]",
      Icon: CheckCircle2,
    },
    erro: {
      box: "bg-[#FBECE9] border-[#E4B8B2] text-[#8C2D23]",
      Icon: AlertCircle,
    },
    aviso: {
      box: "bg-[#F4EBE2] border-[#D8B8AE] text-[#723A23]",
      Icon: AlertTriangle,
    },
    info: {
      box: "bg-[#FCF9F5] border-[#E2D7CA] text-[#231815]",
      Icon: Info,
    },
  }[tipo];

  const Icon = cfg.Icon;

  return (
    <div
      role={tipo === "erro" ? "alert" : "status"}
      className={`flex flex-wrap items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm shadow-[0_1px_2px_rgba(35,24,21,0.03)] ${cfg.box}`}
    >
      <div className="flex items-start gap-2.5">
        {tipo === "ok" ? (
          <AnimatedCheckSvg ativo tamanho={20} />
        ) : (
          <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        )}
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
    <div className="flex flex-col items-center justify-center rounded-[24px] border border-[#E2D7CA] bg-[#FCF9F5] px-6 py-12 text-center shadow-[0_1px_3px_rgba(35,24,21,0.04)]">
      <p className="font-display text-lg font-medium text-[#231815]">{titulo}</p>
      <p className="mt-1 max-w-md text-sm text-[#6B5B53]">{descricao}</p>
      {acao && <div className="mt-4">{acao}</div>}
    </div>
  );
}
