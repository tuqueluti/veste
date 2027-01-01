import { getDb } from "../src/lib/db/client";
import { aplicarMigracoes } from "../src/lib/db/migrate";

async function main() {
  const db = await getDb();
  const novas = await aplicarMigracoes(db);
  console.log(
    novas.length > 0
      ? `Migrações aplicadas: ${novas.join(", ")}`
      : "Banco já está atualizado com todas as migrações."
  );
  await db.close();
}

main().catch((err) => {
  console.error("Erro ao aplicar migrações:", err);
  process.exit(1);
});
