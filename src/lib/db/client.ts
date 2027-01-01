import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { Pool, type PoolClient } from "pg";

export interface QueryResultRow {
  [key: string]: unknown;
}

export interface DbQueryResult<T extends QueryResultRow = QueryResultRow> {
  rows: T[];
  rowCount: number;
}

export interface SqlExecutor {
  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[]
  ): Promise<DbQueryResult<T>>;
  exec(sql: string): Promise<void>;
}

export interface VesteDatabase {
  driver: "pg" | "pglite";
  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[]
  ): Promise<DbQueryResult<T>>;
  exec(sql: string): Promise<void>;
  /**
   * Executa transação com isolamento obrigatório por empresa via PostgreSQL RLS.
   * Qualquer consulta fora da empresa informada é bloqueada pelo próprio banco.
   */
  withTenantTx<T>(
    empresaId: string,
    fn: (tx: SqlExecutor) => Promise<T>
  ): Promise<T>;
  /**
   * Executa transação administrativa controlada (autenticação, migração, seed, suporte).
   */
  withSystemTx<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

class AsyncMutex {
  private fila: Promise<void> = Promise.resolve();

  async runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    let liberar!: () => void;
    const proximo = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    const anterior = this.fila;
    this.fila = anterior.then(() => proximo);
    await anterior;
    try {
      return await fn();
    } finally {
      liberar();
    }
  }
}

export async function criarBancoPglite(dataDir?: string): Promise<VesteDatabase> {
  const dir = dataDir && dataDir !== "memory://" ? path.resolve(dataDir) : undefined;
  if (dir) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const pglite = dir ? new PGlite(dir) : new PGlite();
  await pglite.waitReady;
  const mutex = new AsyncMutex();

  const executor: SqlExecutor = {
    async query<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []) {
      const res = await pglite.query<T>(sql, params);
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    },
    async exec(sql: string) {
      await pglite.exec(sql);
    },
  };

  return {
    driver: "pglite",
    query: (sql, params) => mutex.runExclusive(() => executor.query(sql, params)),
    exec: (sql) => mutex.runExclusive(() => executor.exec(sql)),
    withTenantTx<T>(empresaId: string, fn: (tx: SqlExecutor) => Promise<T>) {
      if (!empresaId || !empresaId.trim()) {
        throw new Error("Contexto de empresa obrigatório para transação isolada.");
      }
      return mutex.runExclusive(async () => {
        await executor.query("BEGIN");
        try {
          await executor.query("SET LOCAL ROLE veste_app");
          await executor.query(
            "SELECT set_config('app.bypass_rls', 'off', true), set_config('app.current_empresa_id', $1, true)",
            [empresaId]
          );
          const result = await fn(executor);
          await executor.query("COMMIT");
          return result;
        } catch (err) {
          await executor.query("ROLLBACK").catch(() => undefined);
          throw err;
        }
      });
    },
    withSystemTx<T>(fn: (tx: SqlExecutor) => Promise<T>) {
      return mutex.runExclusive(async () => {
        await executor.query("BEGIN");
        try {
          await executor.query(
            "SELECT set_config('app.bypass_rls', 'on', true), set_config('app.current_empresa_id', '', true)"
          );
          const result = await fn(executor);
          await executor.query("COMMIT");
          return result;
        } catch (err) {
          await executor.query("ROLLBACK").catch(() => undefined);
          throw err;
        }
      });
    },
    async close() {
      await pglite.close();
    },
  };
}

export async function criarBancoPg(connectionString: string): Promise<VesteDatabase> {
  const pool = new Pool({ connectionString, max: 15 });

  const wrapClient = (client: PoolClient): SqlExecutor => ({
    async query<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []) {
      const res = await client.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string) {
      await client.query(sql);
    },
  });

  return {
    driver: "pg",
    async query<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []) {
      const res = await pool.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
    async withTenantTx<T>(empresaId: string, fn: (tx: SqlExecutor) => Promise<T>) {
      if (!empresaId || !empresaId.trim()) {
        throw new Error("Contexto de empresa obrigatório para transação isolada.");
      }
      const client = await pool.connect();
      const tx = wrapClient(client);
      try {
        await client.query("BEGIN");
        await client.query("SET LOCAL ROLE veste_app");
        await client.query(
          "SELECT set_config('app.bypass_rls', 'off', true), set_config('app.current_empresa_id', $1, true)",
          [empresaId]
        );
        const res = await fn(tx);
        await client.query("COMMIT");
        return res;
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async withSystemTx<T>(fn: (tx: SqlExecutor) => Promise<T>) {
      const client = await pool.connect();
      const tx = wrapClient(client);
      try {
        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.bypass_rls', 'on', true), set_config('app.current_empresa_id', '', true)"
        );
        const res = await fn(tx);
        await client.query("COMMIT");
        return res;
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

declare global {
  // eslint-disable-next-line no-var
  var __vesteDbPromise: Promise<VesteDatabase> | undefined;
}

export async function getDb(): Promise<VesteDatabase> {
  if (!globalThis.__vesteDbPromise) {
    globalThis.__vesteDbPromise = (async () => {
      const databaseUrl = process.env.DATABASE_URL?.trim();
      const db =
        databaseUrl && /^postgres(ql)?:\/\//i.test(databaseUrl)
          ? await criarBancoPg(databaseUrl)
          : await criarBancoPglite(process.env.PGLITE_DATA_DIR || ".veste-data/pgdata");

      const { aplicarMigracoes } = await import("./migrate");
      await aplicarMigracoes(db);
      return db;
    })();
  }
  return globalThis.__vesteDbPromise;
}

export function resetGlobalDbForTests(): void {
  globalThis.__vesteDbPromise = undefined;
}
