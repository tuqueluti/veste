"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Sun,
  Moon,
  GripVertical,
  Trash2,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Bell,
  ArrowUpRight,
} from "lucide-react";

/* ============================================================================
   DICA 1: MODO ESCURO QUE ESPALHA (Toggle Sol/Lua + View Transition circular + partículas)
   ============================================================================ */
export function ThemeSpreadToggle({ compacto = false }: { compacto?: boolean }) {
  const [dark, setDark] = useState(false);
  const [burstKey, setBurstKey] = useState(0);

  useEffect(() => {
    const salvo = localStorage.getItem("veste_tema");
    const inicial = salvo === "dark";
    setDark(inicial);
    document.documentElement.classList.toggle("dark", inicial);
  }, []);

  function alternar(e: React.MouseEvent<HTMLButtonElement>) {
    const proximo = !dark;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2);
    const y = Math.round(rect.top + rect.height / 2);

    document.documentElement.style.setProperty("--theme-x", `${x}px`);
    document.documentElement.style.setProperty("--theme-y", `${y}px`);
    setBurstKey((k) => k + 1);

    const aplicar = () => {
      setDark(proximo);
      document.documentElement.classList.toggle("dark", proximo);
      localStorage.setItem("veste_tema", proximo ? "dark" : "light");
    };

    const docAny = document as Document & {
      startViewTransition?: (cb: () => void) => unknown;
    };
    if (
      typeof docAny.startViewTransition === "function" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      docAny.startViewTransition(aplicar);
    } else {
      aplicar();
    }
  }

  const particulas = [
    { px: "-18px", py: "-16px" },
    { px: "18px", py: "-16px" },
    { px: "-22px", py: "6px" },
    { px: "22px", py: "6px" },
    { px: "0px", py: "-22px" },
    { px: "0px", py: "20px" },
  ];

  return (
    <button
      type="button"
      onClick={alternar}
      aria-label={dark ? "Ativar modo claro" : "Ativar modo escuro"}
      title="Mesma página, novo clima — alternar tema"
      className={`veste-press veste-icon-trigger relative inline-flex items-center justify-between gap-2 rounded-full border border-[#E4E4E7] bg-[#F5F5F6] px-3 py-2 text-xs font-semibold text-[#0B0B0C] transition hover:border-[#EB5A1E] ${
        compacto ? "min-h-[44px]" : "w-full"
      }`}
    >
      <span className="flex items-center gap-2">
        <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-[#EB5A1E] text-white">
          {dark ? (
            <Moon className="veste-anim-swing h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Sun className="veste-anim-spin h-3.5 w-3.5" aria-hidden="true" />
          )}
          {burstKey > 0 &&
            particulas.map((pt, i) => (
              <span
                key={`${burstKey}_${i}`}
                aria-hidden="true"
                className="veste-particle pointer-events-none absolute h-1.5 w-1.5 rounded-full bg-[#EB5A1E]"
                style={
                  {
                    "--px": pt.px,
                    "--py": pt.py,
                  } as React.CSSProperties
                }
              />
            ))}
        </span>
        {!compacto && <span>{dark ? "Clima escuro" : "Clima claro"}</span>}
      </span>
      <span
        aria-hidden="true"
        className={`relative h-5 w-9 rounded-full transition-colors ${
          dark ? "bg-[#EB5A1E]" : "bg-[#D4D4D8]"
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 ${
            dark ? "translate-x-4" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}

/* ============================================================================
   DICA 2: NÚMERO QUE GIRA (Odômetro vertical por dígito GPU-acelerado)
   ============================================================================ */
export function RollingNumber({
  valor,
  className = "",
}: {
  valor: string;
  className?: string;
}) {
  const [montado, setMontado] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMontado(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <span className={`tabular-nums inline-flex items-baseline ${className}`} aria-label={valor}>
      {valor.split("").map((ch, idx) => {
        if (!/\d/.test(ch)) {
          return (
            <span key={`sep_${idx}`} aria-hidden="true" className="whitespace-pre">
              {ch}
            </span>
          );
        }
        const digito = Number(ch);
        const alvo = montado ? digito : 0;
        return (
          <span
            key={`dig_${idx}`}
            aria-hidden="true"
            className="relative inline-block h-[1.15em] overflow-hidden align-bottom"
          >
            <span
              className="flex flex-col transition-transform duration-500"
              style={{
                transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
                transitionDelay: `${Math.min(idx * 28, 180)}ms`,
                transform: `translateY(-${alvo * 10}%)`,
              }}
            >
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <span key={n} className="block h-[1.15em] leading-[1.15em]">
                  {n}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/* ============================================================================
   DICA 3: TEXTO QUE DECIFRA (Scramble controlada ao montar e no hover)
   ============================================================================ */
const GLIFOS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#@%*+";

export function ScrambleText({
  texto,
  className = "",
}: {
  texto: string;
  className?: string;
}) {
  const [exibido, setExibido] = useState(texto);
  const timerRef = useRef<number | null>(null);

  function decifrar() {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setExibido(texto);
      return;
    }
    if (timerRef.current) window.clearInterval(timerRef.current);
    let progresso = 0;
    timerRef.current = window.setInterval(() => {
      progresso += 2;
      const prox = texto
        .split("")
        .map((c, idx) => {
          if (c === " " || c === "·" || c === "•") return c;
          if (idx < progresso) return c;
          return GLIFOS[(idx * 7 + progresso * 3) % GLIFOS.length]!;
        })
        .join("");
      setExibido(prox);
      if (progresso >= texto.length) {
        if (timerRef.current) window.clearInterval(timerRef.current);
        setExibido(texto);
      }
    }, 22);
  }

  useEffect(() => {
    decifrar();
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);

  return (
    <span
      onMouseEnter={decifrar}
      className={`inline-block cursor-default ${className}`}
      title="Passe o mouse para decifrar novamente"
    >
      {exibido}
    </span>
  );
}

/* ============================================================================
   DICA 8: CERTINHO QUE SE DESENHA (SVG círculo + check animado em sequência)
   ============================================================================ */
export function AnimatedCheckSvg({
  ativo = true,
  tamanho = 22,
}: {
  ativo?: boolean;
  tamanho?: number;
}) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle
        cx="18"
        cy="18"
        r="15"
        stroke={ativo ? "#16A34A" : "#D4D4D8"}
        strokeWidth="2.5"
        fill={ativo ? "#EAF6EE" : "transparent"}
        className={ativo ? "veste-check-circle" : ""}
      />
      {ativo && (
        <path
          d="M11.5 18.5L16 23L25 13.5"
          stroke="#16A34A"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="veste-check-mark"
        />
      )}
    </svg>
  );
}

/* ============================================================================
   DICA 5: FOTOS EM LEQUE (Avatares que abrem em leque horizontal ao passar o mouse)
   ============================================================================ */
export function AvatarFan({
  membros,
}: {
  membros: Array<{ id: string; nome: string; papel: string }>;
}) {
  const [aberto, setAberto] = useState(false);

  return (
    <div
      onMouseEnter={() => setAberto(true)}
      onMouseLeave={() => setAberto(false)}
      onClick={() => setAberto((v) => !v)}
      role="group"
      aria-label="Equipe da loja (passe o mouse para abrir em leque)"
      className="flex cursor-pointer items-center py-1"
    >
      {membros.slice(0, 5).map((m, idx) => {
        const iniciais = m.nome
          .split(" ")
          .slice(0, 2)
          .map((p) => p[0])
          .join("");
        const angulo = aberto ? (idx - Math.floor(membros.length / 2)) * 4 : 0;
        const cor =
          idx % 3 === 0
            ? "bg-[#0B0B0C] text-white"
            : idx % 3 === 1
              ? "bg-[#EB5A1E] text-white"
              : "bg-white text-[#0B0B0C] border border-[#D4D4D8]";
        return (
          <div
            key={m.id}
            title={`${m.nome} (${m.papel})`}
            className={`relative flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#ECECEC] text-xs font-bold shadow-sm transition-all duration-300 ${cor}`}
            style={{
              transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
              marginLeft: idx === 0 ? 0 : aberto ? 6 : -14,
              transform: aberto
                ? `translateY(-3px) rotate(${angulo}deg) scale(1.06)`
                : "translateY(0) rotate(0deg) scale(1)",
              zIndex: aberto ? 10 + idx : 5 - idx,
            }}
          >
            {iniciais}
          </div>
        );
      })}
    </div>
  );
}

/* ============================================================================
   DICA 6: PILHA DE NOTIFICAÇÃO (Cards empilhados que expandem ao clicar/hover)
   ============================================================================ */
export function NotificationStack({
  itens,
}: {
  itens: Array<{ titulo: string; detalhe: string; tempo: string; rota: string; prioridade?: "alta" | "media" }>;
}) {
  const [expandido, setExpandido] = useState(false);

  if (itens.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B0B0C]">
          <Bell className="veste-anim-swing h-3.5 w-3.5 text-[#EB5A1E]" />
          <span>Pilha de notificações ({itens.length})</span>
        </span>
        <button
          type="button"
          onClick={() => setExpandido((v) => !v)}
          className="min-h-[34px] rounded-full bg-[#F5F5F6] px-3 text-[11px] font-bold text-[#EB5A1E] hover:bg-[#FFF1EB]"
        >
          {expandido ? "Recolher pilha" : "Expandir pilha"}
        </button>
      </div>

      <div
        onClick={() => !expandido && setExpandido(true)}
        className="relative"
        style={{
          minHeight: expandido ? undefined : 92,
        }}
      >
        {itens.slice(0, 4).map((item, idx) => {
          const offsetY = expandido ? 0 : idx * 10;
          const scale = expandido ? 1 : Math.max(0.88, 1 - idx * 0.045);
          const opacity = expandido ? 1 : Math.max(0.45, 1 - idx * 0.22);
          return (
            <Link
              key={`${item.titulo}_${idx}`}
              href={item.rota}
              onClick={(e) => {
                if (!expandido) {
                  e.preventDefault();
                  setExpandido(true);
                }
              }}
              className={`block rounded-2xl border border-[#E4E4E7] bg-white p-3.5 shadow-sm transition-all duration-300 hover:border-[#EB5A1E] ${
                expandido ? "relative mb-2" : "absolute left-0 right-0 top-0"
              }`}
              style={{
                transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
                transform: expandido ? "none" : `translateY(${offsetY}px) scale(${scale})`,
                opacity,
                zIndex: itens.length - idx,
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#0B0B0C]">{item.titulo}</p>
                  <p className="mt-0.5 truncate text-[11px] text-[#64646C]">{item.detalhe}</p>
                </div>
                <span className="shrink-0 rounded-full bg-[#F5F5F6] px-2 py-0.5 text-[10px] font-semibold text-[#64646C]">
                  {item.tempo}
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   DICA 4 + DICA 8 + DICA 10: ARRASTAR QUE LEVANTA + CERTINHO QUE DESENHA + APAGAR QUE FECHA
   ============================================================================ */
export interface TarefaLoja {
  id: string;
  titulo: string;
  prazo: string;
  concluida: boolean;
}

export function DraggablePriorityList({
  iniciais,
}: {
  iniciais: TarefaLoja[];
}) {
  const [itens, setItens] = useState<TarefaLoja[]>(iniciais);
  const [arrastandoId, setArrastandoId] = useState<string | null>(null);
  const [fechandoIds, setFechandoIds] = useState<Record<string, boolean>>({});

  function mover(deIdx: number, paraIdx: number) {
    if (deIdx === paraIdx || deIdx < 0 || paraIdx < 0) return;
    setItens((prev) => {
      const copia = [...prev];
      const [item] = copia.splice(deIdx, 1);
      if (!item) return prev;
      copia.splice(paraIdx, 0, item);
      return copia;
    });
  }

  function alternarCheck(id: string) {
    setItens((prev) =>
      prev.map((t) => (t.id === id ? { ...t, concluida: !t.concluida } : t))
    );
  }

  function apagarComFechamento(id: string) {
    setFechandoIds((prev) => ({ ...prev, [id]: true }));
    window.setTimeout(() => {
      setItens((prev) => prev.filter((t) => t.id !== id));
    }, 280);
  }

  return (
    <div className="space-y-2">
      {itens.map((t, idx) => {
        const levantado = arrastandoId === t.id;
        const fechando = Boolean(fechandoIds[t.id]);
        return (
          <div key={t.id} className="veste-collapse-row" data-closing={fechando ? "true" : "false"}>
            <div className="veste-collapse-inner">
              <div
                draggable
                onDragStart={() => setArrastandoId(t.id)}
                onDragOver={(e) => {
                  e.preventDefault();
                  const deIdx = itens.findIndex((x) => x.id === arrastandoId);
                  if (deIdx !== -1 && deIdx !== idx) mover(deIdx, idx);
                }}
                onDragEnd={() => setArrastandoId(null)}
                className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3 py-2.5 transition-all duration-200 ${
                  fechando
                    ? "border-[#F3C2BC] bg-[#FDF0EE]"
                    : levantado
                      ? "scale-[1.03] border-[#EB5A1E] bg-white shadow-[0_14px_30px_rgba(11,11,12,0.16)]"
                      : "border-transparent bg-[#F5F5F6] hover:border-[#E4E4E7]"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="cursor-grab text-[#8E8E96] active:cursor-grabbing"
                    title="Arraste para reordenar"
                  >
                    <GripVertical className="h-4 w-4" />
                  </span>
                  <button
                    type="button"
                    onClick={() => alternarCheck(t.id)}
                    aria-label={t.concluida ? "Desmarcar tarefa" : "Concluir tarefa"}
                    className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-full"
                  >
                    <AnimatedCheckSvg ativo={t.concluida} tamanho={22} />
                  </button>
                  <div className="min-w-0">
                    <p
                      className={`truncate text-xs font-bold ${
                        t.concluida ? "text-[#8E8E96] line-through" : "text-[#0B0B0C]"
                      }`}
                    >
                      {t.titulo}
                    </p>
                    <p className="text-[11px] text-[#64646C]">{t.prazo}</p>
                  </div>
                </div>

                <button
                  type="button"
                  aria-label="Apagar prioridade"
                  onClick={() => apagarComFechamento(t.id)}
                  className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-full text-[#8E8E96] transition hover:bg-[#FDF0EE] hover:text-[#991B1B]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ============================================================================
   DICA 7 + DICA 10: ARRASTAR PRO LADO (Swipe para revelar ações) + APAGAR QUE FECHA
   ============================================================================ */
export function SwipeActionRow({
  children,
  onArquivar,
  onApagar,
  rotuloArquivar = "Separar",
}: {
  children: React.ReactNode;
  onArquivar?: () => void;
  onApagar: () => void;
  rotuloArquivar?: string;
}) {
  const [offsetX, setOffsetX] = useState(0);
  const [fechando, setFechando] = useState(false);
  const inicioX = useRef<number | null>(null);

  function aoPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    inicioX.current = e.clientX;
  }

  function aoPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (inicioX.current === null) return;
    const dx = e.clientX - inicioX.current;
    if (dx < 0) {
      setOffsetX(Math.max(-132, dx));
    } else if (offsetX < 0) {
      setOffsetX(Math.min(0, -132 + dx));
    }
  }

  function aoPointerUp() {
    if (inicioX.current === null) return;
    inicioX.current = null;
    setOffsetX((prev) => (prev < -52 ? -132 : 0));
  }

  function executarApagar() {
    setFechando(true);
    window.setTimeout(() => {
      onApagar();
    }, 260);
  }

  return (
    <div className="veste-collapse-row" data-closing={fechando ? "true" : "false"}>
      <div className="veste-collapse-inner">
        <div className="relative overflow-hidden rounded-2xl">
          {/* Ações reveladas atrás do card ao deslizar para a esquerda */}
          <div className="absolute inset-y-0 right-0 flex items-stretch">
            {onArquivar && (
              <button
                type="button"
                onClick={() => {
                  setOffsetX(0);
                  onArquivar();
                }}
                className="flex w-[66px] flex-col items-center justify-center gap-0.5 bg-[#0B0B0C] px-2 text-[10px] font-bold text-white"
              >
                <Bookmark className="h-3.5 w-3.5 text-[#EB5A1E]" />
                <span>{rotuloArquivar}</span>
              </button>
            )}
            <button
              type="button"
              onClick={executarApagar}
              className="flex w-[66px] flex-col items-center justify-center gap-0.5 bg-[#DC2626] px-2 text-[10px] font-bold text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Apagar</span>
            </button>
          </div>

          {/* Conteúdo frontal arrastável */}
          <div
            onPointerDown={aoPointerDown}
            onPointerMove={aoPointerMove}
            onPointerUp={aoPointerUp}
            onPointerCancel={aoPointerUp}
            className={`relative z-10 touch-pan-y transition-transform duration-200 ${
              fechando ? "bg-[#FDF0EE]" : ""
            }`}
            style={{
              transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
              transform: `translateX(${offsetX}px)`,
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   DICA 9: CARROSSEL COM PROFUNDIDADE (Cards em perspectiva 3D / escala por distância)
   ============================================================================ */
export interface CardVitrineProfundidade {
  id: string;
  referencia: string;
  nome: string;
  detalhe: string;
  precoTexto: string;
  foto: string;
  destaqueCor: string;
}

export function DepthPieceCarousel({
  cards,
}: {
  cards: CardVitrineProfundidade[];
}) {
  const [ativo, setAtivo] = useState(Math.min(1, Math.max(0, cards.length - 1)));

  if (cards.length === 0) return null;

  const anterior = () => setAtivo((i) => (i - 1 + cards.length) % cards.length);
  const proximo = () => setAtivo((i) => (i + 1) % cards.length);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-[#0B0B0C]">Vitrine em Profundidade</h3>
          <p className="text-xs text-[#64646C]">
            Peças em foco na loja · clique nos cartões laterais para girar
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={anterior}
            aria-label="Peça anterior"
            className="veste-press flex h-10 w-10 items-center justify-center rounded-full border border-[#E4E4E7] bg-white text-[#0B0B0C] hover:border-[#EB5A1E]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={proximo}
            aria-label="Próxima peça"
            className="veste-press flex h-10 w-10 items-center justify-center rounded-full border border-[#E4E4E7] bg-white text-[#0B0B0C] hover:border-[#EB5A1E]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="relative flex h-[230px] items-center justify-center overflow-hidden rounded-[24px] bg-[#F5F5F6] px-4">
        {cards.map((c, idx) => {
          let dist = idx - ativo;
          if (dist > cards.length / 2) dist -= cards.length;
          if (dist < -cards.length / 2) dist += cards.length;

          const visivel = Math.abs(dist) <= 2;
          if (!visivel) return null;

          const ehCentro = dist === 0;
          const translateX = dist * 138;
          const scale = ehCentro ? 1 : Math.abs(dist) === 1 ? 0.84 : 0.7;
          const opacity = ehCentro ? 1 : Math.abs(dist) === 1 ? 0.72 : 0.35;
          const rotateY = dist * -10;
          const zIndex = 20 - Math.abs(dist) * 5;

          return (
            <div
              key={c.id}
              onClick={() => !ehCentro && setAtivo(idx)}
              className={`absolute flex w-[184px] flex-col overflow-hidden rounded-[22px] border p-3 transition-all duration-300 ${
                ehCentro
                  ? "border-[#EB5A1E] bg-[#EB5A1E] text-white shadow-[0_16px_36px_rgba(235,90,30,0.32)]"
                  : "cursor-pointer border-[#E4E4E7] bg-white text-[#0B0B0C] shadow-sm"
              }`}
              style={{
                transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
                transform: `translateX(${translateX}px) scale(${scale}) perspective(800px) rotateY(${rotateY}deg)`,
                opacity,
                zIndex,
              }}
            >
              <div className="flex items-center justify-between text-[10px] font-bold">
                <span
                  className={`rounded-full px-2 py-0.5 ${
                    ehCentro ? "bg-white/20 text-white" : "bg-[#F5F5F6] text-[#0B0B0C]"
                  }`}
                >
                  {c.referencia}
                </span>
                <span className="tabular-nums">{c.precoTexto}</span>
              </div>
              <div className="my-2 flex h-24 items-center justify-center overflow-hidden rounded-xl bg-[#F5F5F6]">
                <img src={c.foto} alt={c.nome} className="h-full w-full object-contain" />
              </div>
              <p className="truncate text-xs font-bold">{c.nome}</p>
              <div className="mt-1 flex items-center justify-between text-[10px] opacity-90">
                <span className="truncate">{c.detalhe}</span>
                {ehCentro && (
                  <Link
                    href="/vender"
                    className="inline-flex min-h-0 items-center font-bold underline"
                  >
                    Vender
                    <ArrowUpRight className="h-3 w-3" />
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
