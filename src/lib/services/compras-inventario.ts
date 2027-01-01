import { XMLParser } from "fast-xml-parser";
import type { VesteDatabase } from "../db/client";
import type { ContextoSessao } from "../auth/session";
import { exigirPermissao } from "../auth/rbac";
import { executarIdempotente } from "../db/idempotency";
import { ErroDominio } from "../domain/errors";
import { dataLocalHoje, gerarId, normalizarBusca } from "../domain/format";
import { parseMoedaBR } from "../domain/money";

const MAX_XML_BYTES = 2 * 1024 * 1024; // 2 MB de limite de segurança

export interface LinhaImportacaoEstoque {
  linhaNumero: number;
  referencia: string;
  nome: string;
  cor: string;
  tamanho: string;
  codigoInterno: string;
  codigoBarras?: string | null;
  quantidade: number;
  custoCentavos: number;
  precoCentavos: number;
  local?: string;
}

export interface PreviaImportacao {
  validas: LinhaImportacaoEstoque[];
  erros: Array<{ linhaNumero: number; erro: string; conteudoBruto: string }>;
  totalPecas: number;
  totalCustoCentavos: number;
}

/**
 * Faz prévia de CSV com separador `;` ou `,` no formato do modelo oficial sem alterar nada no banco.
 * Colunas: referencia;nome;cor;tamanho;codigo_interno;codigo_barras;quantidade;custo;preco;local
 */
export function analisarCsvEntrada(conteudoCsv: string): PreviaImportacao {
  const linhasRaw = conteudoCsv
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (linhasRaw.length < 2) {
    throw new ErroDominio(
      "CSV_VAZIO",
      "A planilha precisa ter cabeçalho e pelo menos uma linha de peça.",
      400
    );
  }

  const separador = (linhasRaw[0] ?? "").includes(";") ? ";" : ",";
  const validas: LinhaImportacaoEstoque[] = [];
  const erros: Array<{ linhaNumero: number; erro: string; conteudoBruto: string }> = [];

  for (let i = 1; i < linhasRaw.length; i++) {
    const raw = linhasRaw[i]!;
    const cols = raw.split(separador).map((c) => c.trim().replace(/^"|"$/g, ""));
    const [referencia, nome, cor, tamanho, codigoInterno, codigoBarras, qtdStr, custoStr, precoStr, local] = cols;

    try {
      if (!referencia || !nome || !cor || !tamanho) {
        throw new Error("Referência, nome, cor e tamanho são obrigatórios.");
      }
      const quantidade = Number(qtdStr);
      if (!Number.isInteger(quantidade) || quantidade <= 0) {
        throw new Error(`Quantidade "${qtdStr ?? ""}" deve ser inteiro positivo.`);
      }
      const custoCentavos = custoStr ? parseMoedaBR(custoStr) : 0;
      const precoCentavos = precoStr ? parseMoedaBR(precoStr) : 0;

      validas.push({
        linhaNumero: i + 1,
        referencia: referencia.toUpperCase(),
        nome,
        cor,
        tamanho,
        codigoInterno:
          codigoInterno ||
          `${referencia.toUpperCase()}-${normalizarBusca(cor).slice(0, 2).toUpperCase()}-${tamanho.toUpperCase()}`,
        codigoBarras: codigoBarras || null,
        quantidade,
        custoCentavos,
        precoCentavos,
        local: local || "Arara principal",
      });
    } catch (err) {
      erros.push({
        linhaNumero: i + 1,
        erro: err instanceof Error ? err.message : "Linha inválida",
        conteudoBruto: raw,
      });
    }
  }

  return {
    validas,
    erros,
    totalPecas: validas.reduce((acc, l) => acc + l.quantidade, 0),
    totalCustoCentavos: validas.reduce((acc, l) => acc + l.custoCentavos * l.quantidade, 0),
  };
}

export interface ItemXmlNfeExtraido {
  codigoFornecedor: string;
  descricao: string;
  ncm: string | null;
  gtin: string | null;
  quantidade: number;
  valorUnitarioCentavos: number;
}

/**
 * Analisa XML de NF-e com entidades externas desabilitadas (proteção XXE) e limite de tamanho.
 */
export function analisarXmlNfeSeguro(xmlBruto: string): {
  chaveNfe: string;
  numeroNota: string;
  fornecedorNome: string;
  fornecedorCnpj: string | null;
  destinatarioCnpj: string | null;
  itens: ItemXmlNfeExtraido[];
} {
  if (Buffer.byteLength(xmlBruto, "utf8") > MAX_XML_BYTES) {
    throw new ErroDominio(
      "XML_MUITO_GRANDE",
      "Arquivo XML excede o limite de segurança de 2 MB.",
      413
    );
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(xmlBruto)) {
    throw new ErroDominio(
      "XML_INSEGURO_XXE",
      "Arquivo XML recusado por conter declaração DOCTYPE ou entidade externa não permitida.",
      400
    );
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    processEntities: false,
    parseTagValue: false, // preserva zeros à esquerda em códigos/GTIN/CNPJ/NCM!
    trimValues: true,
  });

  const doc = parser.parse(xmlBruto) as Record<string, unknown>;
  const nfeProc = (doc.nfeProc ?? doc) as Record<string, unknown>;
  const nfe = (nfeProc.NFe ?? nfeProc) as Record<string, unknown>;
  const infNFe = nfe.infNFe as Record<string, unknown> | undefined;
  if (!infNFe) {
    throw new ErroDominio(
      "XML_NFE_INVALIDO",
      "Estrutura de NF-e (infNFe) não encontrada no arquivo XML.",
      400
    );
  }

  const idAttr = String(infNFe["@_Id"] ?? "");
  const chaveNfe = idAttr.replace(/^NFe/i, "").trim();
  if (!/^\d{44}$/.test(chaveNfe)) {
    throw new ErroDominio(
      "CHAVE_NFE_INVALIDA",
      "Chave de acesso da NF-e inválida ou ausente (esperados 44 dígitos).",
      400
    );
  }

  const ide = (infNFe.ide ?? {}) as Record<string, unknown>;
  const emit = (infNFe.emit ?? {}) as Record<string, unknown>;
  const dest = (infNFe.dest ?? {}) as Record<string, unknown>;
  const detRaw = infNFe.det;
  const dets = Array.isArray(detRaw) ? detRaw : detRaw ? [detRaw] : [];

  const itens: ItemXmlNfeExtraido[] = dets.map((d) => {
    const prod = ((d as Record<string, unknown>).prod ?? {}) as Record<string, unknown>;
    const qtd = Math.round(Number(String(prod.qCom ?? "0").replace(",", ".")));
    const vUnNum = Number(String(prod.vUnCom ?? "0").replace(",", "."));
    const gtinBruto = String(prod.cEAN ?? "").trim();
    return {
      codigoFornecedor: String(prod.cProd ?? ""),
      descricao: String(prod.xProd ?? "Item NF-e"),
      ncm: prod.NCM ? String(prod.NCM) : null,
      gtin: gtinBruto && gtinBruto !== "SEM GTIN" ? gtinBruto : null,
      quantidade: qtd,
      valorUnitarioCentavos: Math.round(vUnNum * 100),
    };
  });

  return {
    chaveNfe,
    numeroNota: String(ide.nNF ?? ""),
    fornecedorNome: String(emit.xNome ?? "Fornecedor NF-e"),
    fornecedorCnpj: emit.CNPJ ? String(emit.CNPJ) : null,
    destinatarioCnpj: dest.CNPJ ? String(dest.CNPJ) : null,
    itens,
  };
}

/**
 * Confirma entrada de mercadoria em lote (manual, CSV ou XML NF-e) de forma 100% atômica e idempotente.
 * - Caso 13: reenviar o mesmo XML (mesma chaveNfe) ou mesma chave de idempotência não gera duplicidade.
 * - Caso 20: se uma falha ocorrer no meio do lote, a transação reverte integralmente; ao reenviar, aplica uma única vez.
 */
export async function confirmarLoteEntrada(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: {
    origem: "manual" | "csv" | "xlsx" | "xml_nfe" | "pedido_compra";
    fornecedorId?: string | null;
    chaveNfe?: string | null;
    numeroDocumento?: string | null;
    freteCentavos?: number;
    outrosCustosCentavos?: number;
    gerarContaPagarVencimento?: string | null;
    itens: LinhaImportacaoEstoque[];
    chaveIdempotencia: string;
    /** Hook de teste para ensaiar interrupção no meio do lote (Caso 20) */
    simularFalhaNaLinha?: number;
  }
) {
  exigirPermissao(sessao.papel, "estoque:receber", sessao.permissoesExtras);
  if (!input.itens || input.itens.length === 0) {
    throw new ErroDominio("LOTE_VAZIO", "O lote não possui peças para dar entrada.", 400);
  }

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    // Verifica duplicidade de chave NF-e antes de qualquer efeito (Caso 13)
    if (input.chaveNfe?.trim()) {
      const nfeDup = await tx.query<{ id: string; total_pecas: number }>(
        `SELECT id, total_pecas FROM lotes_entrada WHERE chave_nfe = $1`,
        [input.chaveNfe.trim()]
      );
      if (nfeDup.rows[0]) {
        return {
          loteId: nfeDup.rows[0].id,
          duplicado: true,
          totalPecas: nfeDup.rows[0].total_pecas,
          mensagem: "Esta NF-e já foi importada anteriormente. Nenhuma peça foi duplicada.",
        };
      }
    }

    const { resultado, repetido } = await executarIdempotente(
      tx,
      sessao.empresaId,
      "receberCompra",
      input.chaveIdempotencia,
      {
        origem: input.origem,
        chaveNfe: input.chaveNfe ?? null,
        totalLinhas: input.itens.length,
        totalPecas: input.itens.reduce((a, b) => a + b.quantidade, 0),
      },
      async () => {
        const loteId = gerarId("lot");
        const frete = input.freteCentavos ?? 0;
        const outros = input.outrosCustosCentavos ?? 0;
        const totalPecas = input.itens.reduce((acc, i) => acc + i.quantidade, 0);
        const totalMercadoria = input.itens.reduce(
          (acc, i) => acc + i.custoCentavos * i.quantidade,
          0
        );
        const custoExtraPorPeca = totalPecas > 0 ? (frete + outros) / totalPecas : 0;

        await tx.query(
          `INSERT INTO lotes_entrada (
             id, empresa_id, loja_id, local_id, fornecedor_id, origem, chave_nfe,
             numero_documento, frete_centavos, outros_custos_centavos,
             total_pecas, total_custo_centavos, status, operador_id, chave_idempotencia
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'confirmado',$13,$14)`,
          [
            loteId,
            sessao.empresaId,
            sessao.lojaId,
            sessao.localPadraoId,
            input.fornecedorId || null,
            input.origem,
            input.chaveNfe?.trim() || null,
            input.numeroDocumento?.trim() || null,
            frete,
            outros,
            totalPecas,
            totalMercadoria + frete + outros,
            sessao.usuarioId,
            input.chaveIdempotencia,
          ]
        );

        for (let idx = 0; idx < input.itens.length; idx++) {
          if (input.simularFalhaNaLinha !== undefined && idx === input.simularFalhaNaLinha) {
            throw new ErroDominio(
              "IMPORTACAO_INTERROMPIDA",
              `Importação interrompida na linha ${idx + 1}. Todo o lote foi revertido com segurança para você reenviar sem duplicações.`,
              500
            );
          }

          const item = input.itens[idx]!;
          // Localiza ou cria modelo pela referência
          const modRes = await tx.query<{ id: string }>(
            `SELECT id FROM modelos WHERE referencia = $1`,
            [item.referencia.toUpperCase()]
          );
          let modeloId = modRes.rows[0]?.id;
          if (!modeloId) {
            modeloId = gerarId("mod");
            await tx.query(
              `INSERT INTO modelos (id, empresa_id, referencia, nome, categoria, preco_base_centavos, custo_medio_centavos, foto_principal, situacao)
               VALUES ($1,$2,$3,$4,'Geral',$5,$6,'/pecas/blusa-trico.svg','ativo')`,
              [
                modeloId,
                sessao.empresaId,
                item.referencia.toUpperCase(),
                item.nome,
                item.precoCentavos,
                item.custoCentavos + custoExtraPorPeca,
              ]
            );
          }

          // Localiza ou cria variante pelo codigo_interno
          const varRes = await tx.query<{ id: string; custo_centavos: string }>(
            `SELECT id, custo_centavos FROM variantes WHERE codigo_interno = $1`,
            [item.codigoInterno]
          );
          let varianteId = varRes.rows[0]?.id;
          const custoUnitFinal = item.custoCentavos + custoExtraPorPeca;

          if (!varianteId) {
            varianteId = gerarId("var");
            const busca = normalizarBusca(
              `${item.referencia} ${item.nome} ${item.cor} ${item.tamanho} ${item.codigoInterno} ${item.codigoBarras ?? ""}`
            );
            await tx.query(
              `INSERT INTO variantes (
                 id, empresa_id, modelo_id, cor_nome, cor_hex, tamanho, ordem_tamanho,
                 codigo_interno, codigo_barras, preco_centavos, custo_centavos,
                 localizacao_padrao, foto_url, busca_normalizada
               ) VALUES ($1,$2,$3,$4,'#1C2024',$5,1,$6,$7,$8,$9,$10,'/pecas/blusa-trico.svg',$11)`,
              [
                varianteId,
                sessao.empresaId,
                modeloId,
                item.cor,
                item.tamanho,
                item.codigoInterno,
                item.codigoBarras || null,
                item.precoCentavos,
                custoUnitFinal,
                item.local || "Arara principal",
                busca,
              ]
            );
          }

          await tx.query(
            `INSERT INTO saldos_estoque (empresa_id, loja_id, local_id, variante_id, fisica_apta)
             VALUES ($1,$2,$3,$4,0)
             ON CONFLICT (empresa_id, loja_id, local_id, variante_id) DO NOTHING`,
            [sessao.empresaId, sessao.lojaId, sessao.localPadraoId, varianteId]
          );

          const sRes = await tx.query<{ fisica_apta: number }>(
            `SELECT fisica_apta FROM saldos_estoque
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3 FOR UPDATE`,
            [sessao.lojaId, sessao.localPadraoId, varianteId]
          );
          const anterior = sRes.rows[0]?.fisica_apta ?? 0;
          const custoAnterior = Number(varRes.rows[0]?.custo_centavos ?? custoUnitFinal);
          const novoFisico = anterior + item.quantidade;

          // Custo médio ponderado com precisão decimal no PostgreSQL
          const novoCustoMedio =
            novoFisico > 0
              ? (anterior * custoAnterior + item.quantidade * custoUnitFinal) / novoFisico
              : custoUnitFinal;

          await tx.query(
            `UPDATE variantes SET custo_centavos = $2, atualizado_em = NOW() WHERE id = $1`,
            [varianteId, novoCustoMedio.toFixed(4)]
          );

          await tx.query(
            `UPDATE saldos_estoque SET fisica_apta = fisica_apta + $4, atualizado_em = NOW()
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
            [sessao.lojaId, sessao.localPadraoId, varianteId, item.quantidade]
          );

          await tx.query(
            `INSERT INTO movimentos_estoque (
               id, empresa_id, loja_id, local_destino_id, variante_id, quantidade, natureza,
               saldo_anterior, saldo_final, custo_unitario_centavos, motivo,
               documento_tipo, documento_id, autor_id, chave_idempotencia
             ) VALUES ($1,$2,$3,$4,$5,$6,'entrada_compra',$7,$8,$9,$10,'lote_entrada',$11,$12,$13)`,
            [
              gerarId("mov"),
              sessao.empresaId,
              sessao.lojaId,
              sessao.localPadraoId,
              varianteId,
              item.quantidade,
              anterior,
              novoFisico,
              custoUnitFinal.toFixed(4),
              `Entrada lote ${input.origem} ${input.numeroDocumento ?? loteId}`,
              loteId,
              sessao.usuarioId,
              `lote_${loteId}_idx_${idx}`,
            ]
          );
        }

        // Grava título a pagar relacionado uma única vez quando informado vencimento
        if (input.gerarContaPagarVencimento && totalMercadoria + frete + outros > 0) {
          await tx.query(
            `INSERT INTO titulos_financeiros (
               id, empresa_id, loja_id, tipo, categoria, descricao, fornecedor_id,
               origem_tipo, origem_id, valor_centavos, vencimento, competencia, status
             ) VALUES ($1,$2,$3,'pagar','Compra de mercadoria',$4,$5,'lote_entrada',$6,$7,$8::date,$9::date,'aberto')`,
            [
              gerarId("tit"),
              sessao.empresaId,
              sessao.lojaId,
              `Compra ${input.numeroDocumento ?? loteId}`,
              input.fornecedorId || null,
              loteId,
              totalMercadoria + frete + outros,
              input.gerarContaPagarVencimento,
              dataLocalHoje(),
            ]
          );
        }

        return {
          loteId,
          duplicado: false,
          totalPecas,
          totalCustoCentavos: totalMercadoria + frete + outros,
          mensagem: `Entrada confirmada: ${totalPecas} peça(s) adicionada(s) ao estoque.`,
        };
      }
    );

    return { ...resultado, duplicado: repetido || resultado.duplicado };
  });
}

/**
 * Inventário cego com fotografia de referência + reconciliação de vendas ocorridas durante a contagem.
 */
export async function iniciarInventarioCego(
  db: VesteDatabase,
  sessao: ContextoSessao,
  escopo = "Salão completo"
) {
  exigirPermissao(sessao.papel, "estoque:inventariar", sessao.permissoesExtras);
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const invId = gerarId("inv");
    await tx.query(
      `INSERT INTO inventarios (id, empresa_id, loja_id, local_id, escopo, status, iniciado_por)
       VALUES ($1,$2,$3,$4,$5,'aberto',$6)`,
      [invId, sessao.empresaId, sessao.lojaId, sessao.localPadraoId, escopo, sessao.usuarioId]
    );

    const saldos = await tx.query<{ variante_id: string; fisica_apta: number }>(
      `SELECT variante_id, fisica_apta FROM saldos_estoque
       WHERE loja_id = $1 AND local_id = $2`,
      [sessao.lojaId, sessao.localPadraoId]
    );

    for (const s of saldos.rows) {
      await tx.query(
        `INSERT INTO inventario_contagens (id, empresa_id, inventario_id, variante_id, saldo_fotografia)
         VALUES ($1,$2,$3,$4,$5)`,
        [gerarId("icn"), sessao.empresaId, invId, s.variante_id, s.fisica_apta]
      );
    }

    return { inventarioId: invId, totalVariantes: saldos.rows.length };
  });
}

export async function registrarContagemEAprovarInventario(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: {
    inventarioId: string;
    contagens: Array<{ varianteId: string; quantidadeContada: number; explicacao?: string }>;
    aprovar?: boolean;
  }
) {
  exigirPermissao(
    sessao.papel,
    input.aprovar ? "estoque:aprovar_inventario" : "estoque:inventariar",
    sessao.permissoesExtras
  );

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const invRes = await tx.query<{ id: string; loja_id: string; local_id: string; criado_em: string; status: string }>(
      `SELECT id, loja_id, local_id, criado_em, status FROM inventarios WHERE id = $1 FOR UPDATE`,
      [input.inventarioId]
    );
    const inv = invRes.rows[0];
    if (!inv || inv.status === "aprovado") {
      throw new ErroDominio("INVENTARIO_INVALIDO", "Inventário não encontrado ou já aprovado.", 409);
    }

    const divergencias: Array<{ varianteId: string; esperado: number; contado: number; diferenca: number }> = [];

    for (const c of input.contagens) {
      // Calcula vendas ocorridas após a fotografia do inventário para reconciliar automaticamente
      const vendasIntervalo = await tx.query<{ total: string }>(
        `SELECT COALESCE(SUM(quantidade), 0)::text AS total
         FROM movimentos_estoque
         WHERE variante_id = $1 AND natureza IN ('venda', 'reserva_convertida') AND criado_em >= $2`,
        [c.varianteId, inv.criado_em]
      );
      const vendidasDurante = Number(vendasIntervalo.rows[0]?.total ?? 0);

      const icRes = await tx.query<{ id: string; saldo_fotografia: number }>(
        `SELECT id, saldo_fotografia FROM inventario_contagens
         WHERE inventario_id = $1 AND variante_id = $2 FOR UPDATE`,
        [inv.id, c.varianteId]
      );
      const ic = icRes.rows[0];
      if (!ic) continue;

      const esperadoAjustado = Math.max(0, ic.saldo_fotografia - vendidasDurante);
      const dif = c.quantidadeContada - esperadoAjustado;

      await tx.query(
        `UPDATE inventario_contagens
         SET vendas_durante_contagem = $2, quantidade_contada = $3, divergencia = $4, explicacao = $5
         WHERE id = $1`,
        [ic.id, vendidasDurante, c.quantidadeContada, dif, c.explicacao?.trim() || null]
      );

      if (dif !== 0) {
        divergencias.push({
          varianteId: c.varianteId,
          esperado: esperadoAjustado,
          contado: c.quantidadeContada,
          diferenca: dif,
        });

        if (input.aprovar) {
          const sRes = await tx.query<{ fisica_apta: number }>(
            `SELECT fisica_apta FROM saldos_estoque
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3 FOR UPDATE`,
            [inv.loja_id, inv.local_id, c.varianteId]
          );
          const atual = sRes.rows[0]?.fisica_apta ?? 0;
          const novo = Math.max(0, atual + dif);
          await tx.query(
            `UPDATE saldos_estoque SET fisica_apta = $4, atualizado_em = NOW()
             WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
            [inv.loja_id, inv.local_id, c.varianteId, novo]
          );
          await tx.query(
            `INSERT INTO movimentos_estoque (
               id, empresa_id, loja_id, local_destino_id, variante_id, quantidade, natureza,
               saldo_anterior, saldo_final, motivo, documento_tipo, documento_id, autor_id
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'inventario',$11,$12)`,
            [
              gerarId("mov"),
              sessao.empresaId,
              inv.loja_id,
              inv.local_id,
              c.varianteId,
              Math.abs(dif),
              dif > 0 ? "ajuste_inventario_entrada" : "ajuste_inventario_saida",
              atual,
              novo,
              c.explicacao?.trim() || `Ajuste aprovado do inventário ${inv.id}`,
              inv.id,
              sessao.usuarioId,
            ]
          );
        }
      }
    }

    if (input.aprovar) {
      await tx.query(
        `UPDATE inventarios SET status = 'aprovado', aprovado_por = $2, aprovado_em = NOW() WHERE id = $1`,
        [inv.id, sessao.usuarioId]
      );
    }

    return { inventarioId: inv.id, aprovado: Boolean(input.aprovar), divergencias };
  });
}

/** Expedição e recebimento de transferência entre unidades mantendo peças `em_transito` indisponíveis. */
export async function expedirTransferencia(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: {
    lojaDestinoId: string;
    localDestinoId: string;
    documentoFiscalRef: string;
    itens: Array<{ varianteId: string; quantidade: number }>;
  }
) {
  exigirPermissao(sessao.papel, "estoque:transferir", sessao.permissoesExtras);
  if (!input.documentoFiscalRef.trim()) {
    throw new ErroDominio(
      "DOC_FISCAL_TRANSFERENCIA",
      "Informe a referência da documentação fiscal antes de expedir a transferência.",
      400
    );
  }

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const trfId = gerarId("trf");
    await tx.query(
      `INSERT INTO transferencias (
         id, empresa_id, loja_origem_id, local_origem_id, loja_destino_id, local_destino_id,
         status, documento_fiscal_ref, solicitado_por
       ) VALUES ($1,$2,$3,$4,$5,$6,'em_transito',$7,$8)`,
      [
        trfId,
        sessao.empresaId,
        sessao.lojaId,
        sessao.localPadraoId,
        input.lojaDestinoId,
        input.localDestinoId,
        input.documentoFiscalRef.trim(),
        sessao.usuarioId,
      ]
    );

    for (const item of input.itens) {
      const sRes = await tx.query<{ fisica_apta: number; reservada: number; bloqueada: number }>(
        `SELECT fisica_apta, reservada, bloqueada FROM saldos_estoque
         WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3 FOR UPDATE`,
        [sessao.lojaId, sessao.localPadraoId, item.varianteId]
      );
      const s = sRes.rows[0];
      const disp = s ? s.fisica_apta - s.reservada - s.bloqueada : 0;
      if (!s || disp < item.quantidade) {
        throw new ErroDominio("ESTOQUE_INSUFICIENTE", "Saldo livre insuficiente para transferência.", 409);
      }

      await tx.query(
        `UPDATE saldos_estoque
         SET fisica_apta = fisica_apta - $4,
             em_transito = em_transito + $4,
             atualizado_em = NOW()
         WHERE loja_id = $1 AND local_id = $2 AND variante_id = $3`,
        [sessao.lojaId, sessao.localPadraoId, item.varianteId, item.quantidade]
      );

      await tx.query(
        `INSERT INTO transferencia_itens (id, empresa_id, transferencia_id, variante_id, quantidade_expedida)
         VALUES ($1,$2,$3,$4,$5)`,
        [gerarId("tfi"), sessao.empresaId, trfId, item.varianteId, item.quantidade]
      );

      await tx.query(
        `INSERT INTO movimentos_estoque (
           id, empresa_id, loja_id, local_origem_id, variante_id, quantidade, natureza,
           saldo_anterior, saldo_final, motivo, documento_tipo, documento_id, autor_id
         ) VALUES ($1,$2,$3,$4,$5,$6,'transferencia_expedicao',$7,$8,$9,'transferencia',$10,$11)`,
        [
          gerarId("mov"),
          sessao.empresaId,
          sessao.lojaId,
          sessao.localPadraoId,
          item.varianteId,
          item.quantidade,
          s.fisica_apta,
          s.fisica_apta - item.quantidade,
          `Expedição transferência (${input.documentoFiscalRef.trim()})`,
          trfId,
          sessao.usuarioId,
        ]
      );
    }

    return { transferenciaId: trfId, status: "em_transito" };
  });
}
