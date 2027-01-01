import path from "node:path";
import { getDb } from "../src/lib/db/client";
import { exportarBackupLogico } from "../src/lib/db/backup";

async function main() {
  const destino =
    process.argv[2] ||
    path.resolve(process.cwd(), "backups", `veste-backup-${Date.now()}.json`);
  const db = await getDb();
  const snap = await exportarBackupLogico(db, destino);
  const total = Object.values(snap.tabelas).reduce((acc, rows) => acc + rows.length, 0);
  console.log(`Backup concluído em ${destino} (${total} registros, sessões excluídas por segurança).`);
  await db.close();
}

main().catch((err) => {
  console.error("Erro no backup:", err);
  process.exit(1);
});
