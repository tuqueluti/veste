import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { exigirSessaoAtual } from "@/lib/auth/session";
import {
  abrirTurno,
  fecharTurno,
  listarHistoricoTurnos,
  obterTurnoAtivoTerminal,
  registrarEventoCaixa,
} from "@/lib/services/caixa";
import { temPermissao } from "@/lib/auth/rbac";
import { responderErro, responderJson } from "@/lib/http/api";

export async function GET() {
  try {
    const sessao = await exigirSessaoAtual();
    const db = await getDb();
    const turnoAtivo = await obterTurnoAtivoTerminal(db, sessao);
    const historico = await listarHistoricoTurnos(db, sessao);
    const podeVerEsperado = temPermissao(sessao.papel, "caixa:ver_esperado", sessao.permissoesExtras);

    return responderJson({
      turnoAtivo: turnoAtivo
        ? {
            ...turnoAtivo,
            // Contagem cega: oculta esperado em espécie do caixa comum antes de enviar a contagem
            esperadoEspecieCentavos:
              podeVerEsperado || turnoAtivo.status === "fechado"
                ? turnoAtivo.esperadoEspecieCentavos
                : null,
          }
        : null,
      podeVerEsperado,
      historico,
    });
  } catch (err) {
    return responderErro(err);
  }
}

const acaoSchema = z.discriminatedUnion("acao", [
  z.object({
    acao: z.literal("abrir"),
    fundoAberturaCentavos: z.number().int().nonnegative(),
    observacao: z.string().optional(),
    chaveIdempotencia: z.string().optional(),
  }),
  z.object({
    acao: z.literal("evento"),
    turnoId: z.string().min(1),
    tipo: z.enum(["suprimento", "sangria", "despesa_gaveta"]),
    valorCentavos: z.number().int().positive(),
    motivo: z.string().min(2),
    chaveIdempotencia: z.string().optional(),
  }),
  z.object({
    acao: z.literal("fechar"),
    turnoId: z.string().min(1),
    contadoEspecieCentavos: z.number().int().nonnegative(),
    contagemNotas: z.record(z.string(), z.number().int().nonnegative()).optional(),
    justificativaDiferenca: z.string().optional(),
    aprovadorEmail: z.string().optional(),
    aprovadorSenhaOuPin: z.string().optional(),
    chaveIdempotencia: z.string().optional(),
  }),
]);

export async function POST(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const body = acaoSchema.parse(await req.json());
    const db = await getDb();

    if (body.acao === "abrir") {
      return responderJson(await abrirTurno(db, sessao, body), 201);
    }
    if (body.acao === "evento") {
      return responderJson(await registrarEventoCaixa(db, sessao, body));
    }
    return responderJson(await fecharTurno(db, sessao, body));
  } catch (err) {
    return responderErro(err);
  }
}
