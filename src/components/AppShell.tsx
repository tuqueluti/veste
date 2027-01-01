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
      // Limpa rascunhos locais da sessão do navegador ao sair (Caso 17)
      localStorage.removeItem(`veste_rascunho_${sessao.usuarioId}`);
      await apiFetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/entrar");
      router.refresh();
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F7F4] text-[#1C2024]">
      {/* Faixa permanente de ambiente de treinamento / homologação */}
      {sessao.empresaAmbiente !== "producao" && (
        <div
          className="no-print flex flex-wrap items-center justify-center gap-2 bg-[#1C2024] px-3 py-1.5 text-center text-xs font-medium text-[#F8F7F4]"
          role="note"
        >
          <FlaskConical className="h-3.5 w-3.5 text-[#7CD4D6]" aria-hidden="true" />
          <span>
            {sessao.empresaAmbiente === "treinamento"
              ? "AMBIENTE DE TREINAMENTO • PEÇAS FICTÍCIAS • SEM VALOR FISCAL"
              : "AMBIENTE DE HOMOLOGAÇÃO FISCAL • SEM VALOR FISCAL"}
          </span>
          <span className="hidden text-[#A8B0B8] sm:inline">
            • {sessao.empresaNome} ({sessao.lojaNome})
          </span>
        </div>
      )}

      {offline && (
        <div
          role="alert"
          className="no-print flex items-center justify-center gap-2 bg-[#92400E] px-4 py-2 text-xs font-semibold text-white"
        >
          <WifiOff className="h-4 w-4" aria-hidden="true" />
          <span>
            Sem conexão com a rede. Rascunhos ficam guardados neste aparelho; finalize cobranças ao reconectar.
          </span>
        </div>
      )}

      <div className="flex flex-1">
        {/* Menu lateral em computador (lg+) */}
        <aside
          aria-label="Navegação principal"
          className="no-print hidden w-[224px] shrink-0 flex-col border-r border-[#E5E2DB] bg-white lg:flex"
        >
          <div className="border-b border-[#E5E2DB] px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F5C5E] text-base font-bold text-white">
                V
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-[#1C2024]">
                  {sessao.empresaNome}
                </p>
                <p className="truncate text-xs text-[#565E66]">{sessao.terminalNome}</p>
              </div>
            </div>
          </div>

          <nav className="flex-1 space-y-1 p-3">
            {sessao.papel === "suporte" ? (
              <Link
                href="/suporte"
                className="btn-touch flex items-center gap-3 rounded-xl bg-[#E9F4F4] px-3 py-2.5 text-sm font-semibold text-[#0B4749]"
              >
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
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
                    className={`btn-touch flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                      ativo
                        ? "bg-[#E9F4F4] font-semibold text-[#0B4749]"
                        : "text-[#3E464D] hover:bg-[#F1EFEA]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })
            )}
          </nav>

          <div className="border-t border-[#E5E2DB] p-3">
            <div className="mb-2 rounded-xl bg-[#F8F7F4] px-3 py-2">
              <p className="truncate text-xs font-semibold text-[#1C2024]">
                {sessao.usuarioNome}
              </p>
              <p className="truncate text-[11px] capitalize text-[#565E66]">
                Perfil: {sessao.papel}
              </p>
            </div>
            <button
              type="button"
              onClick={sair}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E5E2DB] bg-white px-3 py-2 text-xs font-semibold text-[#3E464D] hover:bg-[#F1EFEA]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sair do turno</span>
            </button>
          </div>
        </aside>

        {/* Área principal */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E2DB] bg-white px-4 py-3 lg:px-6">
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight text-[#1C2024] lg:text-xl">
                {titulo}
              </h1>
              {subtitulo && (
                <p className="truncate text-xs text-[#565E66] lg:text-sm">{subtitulo}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {acoesCabecalho}
              <button
                type="button"
                onClick={sair}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E2DB] bg-white px-3 py-2 text-xs font-semibold text-[#3E464D] lg:hidden"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sair</span>
              </button>
            </div>
          </header>

          <main
            className={`flex-1 pb-24 lg:pb-6 ${
              semPaddingConteudo ? "" : "p-4 lg:p-6"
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
          className="no-print fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-[#E5E2DB] bg-white lg:hidden"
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
                  ativo ? "text-[#0F5C5E]" : "text-[#565E66]"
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
