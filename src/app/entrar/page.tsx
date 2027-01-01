"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  FlaskConical,
  Store,
  Lock,
  ArrowRight,
  UserCheck,
  ShieldCheck,
} from "lucide-react";
import { apiFetch, ErroApiCliente } from "@/lib/client/api";
import { BannerFeedback } from "@/components/UiPrimitives";

const PERFIS_TREINAMENTO = [
  {
    nome: "Juliana Costa",
    papel: "Caixa • Abre em Vender",
    email: "juliana@vesteararangua.exemplo",
  },
  {
    nome: "Bia Oliveira",
    papel: "Vendedora • Abre em Vender",
    email: "bia@vesteararangua.exemplo",
  },
  {
    nome: "Rafaela Souza",
    papel: "Gerente • Abre em Hoje",
    email: "rafaela@vesteararangua.exemplo",
  },
  {
    nome: "Camila Mendes",
    papel: "Proprietária • Acesso completo",
    email: "camila@vesteararangua.exemplo",
  },
  {
    nome: "Lucas Cardoso",
    papel: "Estoquista • Abre em Estoque",
    email: "lucas@vesteararangua.exemplo",
  },
];

export default function EntrarPage() {
  const router = useRouter();
  const [email, setEmail] = useState("juliana@vesteararangua.exemplo");
  const [senha, setSenha] = useState("Veste@2026");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<{ mensagem: string; proximaAcao?: string } | null>(null);
  const [modo, setModo] = useState<"escolha" | "login">("escolha");

  async function fazerLogin(e?: React.FormEvent, overrideEmail?: string, irOnboarding = false) {
    if (e) e.preventDefault();
    setErro(null);
    setCarregando(true);
    try {
      const res = await apiFetch<{ rotaInicial: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: overrideEmail ?? email,
          senha: overrideEmail ? "Veste@2026" : senha,
        }),
      });
      router.push(irOnboarding ? "/configuracao-inicial" : res.rotaInicial);
      router.refresh();
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setErro({ mensagem: err.message, proximaAcao: err.proximaAcao });
      } else {
        setErro({ mensagem: "Não foi possível entrar agora." });
      }
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#1C2024]">
      <div className="bg-[#1C2024] px-4 py-2 text-center text-xs font-medium text-[#F8F7F4]">
        Veste • Ambiente local de demonstração e treinamento • Araranguá, SC • Sem cobrança ou emissão fiscal real
      </div>

      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-8 lg:flex-row lg:items-start lg:py-14">
        {/* Coluna de apresentação editorial */}
        <section className="flex-1 space-y-5">
          <div className="inline-flex items-center gap-2.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0F5C5E] text-xl font-bold text-white shadow-sm">
              V
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Veste</h1>
              <p className="text-xs text-[#565E66]">
                Sistema de balcão e estoque de grade para loja de roupas
              </p>
            </div>
          </div>

          <h2 className="text-3xl font-bold leading-tight tracking-tight text-[#1C2024]">
            Pensado para responder na hora no primeiro dia de loja.
          </h2>
          <p className="max-w-lg text-sm leading-relaxed text-[#565E66]">
            Consulte cor e tamanho em segundos, separe peças enquanto a cliente vai ao banco,
            resolva trocas com diferença exata em centavos e confira o fechamento da gaveta sem planilhas soltas.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={carregando}
              onClick={() => fazerLogin(undefined, "juliana@vesteararangua.exemplo", false)}
              className="flex flex-col items-start gap-2 rounded-2xl border-2 border-[#0F5C5E] bg-[#0F5C5E] p-5 text-left text-white transition hover:bg-[#0B4749]"
            >
              <FlaskConical className="h-5 w-5 text-[#9EE2E3]" aria-hidden="true" />
              <span className="text-base font-bold">Experimentar com peças fictícias</span>
              <span className="text-xs text-[#D9EFEF]">
                Entrar no caixa de treinamento de Araranguá com grades, reservas e turno aberto.
              </span>
            </button>

            <button
              type="button"
              disabled={carregando}
              onClick={() => fazerLogin(undefined, "camila@vesteararangua.exemplo", true)}
              className="flex flex-col items-start gap-2 rounded-2xl border border-[#CFCBC1] bg-white p-5 text-left text-[#1C2024] transition hover:border-[#0F5C5E] hover:bg-[#F1EFEA]"
            >
              <Store className="h-5 w-5 text-[#0F5C5E]" aria-hidden="true" />
              <span className="text-base font-bold">Configurar minha loja</span>
              <span className="text-xs text-[#565E66]">
                Passo a passo guiado: dados da loja, equipe, grades, primeira peça e checklist fiscal SC.
              </span>
            </button>
          </div>

          <div className="rounded-2xl border border-[#E5E2DB] bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-[#565E66]">
                Acesso rápido por perfil (Treinamento • Senha padrão: Veste@2026)
              </p>
              <span className="text-xs text-[#565E66]">PIN gerência: 4321</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {PERFIS_TREINAMENTO.map((p) => (
                <button
                  key={p.email}
                  type="button"
                  disabled={carregando}
                  onClick={() => fazerLogin(undefined, p.email, false)}
                  className="flex items-center justify-between rounded-xl border border-[#E5E2DB] bg-[#F8F7F4] px-3 py-2.5 text-left transition hover:border-[#0F5C5E] hover:bg-[#E9F4F4]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#1C2024]">{p.nome}</p>
                    <p className="truncate text-xs text-[#565E66]">{p.papel}</p>
                  </div>
                  <UserCheck className="h-4 w-4 shrink-0 text-[#0F5C5E]" aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                disabled={carregando}
                onClick={() => fazerLogin(undefined, "suporte@veste.plataforma", false)}
                className="flex items-center justify-between rounded-xl border border-[#E5E2DB] bg-[#F8F7F4] px-3 py-2.5 text-left transition hover:border-[#0F5C5E] hover:bg-[#E9F4F4]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#1C2024]">Suporte Plataforma</p>
                  <p className="truncate text-xs text-[#565E66]">Painel técnico sem vendas</p>
                </div>
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#565E66]" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        {/* Formulário de login */}
        <section className="w-full rounded-2xl border border-[#E5E2DB] bg-white p-6 shadow-sm lg:w-[390px]">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-lg font-bold">Entrar com sua conta</h3>
            <Lock className="h-4 w-4 text-[#565E66]" aria-hidden="true" />
          </div>

          {erro && (
            <div className="mb-4">
              <BannerFeedback tipo="erro" titulo={erro.mensagem} detalhe={erro.proximaAcao} />
            </div>
          )}

          <form onSubmit={fazerLogin} className="space-y-4">
            <div>
              <label htmlFor="email" className="mb-1 block text-xs font-semibold text-[#3E464D]">
                E-mail
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setModo("login");
                }}
                placeholder="voce@sualoja.com.br"
                className="w-full rounded-xl border border-[#CFCBC1] bg-white px-3.5 py-2.5 text-sm text-[#1C2024]"
              />
            </div>

            <div>
              <label htmlFor="senha" className="mb-1 block text-xs font-semibold text-[#3E464D]">
                Senha
              </label>
              <input
                id="senha"
                type="password"
                required
                value={senha}
                onChange={(e) => {
                  setSenha(e.target.value);
                  setModo("login");
                }}
                className="w-full rounded-xl border border-[#CFCBC1] bg-white px-3.5 py-2.5 text-sm text-[#1C2024]"
              />
            </div>

            <button
              type="submit"
              disabled={carregando}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F5C5E] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0B4749] disabled:opacity-60"
            >
              <span>{carregando ? "Entrando..." : "Entrar no sistema"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          <p className="mt-4 text-xs leading-relaxed text-[#565E66]">
            {modo === "escolha"
              ? "Os dados de treinamento ficam isolados e nunca viram lançamentos reais."
              : "Sessão protegida com revogação imediata ao sair do turno."}
          </p>
        </section>
      </div>
    </div>
  );
}
