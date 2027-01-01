import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { VesteDatabase, SqlExecutor } from "../db/client";
import { getDb } from "../db/client";
import { ErroDominio } from "../domain/errors";
import { gerarId } from "../domain/format";
import { gerarTokenSessao, verificarSenha } from "./crypto";
import type { Papel } from "./rbac";

export const COOKIE_SESSAO = "veste_sessao";

export interface ContextoSessao {
  sessaoId: string;
  usuarioId: string;
  usuarioNome: string;
  usuarioEmail: string;
  empresaId: string;
  empresaNome: string;
  empresaAmbiente: "treinamento" | "homologacao" | "producao";
  lojaId: string;
  lojaNome: string;
  localPadraoId: string;
  terminalId: string;
  terminalNome: string;
  papel: Papel;
  permissoesExtras: string[];
  multiFilial: boolean;
  suportePlataforma: boolean;
  modoSuporte: boolean;
}

export async function autenticarUsuario(
  db: VesteDatabase,
  params: { email: string; senha: string; terminalId?: string }
): Promise<{ tokenClaro: string; sessao: ContextoSessao }> {
  const email = params.email.trim().toLowerCase();
  if (!email || !params.senha) {
    throw new ErroDominio(
      "CREDENCIAIS_OBRIGATORIAS",
      "Informe e-mail e senha para entrar.",
      400
    );
  }

  return db.withSystemTx(async (tx) => {
    const uRes = await tx.query<{
      id: string;
      nome: string;
      email: string;
      senha_hash: string;
      suporte_plataforma: boolean;
      ativo: boolean;
      tentativas_login: number;
      bloqueado_ate: string | null;
    }>(
      `SELECT id, nome, email, senha_hash, suporte_plataforma, ativo, tentativas_login, bloqueado_ate
       FROM usuarios WHERE LOWER(email) = $1`,
      [email]
    );

    const usuario = uRes.rows[0];
    if (!usuario || !usuario.ativo) {
      throw new ErroDominio(
        "CREDENCIAIS_INVALIDAS",
        "E-mail ou senha incorretos.",
        401,
        "Confira os dados digitados ou solicite a redefinição ao gerente."
      );
    }

    if (usuario.bloqueado_ate && new Date(usuario.bloqueado_ate) > new Date()) {
      throw new ErroDominio(
        "CONTA_TEMPORARIAMENTE_BLOQUEADA",
        "Muitas tentativas incorretas seguidas. Aguarde alguns minutos antes de tentar novamente.",
        429,
        "Se precisar de acesso imediato, peça desbloqueio ao gerente."
      );
    }

    const senhaOk = verificarSenha(params.senha, usuario.senha_hash);
    if (!senhaOk) {
      const novasTentativas = Number(usuario.tentativas_login) + 1;
      const bloquear = novasTentativas >= 5;
      await tx.query(
        `UPDATE usuarios
         SET tentativas_login = $2,
             bloqueado_ate = CASE WHEN $3 THEN NOW() + INTERVAL '5 minutes' ELSE NULL END
         WHERE id = $1`,
        [usuario.id, novasTentativas, bloquear]
      );
      throw new ErroDominio(
        "CREDENCIAIS_INVALIDAS",
        "E-mail ou senha incorretos.",
        401,
        bloquear
          ? "Por segurança, o acesso foi pausado por 5 minutos."
          : "Verifique se a tecla Caps Lock está ligada."
      );
    }

    await tx.query(
      `UPDATE usuarios SET tentativas_login = 0, bloqueado_ate = NULL WHERE id = $1`,
      [usuario.id]
    );

    // Localiza vínculo do usuário (1ª empresa ativa; se for suporte puro, entra no painel de suporte)
    const vRes = await tx.query<{
      empresa_id: string;
      loja_id: string | null;
      papel: Papel;
      permissoes_extras: string[];
      empresa_nome: string;
      ambiente: "treinamento" | "homologacao" | "producao";
    }>(
      `SELECT v.empresa_id, v.loja_id, v.papel, v.permissoes_extras,
              e.nome_fantasia AS empresa_nome, e.ambiente
       FROM vinculos_usuario v
       JOIN empresas e ON e.id = v.empresa_id
       WHERE v.usuario_id = $1 AND v.ativo = TRUE
       ORDER BY v.criado_em ASC
       LIMIT 1`,
      [usuario.id]
    );

    const vinculo = vRes.rows[0];
    if (!vinculo) {
      throw new ErroDominio(
        "SEM_VINCULO_LOJA",
        "Este usuário ainda não está vinculado a nenhuma loja ativa.",
        403,
        "Peça ao proprietário da loja para enviar um convite."
      );
    }

    const lojasRes = await tx.query<{ id: string; nome: string }>(
      `SELECT id, nome FROM lojas WHERE empresa_id = $1 AND ativa = TRUE ORDER BY criado_em ASC`,
      [vinculo.empresa_id]
    );
    const lojaEscolhida =
      lojasRes.rows.find((l) => l.id === vinculo.loja_id) ?? lojasRes.rows[0];
    if (!lojaEscolhida) {
      throw new ErroDominio(
        "SEM_UNIDADE_ATIVA",
        "Nenhuma unidade ativa encontrada para esta empresa.",
        400
      );
    }

    const localRes = await tx.query<{ id: string }>(
      `SELECT id FROM locais_estoque
       WHERE empresa_id = $1 AND loja_id = $2 AND tipo = 'loja' AND ativo = TRUE
       ORDER BY id ASC LIMIT 1`,
      [vinculo.empresa_id, lojaEscolhida.id]
    );
    const localPadraoId = localRes.rows[0]?.id ?? "";

    const termRes = await tx.query<{ id: string; nome: string }>(
      `SELECT id, nome FROM terminais
       WHERE empresa_id = $1 AND loja_id = $2 AND ativo = TRUE
       ORDER BY codigo ASC`,
      [vinculo.empresa_id, lojaEscolhida.id]
    );
    const terminalEscolhido =
      termRes.rows.find((t) => t.id === params.terminalId) ?? termRes.rows[0];
    if (!terminalEscolhido) {
      throw new ErroDominio(
        "SEM_TERMINAL_ATIVO",
        "Nenhum caixa/terminal ativo cadastrado nesta unidade.",
        400
      );
    }

    const { tokenClaro, tokenHash } = gerarTokenSessao();
    const sessaoId = gerarId("ses");
    await tx.query(
      `INSERT INTO sessoes (id, usuario_id, empresa_id, loja_id, terminal_id, token_hash, modo_suporte, expira_em)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW() + INTERVAL '14 hours')`,
      [
        sessaoId,
        usuario.id,
        vinculo.empresa_id,
        lojaEscolhida.id,
        terminalEscolhido.id,
        tokenHash,
        vinculo.papel === "suporte",
      ]
    );

    await tx.query(
      `INSERT INTO auditoria (id, empresa_id, usuario_id, acao, entidade, entidade_id, detalhes_json)
       VALUES ($1, $2, $3, 'login', 'sessao', $4, $5::jsonb)`,
      [
        gerarId("aud"),
        vinculo.empresa_id,
        usuario.id,
        sessaoId,
        JSON.stringify({ papel: vinculo.papel, terminal: terminalEscolhido.nome }),
      ]
    );

    return {
      tokenClaro,
      sessao: {
        sessaoId,
        usuarioId: usuario.id,
        usuarioNome: usuario.nome,
        usuarioEmail: usuario.email,
        empresaId: vinculo.empresa_id,
        empresaNome: vinculo.empresa_nome,
        empresaAmbiente: vinculo.ambiente,
        lojaId: lojaEscolhida.id,
        lojaNome: lojaEscolhida.nome,
        localPadraoId,
        terminalId: terminalEscolhido.id,
        terminalNome: terminalEscolhido.nome,
        papel: vinculo.papel,
        permissoesExtras: Array.isArray(vinculo.permissoes_extras)
          ? vinculo.permissoes_extras
          : [],
        multiFilial: lojasRes.rows.length > 1,
        suportePlataforma: Boolean(usuario.suporte_plataforma),
        modoSuporte: vinculo.papel === "suporte",
      },
    };
  });
}

export async function resolverSessaoPorToken(
  db: VesteDatabase,
  tokenClaro: string | undefined | null
): Promise<ContextoSessao | null> {
  if (!tokenClaro) return null;
  const tokenHash = crypto.createHash("sha256").update(tokenClaro).digest("hex");

  return db.withSystemTx(async (tx) => {
    const res = await tx.query<{
      sessao_id: string;
      usuario_id: string;
      usuario_nome: string;
      usuario_email: string;
      suporte_plataforma: boolean;
      empresa_id: string;
      empresa_nome: string;
      ambiente: "treinamento" | "homologacao" | "producao";
      loja_id: string;
      loja_nome: string;
      terminal_id: string;
      terminal_nome: string;
      papel: Papel;
      permissoes_extras: string[];
      modo_suporte: boolean;
    }>(
      `SELECT s.id AS sessao_id, s.usuario_id, u.nome AS usuario_nome, u.email AS usuario_email,
              u.suporte_plataforma, s.empresa_id, e.nome_fantasia AS empresa_nome, e.ambiente,
              s.loja_id, l.nome AS loja_nome, s.terminal_id, t.nome AS terminal_nome,
              v.papel, v.permissoes_extras, s.modo_suporte
       FROM sessoes s
       JOIN usuarios u ON u.id = s.usuario_id
       JOIN empresas e ON e.id = s.empresa_id
       JOIN lojas l ON l.empresa_id = s.empresa_id AND l.id = s.loja_id
       JOIN terminais t ON t.empresa_id = s.empresa_id AND t.id = s.terminal_id
       JOIN vinculos_usuario v ON v.empresa_id = s.empresa_id AND v.usuario_id = s.usuario_id
       WHERE s.token_hash = $1
         AND s.revogada_em IS NULL
         AND s.expira_em > NOW()
         AND u.ativo = TRUE
         AND v.ativo = TRUE`,
      [tokenHash]
    );

    const row = res.rows[0];
    if (!row) return null;

    const localRes = await tx.query<{ id: string }>(
      `SELECT id FROM locais_estoque
       WHERE empresa_id = $1 AND loja_id = $2 AND tipo = 'loja' AND ativo = TRUE
       ORDER BY id ASC LIMIT 1`,
      [row.empresa_id, row.loja_id]
    );
    const lojasCountRes = await tx.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM lojas WHERE empresa_id = $1 AND ativa = TRUE`,
      [row.empresa_id]
    );

    await tx.query(`UPDATE sessoes SET ultimo_uso_em = NOW() WHERE id = $1`, [
      row.sessao_id,
    ]);

    return {
      sessaoId: row.sessao_id,
      usuarioId: row.usuario_id,
      usuarioNome: row.usuario_nome,
      usuarioEmail: row.usuario_email,
      empresaId: row.empresa_id,
      empresaNome: row.empresa_nome,
      empresaAmbiente: row.ambiente,
      lojaId: row.loja_id,
      lojaNome: row.loja_nome,
      localPadraoId: localRes.rows[0]?.id ?? "",
      terminalId: row.terminal_id,
      terminalNome: row.terminal_nome,
      papel: row.papel,
      permissoesExtras: Array.isArray(row.permissoes_extras) ? row.permissoes_extras : [],
      multiFilial: Number(lojasCountRes.rows[0]?.total ?? 1) > 1,
      suportePlataforma: Boolean(row.suporte_plataforma),
      modoSuporte: Boolean(row.modo_suporte),
    };
  });
}

export async function revogarSessao(db: VesteDatabase, tokenClaro: string): Promise<void> {
  const tokenHash = crypto.createHash("sha256").update(tokenClaro).digest("hex");
  await db.withSystemTx(async (tx) => {
    await tx.query(`UPDATE sessoes SET revogada_em = NOW() WHERE token_hash = $1`, [
      tokenHash,
    ]);
  });
}

export async function obterSessaoAtual(): Promise<ContextoSessao | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_SESSAO)?.value;
  if (!token) return null;
  const db = await getDb();
  return resolverSessaoPorToken(db, token);
}

export async function exigirSessaoAtual(): Promise<ContextoSessao> {
  const sessao = await obterSessaoAtual();
  if (!sessao) {
    throw new ErroDominio(
      "NAO_AUTENTICADO",
      "Sua sessão expirou ou você ainda não entrou no sistema.",
      401,
      "Faça login novamente para continuar."
    );
  }
  return sessao;
}

/**
 * Valida aprovação independente de gerente/proprietário por e-mail + senha ou PIN.
 * Jamais confia apenas no papel do operador atual se a ação exigir alçada superior.
 */
export async function validarAprovacaoGerencial(
  tx: SqlExecutor,
  params: {
    empresaId: string;
    solicitanteId: string;
    aprovadorEmail: string;
    aprovadorSenhaOuPin: string;
    tipo: string;
    entidadeTipo: string;
    entidadeId: string;
    motivo: string;
    valorAnterior?: string;
    valorPosterior?: string;
  }
): Promise<{ aprovacaoId: string; aprovadorId: string; aprovadorNome: string }> {
  if (!params.aprovadorEmail?.trim() || !params.aprovadorSenhaOuPin?.trim()) {
    throw new ErroDominio(
      "APROVACAO_GERENCIAL_OBRIGATORIA",
      "Esta operação ultrapassa sua alçada e precisa de aprovação de gerente ou proprietário.",
      403,
      "Peça para a gerência informar e-mail e senha (ou PIN de aprovação) na tela."
    );
  }
  if (!params.motivo?.trim()) {
    throw new ErroDominio(
      "MOTIVO_OBRIGATORIO",
      "Informe o motivo antes de aprovar a exceção.",
      400
    );
  }

  // Busca aprovador vinculado à MESMA empresa com papel gerente ou proprietário
  const res = await tx.query<{
    id: string;
    nome: string;
    senha_hash: string;
    pin_aprovacao_hash: string | null;
    papel: Papel;
  }>(
    `SELECT u.id, u.nome, u.senha_hash, u.pin_aprovacao_hash, v.papel
     FROM usuarios u
     JOIN vinculos_usuario v ON v.usuario_id = u.id AND v.empresa_id = $1 AND v.ativo = TRUE
     WHERE LOWER(u.email) = $2 AND u.ativo = TRUE`,
    [params.empresaId, params.aprovadorEmail.trim().toLowerCase()]
  );

  const aprovador = res.rows[0];
  if (!aprovador || (aprovador.papel !== "gerente" && aprovador.papel !== "proprietario")) {
    throw new ErroDominio(
      "APROVADOR_SEM_ALCADA",
      "O usuário informado não possui perfil de gerente ou proprietário nesta loja.",
      403
    );
  }

  const credencialOk =
    verificarSenha(params.aprovadorSenhaOuPin, aprovador.senha_hash) ||
    (aprovador.pin_aprovacao_hash
      ? verificarSenha(params.aprovadorSenhaOuPin, aprovador.pin_aprovacao_hash)
      : false);

  if (!credencialOk) {
    throw new ErroDominio(
      "SENHA_APROVACAO_INVALIDA",
      "Senha ou PIN do gerente incorreto.",
      403,
      "Confira as credenciais de aprovação e tente novamente."
    );
  }

  const aprovacaoId = gerarId("apr");
  await tx.query(
    `INSERT INTO aprovacoes_gerenciais
       (id, empresa_id, tipo, entidade_tipo, entidade_id, solicitado_por, aprovado_por, motivo, valor_anterior, valor_posterior)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      aprovacaoId,
      params.empresaId,
      params.tipo,
      params.entidadeTipo,
      params.entidadeId,
      params.solicitanteId,
      aprovador.id,
      params.motivo.trim(),
      params.valorAnterior ?? null,
      params.valorPosterior ?? null,
    ]
  );

  return {
    aprovacaoId,
    aprovadorId: aprovador.id,
    aprovadorNome: aprovador.nome,
  };
}
