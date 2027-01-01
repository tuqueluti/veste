import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { exigirSessaoAtual } from "@/lib/auth/session";
import {
  calcularCotacaoServidorTx,
  concluirVenda,
  consultarRecuperarPagamento,
  desistirCobranca,
  emitirOuReemitirFiscalVenda,
  gerarImpressaoVenda,
  iniciarCobranca,
  listarVendas,
  registrarPagamentoVenda,
} from "@/lib/services/vendas";
import { responderErro, responderJson } from "@/lib/http/api";

export async function GET(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const { searchParams } = new URL(req.url);
    const db = await getDb();
    const vendas = await listarVendas(db, sessao, {
      busca: searchParams.get("q") ?? undefined,
    });
    return responderJson({ vendas });
  } catch (err) {
    return responderErro(err);
  }
}

const itemSchema = z.object({
  varianteId: z.string().min(1),
  quantidade: z.number().int().positive(),
  descontoItemCentavos: z.number().int().nonnegative().optional(),
  precoManualCentavos: z.number().int().nonnegative().optional(),
  motivoPrecoManual: z.string().optional(),
  reservaItemId: z.string().optional(),
});

const acaoVendaSchema = z.discriminatedUnion("acao", [
  z.object({
    acao: z.literal("cotacao"),
    itens: z.array(itemSchema).min(1),
    descontoGeralTipo: z.enum(["valor", "percentual"]).optional(),
    descontoGeralValor: z.number().int().nonnegative().optional(),
    aplicarPromocoes: z.boolean().optional(),
  }),
  z.object({
    acao: z.literal("iniciar"),
    itens: z.array(itemSchema).min(1),
    clienteId: z.string().nullable().optional(),
    vendedorId: z.string().optional(),
    vendedorSecundarioId: z.string().nullable().optional(),
    reservaOrigemId: z.string().nullable().optional(),
    descontoGeralTipo: z.enum(["valor", "percentual"]).optional(),
    descontoGeralValor: z.number().int().nonnegative().optional(),
    motivoDesconto: z.string().optional(),
    aprovadorEmail: z.string().optional(),
    aprovadorSenhaOuPin: z.string().optional(),
    aplicarPromocoes: z.boolean().optional(),
    observacoes: z.string().optional(),
    chaveIdempotencia: z.string().optional(),
  }),
  z.object({
    acao: z.literal("pagar"),
    vendaId: z.string().min(1),
    meio: z.enum([
      "dinheiro",
      "pix_manual",
      "pix_integrado",
      "debito_externo",
      "credito_externo",
      "cartao_integrado",
      "credito_loja",
      "crediario",
    ]),
    valorCentavos: z.number().int().positive(),
    valorRecebidoCentavos: z.number().int().positive().optional(),
    parcelas: z.number().int().min(1).max(24).optional(),
    bandeira: z.string().optional(),
    adquirente: z.string().optional(),
    codigoAutorizacao: z.string().optional(),
    nsu: z.string().optional(),
    creditoCodigo: z.string().optional(),
    conferidoManualmente: z.boolean().optional(),
    chaveIdempotencia: z.string().optional(),
    simularFalha: z.enum(["timeout_pos_aprovacao", "recusado", "indisponivel"]).optional(),
  }),
  z.object({
    acao: z.literal("consultar_pagamento"),
    tentativaId: z.string().min(1),
  }),
  z.object({
    acao: z.literal("concluir"),
    vendaId: z.string().min(1),
    chaveIdempotencia: z.string().optional(),
    destinatarioTipo: z.enum(["consumidor_final", "cnpj", "produtor_rural"]).optional(),
    simularImpressoraDesligada: z.boolean().optional(),
  }),
  z.object({
    acao: z.literal("desistir"),
    vendaId: z.string().min(1),
  }),
  z.object({
    acao: z.literal("reimprimir"),
    vendaId: z.string().min(1),
    modoPresente: z.boolean().optional(),
  }),
  z.object({
    acao: z.literal("reemitir_fiscal"),
    vendaId: z.string().min(1),
  }),
]);

export async function POST(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const body = acaoVendaSchema.parse(await req.json());
    const db = await getDb();

    switch (body.acao) {
      case "cotacao": {
        const cotacao = await db.withTenantTx(sessao.empresaId, (tx) =>
          calcularCotacaoServidorTx(tx, sessao.empresaId, body)
        );
        return responderJson({ cotacao });
      }
      case "iniciar":
        return responderJson(await iniciarCobranca(db, sessao, body), 201);
      case "pagar":
        return responderJson(await registrarPagamentoVenda(db, sessao, body.vendaId, body));
      case "consultar_pagamento":
        return responderJson(await consultarRecuperarPagamento(db, sessao, body.tentativaId));
      case "concluir":
        return responderJson(await concluirVenda(db, sessao, body.vendaId, body));
      case "desistir":
        return responderJson(await desistirCobranca(db, sessao, body.vendaId));
      case "reimprimir":
        return responderJson(await gerarImpressaoVenda(db, sessao, body.vendaId, body));
      case "reemitir_fiscal":
        return responderJson(await emitirOuReemitirFiscalVenda(db, sessao, body.vendaId));
    }
  } catch (err) {
    return responderErro(err);
  }
}
