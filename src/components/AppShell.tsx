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
    label: "Catálogo & Grade",
    tag: "F/M",
    icon: Layers,
    anim: "veste-anim-bob",
    download: false,
  },
  {
    href: "/estoque",
    label: "Hangtag Code 128",
    tag: "BV",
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
    <div className="flex min-h-screen flex-col bg-[#F5EFE8] text-[#231815]">
      {/* Faixa permanente de ambiente não-produtivo em Espresso Couture + Champagne Sutil */}
      {sessao.empresaAmbiente !== "producao" && (
        <div
          className="no-print flex flex-wrap items-center justify-center gap-2 bg-[#231815] px-3 py-1.5 text-center text-[11px] font-medium text-[#F5EFE8]"
          role="note"
        >
          <FlaskConical className="h-3.5 w-3.5 text-[#B89768]" aria-hidden="true" />
          <span className="font-arch tracking-[0.12em]">
            {sessao.empresaAmbiente === "treinamento"
              ? "AMBIENTE DE TREINAMENTO • PEÇAS FICTÍCIAS • SEM VALOR FISCAL"
              : "AMBIENTE DE HOMOLOGAÇÃO FISCAL • SEM VALOR FISCAL"}
          </span>
          <span className="hidden text-[#C9BEB2] sm:inline">
            — {sessao.empresaNome} ({sessao.lojaNome})
          </span>
        </div>
      )}

      {offline && (
        <div
          role="alert"
          className="no-print flex items-center justify-center gap-2 bg-[#8C2D23] px-4 py-2 text-xs font-semibold text-white"
        >
          <WifiOff className="h-4 w-4" aria-hidden="true" />
          <span>
            Sem conexão com a rede. Rascunhos ficam guardados neste aparelho; finalize cobranças ao reconectar.
          </span>
        </div>
      )}

      <div className="flex min-w-0 flex-1">
        {/* ====================================================================
            BARRA LATERAL ESQUERDA DE NAVEGAÇÃO E ATIVOS — BELLA VESTE
            ==================================================================== */}
        <aside
          aria-label="Barra lateral de navegação e ativos"
          className="no-print hidden w-[238px] shrink-0 flex-col p-3 pr-0 lg:flex"
        >
          <div className="sticky top-3 flex h-[calc(100vh-44px)] flex-col justify-between overflow-y-auto rounded-[26px] border border-[#E2D7CA] bg-[#FCF9F5] p-3 shadow-[0_2px_10px_rgba(35,24,21,0.04)]">
            <div className="space-y-2.5">
              {/* Identidade oficial Bella Veste (Monograma BV + Wordmark Bodoni) */}
              <Link
                href={sessao.papel === "suporte" ? "/suporte" : "/hoje"}
                className="veste-icon-trigger flex items-center gap-2.5 rounded-2xl border border-[#E2D7CA]/80 bg-[#F5EFE8] p-2"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#231815] p-1.5">
                  <img
                    src="/marca/bella-veste-monograma-bv-champagne.svg"
                    alt="Monograma BV"
                    className="veste-anim-swing h-full w-full object-contain"
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <img
                    src="/marca/bella-veste-wordmark-ui-espresso.svg"
                    alt="Bella Veste"
                    className="bv-only-light h-[14px] w-auto max-w-full object-contain object-left"
                  />
                  <img
                    src="/marca/bella-veste-wordmark-ui-marfim.svg"
                    alt="Bella Veste"
                    className="bv-only-dark h-[14px] w-auto max-w-full object-contain object-left"
                  />
                  <p className="font-arch mt-1 truncate text-[8px] uppercase tracking-[0.12em] text-[#6B5B53]">
                    Feminina &amp; Masculina
                  </p>
                </div>
              </Link>

              {/* Navegação principal com ícones animados */}
              <nav aria-label="Navegação principal" className="space-y-0.5">
                <p className="font-arch px-2.5 text-[9.5px] font-semibold uppercase tracking-[0.22em] text-[#8A7A70]">
                  Operação
                </p>
                {sessao.papel === "suporte" ? (
                  <Link
                    href="/suporte"
                    className="veste-press veste-icon-trigger flex min-h-[34px] items-center gap-2.5 rounded-full bg-[#231815] px-3 py-1.5 text-xs font-semibold text-[#F5EFE8]"
                  >
                    <ShieldAlert
                      className="veste-anim-swing h-4 w-4 text-[#B89768]"
                      aria-hidden="true"
                    />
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
                            ? "bg-[#231815] text-[#F5EFE8] shadow-[0_4px_12px_rgba(35,24,21,0.18)]"
                            : "text-[#3B2D28] hover:bg-[#EFE7DD] hover:text-[#231815]"
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon
                            className={`${item.anim} h-4 w-4 shrink-0 ${
                              ativo ? "text-[#B89768]" : "text-[#6B5B53]"
                            }`}
                            aria-hidden="true"
                          />
                          <span>{item.label}</span>
                        </span>
                        {ativo && (
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-[#B89768]"
                          />
                        )}
                      </Link>
                    );
                  })
                )}
              </nav>

              {/* Barra de Ativos da Loja na lateral esquerda */}
              {sessao.papel !== "suporte" && (
                <div className="space-y-1 border-t border-[#E2D7CA] pt-2.5">
                  <div className="flex items-center justify-between px-2.5">
                    <p className="font-arch text-[9.5px] font-semibold uppercase tracking-[0.22em] text-[#8A7A70]">
                      Ativos da Loja
                    </p>
                    <span className="rounded-full bg-[#EFE7DD] px-1.5 py-0.5 text-[9px] font-bold text-[#8C4A2F]">
                      Atelier
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    {ATIVOS_LATERAIS.map((ativoItem) => {
                      const Icon = ativoItem.icon;
                      const classeBase =
                        "veste-press veste-icon-trigger flex min-h-[32px] items-center justify-between rounded-xl border border-transparent bg-[#EFE7DD] px-2.5 py-1 text-[11px] font-semibold text-[#231815] transition hover:border-[#B89768]/60 hover:bg-[#F4EBE2]";
                      if (ativoItem.download) {
                        return (
                          <a key={ativoItem.label} href={ativoItem.href} className={classeBase}>
                            <span className="flex min-w-0 items-center gap-2">
                              <Icon
                                className={`${ativoItem.anim} h-3.5 w-3.5 shrink-0 text-[#8C4A2F]`}
                                aria-hidden="true"
                              />
                              <span className="truncate">{ativoItem.label}</span>
                            </span>
                            <ArrowUpRight className="veste-anim-nudge h-3 w-3 shrink-0 text-[#8A7A70]" />
                          </a>
                        );
                      }
                      return (
                        <Link key={ativoItem.label} href={ativoItem.href} className={classeBase}>
                          <span className="flex min-w-0 items-center gap-2">
                            <Icon
                              className={`${ativoItem.anim} h-3.5 w-3.5 shrink-0 text-[#8C4A2F]`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{ativoItem.label}</span>
                          </span>
                          <span className="shrink-0 rounded-full bg-[#FCF9F5] px-1.5 py-0.5 text-[9px] font-bold text-[#6B5B53]">
                            {ativoItem.tag}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Base da sidebar: Dica 1 (Marfim <-> Espresso) + Operador + Sair */}
            <div className="mt-2 space-y-1.5 border-t border-[#E2D7CA] pt-2">
              <ThemeSpreadToggle />

              <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#EFE7DD] px-2.5 py-1.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#231815] text-[11px] font-bold text-[#B89768]">
                    {sessao.usuarioNome.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#231815]">
                      {sessao.usuarioNome.split(" ")[0]}
                    </p>
                    <p className="truncate text-[10px] capitalize text-[#6B5B53]">{sessao.papel}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={sair}
                  aria-label="Sair"
                  title="Sair da conta"
                  className="veste-press veste-icon-trigger flex h-9 w-9 min-h-[36px] shrink-0 items-center justify-center rounded-full border border-[#E2D7CA] bg-[#FCF9F5] text-[#6B5B53] hover:border-[#B89768] hover:text-[#231815]"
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
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[#E2D7CA] bg-[#FCF9F5] px-4 py-3 shadow-[0_1px_4px_rgba(35,24,21,0.03)]">
              <div className="flex min-w-0 items-center gap-2.5">
                <Link
                  href="/hoje"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#231815] p-1.5 lg:hidden"
                  aria-label="Início Bella Veste"
                >
                  <img
                    src="/marca/bella-veste-monograma-bv-champagne.svg"
                    alt="BV"
                    className="h-full w-full object-contain"
                  />
                </Link>
                <div className="min-w-0">
                  <h1 className="font-display truncate text-xl font-medium leading-tight tracking-tight text-[#231815] lg:text-2xl">
                    {titulo}
                  </h1>
                  {subtitulo && (
                    <p className="truncate text-xs text-[#6B5B53]">{subtitulo}</p>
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
                  className="veste-press inline-flex items-center gap-1.5 rounded-full border border-[#E2D7CA] bg-[#EFE7DD] px-3 py-2 text-xs font-semibold text-[#231815] hover:border-[#B89768] lg:hidden"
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
          className="no-print fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-[#E2D7CA] bg-[#FCF9F5]/95 backdrop-blur lg:hidden"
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
                  ativo ? "text-[#8C4A2F]" : "text-[#6B5B53]"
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
