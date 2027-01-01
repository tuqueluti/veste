import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { exigirSessaoAtual } from "@/lib/auth/session";
import {
  acertarCondicional,
  criarCondicional,
  criarReservaOuProvador,
  liberarOuExpirarReserva,
  listarReservasECondicionais,
} from "@/lib/services/reservas";
import { responderErro, responderJson } from "@/lib/http/api";

export async function GET() {
  try {
    const sessao = await exigirSessaoAtual();
    const db = await getDb();
    return responderJson(await listarReservasECondicionais(db, sessao));
  } catch (err) {
    return responderErro(err);
  }
}

const schema = z.discriminatedUnion("acao", [
  z.object({
    acao: z.literal("criar_reserva"),
    tipo: z.enum(["reserva", "provador"]),
    clienteId: z.string().nullable().optional(),
    nomeContato: z.string().min(1),
    telefoneContato: z.string().optional(),
    validadeHoras: z.number().int().positive().optional(),
    sinalCentavos: z.number().int().nonnegative().optional(),
    observacoes: z.string().optional(),
    itens: z.array(z.object({ varianteId: z.string().min(1), quantidade: z.number().int().positive() })).min(1),
    chaveIdempotencia: z.string().optional(),
  }),
  z.object({
    acao: z.literal("liberar_reserva"),
    reservaId: z.string().min(1),
    motivo: z.enum(["liberada", "expirada"]).optional(),
  }),
  z.object({
    acao: z.literal("criar_condicional"),
    clienteId: z.string().min(1),
    dataRetornoPrevista: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    termoEntrega: z.string().optional(),
    documentoAuxiliarRef: z.string().optional(),
    itens: z.array(z.object({ varianteId: z.string().min(1), quantidade: z.number().int().positive() })).min(1),
    chaveIdempotencia: z.string().optional(),
  }),
  z.object({
    acao: z.literal("acertar_condicional"),
    condicionalId: z.string().min(1),
    meioPagamento: z
      .enum(["dinheiro", "pix_manual", "pix_integrado", "debito_externo", "credito_externo"])
      .optional(),
    decisoes: z.array(
      z.object({
        condicionalItemId: z.string().min(1),
        vendida: z.number().int().nonnegative().optional(),
        devolvida: z.number().int().nonnegative().optional(),
        avariada: z.number().int().nonnegative().optional(),
      })
    ),
    chaveIdempotencia: z.string().optional(),
  }),
]);

export async function POST(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const body = schema.parse(await req.json());
    const db = await getDb();

    if (body.acao === "criar_reserva") {
      return responderJson(await criarReservaOuProvador(db, sessao, body), 201);
    }
    if (body.acao === "liberar_reserva") {
      return responderJson(await liberarOuExpirarReserva(db, sessao, body.reservaId, body.motivo));
    }
    if (body.acao === "criar_condicional") {
      return responderJson(await criarCondicional(db, sessao, body), 201);
    }
    return responderJson(await acertarCondicional(db, sessao, body));
  } catch (err) {
    return responderErro(err);
  }
}
