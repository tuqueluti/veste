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
  Crown,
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
    <div className="min-h-screen bg-[#ECECEC] text-[#0B0B0C]">
      <div className="bg-[#0B0B0C] px-4 py-2 text-center text-xs font-medium text-white">
        Veste • Ambiente local de demonstração e treinamento • Araranguá, SC • Sem cobrança ou emissão fiscal real
      </div>

      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-8 lg:grid-cols-12 lg:py-12">
        {/* Coluna Bento Esquerda */}
        <section className="space-y-4 lg:col-span-7">
          <div className="rounded-[28px] bg-white p-6 shadow-[0_2px_8px_rgba(0,0,0,0.03)]">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0B0B0C] text-xl font-bold text-[#EB5A1E]">
                  V
                </div>
                <div>
                  <h1 className="text-2xl font-bold tracking-tight">Veste</h1>
                  <p className="text-xs text-[#64646C]">
                    Balcão e estoque em grade para loja de roupas
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F5F6] px-3 py-1.5 text-xs font-semibold text-[#0B0B0C]">
                <Crown className="h-3.5 w-3.5 text-[#EB5A1E]" />
                <span>Araranguá • SC</span>
              </span>
            </div>

            <h2 className="mt-5 text-3xl font-bold leading-tight tracking-tight text-[#0B0B0C]">
              Respostas imediatas no primeiro dia de loja.
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#64646C]">
              Consulte cor e tamanho em segundos, separe peças enquanto a cliente vai ao banco,
              resolva trocas com diferença exata em centavos e confira a gaveta no fechamento.
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={carregando}
                onClick={() => fazerLogin(undefined, "juliana@vesteararangua.exemplo", false)}
                className="flex flex-col items-start gap-2 rounded-[24px] bg-[#EB5A1E] p-5 text-left text-white shadow-sm transition hover:bg-[#D14A13]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15">
                  <FlaskConical className="h-5 w-5 text-white" aria-hidden="true" />
                </div>
                <span className="text-base font-bold">Experimentar com peças fictícias</span>
                <span className="text-xs text-white/90">
                  Entrar no caixa de treinamento de Araranguá com grades, reservas e turno aberto.
                </span>
              </button>

              <button
                type="button"
                disabled={carregando}
                onClick={() => fazerLogin(undefined, "camila@vesteararangua.exemplo", true)}
                className="flex flex-col items-start gap-2 rounded-[24px] bg-[#0B0B0C] p-5 text-left text-white shadow-sm transition hover:bg-[#232327]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10">
                  <Store className="h-5 w-5 text-[#EB5A1E]" aria-hidden="true" />
                </div>
                <span className="text-base font-bold">Configurar minha loja</span>
                <span className="text-xs text-[#C7C7CE]">
                  Assistente em 6 passos: dados da loja, equipe, grades, primeira peça e fiscal SC.
                </span>
              </button>
            </div>
          </div>

          <div className="rounded-[28px] bg-white p-5 shadow-[0_2px_8px_rgba(0,0,0,0.03)]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#64646C]">
                Acesso rápido por perfil (Treinamento • Senha: Veste@2026)
              </p>
              <span className="rounded-full bg-[#F5F5F6] px-2.5 py-0.5 text-xs font-semibold text-[#0B0B0C]">
                PIN gerência: 4321
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {PERFIS_TREINAMENTO.map((p) => (
                <button
                  key={p.email}
                  type="button"
                  disabled={carregando}
                  onClick={() => fazerLogin(undefined, p.email, false)}
                  className="flex items-center justify-between rounded-2xl bg-[#F5F5F6] px-3.5 py-2.5 text-left transition hover:bg-[#FFF1EB]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#0B0B0C]">{p.nome}</p>
                    <p className="truncate text-xs text-[#64646C]">{p.papel}</p>
                  </div>
                  <UserCheck className="h-4 w-4 shrink-0 text-[#EB5A1E]" aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                disabled={carregando}
                onClick={() => fazerLogin(undefined, "suporte@veste.plataforma", false)}
                className="flex items-center justify-between rounded-2xl bg-[#F5F5F6] px-3.5 py-2.5 text-left transition hover:bg-[#EAEAEF]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#0B0B0C]">Suporte Plataforma</p>
                  <p className="truncate text-xs text-[#64646C]">Painel técnico sem vendas</p>
                </div>
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#0B0B0C]" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        {/* Formulário de login Bento Direita */}
        <section className="flex flex-col justify-between rounded-[28px] bg-white p-6 shadow-[0_2px_8px_rgba(0,0,0,0.03)] lg:col-span-5">
          <div>
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold tracking-tight">Entrar com sua conta</h3>
                <p className="text-xs text-[#64646C]">Cada pessoa usa seu próprio acesso individual</p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F5F5F6]">
                <Lock className="h-4 w-4 text-[#0B0B0C]" aria-hidden="true" />
              </div>
            </div>

            {erro && (
              <div className="mb-4">
                <BannerFeedback tipo="erro" titulo={erro.mensagem} detalhe={erro.proximaAcao} />
              </div>
            )}

            <form onSubmit={fazerLogin} className="space-y-4">
              <div>
                <label htmlFor="email" className="mb-1.5 block text-xs font-bold text-[#3E3E44]">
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
                  className="w-full rounded-2xl border border-[#E4E4E7] bg-[#F8F8FA] px-4 py-3 text-sm text-[#0B0B0C]"
                />
              </div>

              <div>
                <label htmlFor="senha" className="mb-1.5 block text-xs font-bold text-[#3E3E44]">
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
                  className="w-full rounded-2xl border border-[#E4E4E7] bg-[#F8F8FA] px-4 py-3 text-sm text-[#0B0B0C]"
                />
              </div>

              <button
                type="submit"
                disabled={carregando}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[#EB5A1E] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#D14A13] disabled:opacity-60"
              >
                <span>{carregando ? "Entrando..." : "Entrar no sistema"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>

          <div className="mt-6 rounded-2xl bg-[#F5F5F6] p-4 text-xs leading-relaxed text-[#64646C]">
            {modo === "escolha"
              ? "Os dados de treinamento ficam isolados em PostgreSQL próprio e nunca viram lançamentos reais."
              : "Sessão protegida com cookie HttpOnly e revogação imediata ao sair do turno."}
          </div>
        </section>
      </div>
    </div>
  );
}
