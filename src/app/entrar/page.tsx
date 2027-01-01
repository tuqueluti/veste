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
import { BannerFeedback, PearEyebrow } from "@/components/UiPrimitives";

const PERFIS_TREINAMENTO = [
  {
    nome: "Juliana Costa",
    papel: "Caixa • Abre em Vender",
    email: "juliana@vesteararangua.exemplo",
    iniciais: "JC",
  },
  {
    nome: "Bia Oliveira",
    papel: "Vendedora • Abre em Vender",
    email: "bia@vesteararangua.exemplo",
    iniciais: "BO",
  },
  {
    nome: "Rafaela Souza",
    papel: "Gerente • Abre em Hoje",
    email: "rafaela@vesteararangua.exemplo",
    iniciais: "RS",
  },
  {
    nome: "Camila Mendes",
    papel: "Proprietária • Acesso completo",
    email: "camila@vesteararangua.exemplo",
    iniciais: "CM",
  },
  {
    nome: "Lucas Cardoso",
    papel: "Estoquista • Abre em Estoque",
    email: "lucas@vesteararangua.exemplo",
    iniciais: "LC",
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
    <div className="min-h-screen bg-[#1C1539] text-white">
      {/* Faixa superior roxa elétrica contínua */}
      <div className="bg-[#630FFF] px-4 py-2 text-center text-xs font-medium text-white">
        Veste • Ambiente de demonstração e treinamento • Araranguá, SC • Sem cobrança ou emissão fiscal real
      </div>

      {/* HERO NO ESTILO EXATO DO PEAR.APP (Gradiente radial + base rounded-b-[42px]) */}
      <section className="pear-hero-bg rounded-b-[42px] pb-14 pt-6 shadow-[0_12px_40px_rgba(0,0,0,0.35)]">
        <div className="mx-auto max-w-[1360px] px-5 lg:px-12">
          {/* Topbar estilo Pear */}
          <div className="mb-10 flex flex-wrap items-center justify-between gap-4">
            <span className="font-display text-3xl text-[#F4F3F1]">Veste</span>

            <div className="pear-nav-shadow hidden items-center gap-1 rounded-full border border-white/10 bg-[#110B24] p-1 md:flex">
              <span className="pear-glow rounded-full bg-[#630FFF] px-4 py-1.5 text-xs font-semibold text-white">
                Balcão
              </span>
              <span className="px-4 py-1.5 text-xs font-medium text-white/75">Grade de Moda</span>
              <span className="px-4 py-1.5 text-xs font-medium text-white/75">Trocas &amp; Reservas</span>
              <span className="px-4 py-1.5 text-xs font-medium text-white/75">Caixa &amp; SC Fiscal</span>
            </div>

            <button
              type="button"
              disabled={carregando}
              onClick={() => fazerLogin(undefined, "juliana@vesteararangua.exemplo", false)}
              className="rounded-full bg-white px-5 py-2.5 text-xs font-bold text-[#630FFF] transition hover:bg-[#40077C] hover:text-white"
            >
              Entrar no Balcão
            </button>
          </div>

          <div className="grid items-center gap-10 lg:grid-cols-12">
            {/* Coluna Editorial Esquerda (Headline gigante em Hedvig Letters Serif + CTAs Pear) */}
            <div className="space-y-6 lg:col-span-7">
              <PearEyebrow texto="Boutique & Frente de Caixa • Araranguá/SC" />

              <h1
                className="font-display text-4xl leading-[1.05] text-[#F4F3F1] sm:text-6xl lg:text-[72px]"
                style={{ textShadow: "0 0 12px rgba(0,0,0,0.18)" }}
              >
                Veja como sua loja está indo, todos os dias.
              </h1>

              <p
                className="max-w-xl text-base leading-relaxed text-white/90 sm:text-lg"
                style={{ textShadow: "0 0 10px rgba(0,0,0,0.28)" }}
              >
                Consulte cor e tamanho no 40 em segundos, separe peças enquanto a cliente vai ao banco,
                faça trocas exatas em centavos e confira a gaveta sem dor de cabeça.
              </p>

              {/* Par de CTAs idênticos ao Pear (.btn-light + .btn-outline-light) */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={carregando}
                  onClick={() => fazerLogin(undefined, "juliana@vesteararangua.exemplo", false)}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-bold text-[#630FFF] shadow-md transition hover:bg-[#40077C] hover:text-white"
                >
                  <FlaskConical className="h-4 w-4" aria-hidden="true" />
                  <span>Experimentar com peças fictícias</span>
                </button>

                <button
                  type="button"
                  disabled={carregando}
                  onClick={() => fazerLogin(undefined, "camila@vesteararangua.exemplo", true)}
                  className="inline-flex items-center gap-2 rounded-full border border-white/90 bg-transparent px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white hover:text-[#630FFF]"
                >
                  <Store className="h-4 w-4" aria-hidden="true" />
                  <span>Configurar minha loja</span>
                </button>
              </div>
            </div>

            {/* Coluna Direita: Card de Login escuro (#110B24) com estilo do mockup do app Pear */}
            <div className="lg:col-span-5">
              <div className="rounded-[34px] border border-white/15 bg-[#110B24]/95 p-6 shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
                <div className="mb-5 flex items-center justify-between">
                  <div>
                    <PearEyebrow texto="Acesso individual" />
                    <h2 className="font-display mt-1 text-2xl text-[#F4F3F1]">
                      Entrar na sua conta
                    </h2>
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-[#1C1539]">
                    <Lock className="h-4 w-4 text-[#ED2BFE]" aria-hidden="true" />
                  </div>
                </div>

                {erro && (
                  <div className="mb-4">
                    <BannerFeedback tipo="erro" titulo={erro.mensagem} detalhe={erro.proximaAcao} />
                  </div>
                )}

                <form onSubmit={fazerLogin} className="space-y-4">
                  <div>
                    <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-white/85">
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
                      className="w-full rounded-full border border-white/15 bg-[#F4F3F1] px-4 py-3 text-sm font-medium text-[#1C1539] placeholder:text-[#1C1539]/50"
                    />
                  </div>

                  <div>
                    <label htmlFor="senha" className="mb-1.5 block text-xs font-semibold text-white/85">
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
                      className="w-full rounded-full border border-white/15 bg-[#F4F3F1] px-4 py-3 text-sm font-medium text-[#1C1539]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={carregando}
                    className="pear-glow flex w-full items-center justify-center gap-2 rounded-full bg-[#630FFF] px-5 py-3.5 text-sm font-bold text-white transition hover:bg-[#762BFF] disabled:opacity-60"
                  >
                    <span>{carregando ? "Entrando..." : "Entrar no sistema"}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </form>

                <p className="mt-4 text-xs text-white/65">
                  {modo === "escolha"
                    ? "Ambiente isolado por empresa (PostgreSQL RLS). Senha padrão de treinamento: Veste@2026 · PIN gerência: 4321."
                    : "Sessão protegida com revogação imediata ao sair do turno."}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Seção "Equipe de Treinamento" inspirada nos cards pill da seção Team do Pear */}
      <section className="mx-auto max-w-[1360px] px-5 py-10 lg:px-12">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <PearEyebrow texto="Perfis prontos para testar" />
            <h2 className="font-display mt-1 text-3xl text-[#F4F3F1]">
              Escolha uma função da loja
            </h2>
          </div>
          <span className="rounded-full border border-white/15 bg-[#40077C] px-4 py-1.5 text-xs font-semibold text-white">
            Senha padrão: Veste@2026 · PIN gerência: 4321
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PERFIS_TREINAMENTO.map((p) => (
            <button
              key={p.email}
              type="button"
              disabled={carregando}
              onClick={() => fazerLogin(undefined, p.email, false)}
              className="group flex items-center justify-between gap-3 rounded-full border border-white/15 bg-[#251B4C] p-2.5 pr-4 text-left transition hover:border-[#630FFF] hover:bg-[#40077C]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-black text-sm font-bold text-white ring-2 ring-[#630FFF] group-hover:ring-[#ED2BFE]">
                  {p.iniciais}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white">{p.nome}</p>
                  <p className="truncate text-xs text-white/75">{p.papel}</p>
                </div>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#630FFF] text-white transition group-hover:bg-white group-hover:text-[#630FFF]">
                <UserCheck className="h-4 w-4" aria-hidden="true" />
              </span>
            </button>
          ))}

          <button
            type="button"
            disabled={carregando}
            onClick={() => fazerLogin(undefined, "suporte@veste.plataforma", false)}
            className="group flex items-center justify-between gap-3 rounded-full border border-white/15 bg-[#110B24] p-2.5 pr-4 text-left transition hover:border-[#630FFF] hover:bg-[#40077C]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-black text-sm font-bold text-white ring-2 ring-white/30">
                SP
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">Suporte Plataforma</p>
                <p className="truncate text-xs text-white/70">Painel técnico sem vendas</p>
              </div>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/30 text-white transition group-hover:bg-white group-hover:text-[#630FFF]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
