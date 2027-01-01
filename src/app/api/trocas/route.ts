import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { exigirSessaoAtual } from "@/lib/auth/session";
import {
  listarTrocas,
  processarTrocaOuDevolucao,
  resolverQuarentena,
} from "@/lib/services/trocas";
import { responderErro, responderJson } from "@/lib/http/api";

export async function GET() {
  try {
    const sessao = await exigirSessaoAtual();
    const db = await getDb();
    return responderJson({ trocas: await listarTrocas(db, sessao) });
  } catch (err) {
    return responderErro(err);
  }
}

const schema = z.discriminatedUnion("acao", [
  z.object({
    acao: z.literal("processar"),
    vendaOriginalId: z.string().nullable().optional(),
    clienteId: z.string().nullable().optional(),
    tipoDireito: z.enum(["troca_comercial", "defeito_cdc", "arrependimento_distancia"]).optional(),
    motivo: z.string().min(2),
    retornos: z
      .array(
        z.object({
          vendaItemId: z.string().optional(),
          varianteId: z.string().min(1),
          quantidade: z.number().int().positive(),
          estadoPeca: z.enum(["integra", "defeito"]),
          motivo: z.string().min(1),
        })
      )
      .min(1),
    saidas: z
      .array(z.object({ varianteId: z.string().min(1), quantidade: z.number().int().positive() }))
      .default([]),
    preferenciaSaldoAFavor: z
      .enum(["credito_loja", "reembolso_dinheiro", "reembolso_pix", "estorno_cartao"])
      .optional(),
    meioPagamentoDiferenca: z
      .enum(["dinheiro", "pix_manual", "pix_integrado", "debito_externo", "credito_externo"])
      .optional(),
    aprovadorEmail: z.string().optional(),
    aprovadorSenhaOuPin: z.string().optional(),
    chaveIdempotencia: z.string().optional(),
  }),
  z.object({
    acao: z.literal("quarentena"),
    varianteId: z.string().min(1),
    quantidade: z.number().int().positive(),
    destino: z.enum(["liberar_venda", "baixar_perda"]),
    motivo: z.string().min(2),
  }),
]);

export async function POST(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const body = schema.parse(await req.json());
    const db = await getDb();

    if (body.acao === "quarentena") {
      return responderJson(await resolverQuarentena(db, sessao, body));
    }
    return responderJson(await processarTrocaOuDevolucao(db, sessao, body), 201);
  } catch (err) {
    return responderErro(err);
  }
}
