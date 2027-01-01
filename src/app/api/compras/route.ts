import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { exigirSessaoAtual } from "@/lib/auth/session";
import {
  analisarCsvEntrada,
  analisarXmlNfeSeguro,
  confirmarLoteEntrada,
  expedirTransferencia,
  iniciarInventarioCego,
  registrarContagemEAprovarInventario,
} from "@/lib/services/compras-inventario";
import { gerarId } from "@/lib/domain/format";
import { responderErro, responderJson } from "@/lib/http/api";

export async function GET() {
  try {
    const sessao = await exigirSessaoAtual();
    const db = await getDb();
    const dados = await db.withTenantTx(sessao.empresaId, async (tx) => {
      const fornecedores = await tx.query(
        `SELECT id, nome, cnpj, contato, telefone, prazo_entrega_dias FROM fornecedores WHERE ativo = TRUE ORDER BY nome`
      );
      const lotes = await tx.query(
        `SELECT l.id, l.origem, l.chave_nfe, l.numero_documento, l.total_pecas, l.total_custo_centavos,
                l.status, l.criado_em, u.nome AS operador_nome
         FROM lotes_entrada l JOIN usuarios u ON u.id = l.operador_id
         ORDER BY l.criado_em DESC LIMIT 30`
      );
      const inventarios = await tx.query(
        `SELECT i.id, i.escopo, i.status, i.criado_em, i.aprovado_em, u.nome AS iniciado_por_nome
         FROM inventarios i JOIN usuarios u ON u.id = i.iniciado_por
         ORDER BY i.criado_em DESC LIMIT 15`
      );
      return {
        fornecedores: fornecedores.rows,
        lotes: lotes.rows,
        inventarios: inventarios.rows,
      };
    });
    return responderJson(dados);
  } catch (err) {
    return responderErro(err);
  }
}

const schema = z.discriminatedUnion("acao", [
  z.object({
    acao: z.literal("previa_csv"),
    conteudoCsv: z.string().min(5),
  }),
  z.object({
    acao: z.literal("previa_xml"),
    xmlBruto: z.string().min(10),
  }),
  z.object({
    acao: z.literal("confirmar_lote"),
    origem: z.enum(["manual", "csv", "xlsx", "xml_nfe", "pedido_compra"]),
    fornecedorId: z.string().nullable().optional(),
    chaveNfe: z.string().nullable().optional(),
    numeroDocumento: z.string().nullable().optional(),
    freteCentavos: z.number().int().nonnegative().optional(),
    outrosCustosCentavos: z.number().int().nonnegative().optional(),
    gerarContaPagarVencimento: z.string().nullable().optional(),
    chaveIdempotencia: z.string().optional(),
    itens: z
      .array(
        z.object({
          linhaNumero: z.number().int().positive(),
          referencia: z.string().min(1),
          nome: z.string().min(1),
          cor: z.string().min(1),
          tamanho: z.string().min(1),
          codigoInterno: z.string().min(1),
          codigoBarras: z.string().nullable().optional(),
          quantidade: z.number().int().positive(),
          custoCentavos: z.number().int().nonnegative(),
          precoCentavos: z.number().int().nonnegative(),
          local: z.string().optional(),
        })
      )
      .min(1),
  }),
  z.object({
    acao: z.literal("iniciar_inventario"),
    escopo: z.string().optional(),
  }),
  z.object({
    acao: z.literal("aprovar_inventario"),
    inventarioId: z.string().min(1),
    aprovar: z.boolean().default(true),
    contagens: z.array(
      z.object({
        varianteId: z.string().min(1),
        quantidadeContada: z.number().int().nonnegative(),
        explicacao: z.string().optional(),
      })
    ),
  }),
  z.object({
    acao: z.literal("transferir"),
    lojaDestinoId: z.string().min(1),
    localDestinoId: z.string().min(1),
    documentoFiscalRef: z.string().min(2),
    itens: z.array(z.object({ varianteId: z.string().min(1), quantidade: z.number().int().positive() })).min(1),
  }),
]);

export async function POST(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const body = schema.parse(await req.json());
    const db = await getDb();

    if (body.acao === "previa_csv") {
      return responderJson({ previa: analisarCsvEntrada(body.conteudoCsv) });
    }
    if (body.acao === "previa_xml") {
      return responderJson({ xml: analisarXmlNfeSeguro(body.xmlBruto) });
    }
    if (body.acao === "confirmar_lote") {
      return responderJson(
        await confirmarLoteEntrada(db, sessao, {
          ...body,
          chaveIdempotencia: body.chaveIdempotencia || gerarId("lotk"),
        }),
        201
      );
    }
    if (body.acao === "iniciar_inventario") {
      return responderJson(await iniciarInventarioCego(db, sessao, body.escopo), 201);
    }
    if (body.acao === "aprovar_inventario") {
      return responderJson(await registrarContagemEAprovarInventario(db, sessao, body));
    }
    return responderJson(await expedirTransferencia(db, sessao, body), 201);
  } catch (err) {
    return responderErro(err);
  }
}
