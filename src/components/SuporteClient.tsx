"use client";

import React, { useEffect, useState } from "react";
import type { ContextoSessao } from "@/lib/auth/session";
import { AppShell } from "./AppShell";
import { BannerFeedback, StatusBadge } from "./UiPrimitives";
import { apiFetch, ErroApiCliente, formatarDataCurta } from "@/lib/client/api";

export function SuporteClient({ sessao }: { sessao: ContextoSessao }) {
  const [dados, setDados] = useState<{
    avisoPrivacidade: string;
    empresas: Array<Record<string, unknown>>;
    chamados: Array<Record<string, unknown>>;
  } | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<NonNullable<typeof dados>>("/api/operacao?area=suporte_plataforma")
      .then(setDados)
      .catch((err) => {
        if (err instanceof ErroApiCliente) setErro(err.message);
      });
  }, []);

  return (
    <AppShell
      sessao={sessao}
      titulo="Painel Técnico da Plataforma (Suporte)"
      subtitulo="Saúde técnica, assinaturas e chamados sem exposição de conteúdo de vendas"
    >
      <div className="mx-auto max-w-6xl space-y-5">
        {erro && <BannerFeedback tipo="erro" titulo={erro} />}
        {dados && (
          <>
            <BannerFeedback tipo="info" titulo="Privacidade por padrão" detalhe={dados.avisoPrivacidade} />

            <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
              <h2 className="mb-3 text-base font-bold">Lojas atendidas e saúde técnica</h2>
              <div className="space-y-2 text-xs">
                {dados.empresas.map((e) => (
                  <div
                    key={String(e.id)}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#140E2B] p-3"
                  >
                    <div>
                      <p className="font-bold">
                        {String(e.nome_fantasia)} ({String(e.cidade)}/{String(e.uf)})
                      </p>
                      <p className="text-white/70">
                        Ambiente: {String(e.ambiente)} · Plano: {String(e.plano)} · Venc.:{" "}
                        {e.assinatura_vence_em ? formatarDataCurta(String(e.assinatura_vence_em)) : "—"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <StatusBadge tipo="petroleo" texto={`Assinatura: ${String(e.status_assinatura)}`} />
                      <StatusBadge
                        tipo={Number(e.acesso_autorizado_ativo) > 0 ? "ok" : "neutro"}
                        texto={
                          Number(e.acesso_autorizado_ativo) > 0
                            ? "Leitura temporária autorizada"
                            : "Dados comerciais bloqueados"
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-[24px] bg-[#251B4C] shadow-[0_1px_4px_rgba(0,0,0,0.04)] p-5">
              <h2 className="mb-3 text-base font-bold">Fila de chamados</h2>
              {dados.chamados.length === 0 ? (
                <p className="text-xs text-white/70">Nenhum chamado pendente.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {dados.chamados.map((c) => (
                    <div key={String(c.id)} className="rounded-xl border border-white/15 bg-[#140E2B] p-3">
                      <div className="flex justify-between">
                        <strong>
                          {String(c.protocolo)} · {String(c.empresa_nome)} · {String(c.titulo)}
                        </strong>
                        <StatusBadge
                          tipo={c.prioridade === "critica" ? "erro" : "aviso"}
                          texto={`${String(c.prioridade)} (SLA ${String(c.sla_primeira_resposta_min)} min)`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
