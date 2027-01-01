import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { exigirSessaoAtual } from "@/lib/auth/session";
import { buscarCatalogo, cadastrarModeloComGrade } from "@/lib/services/catalogo";
import { responderErro, responderJson } from "@/lib/http/api";

const celulaSchema = z.object({
  corNome: z.string().min(1),
  corHex: z.string().optional(),
  tamanho: z.string().min(1),
  ordemTamanho: z.number().int().nonnegative(),
  caracteristica: z.string().optional(),
  codigoInterno: z.string().optional(),
  codigoBarras: z.string().nullable().optional(),
  quantidadeInicial: z.number().int().nonnegative(),
  fabricada: z.boolean().optional(),
  precoCentavos: z.number().int().nonnegative().optional(),
  localizacaoPadrao: z.string().optional(),
});

const criarSchema = z.object({
  referencia: z.string().min(1),
  nome: z.string().min(2),
  categoria: z.string().optional(),
  marca: z.string().optional(),
  colecao: z.string().optional(),
  temporada: z.string().optional(),
  fornecedorId: z.string().nullable().optional(),
  gradeId: z.string().nullable().optional(),
  precoBaseCentavos: z.number().int().nonnegative(),
  custoCentavos: z.number().int().nonnegative().nullable().optional(),
  composicao: z.string().optional(),
  ncm: z.string().optional(),
  fotoPrincipal: z.string().optional(),
  celulas: z.array(celulaSchema).min(1),
});

export async function GET(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const { searchParams } = new URL(req.url);
    const db = await getDb();
    const res = await buscarCatalogo(db, sessao, {
      termo: searchParams.get("q") ?? undefined,
      categoria: searchParams.get("categoria") ?? undefined,
      tamanho: searchParams.get("tamanho") ?? undefined,
      somenteDisponiveis: searchParams.get("disponiveis") === "1",
    });
    return responderJson(res);
  } catch (err) {
    return responderErro(err);
  }
}

export async function POST(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const body = criarSchema.parse(await req.json());
    const db = await getDb();
    const criado = await cadastrarModeloComGrade(db, sessao, body);
    return responderJson(criado, 201);
  } catch (err) {
    return responderErro(err);
  }
}
