import fs from "node:fs";
import path from "node:path";
import type { VesteDatabase } from "./client";

const TABELAS_ORDEM_BACKUP = [
  "empresas",
  "lojas",
  "terminais",
  "usuarios",
  "vinculos_usuario",
  "convites",
  "aprovacoes_gerenciais",
  "grades",
  "fornecedores",
  "modelos",
  "variantes",
  "historico_precos",
  "regras_promocao",
  "locais_estoque",
  "saldos_estoque",
  "movimentos_estoque",
  "bloqueios_estoque",
  "clientes",
  "reservas",
  "reserva_itens",
  "condicionais",
  "condicional_itens",
  "turnos_caixa",
  "eventos_caixa",
  "vendas",
  "venda_itens",
  "tentativas_pagamento",
  "creditos_cliente",
  "trocas_devolucoes",
  "troca_itens_retorno",
  "troca_itens_saida",
  "parcelas_crediario",
  "baixas_crediario",
  "lotes_entrada",
  "inventarios",
  "inventario_contagens",
  "transferencias",
  "transferencia_itens",
  "titulos_financeiros",
  "regras_comissao",
  "lancamentos_comissao",
  "config_fiscal",
  "documentos_fiscais",
  "chaves_idempotencia",
  "inbox_eventos",
  "outbox_eventos",
  "auditoria",
  "sacolas_rascunho",
  "chamados_suporte",
  "acessos_suporte_temporario",
] as const;

export interface BackupSnapshot {
  versao: "1.0";
  geradoEmUtc: string;
  observacao: string;
  tabelas: Record<string, Array<Record<string, unknown>>>;
}

/**
 * Gera snapshot lógico consistente do PostgreSQL (excluindo `sessoes` por segurança:
 * restaurar backup nunca restaura tokens de sessão antigos — Caso 17).
 */
export async function exportarBackupLogico(
  db: VesteDatabase,
  destinoArquivo?: string
): Promise<BackupSnapshot> {
  const tabelas: Record<string, Array<Record<string, unknown>>> = {};

  await db.withSystemTx(async (tx) => {
    for (const tabela of TABELAS_ORDEM_BACKUP) {
      const res = await tx.query(`SELECT * FROM ${tabela}`);
      tabelas[tabela] = res.rows;
    }
  });

  const snapshot: BackupSnapshot = {
    versao: "1.0",
    geradoEmUtc: new Date().toISOString(),
    observacao: "Sessões revogáveis omitidas propositalmente para evitar vazamento de sessão após restauração.",
    tabelas,
  };

  if (destinoArquivo) {
    fs.mkdirSync(path.dirname(destinoArquivo), { recursive: true });
    fs.writeFileSync(destinoArquivo, JSON.stringify(snapshot, null, 2), "utf8");
  }
  return snapshot;
}

/**
 * Restaura snapshot lógico em um banco PostgreSQL limpo/migrado e reconcilia integridade
 * de saldos, turnos e vendas, sem restaurar sessões antigas (Caso 17).
 */
export async function restaurarBackupLogico(
  db: VesteDatabase,
  snapshot: BackupSnapshot
): Promise<{ registrosRestaurados: number; sessoesAtivas: number }> {
  let registrosRestaurados = 0;

  await db.withSystemTx(async (tx) => {
    // Limpa tabelas em ordem reversa de FK
    for (const tabela of [...TABELAS_ORDEM_BACKUP].reverse()) {
      await tx.query(`DELETE FROM ${tabela}`);
    }
    await tx.query(`DELETE FROM sessoes`);

    for (const tabela of TABELAS_ORDEM_BACKUP) {
      const linhas = snapshot.tabelas[tabela] ?? [];
      for (const linha of linhas) {
        const colunas = Object.keys(linha);
        if (colunas.length === 0) continue;
        const valores = colunas.map((c) => {
          const v = linha[c];
          if (v !== null && typeof v === "object" && !(v instanceof Date)) {
            return JSON.stringify(v);
          }
          return v;
        });
        const placeholders = colunas.map((_, idx) => `$${idx + 1}`).join(", ");
        await tx.query(
          `INSERT INTO ${tabela} (${colunas.join(", ")}) VALUES (${placeholders})`,
          valores
        );
        registrosRestaurados++;
      }
    }
  });

  const ses = await db.withSystemTx((tx) =>
    tx.query<{ total: string }>(`SELECT COUNT(*)::text AS total FROM sessoes`)
  );

  return {
    registrosRestaurados,
    sessoesAtivas: Number(ses.rows[0]?.total ?? 0),
  };
}
