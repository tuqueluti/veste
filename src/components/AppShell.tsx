"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ShoppingBag,
  ReceiptText,
  Shirt,
  BookmarkCheck,
  Users,
  Wallet,
  LayoutDashboard,
  MoreHorizontal,
  LogOut,
  WifiOff,
  FlaskConical,
  ShieldAlert,
  Layers,
  Barcode,
  Sparkles,
  FileSpreadsheet,
  ArrowUpRight,
  Banknote,
} from "lucide-react";
import { apiFetch } from "@/lib/client/api";
import type { ContextoSessao } from "@/lib/auth/session";
import { ThemeSpreadToggle } from "./VesteMotion";

const ITENS_NAVEGACAO = [
  { href: "/vender", label: "Vender", icon: ShoppingBag, anim: "veste-anim-swing" },
  { href: "/hoje", label: "Hoje", icon: LayoutDashboard, anim: "veste-anim-bob" },
  { href: "/estoque", label: "Estoque", icon: Shirt, anim: "veste-anim-swing" },
  { href: "/vendas", label: "Vendas", icon: ReceiptText, anim: "veste-anim-bob" },
  { href: "/reservas", label: "Reservas", icon: BookmarkCheck, anim: "veste-anim-swing" },
  { href: "/clientes", label: "Clientes", icon: Users, anim: "veste-anim-bob" },
  { href: "/caixa", label: "Caixa", icon: Wallet, anim: "veste-anim-swing" },
  { href: "/mais", label: "Mais", icon: MoreHorizontal, anim: "veste-anim-spin" },
];

const ATIVOS_LATERAIS = [
  {
    href: "/estoque",
    label: "Catálogo & Fotos",
    tag: "Grade",
    icon: Layers,
    anim: "veste-anim-bob",
    download: false,
  },
  {
    href: "/estoque",
    label: "Etiquetas Code 128",
    tag: "SVG",
    icon: Barcode,
    anim: "veste-anim-swing",
    download: false,
  },
  {
    href: "/reservas",
    label: "Malinha & Provador",
    tag: "24h",
    icon: Sparkles,
    anim: "veste-anim-spin",
    download: false,
  },
  {
    href: "/caixa",
    label: "Gaveta & Turnos",
    tag: "PDV",
    icon: Banknote,
    anim: "veste-anim-bob",
    download: false,
  },
  {
    href: "/api/hoje?tipo=exportar_csv",
    label: "Exportar CSV",
    tag: "Dia",
    icon: FileSpreadsheet,
    anim: "veste-anim-swing",
    download: true,
  },
];

const ITENS_MOBILE = [
  { href: "/vender", label: "Vender", icon: ShoppingBag },
  { href: "/estoque", label: "Estoque", icon: Shirt },
  { href: "/vendas", label: "Vendas", icon: ReceiptText },
  { href: "/mais", label: "Mais", icon: MoreHorizontal },
];

export function AppShell({
  sessao,
  titulo,
  subtitulo,
  acoesCabecalho,
  semPaddingConteudo = false,
  children,
}: {
  sessao: ContextoSessao;
  titulo: string;
  subtitulo?: string;
  acoesCabecalho?: React.ReactNode;
  semPaddingConteudo?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const atualizar = () => setOffline(!navigator.onLine);
    atualizar();
    window.addEventListener("online", atualizar);
    window.addEventListener("offline", atualizar);
    return () => {
      window.removeEventListener("online", atualizar);
      window.removeEventListener("offline", atualizar);
    };
  }, []);

  async function sair() {
    try {
      localStorage.removeItem(`veste_rascunho_${sessao.usuarioId}`);
      await apiFetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/entrar");
      router.refresh();
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#ECECEC] text-[#0B0B0C]">
      {/* Faixa permanente de ambiente não-produtivo */}
      {sessao.empresaAmbiente !== "producao" && (
        <div
          className="no-print flex flex-wrap items-center justify-center gap-2 bg-[#0B0B0C] px-3 py-1.5 text-center text-xs font-semibold text-white"
          role="note"
        >
          <FlaskConical className="h-3.5 w-3.5 text-[#EB5A1E]" aria-hidden="true" />
          <span>
            {sessao.empresaAmbiente === "treinamento"
              ? "AMBIENTE DE TREINAMENTO • PEÇAS FICTÍCIAS • SEM VALOR FISCAL"
              : "AMBIENTE DE HOMOLOGAÇÃO FISCAL • SEM VALOR FISCAL"}
          </span>
          <span className="hidden text-[#A1A1AA] sm:inline">
            — {sessao.empresaNome} ({sessao.lojaNome})
          </span>
        </div>
      )}

      {offline && (
        <div
          role="alert"
          className="no-print flex items-center justify-center gap-2 bg-[#991B1B] px-4 py-2 text-xs font-semibold text-white"
        >
          <WifiOff className="h-4 w-4" aria-hidden="true" />
          <span>
            Sem conexão com a rede. Rascunhos ficam guardados neste aparelho; finalize cobranças ao reconectar.
          </span>
        </div>
      )}

      <div className="flex min-w-0 flex-1">
        {/* ====================================================================
            BARRA LATERAL ESQUERDA DE NAVEGAÇÃO E ATIVOS (Desktop >= lg)
            ==================================================================== */}
        <aside
          aria-label="Barra lateral de navegação e ativos"
          className="no-print hidden w-[236px] shrink-0 flex-col p-3 pr-0 lg:flex"
        >
          <div className="sticky top-3 flex h-[calc(100vh-44px)] flex-col justify-between overflow-y-auto rounded-[26px] border border-[#E4E4E7] bg-white p-3 shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
            <div className="space-y-2.5">
              {/* Identidade Veste */}
              <Link
                href={sessao.papel === "suporte" ? "/suporte" : "/hoje"}
                className="veste-icon-trigger flex items-center gap-2.5 rounded-2xl p-0.5"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EB5A1E] text-white shadow-[0_4px_14px_rgba(235,90,30,0.3)]">
                  <Shirt className="veste-anim-swing h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold leading-none tracking-tight text-[#0B0B0C]">
                    Veste
                  </p>
                  <p className="mt-0.5 truncate text-[10px] font-medium text-[#64646C]">
                    {sessao.terminalNome}
                  </p>
                </div>
              </Link>

              {/* Navegação principal com ícones animados */}
              <nav aria-label="Navegação principal" className="space-y-0.5">
                <p className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-[#8E8E96]">
                  Operação
                </p>
                {sessao.papel === "suporte" ? (
                  <Link
                    href="/suporte"
                    className="veste-press veste-icon-trigger flex min-h-[34px] items-center gap-2.5 rounded-full bg-[#0B0B0C] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <ShieldAlert className="veste-anim-swing h-4 w-4 text-[#EB5A1E]" aria-hidden="true" />
                    <span>Painel de Suporte</span>
                  </Link>
                ) : (
                  ITENS_NAVEGACAO.map((item) => {
                    const Icon = item.icon;
                    const ativo =
                      pathname === item.href ||
                      (item.href === "/mais" &&
                        [
                          "/compras",
                          "/trocas",
                          "/financeiro",
                          "/fiscal",
                          "/relatorios",
                          "/equipe",
                          "/ajuda",
                          "/configuracoes",
                          "/configuracao-inicial",
                        ].some((p) => pathname.startsWith(p)));
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={ativo ? "page" : undefined}
                        className={`veste-press veste-icon-trigger flex min-h-[34px] items-center justify-between rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                          ativo
                            ? "bg-[#0B0B0C] text-white shadow-[0_4px_12px_rgba(11,11,12,0.16)]"
                            : "text-[#3E3E44] hover:bg-[#F5F5F6] hover:text-[#0B0B0C]"
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon
                            className={`${item.anim} h-4 w-4 shrink-0 ${
                              ativo ? "text-[#EB5A1E]" : "text-[#64646C]"
                            }`}
                            aria-hidden="true"
                          />
                          <span>{item.label}</span>
                        </span>
                        {ativo && (
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-[#EB5A1E]"
                          />
                        )}
                      </Link>
                    );
                  })
                )}
              </nav>

              {/* Barra de Ativos (Assets da Loja) na lateral esquerda */}
              {sessao.papel !== "suporte" && (
                <div className="space-y-1 border-t border-[#E4E4E7] pt-2.5">
                  <div className="flex items-center justify-between px-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E96]">
                      Ativos da Loja
                    </p>
                    <span className="rounded-full bg-[#FFF1EB] px-1.5 py-0.5 text-[9px] font-bold text-[#EB5A1E]">
                      Rápido
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    {ATIVOS_LATERAIS.map((ativoItem) => {
                      const Icon = ativoItem.icon;
                      const classeBase =
                        "veste-press veste-icon-trigger flex min-h-[32px] items-center justify-between rounded-xl border border-transparent bg-[#F5F5F6] px-2.5 py-1 text-[11px] font-semibold text-[#0B0B0C] transition hover:border-[#EB5A1E]/40 hover:bg-[#FFF1EB]";
                      if (ativoItem.download) {
                        return (
                          <a key={ativoItem.label} href={ativoItem.href} className={classeBase}>
                            <span className="flex min-w-0 items-center gap-2">
                              <Icon
                                className={`${ativoItem.anim} h-3.5 w-3.5 shrink-0 text-[#EB5A1E]`}
                                aria-hidden="true"
                              />
                              <span className="truncate">{ativoItem.label}</span>
                            </span>
                            <ArrowUpRight className="veste-anim-nudge h-3 w-3 shrink-0 text-[#8E8E96]" />
                          </a>
                        );
                      }
                      return (
                        <Link key={ativoItem.label} href={ativoItem.href} className={classeBase}>
                          <span className="flex min-w-0 items-center gap-2">
                            <Icon
                              className={`${ativoItem.anim} h-3.5 w-3.5 shrink-0 text-[#EB5A1E]`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{ativoItem.label}</span>
                          </span>
                          <span className="shrink-0 rounded-full bg-white px-1.5 py-0.5 text-[9px] font-bold text-[#64646C]">
                            {ativoItem.tag}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Base da sidebar: Dica 1 (Modo escuro que espalha) + Operador + Sair */}
            <div className="mt-2 space-y-1.5 border-t border-[#E4E4E7] pt-2">
              <ThemeSpreadToggle />

              <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#F5F5F6] px-2.5 py-1.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0B0B0C] text-[11px] font-bold text-white">
                    {sessao.usuarioNome.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#0B0B0C]">
                      {sessao.usuarioNome.split(" ")[0]}
                    </p>
                    <p className="truncate text-[10px] capitalize text-[#64646C]">{sessao.papel}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={sair}
                  aria-label="Sair"
                  title="Sair da conta"
                  className="veste-press veste-icon-trigger flex h-9 w-9 min-h-[36px] shrink-0 items-center justify-center rounded-full border border-[#E4E4E7] bg-white text-[#64646C] hover:border-[#EB5A1E] hover:text-[#EB5A1E]"
                >
                  <LogOut className="veste-anim-nudge h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* ====================================================================
            ÁREA PRINCIPAL (Cabeçalho + Conteúdo)
            ==================================================================== */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print px-4 pt-3 lg:px-5 lg:pt-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[#E4E4E7] bg-white px-4 py-3 shadow-[0_1px_4px_rgba(0,0,0,0.03)]">
              <div className="flex min-w-0 items-center gap-2.5">
                <Link
                  href="/hoje"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EB5A1E] text-white lg:hidden"
                  aria-label="Início Veste"
                >
                  <Shirt className="h-4 w-4" aria-hidden="true" />
                </Link>
                <div className="min-w-0">
                  <h1 className="truncate text-lg font-bold leading-tight tracking-tight text-[#0B0B0C] lg:text-xl">
                    {titulo}
                  </h1>
                  {subtitulo && (
                    <p className="truncate text-xs text-[#64646C]">{subtitulo}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {acoesCabecalho}
                <div className="lg:hidden">
                  <ThemeSpreadToggle compacto />
                </div>
                <button
                  type="button"
                  onClick={sair}
                  className="veste-press inline-flex items-center gap-1.5 rounded-full border border-[#E4E4E7] bg-[#F5F5F6] px-3 py-2 text-xs font-semibold text-[#0B0B0C] hover:border-[#EB5A1E] lg:hidden"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sair</span>
                </button>
              </div>
            </div>
          </header>

          <main
            className={`min-w-0 flex-1 pb-24 lg:pb-6 ${
              semPaddingConteudo ? "" : "p-4 lg:p-5"
            }`}
          >
            {children}
          </main>
        </div>
      </div>

      {/* Navegação inferior em celular (< lg) */}
      {sessao.papel !== "suporte" && (
        <nav
          aria-label="Navegação móvel"
          className="no-print fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-[#E4E4E7] bg-white/95 backdrop-blur lg:hidden"
        >
          {ITENS_MOBILE.map((item) => {
            const Icon = item.icon;
            const ativo = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={ativo ? "page" : undefined}
                className={`btn-touch flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold ${
                  ativo ? "text-[#EB5A1E]" : "text-[#64646C]"
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
