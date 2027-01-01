import fs from "node:fs";
import path from "node:path";
import type { VesteDatabase } from "./client";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "db", "migrations");

export async function aplicarMigracoes(db: VesteDatabase): Promise<string[]> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const existentes = await db.query<{ version: string }>(
    "SELECT version FROM schema_migrations"
  );
  const aplicadas = new Set(existentes.rows.map((r) => r.version));

  const arquivos = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql") && !f.endsWith(".down.sql"))
    .sort();

  const novas: string[] = [];
  for (const arquivo of arquivos) {
    const version = arquivo.replace(/\.sql$/, "");
    if (aplicadas.has(version)) continue;

    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, arquivo), "utf8");
    await db.exec(sql);
    await db.query(
      "INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING",
      [version]
    );
    novas.push(version);
  }

  return novas;
}

export async function reverterUltimaMigracao(db: VesteDatabase): Promise<string | null> {
  const res = await db.query<{ version: string }>(
    "SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1"
  );
  const ultima = res.rows[0]?.version;
  if (!ultima) return null;

  const downPath = path.join(MIGRATIONS_DIR, `${ultima}.down.sql`);
  if (!fs.existsSync(downPath)) {
    throw new Error(`Script de reversão não encontrado: ${downPath}`);
  }

  const sql = fs.readFileSync(downPath, "utf8");
  await db.exec(sql);
  return ultima;
}
