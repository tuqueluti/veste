"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, ArrowRight, ArrowLeft } from "lucide-react";
import type { ContextoSessao } from "@/lib/auth/session";
import { AppShell } from "./AppShell";
import { BannerFeedback } from "./UiPrimitives";
import { apiFetch, ErroApiCliente } from "@/lib/client/api";

const PASSOS = [
  "1. Dados da loja",
  "2. Equipe e funções",
  "3. Grades e regras comerciais",
  "4. Primeira peça ou planilha",
  "5. Prática guiada (venda, troca e caixa)",
  "6. Requisitos de produção SC",
];

export function OnboardingClient({ sessao }: { sessao: ContextoSessao }) {
  const [passo, setPasso] = useState(1);
  const [nomeLoja, setNomeLoja] = useState(sessao.empresaNome);
  const [cidade, setCidade] = useState("Araranguá");
  const [prazoTroca, setPrazoTroca] = useState(30);
  const [limiteDesc, setLimiteDesc] = useState(10);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function salvarPasso() {
    setFeedback(null);
    try {
      await apiFetch("/api/operacao", {
        method: "POST",
        body: JSON.stringify({
          acao: "atualizar_empresa",
          nomeFantasia: nomeLoja,
          cidade,
          prazoTrocaDias: prazoTroca,
          limiteDescontoCaixaBps: limiteDesc * 100,
          onboardingPasso: passo,
          onboardingConcluido: passo === 6,
        }),
      });
      setFeedback("Configuração salva.");
      if (passo < 6) setPasso(passo + 1);
    } catch (err) {
      if (err instanceof ErroApiCliente) setFeedback(err.message);
    }
  }

  return (
    <AppShell
      sessao={sessao}
      titulo="Configuração inicial da loja"
      subtitulo={`Passo ${passo} de 6 · ${PASSOS[passo - 1]}`}
      acoesCabecalho={
        <Link
          href="/vender"
          className="btn-touch inline-flex items-center rounded-xl border border-[#C9BEB2] bg-white px-3.5 py-2 text-xs font-bold"
        >
          Continuar depois
        </Link>
      }
    >
      <div className="mx-auto max-w-2xl space-y-5">
        {/* Barra de progresso */}
        <div className="grid grid-cols-6 gap-1.5" aria-label="Progresso da configuração">
          {PASSOS.map((titulo, idx) => (
            <button
              key={titulo}
              type="button"
              onClick={() => setPasso(idx + 1)}
              className={`h-2.5 min-h-[10px] rounded-full transition ${
                idx + 1 <= passo ? "bg-[#8C4A2F]" : "bg-[#DDD9D0]"
              }`}
              title={titulo}
            />
          ))}
        </div>

        {feedback && <BannerFeedback tipo="info" titulo={feedback} />}

        <section className="rounded-[24px] bg-white shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-6">
          <h2 className="text-lg font-bold text-[#231815]">{PASSOS[passo - 1]}</h2>

          {passo === 1 && (
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Nome de exibição da loja</label>
                <input
                  value={nomeLoja}
                  onChange={(e) => setNomeLoja(e.target.value)}
                  className="w-full rounded-xl border border-[#C9BEB2] px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Cidade</label>
                  <input
                    value={cidade}
                    onChange={(e) => setCidade(e.target.value)}
                    className="w-full rounded-xl border border-[#C9BEB2] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Moeda / Fuso</label>
                  <input
                    disabled
                    value="BRL (R$) · America/Sao_Paulo"
                    className="w-full rounded-xl border border-[#E2D7CA] bg-[#EFE7DD] px-3 text-sm text-[#6B5B53]"
                  />
                </div>
              </div>
              <p className="text-xs text-[#6B5B53]">
                Dados fiscais completos (IE, CSC e certificado) ficam protegidos no fluxo de habilitação fiscal.
              </p>
            </div>
          )}

          {passo === 2 && (
            <div className="mt-4 space-y-3 text-sm text-[#3B2D28]">
              <p>Cada pessoa da loja deve usar seu próprio login com permissões claras:</p>
              <ul className="list-disc space-y-1 pl-5 text-xs">
                <li><strong>Vendedor:</strong> busca grade, cliente mínimo, sacola e reserva.</li>
                <li><strong>Caixa:</strong> cobra vendas, opera o próprio turno e solicita exceções.</li>
                <li><strong>Gerente/Proprietário:</strong> aprova descontos, diferenças, vê custos e relatórios.</li>
              </ul>
              <Link
                href="/mais?secao=equipe"
                className="btn-touch inline-flex items-center gap-1.5 rounded-xl bg-[#F4EBE2] px-4 py-2 text-xs font-bold text-[#723A23]"
              >
                Abrir cadastro de equipe e convites
              </Link>
            </div>
          )}

          {passo === 3 && (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Limite de desconto do caixa (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={limiteDesc}
                  onChange={(e) => setLimiteDesc(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#C9BEB2] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Prazo de troca comercial (dias)
                </label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={prazoTroca}
                  onChange={(e) => setPrazoTroca(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#C9BEB2] px-3 text-sm"
                />
              </div>
              <p className="sm:col-span-2 text-xs text-[#6B5B53]">
                Grades PP–XGG, numérica 36–46, calçados e tamanho único já estão prontas para uso.
              </p>
            </div>
          )}

          {passo === 4 && (
            <div className="mt-4 space-y-3 text-xs text-[#3B2D28]">
              <p>
                Você pode cadastrar sua primeira peça em grade (com prévia de etiqueta Code 128) ou importar uma planilha CSV sem alterar o estoque antes de conferir a prévia.
              </p>
              <div className="flex flex-wrap gap-2">
                <Link href="/estoque" className="btn-touch inline-flex items-center rounded-full bg-[#8C4A2F] px-4 py-2 font-bold text-white">
                  Cadastrar peça em grade
                </Link>
                <Link href="/mais?secao=compras" className="btn-touch inline-flex items-center rounded-xl border border-[#C9BEB2] px-4 py-2 font-bold">
                  Importar planilha CSV
                </Link>
              </div>
            </div>
          )}

          {passo === 5 && (
            <div className="mt-4 space-y-3 text-xs text-[#3B2D28]">
              <p>Roteiro sugerido de 3 minutos em ambiente de treinamento:</p>
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>Em <strong>Vender</strong>, digite <code>CJ101-AZ-40</code> e finalize uma venda combinada (Pix + Dinheiro).</li>
                <li>Em <strong>Vendas</strong>, faça uma troca de tamanho e confira o cálculo automático no rodapé.</li>
                <li>Em <strong>Caixa</strong>, confira as notas e feche o turno.</li>
              </ol>
              <Link href="/vender" className="btn-touch inline-flex items-center rounded-full bg-[#8C4A2F] px-4 py-2 font-bold text-white">
                Praticar venda guiada agora
              </Link>
            </div>
          )}

          {passo === 6 && (
            <div className="mt-4 space-y-2.5 text-xs">
              <p className="text-[#6B5B53]">
                Apenas o que depende de validação externa permanece bloqueado. O restante já funciona normalmente.
              </p>
              {[
                { nome: "Ambiente isolado multiempresa + PostgreSQL RLS", st: "Pronto", ok: true },
                { nome: "Credenciamento PAF-NFC-e SEF/SC (Ato DIAT 54/2026)", st: "Pendente (Desenvolvedora)", ok: false },
                { nome: "Vínculo SAT + CSC + Certificado A1/A3 da loja", st: "Pendente (Loja/Contador)", ok: false },
                { nome: "Validação tributária (NCM, CFOP, CSOSN) e política CDC", st: "Pendente (Contador/Jurídico)", ok: false },
                { nome: "Provedor real de Pix/Cartão e teste em impressora física", st: "Simulado até credencial", ok: false },
              ].map((req) => (
                <div
                  key={req.nome}
                  className="flex items-center justify-between rounded-xl border border-[#E2D7CA] bg-[#EFE7DD] px-3 py-2.5"
                >
                  <div className="flex items-center gap-2">
                    {req.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-[#166534]" />
                    ) : (
                      <Clock className="h-4 w-4 text-[#92400E]" />
                    )}
                    <span className="font-semibold">{req.nome}</span>
                  </div>
                  <span className="font-bold text-[#6B5B53]">{req.st}</span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-6 flex items-center justify-between border-t border-[#E2D7CA] pt-4">
            <button
              type="button"
              disabled={passo === 1}
              onClick={() => setPasso(Math.max(1, passo - 1))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9BEB2] px-4 py-2.5 text-xs font-bold disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Voltar</span>
            </button>

            <button
              type="button"
              onClick={salvarPasso}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#8C4A2F] px-5 py-2.5 text-xs font-bold text-white"
            >
              <span>{passo < 6 ? "Salvar e avançar" : "Concluir configuração"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
