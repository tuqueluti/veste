import type { VesteDatabase, SqlExecutor } from "../db/client";
import type { ContextoSessao } from "../auth/session";
import { exigirPermissao } from "../auth/rbac";
import { ErroDominio } from "../domain/errors";
import { gerarId, normalizarBusca, validarGtin } from "../domain/format";

export interface CelulaGradeEntrada {
  corNome: string;
  corHex?: string;
  tamanho: string;
  ordemTamanho: number;
  caracteristica?: string;
  codigoInterno?: string;
  codigoBarras?: string | null;
  quantidadeInicial: number;
  fabricada?: boolean;
  precoCentavos?: number;
  localizacaoPadrao?: string;
}

export interface CadastrarModeloGradeInput {
  referencia: string;
  nome: string;
  categoria?: string;
  marca?: string;
  colecao?: string;
  temporada?: string;
  fornecedorId?: string | null;
  gradeId?: string | null;
  precoBaseCentavos: number;
  custoCentavos?: number | null;
  composicao?: string;
  ncm?: string;
  fotoPrincipal?: string;
  celulas: CelulaGradeEntrada[];
}

export interface VarianteComSaldo {
  varianteId: string;
  modeloId: string;
  referencia: string;
  modeloNome: string;
  categoria: string;
  marca: string | null;
  colecao: string | null;
  corNome: string;
  corHex: string;
  tamanho: string;
  ordemTamanho: number;
  codigoInterno: string;
  codigoBarras: string | null;
  precoCentavos: number;
  custoCentavos: number;
  ncm: string | null;
  localizacaoPadrao: string;
  fotoUrl: string | null;
  fabricada: boolean;
  fisicaApta: number;
  reservada: number;
  bloqueada: number;
  defeituosa: number;
  comCliente: number;
  emTransito: number;
  disponivel: number;
}

export async function garantirLinhaSaldo(
  tx: SqlExecutor,
  empresaId: string,
  lojaId: string,
  localId: string,
  varianteId: string
): Promise<void> {
  await tx.query(
    `INSERT INTO saldos_estoque (empresa_id, loja_id, local_id, variante_id)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (empresa_id, loja_id, local_id, variante_id) DO NOTHING`,
    [empresaId, lojaId, localId, varianteId]
  );
}

/**
 * Cadastra modelo e toda a sua grade (cor × tamanho) em uma única transação,
 * gravando movimentos de abertura de estoque rastreáveis para cada célula com saldo > 0.
 */
export async function cadastrarModeloComGrade(
  db: VesteDatabase,
  sessao: ContextoSessao,
  input: CadastrarModeloGradeInput
) {
  exigirPermissao(sessao.papel, "estoque:cadastrar", sessao.permissoesExtras);

  const ref = input.referencia.trim().toUpperCase();
  const nome = input.nome.trim();
  if (!ref || !nome) {
    throw new ErroDominio(
      "CAMPOS_OBRIGATORIOS",
      "Informe referência e nome do modelo.",
      400
    );
  }
  if (!Number.isInteger(input.precoBaseCentavos) || input.precoBaseCentavos < 0) {
    throw new ErroDominio("PRECO_INVALIDO", "Informe um preço válido em reais.", 400);
  }
  if (!input.celulas || input.celulas.length === 0) {
    throw new ErroDominio(
      "GRADE_VAZIA",
      "Adicione ao menos uma combinação de cor e tamanho.",
      400
    );
  }

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const modeloId = gerarId("mod");
    const custoInformado =
      input.custoCentavos !== undefined && input.custoCentavos !== null
        ? input.custoCentavos
        : 0;
    const margemPendente = input.custoCentavos === undefined || input.custoCentavos === null;

    await tx.query(
      `INSERT INTO modelos (
         id, empresa_id, referencia, nome, categoria, marca, colecao, temporada,
         fornecedor_id, grade_id, preco_base_centavos, custo_medio_centavos,
         margem_pendente, composicao, ncm, foto_principal, situacao
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'ativo')`,
      [
        modeloId,
        sessao.empresaId,
        ref,
        nome,
        input.categoria?.trim() || "Geral",
        input.marca?.trim() || null,
        input.colecao?.trim() || null,
        input.temporada?.trim() || null,
        input.fornecedorId || null,
        input.gradeId || null,
        input.precoBaseCentavos,
        custoInformado,
        margemPendente,
        input.composicao?.trim() || null,
        input.ncm?.trim() || null,
        input.fotoPrincipal || "/pecas/blusa-trico.svg",
      ]
    );

    const variantesCriadas: Array<{ id: string; codigoInterno: string; cor: string; tamanho: string; quantidade: number }> = [];

    for (const cel of input.celulas) {
      if (!Number.isInteger(cel.quantidadeInicial) || cel.quantidadeInicial < 0) {
        throw new ErroDominio(
          "QUANTIDADE_INVALIDA",
          `Quantidade inválida para ${cel.corNome} ${cel.tamanho}. Use número inteiro >= 0.`,
          400
        );
      }
      const corSigla = normalizarBusca(cel.corNome)
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 2)
        .toUpperCase()
        .padEnd(2, "X");
      const codigoInterno = (
        cel.codigoInterno?.trim() || `${ref}-${corSigla}-${cel.tamanho.trim().toUpperCase()}`
      );
      const codigoBarras = cel.codigoBarras?.trim() || null;

      // Valida GTIN se o usuário informou um código exclusivamente numérico de 8, 12, 13 ou 14 dígitos
      if (codigoBarras && /^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(codigoBarras)) {
        // Permite códigos internos iniciados por 00 (como 0078912345601) sem rejeitar se for código de loja,
        // mas alerta se for GTIN-13 padrão de fabricante (789...) com dígito inválido.
        if (codigoBarras.startsWith("789") && !validarGtin(codigoBarras)) {
          throw new ErroDominio(
            "GTIN_INVALIDO",
            `O código de barras ${codigoBarras} tem dígito verificador GTIN inválido.`,
            400,
            "Confira a etiqueta do fabricante ou deixe em branco para usar o código interno."
          );
        }
      }

      const varianteId = gerarId("var");
      const precoVar = cel.precoCentavos ?? input.precoBaseCentavos;
      const busca = normalizarBusca(
        `${ref} ${nome} ${input.categoria ?? ""} ${input.marca ?? ""} ${cel.corNome} ${cel.tamanho} ${codigoInterno} ${codigoBarras ?? ""}`
      );

      await tx.query(
        `INSERT INTO variantes (
           id, empresa_id, modelo_id, cor_nome, cor_hex, tamanho, ordem_tamanho,
           caracteristica, codigo_interno, codigo_barras, preco_centavos, custo_centavos,
           localizacao_padrao, foto_url, fabricada, busca_normalizada
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          varianteId,
          sessao.empresaId,
          modeloId,
          cel.corNome.trim(),
          cel.corHex || "#1C2024",
          cel.tamanho.trim(),
          cel.ordemTamanho,
          cel.caracteristica?.trim() || "",
          codigoInterno,
          codigoBarras,
          precoVar,
          custoInformado,
          cel.localizacaoPadrao?.trim() || "Arara principal",
          input.fotoPrincipal || "/pecas/blusa-trico.svg",
          cel.fabricada ?? true,
          busca,
        ]
      );

      await tx.query(
        `INSERT INTO saldos_estoque (empresa_id, loja_id, local_id, variante_id, fisica_apta)
         VALUES ($1, $2, $3, $4, $5)`,
        [sessao.empresaId, sessao.lojaId, sessao.localPadraoId, varianteId, cel.quantidadeInicial]
      );

      if (cel.quantidadeInicial > 0) {
        await tx.query(
          `INSERT INTO movimentos_estoque (
             id, empresa_id, loja_id, local_destino_id, variante_id, quantidade, natureza,
             saldo_anterior, saldo_final, custo_unitario_centavos, motivo, documento_tipo, documento_id, autor_id
           ) VALUES ($1,$2,$3,$4,$5,$6,'saldo_inicial',0,$6,$7,'Abertura de estoque no cadastro da grade','modelo',$8,$9)`,
          [
            gerarId("mov"),
            sessao.empresaId,
            sessao.lojaId,
            sessao.localPadraoId,
            varianteId,
            cel.quantidadeInicial,
            custoInformado,
            modeloId,
            sessao.usuarioId,
          ]
        );
      }

      variantesCriadas.push({
        id: varianteId,
        codigoInterno,
        cor: cel.corNome.trim(),
        tamanho: cel.tamanho.trim(),
        quantidade: cel.quantidadeInicial,
      });
    }

    const totalPecas = variantesCriadas.reduce((acc, v) => acc + v.quantidade, 0);
    return {
      modeloId,
      referencia: ref,
      nome,
      totalPecas,
      variantes: variantesCriadas,
    };
  });
}

/**
 * Busca rápida acento-insensível por nome, referência, cor, tamanho, categoria ou código exato.
 * Prioriza correspondência exata de código interno ou barras (preservando zeros à esquerda).
 */
export async function buscarCatalogo(
  db: VesteDatabase,
  sessao: ContextoSessao,
  filtros: {
    termo?: string;
    categoria?: string;
    tamanho?: string;
    somenteDisponiveis?: boolean;
    limite?: number;
  } = {}
): Promise<{
  matchExato: VarianteComSaldo | null;
  variantes: VarianteComSaldo[];
}> {
  exigirPermissao(sessao.papel, "estoque:ver", sessao.permissoesExtras);

  const termoBruto = filtros.termo?.trim() ?? "";
  const termoNorm = normalizarBusca(termoBruto);
  const limite = Math.min(Math.max(filtros.limite ?? 120, 1), 500);
  const podeVerCusto =
    sessao.papel === "gerente" || sessao.papel === "proprietario";

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const baseSelect = `
      SELECT
        v.id AS variante_id,
        m.id AS modelo_id,
        m.referencia,
        m.nome AS modelo_nome,
        m.categoria,
        m.marca,
        m.colecao,
        v.cor_nome,
        v.cor_hex,
        v.tamanho,
        v.ordem_tamanho,
        v.codigo_interno,
        v.codigo_barras,
        v.preco_centavos,
        v.custo_centavos,
        m.ncm,
        v.localizacao_padrao,
        COALESCE(v.foto_url, m.foto_principal) AS foto_url,
        v.fabricada,
        COALESCE(s.fisica_apta, 0) AS fisica_apta,
        COALESCE(s.reservada, 0) AS reservada,
        COALESCE(s.bloqueada, 0) AS bloqueada,
        COALESCE(s.defeituosa, 0) AS defeituosa,
        COALESCE(s.com_cliente, 0) AS com_cliente,
        COALESCE(s.em_transito, 0) AS em_transito
      FROM variantes v
      JOIN modelos m ON m.empresa_id = v.empresa_id AND m.id = v.modelo_id
      LEFT JOIN saldos_estoque s
        ON s.empresa_id = v.empresa_id
       AND s.variante_id = v.id
       AND s.loja_id = $1
       AND s.local_id = $2
    `;

    const mapRow = (r: Record<string, unknown>): VarianteComSaldo => {
      const fisicaApta = Number(r.fisica_apta ?? 0);
      const reservada = Number(r.reservada ?? 0);
      const bloqueada = Number(r.bloqueada ?? 0);
      return {
        varianteId: String(r.variante_id),
        modeloId: String(r.modelo_id),
        referencia: String(r.referencia),
        modeloNome: String(r.modelo_nome),
        categoria: String(r.categoria),
        marca: r.marca ? String(r.marca) : null,
        colecao: r.colecao ? String(r.colecao) : null,
        corNome: String(r.cor_nome),
        corHex: String(r.cor_hex),
        tamanho: String(r.tamanho),
        ordemTamanho: Number(r.ordem_tamanho),
        codigoInterno: String(r.codigo_interno),
        codigoBarras: r.codigo_barras ? String(r.codigo_barras) : null,
        precoCentavos: Number(r.preco_centavos),
        custoCentavos: podeVerCusto ? Math.round(Number(r.custo_centavos ?? 0)) : 0,
        ncm: r.ncm ? String(r.ncm) : null,
        localizacaoPadrao: String(r.localizacao_padrao),
        fotoUrl: r.foto_url ? String(r.foto_url) : null,
        fabricada: Boolean(r.fabricada),
        fisicaApta,
        reservada,
        bloqueada,
        defeituosa: Number(r.defeituosa ?? 0),
        comCliente: Number(r.com_cliente ?? 0),
        emTransito: Number(r.em_transito ?? 0),
        disponivel: fisicaApta - reservada - bloqueada,
      };
    };

    let matchExato: VarianteComSaldo | null = null;
    if (termoBruto) {
      const exatoRes = await tx.query(
        `${baseSelect}
         WHERE v.ativa = TRUE AND m.situacao = 'ativo'
           AND (UPPER(v.codigo_interno) = UPPER($3) OR v.codigo_barras = $3)
         LIMIT 2`,
        [sessao.lojaId, sessao.localPadraoId, termoBruto]
      );
      if (exatoRes.rows.length === 1 && exatoRes.rows[0]) {
        matchExato = mapRow(exatoRes.rows[0]);
      }
    }

    const condicoes: string[] = ["v.ativa = TRUE", "m.situacao = 'ativo'"];
    const params: unknown[] = [sessao.lojaId, sessao.localPadraoId];

    if (termoNorm) {
      const tokens = termoNorm.split(" ").filter(Boolean).slice(0, 5);
      for (const tok of tokens) {
        params.push(`%${tok}%`);
        condicoes.push(`v.busca_normalizada LIKE $${params.length}`);
      }
    }
    if (filtros.categoria && filtros.categoria !== "Todas") {
      params.push(filtros.categoria);
      condicoes.push(`m.categoria = $${params.length}`);
    }
    if (filtros.tamanho) {
      params.push(filtros.tamanho);
      condicoes.push(`UPPER(v.tamanho) = UPPER($${params.length})`);
    }
    if (filtros.somenteDisponiveis) {
      condicoes.push(`(COALESCE(s.fisica_apta, 0) - COALESCE(s.reservada, 0) - COALESCE(s.bloqueada, 0)) > 0`);
    }

    params.push(limite);
    const listRes = await tx.query(
      `${baseSelect}
       WHERE ${condicoes.join(" AND ")}
       ORDER BY m.referencia ASC, v.cor_nome ASC, v.ordem_tamanho ASC
       LIMIT $${params.length}`,
      params
    );

    return {
      matchExato,
      variantes: listRes.rows.map(mapRow),
    };
  });
}

/** Altera o preço vigente da variante respeitando permissão e preservando vendas históricas. */
export async function alterarPrecoVariante(
  db: VesteDatabase,
  sessao: ContextoSessao,
  params: { varianteId: string; novoPrecoCentavos: number; motivo: string }
) {
  exigirPermissao(
    sessao.papel,
    "estoque:alterar_preco",
    sessao.permissoesExtras,
    "Apenas gerente ou proprietário pode alterar o preço cadastrado."
  );
  if (!Number.isInteger(params.novoPrecoCentavos) || params.novoPrecoCentavos < 0) {
    throw new ErroDominio("PRECO_INVALIDO", "Informe um novo preço válido em centavos.", 400);
  }

  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const atual = await tx.query<{ id: string; preco_centavos: string }>(
      `SELECT id, preco_centavos FROM variantes WHERE id = $1 FOR UPDATE`,
      [params.varianteId]
    );
    const row = atual.rows[0];
    if (!row) {
      throw new ErroDominio("VARIANTE_NAO_ENCONTRADA", "Peça não encontrada nesta loja.", 404);
    }

    const precoAnterior = Number(row.preco_centavos);
    await tx.query(
      `UPDATE variantes SET preco_centavos = $2, atualizado_em = NOW() WHERE id = $1`,
      [params.varianteId, params.novoPrecoCentavos]
    );

    await tx.query(
      `INSERT INTO historico_precos
         (id, empresa_id, variante_id, preco_anterior_centavos, preco_novo_centavos, motivo, alterado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        gerarId("hpr"),
        sessao.empresaId,
        params.varianteId,
        precoAnterior,
        params.novoPrecoCentavos,
        params.motivo.trim() || "Reajuste de tabela",
        sessao.usuarioId,
      ]
    );

    return {
      varianteId: params.varianteId,
      precoAnteriorCentavos: precoAnterior,
      precoNovoCentavos: params.novoPrecoCentavos,
    };
  });
}

/** Linha do tempo completa de movimentações da variação com saldo anterior e final. */
export async function listarMovimentosVariante(
  db: VesteDatabase,
  sessao: ContextoSessao,
  varianteId: string
) {
  exigirPermissao(sessao.papel, "estoque:ver", sessao.permissoesExtras);
  return db.withTenantTx(sessao.empresaId, async (tx) => {
    const res = await tx.query(
      `SELECT m.id, m.natureza, m.quantidade, m.saldo_anterior, m.saldo_final,
              m.motivo, m.documento_tipo, m.documento_id, m.criado_em,
              u.nome AS autor_nome
       FROM movimentos_estoque m
       JOIN usuarios u ON u.id = m.autor_id
       WHERE m.variante_id = $1
       ORDER BY m.criado_em DESC
       LIMIT 100`,
      [varianteId]
    );
    return res.rows;
  });
}
