import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { exigirSessaoAtual } from "@/lib/auth/session";
import {
  anonimizarClienteLgpd,
  baixarParcelaCrediario,
  cadastrarCliente,
  listarClientes,
  listarParcelasCliente,
} from "@/lib/services/gestao-operacao";
import { responderErro, responderJson } from "@/lib/http/api";

export async function GET(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const { searchParams } = new URL(req.url);
    const db = await getDb();
    const clientes = await listarClientes(db, sessao, searchParams.get("q") ?? undefined);
    const parcelas = await listarParcelasCliente(db, sessao, searchParams.get("clienteId") ?? undefined);
    return responderJson({ clientes, parcelas });
  } catch (err) {
    return responderErro(err);
  }
}

const schema = z.discriminatedUnion("acao", [
  z.object({
    acao: z.literal("cadastrar"),
    nome: z.string().min(2),
    telefone: z.string().optional(),
    cpfCnpj: z.string().optional(),
    email: z.string().optional(),
    tamanhosPreferidos: z.string().optional(),
    observacoes: z.string().optional(),
    aceiteWhatsapp: z.boolean().optional(),
    aceiteMarketing: z.boolean().optional(),
    limiteCrediarioCentavos: z.number().int().nonnegative().optional(),
  }),
  z.object({
    acao: z.literal("baixar_parcela"),
    parcelaId: z.string().min(1),
    valorCentavos: z.number().int().positive(),
    meio: z.enum(["dinheiro", "pix_manual", "debito_externo", "credito_externo"]),
    chaveIdempotencia: z.string().optional(),
  }),
  z.object({
    acao: z.literal("anonimizar_lgpd"),
    clienteId: z.string().min(1),
  }),
]);

export async function POST(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const body = schema.parse(await req.json());
    const db = await getDb();
    if (body.acao === "cadastrar") {
      return responderJson(await cadastrarCliente(db, sessao, body), 201);
    }
    if (body.acao === "baixar_parcela") {
      return responderJson(await baixarParcelaCrediario(db, sessao, body));
    }
    return responderJson(await anonimizarClienteLgpd(db, sessao, body.clienteId));
  } catch (err) {
    return responderErro(err);
  }
}
