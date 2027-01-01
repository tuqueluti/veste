import { getDb } from "../src/lib/db/client";
import { semearTreinamento } from "../src/lib/db/seed";

async function main() {
  const reset = process.argv.includes("--reset-treinamento");
  const db = await getDb();
  const meta = await semearTreinamento(db, { resetTreinamento: reset });
  console.log("Ambiente de treinamento pronto:");
  console.log(`- Empresa 1: ${meta.empresaAraranguaId} (Veste • Araranguá/SC)`);
  console.log(`- Empresa 2 (isolada): ${meta.empresaVizinhaId} (Casa Atlântico)`);
  console.log(`- Proprietária: ${meta.usuarios.proprietariaEmail} / ${meta.usuarios.senhaPadrao} (PIN ${meta.usuarios.pinGerente})`);
  console.log(`- Gerente:      ${meta.usuarios.gerenteEmail} / ${meta.usuarios.senhaPadrao} (PIN ${meta.usuarios.pinGerente})`);
  console.log(`- Caixa:        ${meta.usuarios.caixaEmail} / ${meta.usuarios.senhaPadrao}`);
  console.log(`- Vendedora:    ${meta.usuarios.vendedoraEmail} / ${meta.usuarios.senhaPadrao}`);
  console.log(`- Estoquista:   ${meta.usuarios.estoquistaEmail} / ${meta.usuarios.senhaPadrao}`);
  console.log(`- Suporte:      ${meta.usuarios.suporteEmail} / ${meta.usuarios.senhaPadrao}`);
  await db.close();
}

main().catch((err) => {
  console.error("Erro ao semear ambiente de treinamento:", err);
  process.exit(1);
});
