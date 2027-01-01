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
    <div className="flex min-h-screen flex-col bg-[#ECECEC] text-[#0B0B0C]">
      {/* Faixa permanente de ambiente de treinamento / homologação */}
      {sessao.empresaAmbiente !== "producao" && (
        <div
          className="no-print flex flex-wrap items-center justify-center gap-2 bg-[#0B0B0C] px-3 py-1.5 text-center text-xs font-medium text-white"
          role="note"
        >
          <FlaskConical className="h-3.5 w-3.5 text-[#EB5A1E]" aria-hidden="true" />
          <span>
            {sessao.empresaAmbiente === "treinamento"
              ? "AMBIENTE DE TREINAMENTO • PEÇAS FICTÍCIAS • SEM VALOR FISCAL"
              : "AMBIENTE DE HOMOLOGAÇÃO FISCAL • SEM VALOR FISCAL"}
          </span>
          <span className="hidden text-[#A1A1AA] sm:inline">
            • {sessao.empresaNome} ({sessao.lojaNome})
          </span>
        </div>
      )}

      {offline && (
        <div
          role="alert"
          className="no-print flex items-center justify-center gap-2 bg-[#EB5A1E] px-4 py-2 text-xs font-semibold text-white"
        >
          <WifiOff className="h-4 w-4" aria-hidden="true" />
          <span>
            Sem conexão com a rede. Rascunhos ficam guardados neste aparelho; finalize cobranças ao reconectar.
          </span>
        </div>
      )}

      <div className="flex flex-1">
        {/* Menu lateral em computador (lg+) — estilo Bento limpo */}
        <aside
          aria-label="Navegação principal"
          className="no-print hidden w-[228px] shrink-0 flex-col p-3 pr-0 lg:flex"
        >
          <div className="flex flex-1 flex-col rounded-[26px] bg-white p-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
            <div className="mb-3 flex items-center gap-2.5 px-1.5 py-1">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0B0B0C] text-base font-bold text-white">
                <span className="text-[#EB5A1E]">V</span>
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-[#0B0B0C]">
                  {sessao.empresaNome}
                </p>
                <p className="truncate text-[11px] text-[#64646C]">{sessao.terminalNome}</p>
              </div>
            </div>

            <nav className="flex-1 space-y-1">
              {sessao.papel === "suporte" ? (
                <Link
                  href="/suporte"
                  className="btn-touch flex items-center gap-3 rounded-full bg-[#0B0B0C] px-4 py-2.5 text-sm font-semibold text-white"
                >
                  <ShieldAlert className="h-4 w-4 text-[#EB5A1E]" aria-hidden="true" />
                  <span>Painel de Suporte</span>
                </Link>
              ) : (
                ITENS_DESKTOP.map((item) => {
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
                      className={`btn-touch flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium transition-all ${
                        ativo
                          ? "bg-[#0B0B0C] font-semibold text-white shadow-sm"
                          : "text-[#45454C] hover:bg-[#F5F5F6] hover:text-[#0B0B0C]"
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${ativo ? "text-[#EB5A1E]" : ""}`}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </Link>
                  );
                })
              )}
            </nav>

            <div className="mt-3 border-t border-[#EFEFF1] pt-3">
              <div className="mb-2 flex items-center gap-2.5 rounded-2xl bg-[#F5F5F6] px-3 py-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EB5A1E] text-xs font-bold text-white">
                  {sessao.usuarioNome.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#0B0B0C]">
                    {sessao.usuarioNome}
                  </p>
                  <p className="truncate text-[11px] capitalize text-[#64646C]">
                    {sessao.papel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={sair}
                className="flex w-full items-center justify-center gap-2 rounded-full border border-[#E4E4E7] bg-white px-3 py-2 text-xs font-semibold text-[#45454C] transition hover:border-[#0B0B0C] hover:text-[#0B0B0C]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sair do turno</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Área principal */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print px-4 pt-3 lg:px-5 lg:pt-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-white px-5 py-3 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold tracking-tight text-[#0B0B0C] lg:text-xl">
                  {titulo}
                </h1>
                {subtitulo && (
                  <p className="truncate text-xs text-[#64646C] lg:text-sm">{subtitulo}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {acoesCabecalho}
                <button
                  type="button"
                  onClick={sair}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E4E7] bg-[#F5F5F6] px-3.5 py-2 text-xs font-semibold text-[#0B0B0C] lg:hidden"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Sair</span>
                </button>
              </div>
            </div>
          </header>

          <main
            className={`flex-1 pb-24 lg:pb-5 ${
              semPaddingConteudo ? "pt-3" : "p-4 lg:p-5"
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
