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
  MapPin,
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

const PILARES_MARCA = [
  {
    titulo: "Estilo",
    texto: "Silhuetas limpas, caimento preciso e escolhas que atravessam estações.",
  },
  {
    titulo: "Conforto",
    texto: "Fibras naturais, alfaiataria maleável e sensação tátil da prova ao fim do dia.",
  },
  {
    titulo: "Elegância",
    texto: "Contenção e equilíbrio natural entre a fluidez feminina e a estrutura masculina.",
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
    <div className="risca-atelier-marfim min-h-screen bg-[#F5EFE8] text-[#231815]">
      {/* Faixa superior institucional em Espresso Couture */}
      <div className="bg-[#231815] px-4 py-2 text-center text-[11px] font-medium text-[#F5EFE8]">
        <span className="font-arch tracking-[0.18em]">
          BELLA VESTE · MODA FEMININA &amp; MASCULINA · ARARANGUÁ, SC
        </span>
        <span className="hidden text-[#C9BEB2] sm:inline">
          {" "}
          — Ambiente local de demonstração e treinamento · Sem emissão fiscal real
        </span>
      </div>

      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-7 lg:grid-cols-12 lg:py-10">
        {/* Coluna Bento Esquerda */}
        <section className="space-y-4 lg:col-span-7">
          <div className="rounded-[28px] border border-[#E2D7CA] bg-[#FCF9F5] p-6 shadow-[0_2px_12px_rgba(35,24,21,0.04)]">
            {/* Assinatura Horizontal oficial com área de proteção limpa */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2D7CA] pb-4">
              <div className="py-1.5">
                <img
                  src="/marca/bella-veste-lockup-ui-espresso.svg"
                  alt="Bella Veste — Moda Feminina & Masculina"
                  className="h-11 w-auto max-w-[270px] object-contain object-left sm:h-12"
                />
              </div>
              <span className="font-arch inline-flex items-center gap-1.5 rounded-full border border-[#E2D7CA] bg-[#EFE7DD] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#231815]">
                <MapPin className="h-3.5 w-3.5 text-[#8C4A2F]" />
                <span>Araranguá · SC</span>
              </span>
            </div>

            <div className="mt-5 grid items-center gap-5 sm:grid-cols-12">
              <div className="sm:col-span-8">
                <p className="font-arch text-[10px] font-semibold uppercase tracking-[0.24em] text-[#8C4A2F]">
                  Sistema de Balcão &amp; Grade · Edição 2026
                </p>
                <h1 className="font-display mt-1.5 text-3xl font-medium leading-[1.12] tracking-tight text-[#231815]">
                  Presença calma para vestir mulheres e homens.
                </h1>
                <p className="font-display mt-1.5 text-sm italic text-[#6B5B53]">
                  &ldquo;Estilo, conforto e elegância&rdquo;
                </p>
                <p className="mt-2.5 text-sm leading-relaxed text-[#6B5B53]">
                  Consulte cor e tamanho em segundos, separe peças para a cliente provar com calma,
                  resolva trocas com precisão em centavos e confira a gaveta no fechamento.
                </p>
              </div>
              <div className="hidden overflow-hidden rounded-[20px] border border-[#E2D7CA] sm:col-span-4 sm:block">
                <img
                  src="/marca/fachada-bella-veste.jpg"
                  alt="Fachada boutique Bella Veste"
                  className="h-44 w-full object-cover"
                />
              </div>
            </div>

            {/* 3 Pilares oficiais do Manual (Prancha 02) */}
            <div className="mt-4 grid gap-2 border-t border-[#E2D7CA] pt-4 sm:grid-cols-3">
              {PILARES_MARCA.map((p) => (
                <div key={p.titulo} className="rounded-2xl bg-[#EFE7DD]/70 px-3 py-2.5">
                  <p className="font-display text-sm font-semibold text-[#231815]">{p.titulo}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#6B5B53]">{p.texto}</p>
                </div>
              ))}
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={carregando}
                onClick={() => fazerLogin(undefined, "juliana@vesteararangua.exemplo", false)}
                className="veste-press veste-icon-trigger flex flex-col items-start gap-2 rounded-[24px] bg-[#8C4A2F] p-5 text-left text-[#F5EFE8] shadow-sm transition hover:bg-[#723A23]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15">
                  <FlaskConical
                    className="veste-anim-swing h-5 w-5 text-[#F5EFE8]"
                    aria-hidden="true"
                  />
                </div>
                <span className="text-base font-bold">Experimentar com peças fictícias</span>
                <span className="text-xs text-[#F5EFE8]/90">
                  Entrar no balcão de treinamento da Bella Veste com grades, reservas e turno aberto.
                </span>
              </button>

              <button
                type="button"
                disabled={carregando}
                onClick={() => fazerLogin(undefined, "camila@vesteararangua.exemplo", true)}
                className="veste-press veste-icon-trigger flex flex-col items-start gap-2 rounded-[24px] bg-[#231815] p-5 text-left text-[#F5EFE8] shadow-sm transition hover:bg-[#111010]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10">
                  <Store className="veste-anim-bob h-5 w-5 text-[#B89768]" aria-hidden="true" />
                </div>
                <span className="text-base font-bold">Configurar minha loja</span>
                <span className="text-xs text-[#C9BEB2]">
                  Assistente em 6 passos: dados da loja, equipe, grades, primeira peça e fiscal SC.
                </span>
              </button>
            </div>
          </div>

          <div className="rounded-[28px] border border-[#E2D7CA] bg-[#FCF9F5] p-5 shadow-[0_2px_10px_rgba(35,24,21,0.03)]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="font-arch text-[10px] font-semibold uppercase tracking-[0.2em] text-[#6B5B53]">
                Acesso rápido por perfil (Treinamento · Senha: Veste@2026)
              </p>
              <span className="rounded-full bg-[#EFE7DD] px-2.5 py-0.5 text-xs font-semibold text-[#231815]">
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
                  className="veste-press veste-icon-trigger flex items-center justify-between rounded-2xl border border-transparent bg-[#EFE7DD] px-3.5 py-2.5 text-left transition hover:border-[#B89768] hover:bg-[#F4EBE2]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#231815]">{p.nome}</p>
                    <p className="truncate text-xs text-[#6B5B53]">{p.papel}</p>
                  </div>
                  <UserCheck
                    className="veste-anim-bob h-4 w-4 shrink-0 text-[#8C4A2F]"
                    aria-hidden="true"
                  />
                </button>
              ))}
              <button
                type="button"
                disabled={carregando}
                onClick={() => fazerLogin(undefined, "suporte@veste.plataforma", false)}
                className="veste-press veste-icon-trigger flex items-center justify-between rounded-2xl border border-transparent bg-[#EFE7DD] px-3.5 py-2.5 text-left transition hover:border-[#C9BEB2]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#231815]">Suporte Plataforma</p>
                  <p className="truncate text-xs text-[#6B5B53]">Painel técnico sem vendas</p>
                </div>
                <ShieldCheck
                  className="veste-anim-swing h-4 w-4 shrink-0 text-[#231815]"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </section>

        {/* Formulário de login Bento Direita */}
        <section className="flex flex-col justify-between rounded-[28px] border border-[#E2D7CA] bg-[#FCF9F5] p-6 shadow-[0_2px_12px_rgba(35,24,21,0.04)] lg:col-span-5">
          <div>
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <p className="font-arch text-[10px] font-semibold uppercase tracking-[0.22em] text-[#8C4A2F]">
                  Acesso Individual
                </p>
                <h2 className="font-display mt-0.5 text-2xl font-medium tracking-tight text-[#231815]">
                  Entrar com sua conta
                </h2>
                <p className="text-xs text-[#6B5B53]">Cada pessoa usa seu próprio login de turno</p>
              </div>
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#EFE7DD] p-1">
                <img
                  src="/marca/bella-veste-selo-maison-espresso.svg"
                  alt="Selo Maison Bella Veste"
                  className="h-full w-full object-contain"
                />
              </div>
            </div>

            {erro && (
              <div className="mb-4">
                <BannerFeedback tipo="erro" titulo={erro.mensagem} detalhe={erro.proximaAcao} />
              </div>
            )}

            <form onSubmit={fazerLogin} className="space-y-4">
              <div>
                <label htmlFor="email" className="mb-1.5 block text-xs font-bold text-[#3B2D28]">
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
                  placeholder="voce@bellaveste.com.br"
                  className="w-full rounded-2xl border border-[#E2D7CA] bg-[#F5EFE8]/60 px-4 py-3 text-sm text-[#231815]"
                />
              </div>

              <div>
                <label htmlFor="senha" className="mb-1.5 block text-xs font-bold text-[#3B2D28]">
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
                  className="w-full rounded-2xl border border-[#E2D7CA] bg-[#F5EFE8]/60 px-4 py-3 text-sm text-[#231815]"
                />
              </div>

              <button
                type="submit"
                disabled={carregando}
                className="veste-press veste-icon-trigger flex w-full items-center justify-center gap-2 rounded-full bg-[#231815] px-5 py-3.5 text-sm font-bold text-[#F5EFE8] shadow-sm transition hover:bg-[#111010] disabled:opacity-60"
              >
                <span>{carregando ? "Entrando..." : "Entrar no sistema"}</span>
                <ArrowRight className="veste-anim-nudge h-4 w-4 text-[#B89768]" aria-hidden="true" />
              </button>
            </form>

            {/* Cartão discreto de embalagem / materialidade Bella Veste */}
            <div className="mt-6 overflow-hidden rounded-[22px] border border-[#E2D7CA] bg-[#231815] text-[#F5EFE8]">
              <div className="grid grid-cols-12 items-center">
                <div className="col-span-5 h-28 overflow-hidden">
                  <img
                    src="/marca/embalagem-bella-veste.jpg"
                    alt="Embalagem algodão e caixa rígida Bella Veste"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="col-span-7 p-3.5">
                  <p className="font-arch text-[9px] uppercase tracking-[0.22em] text-[#B89768]">
                    Padrão Maison 2026
                  </p>
                  <p className="font-display mt-1 text-sm italic text-[#F5EFE8]">
                    Estilo, conforto e elegância
                  </p>
                  <p className="mt-1 text-[11px] leading-snug text-[#C9BEB2]">
                    Atendimento calmo, etiqueta em papel algodão e conferência transparente.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-2.5 rounded-2xl bg-[#EFE7DD] p-3.5 text-xs leading-relaxed text-[#6B5B53]">
            <Lock className="h-4 w-4 shrink-0 text-[#8C4A2F]" aria-hidden="true" />
            <span>
              {modo === "escolha"
                ? "Os dados de treinamento ficam isolados em PostgreSQL próprio e nunca viram lançamentos reais."
                : "Sessão protegida com cookie HttpOnly e revogação imediata ao sair do turno."}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
