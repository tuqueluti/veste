import { performance } from "node:perf_hooks";
import { criarBancoPglite } from "../src/lib/db/client";
import { aplicarMigracoes } from "../src/lib/db/migrate";
import { semearTreinamento } from "../src/lib/db/seed";
import { normalizarBusca } from "../src/lib/domain/format";
import { autenticarUsuario } from "../src/lib/auth/session";
import { buscarCatalogo } from "../src/lib/services/catalogo";

/**
 * Mede latência local de leitura e busca em catálogo com 10.000 variações (Prova de Simplicidade).
 * Meta: leitura exata < 200 ms e busca geral p95 < 500 ms.
 */
async function main() {
  const db = await criarBancoPglite("memory://");
  await aplicarMigracoes(db);
  const meta = await semearTreinamento(db);

  // Insere 10.000 variações sintéticas em lote
  await db.withSystemTx(async (tx) => {
    const cores = ["Azul", "Preto", "Areia", "Verde", "Terracota"];
    const tamanhos = ["PP", "P", "M", "G", "GG", "36", "38", "40", "42", "44"];
    for (let m = 1; m <= 200; m++) {
      const modId = `mod_bench_${m}`;
      const ref = `BN${String(m).padStart(3, "0")}`;
      const nome = `Peça Coleção Benchmark ${m}`;
      await tx.query(
        `INSERT INTO modelos (id, empresa_id, referencia, nome, categoria, preco_base_centavos, situacao)
         VALUES ($1,$2,$3,$4,'Calças',14990,'ativo')`,
        [modId, meta.empresaAraranguaId, ref, nome]
      );
      for (const cor of cores) {
        for (let t = 0; t < tamanhos.length; t++) {
          const tam = tamanhos[t]!;
          const varId = `var_b_${m}_${cor}_${tam}`;
          const cod = `${ref}-${cor.slice(0, 2).toUpperCase()}-${tam}`;
          const busca = normalizarBusca(`${ref} ${nome} calcas ${cor} ${tam} ${cod}`);
          await tx.query(
            `INSERT INTO variantes (id, empresa_id, modelo_id, cor_nome, tamanho, ordem_tamanho, codigo_interno, preco_centavos, busca_normalizada)
             VALUES ($1,$2,$3,$4,$5,$6,$7,14990,$8)`,
            [varId, meta.empresaAraranguaId, modId, cor, tam, t + 1, cod, busca]
          );
          await tx.query(
            `INSERT INTO saldos_estoque (empresa_id, loja_id, local_id, variante_id, fisica_apta)
             VALUES ($1,$2,$3,$4,2)`,
            [meta.empresaAraranguaId, meta.lojaMatrizId, meta.localLojaId, varId]
          );
        }
      }
    }
  });

  const { sessao } = await autenticarUsuario(db, {
    email: meta.usuarios.caixaEmail,
    senha: meta.usuarios.senhaPadrao,
  });

  const temposLeituraExata: number[] = [];
  const temposBusca: number[] = [];

  for (let i = 0; i < 30; i++) {
    const t0 = performance.now();
    await buscarCatalogo(db, sessao, { termo: "CJ101-AZ-40" });
    temposLeituraExata.push(performance.now() - t0);

    const t1 = performance.now();
    await buscarCatalogo(db, sessao, { termo: i % 2 === 0 ? "calca 40 azul" : "benchmark 150 preto" });
    temposBusca.push(performance.now() - t1);
  }

  const p95 = (arr: number[]) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] ?? 0;
  };

  console.log("=== Benchmark Veste (10.000+ variações em PostgreSQL/PGlite local) ===");
  console.log(`Leitura exata de etiqueta p95: ${p95(temposLeituraExata).toFixed(1)} ms (meta < 200 ms)`);
  console.log(`Busca por termos no catálogo p95: ${p95(temposBusca).toFixed(1)} ms (meta < 500 ms)`);
  await db.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
