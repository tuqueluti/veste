import fs from "node:fs";
import { getDb } from "../src/lib/db/client";
import { restaurarBackupLogico, type BackupSnapshot } from "../src/lib/db/backup";

async function main() {
  const arquivo = process.argv[2];
  if (!arquivo || !fs.existsSync(arquivo)) {
    console.error("Uso: pnpm db:restore <caminho-do-backup.json>");
    process.exit(1);
  }
  const snap = JSON.parse(fs.readFileSync(arquivo, "utf8")) as BackupSnapshot;
  const db = await getDb();
  const res = await restaurarBackupLogico(db, snap);
  console.log(
    `Restauração concluída: ${res.registrosRestaurados} registros reconciliados, ${res.sessoesAtivas} sessões ativas (limpo).`
  );
  await db.close();
}

main().catch((err) => {
  console.error("Erro ao restaurar backup:", err);
  process.exit(1);
});
