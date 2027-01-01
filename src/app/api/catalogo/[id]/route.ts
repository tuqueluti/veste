import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { exigirSessaoAtual } from "@/lib/auth/session";
import { alterarPrecoVariante, listarMovimentosVariante } from "@/lib/services/catalogo";
import { gerarSvgCode128 } from "@/lib/domain/code128";
import { responderErro, responderJson } from "@/lib/http/api";
import { ErroDominio } from "@/lib/domain/errors";

const precoSchema = z.object({
  novoPrecoCentavos: z.number().int().nonnegative(),
  motivo: z.string().min(2),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const sessao = await exigirSessaoAtual();
    const { id } = await context.params;
    const { searchParams } = new URL(req.url);
    const db = await getDb();

    if (searchParams.get("modo") === "etiqueta") {
      const varRes = await db.withTenantTx(sessao.empresaId, async (tx) => {
        const res = await tx.query<{
          codigo_interno: string;
          codigo_barras: string | null;
          cor_nome: string;
          tamanho: string;
          preco_centavos: string;
          nome: string;
          referencia: string;
        }>(
          `SELECT v.codigo_interno, v.codigo_barras, v.cor_nome, v.tamanho, v.preco_centavos,
                  m.nome, m.referencia
           FROM variantes v
           JOIN modelos m ON m.empresa_id = v.empresa_id AND m.id = v.modelo_id
           WHERE v.id = $1`,
          [id]
        );
        return res.rows[0] ?? null;
      });
      if (!varRes) {
        throw new ErroDominio("VARIANTE_NAO_ENCONTRADA", "Peça não encontrada.", 404);
      }
      const codigo = varRes.codigo_barras || varRes.codigo_interno;
      return responderJson({
        ...varRes,
        precoCentavos: Number(varRes.preco_centavos),
        svgCode128: gerarSvgCode128(codigo),
      });
    }

    const movimentos = await listarMovimentosVariante(db, sessao, id);
    return responderJson({ movimentos });
  } catch (err) {
    return responderErro(err);
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const sessao = await exigirSessaoAtual();
    const { id } = await context.params;
    const body = precoSchema.parse(await req.json());
    const db = await getDb();
    const res = await alterarPrecoVariante(db, sessao, {
      varianteId: id,
      novoPrecoCentavos: body.novoPrecoCentavos,
      motivo: body.motivo,
    });
    return responderJson(res);
  } catch (err) {
    return responderErro(err);
  }
}
