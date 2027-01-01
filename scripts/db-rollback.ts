import { getDb } from "../src/lib/db/client";
import { reverterUltimaMigracao } from "../src/lib/db/migrate";

async function main() {
  if (process.env.VESTE_AMBIENTE_PADRAO === "producao" && !process.argv.includes("--confirmar")) {
    console.error("Reversão bloqueada em produção sem --confirmar.");
    process.exit(1);
  }
  const db = await getDb();
  const revertida = await reverterUltimaMigracao(db);
  console.log(revertida ? `Migração revertida: ${revertida}` : "Nenhuma migração para reverter.");
  await db.close();
}

main().catch((err) => {
  console.error("Erro ao reverter migração:", err);
  process.exit(1);
});
