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
    ok: "bg-[#EAF6EE] text-[#166534] border-[#C6EBD1]",
    aviso: "bg-[#FFF1EB] text-[#B84312] border-[#FAD0BE]",
    erro: "bg-[#FDF0EE] text-[#991B1B] border-[#F3C2BC]",
    neutro: "bg-[#F3F3F5] text-[#45454C] border-[#E4E4E7]",
    petroleo: "bg-[#0B0B0C] text-white border-[#0B0B0C]",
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
      box: "bg-[#EAF6EE] border-[#C6EBD1] text-[#166534]",
      Icon: CheckCircle2,
    },
    erro: {
      box: "bg-[#FDF0EE] border-[#F3C2BC] text-[#991B1B]",
      Icon: AlertCircle,
    },
    aviso: {
      box: "bg-[#FFF1EB] border-[#FAD0BE] text-[#9A3412]",
      Icon: AlertTriangle,
    },
    info: {
      box: "bg-white border-[#E4E4E7] text-[#0B0B0C]",
      Icon: Info,
    },
  }[tipo];

  const Icon = cfg.Icon;

  return (
    <div
      role={tipo === "erro" ? "alert" : "status"}
      className={`flex flex-wrap items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${cfg.box}`}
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
    <div className="flex flex-col items-center justify-center rounded-[24px] bg-white px-6 py-12 text-center shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
      <p className="text-base font-semibold text-[#0B0B0C]">{titulo}</p>
      <p className="mt-1 max-w-md text-sm text-[#64646C]">{descricao}</p>
      {acao && <div className="mt-4">{acao}</div>}
    </div>
  );
}
