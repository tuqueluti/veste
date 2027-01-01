import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { exigirSessaoAtual } from "@/lib/auth/session";
import { exigirPermissao } from "@/lib/auth/rbac";
import { cifrarSegredo } from "@/lib/auth/crypto";
import {
  abrirChamadoSuporte,
  autorizarAcessoSuporteTemporario,
  criarUsuarioOuConvite,
  listarEquipeEConvites,
  obterPainelSuportePlataforma,
  revogarAcessoSuporte,
} from "@/lib/services/gestao-operacao";
import { semearTreinamento } from "@/lib/db/seed";
import { ErroDominio } from "@/lib/domain/errors";
import { gerarId } from "@/lib/domain/format";
import { responderErro, responderJson } from "@/lib/http/api";

export async function GET(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const { searchParams } = new URL(req.url);
    const area = searchParams.get("area") ?? "configuracoes";
    const db = await getDb();

    if (area === "suporte_plataforma") {
      return responderJson(await obterPainelSuportePlataforma(db, sessao));
    }

    if (area === "equipe") {
      return responderJson(await listarEquipeEConvites(db, sessao));
    }

    if (area === "fiscal") {
      exigirPermissao(sessao.papel, "fiscal:ver", sessao.permissoesExtras);
      const dados = await db.withTenantTx(sessao.empresaId, async (tx) => {
        const cfg = await tx.query(
          `SELECT uf, regime_tributario, inscricao_estadual, serie_nfce, proximo_numero_nfce,
                  serie_nfe, proximo_numero_nfe, ambiente_fiscal, csc_id,
                  (csc_cifrado IS NOT NULL) AS csc_configurado,
                  certificado_titular, to_char(certificado_expira_em, 'YYYY-MM-DD') AS certificado_expira_em,
                  paf_credenciamento_status, laudo_lcl_referencia, contingencia_habilitada,
                  validado_por_contador, validado_em
           FROM config_fiscal WHERE empresa_id = $1`,
          [sessao.empresaId]
        );
        const docs = await tx.query(
          `SELECT d.id, d.venda_id, v.numero_sequencial, d.modelo_doc, d.ambiente, d.serie, d.numero,
                  d.chave_acesso, d.status, d.codigo_retorno, d.mensagem_retorno, d.variante_erro_id, d.criado_em
           FROM documentos_fiscais d
           LEFT JOIN vendas v ON v.empresa_id = d.empresa_id AND v.id = d.venda_id
           ORDER BY d.criado_em DESC LIMIT 50`
        );
        return { configuracao: cfg.rows[0] ?? null, documentos: docs.rows };
      });
      return responderJson(dados);
    }

    if (area === "ajuda") {
      const dados = await db.withTenantTx(sessao.empresaId, async (tx) => {
        const chamados = await tx.query(
          `SELECT id, protocolo, categoria, prioridade, titulo, descricao, status, sla_primeira_resposta_min, criado_em
           FROM chamados_suporte ORDER BY criado_em DESC LIMIT 30`
        );
        const acessos = await tx.query(
          `SELECT id, motivo, escopo, expira_em, revogado_em, criado_em
           FROM acessos_suporte_temporario ORDER BY criado_em DESC LIMIT 10`
        );
        return { chamados: chamados.rows, acessosSuporte: acessos.rows };
      });
      return responderJson(dados);
    }

    // Configurações gerais + requisitos de produção
    const dados = await db.withTenantTx(sessao.empresaId, async (tx) => {
      const emp = await tx.query(
        `SELECT id, nome, nome_fantasia, cnpj, cidade, uf, moeda, fuso_horario, ambiente,
                plano, status_assinatura, to_char(assinatura_vence_em, 'YYYY-MM-DD') AS assinatura_vence_em,
                limite_desconto_vendedor_bps, limite_desconto_caixa_bps, limite_diferenca_caixa_centavos,
                prazo_troca_dias, politica_troca_mesmo_preco, politica_acumular_promocoes,
                crediario_habilitado, onboarding_passo, onboarding_concluido, atalhos_json
         FROM empresas WHERE id = $1`,
        [sessao.empresaId]
      );
      const lojas = await tx.query(
        `SELECT id, nome, codigo, endereco, cidade, uf, telefone, ativa FROM lojas ORDER BY criado_em ASC`
      );
      const terminais = await tx.query(
        `SELECT id, loja_id, nome, codigo, impressora_largura_mm, ativo FROM terminais ORDER BY codigo ASC`
      );
      const rascunhos = await tx.query(
        `SELECT id, nome_atendimento, cliente_id, itens_json, desconto_json, atualizado_em
         FROM sacolas_rascunho WHERE usuario_id = $1 ORDER BY atualizado_em DESC LIMIT 15`,
        [sessao.usuarioId]
      );
      return {
        empresa: emp.rows[0] ?? null,
        lojas: lojas.rows,
        terminais: terminais.rows,
        rascunhos: rascunhos.rows,
      };
    });
    return responderJson(dados);
  } catch (err) {
    return responderErro(err);
  }
}

const postSchema = z.discriminatedUnion("acao", [
  z.object({
    acao: z.literal("atualizar_empresa"),
    nomeFantasia: z.string().min(2).optional(),
    cidade: z.string().min(2).optional(),
    limiteDescontoVendedorBps: z.number().int().min(0).max(5000).optional(),
    limiteDescontoCaixaBps: z.number().int().min(0).max(5000).optional(),
    limiteDiferencaCaixaCentavos: z.number().int().nonnegative().optional(),
    prazoTrocaDias: z.number().int().min(0).max(180).optional(),
    onboardingPasso: z.number().int().min(1).max(6).optional(),
    onboardingConcluido: z.boolean().optional(),
  }),
  z.object({
    acao: z.literal("atualizar_fiscal"),
    regimeTributario: z.enum(["nao_validado", "simples_nacional", "lucro_presumido", "lucro_real"]).optional(),
    inscricaoEstadual: z.string().optional(),
    serieNfce: z.number().int().positive().optional(),
    cscId: z.string().optional(),
    cscSegredo: z.string().optional(),
    certificadoTitular: z.string().optional(),
    certificadoExpiraEm: z.string().nullable().optional(),
    validadoPorContador: z.string().optional(),
    ambienteFiscal: z.enum(["treinamento", "homologacao", "producao"]).optional(),
  }),
  z.object({
    acao: z.literal("criar_filial"),
    nome: z.string().min(2),
    codigo: z.string().min(2),
    cidade: z.string().min(2),
    uf: z.string().length(2),
    endereco: z.string().optional(),
  }),
  z.object({
    acao: z.literal("convidar_equipe"),
    nome: z.string().min(2),
    email: z.string().email(),
    papel: z.enum(["vendedor", "caixa", "estoquista", "gerente", "proprietario", "contabilidade"]),
    senhaTemporaria: z.string().optional(),
  }),
  z.object({
    acao: z.literal("abrir_chamado"),
    categoria: z.enum(["caixa_parado", "pagamento_duplicado", "falha_fiscal", "estoque", "duvida", "outro"]),
    titulo: z.string().min(3),
    descricao: z.string().min(5),
  }),
  z.object({
    acao: z.literal("autorizar_suporte"),
    motivo: z.string().min(3),
    duracaoMinutos: z.number().int().min(15).max(240).optional(),
  }),
  z.object({
    acao: z.literal("revogar_suporte"),
    acessoId: z.string().min(1),
  }),
  z.object({
    acao: z.literal("salvar_rascunho"),
    nomeAtendimento: z.string().min(1),
    clienteId: z.string().nullable().optional(),
    itens: z.array(z.unknown()),
    desconto: z.unknown().optional(),
  }),
  z.object({
    acao: z.literal("excluir_rascunho"),
    rascunhoId: z.string().min(1),
  }),
  z.object({
    acao: z.literal("reset_treinamento"),
    confirmacao: z.literal("LIMPAR TREINAMENTO"),
  }),
]);

export async function POST(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const body = postSchema.parse(await req.json());
    const db = await getDb();

    switch (body.acao) {
      case "atualizar_empresa": {
        exigirPermissao(sessao.papel, "configuracoes:editar", sessao.permissoesExtras);
        await db.withTenantTx(sessao.empresaId, async (tx) => {
          await tx.query(
            `UPDATE empresas
             SET nome_fantasia = COALESCE($2, nome_fantasia),
                 cidade = COALESCE($3, cidade),
                 limite_desconto_vendedor_bps = COALESCE($4, limite_desconto_vendedor_bps),
                 limite_desconto_caixa_bps = COALESCE($5, limite_desconto_caixa_bps),
                 limite_diferenca_caixa_centavos = COALESCE($6, limite_diferenca_caixa_centavos),
                 prazo_troca_dias = COALESCE($7, prazo_troca_dias),
                 onboarding_passo = COALESCE($8, onboarding_passo),
                 onboarding_concluido = COALESCE($9, onboarding_concluido),
                 atualizado_em = NOW()
             WHERE id = $1`,
            [
              sessao.empresaId,
              body.nomeFantasia ?? null,
              body.cidade ?? null,
              body.limiteDescontoVendedorBps ?? null,
              body.limiteDescontoCaixaBps ?? null,
              body.limiteDiferencaCaixaCentavos ?? null,
              body.prazoTrocaDias ?? null,
              body.onboardingPasso ?? null,
              body.onboardingConcluido ?? null,
            ]
          );
        });
        return responderJson({ ok: true });
      }
      case "atualizar_fiscal": {
        exigirPermissao(sessao.papel, "fiscal:configurar", sessao.permissoesExtras);
        if (body.ambienteFiscal === "producao") {
          throw new ErroDominio(
            "PRODUCAO_FISCAL_BLOQUEADA",
            "Não é permitido ativar produção fiscal sem homologação PAF-NFC-e (Ato DIAT 54/2026) e validação formal.",
            403,
            "Consulte docs/fiscal-sc.md para a lista de bloqueadores obrigatórios."
          );
        }
        await db.withTenantTx(sessao.empresaId, async (tx) => {
          await tx.query(
            `UPDATE config_fiscal
             SET regime_tributario = COALESCE($2, regime_tributario),
                 inscricao_estadual = COALESCE($3, inscricao_estadual),
                 serie_nfce = COALESCE($4, serie_nfce),
                 csc_id = COALESCE($5, csc_id),
                 csc_cifrado = COALESCE($6, csc_cifrado),
                 certificado_titular = COALESCE($7, certificado_titular),
                 certificado_expira_em = COALESCE($8::date, certificado_expira_em),
                 validado_por_contador = COALESCE($9, validado_por_contador),
                 ambiente_fiscal = COALESCE($10, ambiente_fiscal),
                 atualizado_em = NOW()
             WHERE empresa_id = $1`,
            [
              sessao.empresaId,
              body.regimeTributario ?? null,
              body.inscricaoEstadual ?? null,
              body.serieNfce ?? null,
              body.cscId ?? null,
              body.cscSegredo ? cifrarSegredo(body.cscSegredo) : null,
              body.certificadoTitular ?? null,
              body.certificadoExpiraEm ?? null,
              body.validadoPorContador ?? null,
              body.ambienteFiscal ?? null,
            ]
          );
        });
        return responderJson({ ok: true });
      }
      case "criar_filial": {
        exigirPermissao(sessao.papel, "filiais:gerenciar", sessao.permissoesExtras);
        const lojaId = gerarId("loj");
        const localId = gerarId("loc");
        const termId = gerarId("ter");
        await db.withTenantTx(sessao.empresaId, async (tx) => {
          await tx.query(
            `INSERT INTO lojas (id, empresa_id, nome, codigo, endereco, cidade, uf)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [lojaId, sessao.empresaId, body.nome.trim(), body.codigo.trim().toUpperCase(), body.endereco ?? null, body.cidade.trim(), body.uf.toUpperCase()]
          );
          await tx.query(
            `INSERT INTO locais_estoque (id, empresa_id, loja_id, nome, tipo) VALUES ($1,$2,$3,'Salão Principal','loja')`,
            [localId, sessao.empresaId, lojaId]
          );
          await tx.query(
            `INSERT INTO terminais (id, empresa_id, loja_id, nome, codigo) VALUES ($1,$2,$3,'Caixa 01','CX-01')`,
            [termId, sessao.empresaId, lojaId]
          );
        });
        return responderJson({ lojaId, localId, termId }, 201);
      }
      case "convidar_equipe":
        return responderJson(await criarUsuarioOuConvite(db, sessao, body), 201);
      case "abrir_chamado":
        return responderJson(await abrirChamadoSuporte(db, sessao, body), 201);
      case "autorizar_suporte":
        return responderJson(await autorizarAcessoSuporteTemporario(db, sessao, body), 201);
      case "revogar_suporte":
        return responderJson(await revogarAcessoSuporte(db, sessao, body.acessoId));
      case "salvar_rascunho": {
        const id = gerarId("rsc");
        await db.withTenantTx(sessao.empresaId, async (tx) => {
          await tx.query(
            `INSERT INTO sacolas_rascunho (id, empresa_id, loja_id, usuario_id, nome_atendimento, cliente_id, itens_json, desconto_json)
             VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb)`,
            [
              id,
              sessao.empresaId,
              sessao.lojaId,
              sessao.usuarioId,
              body.nomeAtendimento.trim(),
              body.clienteId || null,
              JSON.stringify(body.itens),
              body.desconto ? JSON.stringify(body.desconto) : null,
            ]
          );
        });
        return responderJson({ id }, 201);
      }
      case "excluir_rascunho": {
        await db.withTenantTx(sessao.empresaId, async (tx) => {
          await tx.query(
            `DELETE FROM sacolas_rascunho WHERE id = $1 AND usuario_id = $2`,
            [body.rascunhoId, sessao.usuarioId]
          );
        });
        return responderJson({ ok: true });
      }
      case "reset_treinamento": {
        exigirPermissao(sessao.papel, "configuracoes:editar", sessao.permissoesExtras);
        if (sessao.empresaAmbiente !== "treinamento") {
          throw new ErroDominio(
            "RESET_APENAS_TREINAMENTO",
            "Limpar dados de exemplo só é permitido no ambiente de treinamento.",
            403
          );
        }
        await semearTreinamento(db, { resetTreinamento: true });
        return responderJson({ ok: true, mensagem: "Ambiente de treinamento restaurado com dados limpos." });
      }
    }
  } catch (err) {
    return responderErro(err);
  }
}
