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
  Sun,
  MoreHorizontal,
  LogOut,
  WifiOff,
  FlaskConical,
  ShieldAlert,
} from "lucide-react";
import { apiFetch } from "@/lib/client/api";
import type { ContextoSessao } from "@/lib/auth/session";

const ITENS_DESKTOP = [
  { href: "/vender", label: "Vender", icon: ShoppingBag },
  { href: "/hoje", label: "Hoje", icon: Sun },
  { href: "/estoque", label: "Estoque", icon: Shirt },
  { href: "/vendas", label: "Vendas", icon: ReceiptText },
  { href: "/reservas", label: "Reservas", icon: BookmarkCheck },
  { href: "/clientes", label: "Clientes", icon: Users },
  { href: "/caixa", label: "Caixa", icon: Wallet },
  { href: "/mais", label: "Mais", icon: MoreHorizontal },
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
    <div className="flex min-h-screen flex-col bg-[#1C1539] text-white">
      {/* Faixa superior roxo elétrico (inspirada na barra superior do Pear) */}
      {sessao.empresaAmbiente !== "producao" && (
        <div
          className="no-print flex flex-wrap items-center justify-center gap-2 bg-[#630FFF] px-3 py-1.5 text-center text-xs font-medium text-white"
          role="note"
        >
          <FlaskConical className="h-3.5 w-3.5 text-[#F4F3F1]" aria-hidden="true" />
          <span>
            {sessao.empresaAmbiente === "treinamento"
              ? "AMBIENTE DE TREINAMENTO • PEÇAS FICTÍCIAS • SEM VALOR FISCAL"
              : "AMBIENTE DE HOMOLOGAÇÃO FISCAL • SEM VALOR FISCAL"}
          </span>
          <span className="hidden text-white/80 sm:inline">
            — {sessao.empresaNome} ({sessao.lojaNome})
          </span>
        </div>
      )}

      {offline && (
        <div
          role="alert"
          className="no-print flex items-center justify-center gap-2 bg-[#FF00B4] px-4 py-2 text-xs font-bold text-white"
        >
          <WifiOff className="h-4 w-4" aria-hidden="true" />
          <span>
            Sem conexão com a rede. Rascunhos ficam guardados neste aparelho; finalize cobranças ao reconectar.
          </span>
        </div>
      )}

      {/* Navbar superior flutuante assinatura Pear (wordmark serif + pill nav escuro + ações à direita) */}
      <header className="no-print sticky top-0 z-30 border-b border-white/10 bg-[#1C1539]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-2.5 lg:px-6">
          {/* Esquerda: Wordmark serifado Veste */}
          <Link href={sessao.papel === "suporte" ? "/suporte" : "/hoje"} className="flex items-center gap-2.5">
            <span className="font-display text-2xl tracking-tight text-[#F4F3F1]">Veste</span>
            <span className="hidden rounded-full border border-white/15 bg-[#110B24] px-2.5 py-0.5 text-[11px] font-medium text-white/75 xl:inline">
              {sessao.terminalNome}
            </span>
          </Link>

          {/* Centro: Pílula escura flutuante com indicador roxo elétrico (#630FFF) */}
          <nav
            aria-label="Navegação principal"
            className="pear-nav-shadow hidden items-center gap-1 rounded-full border border-white/10 bg-[#110B24] p-1 lg:flex"
          >
            {sessao.papel === "suporte" ? (
              <Link
                href="/suporte"
                className="pear-glow btn-touch flex items-center gap-2 rounded-full bg-[#630FFF] px-4 py-2 text-xs font-semibold text-white"
              >
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Painel de Suporte</span>
              </Link>
            ) : (
              ITENS_DESKTOP.map((item) => {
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
                    className={`btn-touch flex items-center rounded-full px-3.5 py-2 text-xs font-medium transition-all ${
                      ativo
                        ? "pear-glow bg-[#630FFF] font-semibold text-white"
                        : "text-white/80 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <span>{item.label}</span>
                  </Link>
                );
              })
            )}
          </nav>

          {/* Direita: Perfil + Sair */}
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 rounded-full border border-white/15 bg-[#110B24] py-1 pl-1.5 pr-3 sm:flex">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-tr from-[#630FFF] to-[#FF00B4] text-[11px] font-bold text-white">
                {sessao.usuarioNome.slice(0, 2).toUpperCase()}
              </span>
              <span className="max-w-[110px] truncate text-xs font-semibold text-white">
                {sessao.usuarioNome.split(" ")[0]}
              </span>
            </div>
            <button
              type="button"
              onClick={sair}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-transparent px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white hover:text-[#630FFF]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </header>

      {/* Sub-cabeçalho da página atual */}
      <div className="no-print border-b border-white/10 bg-[#181133]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-6">
          <div className="min-w-0">
            <h1 className="font-display truncate text-2xl leading-tight text-[#F4F3F1] lg:text-3xl">
              {titulo}
            </h1>
            {subtitulo && (
              <p className="truncate text-xs text-white/75 lg:text-sm">{subtitulo}</p>
            )}
          </div>
          {acoesCabecalho && <div className="flex flex-wrap items-center gap-2">{acoesCabecalho}</div>}
        </div>
      </div>

      {/* Conteúdo principal */}
      <main
        className={`flex-1 pb-24 lg:pb-6 ${
          semPaddingConteudo ? "" : "mx-auto w-full max-w-[1440px] p-4 lg:p-6"
        }`}
      >
        {children}
      </main>

      {/* Navegação inferior em celular (< lg) */}
      {sessao.papel !== "suporte" && (
        <nav
          aria-label="Navegação móvel"
          className="no-print fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-white/15 bg-[#110B24]/95 backdrop-blur lg:hidden"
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
                  ativo ? "text-[#ED2BFE]" : "text-white/70"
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
