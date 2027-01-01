import type { SqlExecutor } from "./client";
import { hashSha256 } from "../domain/format";
import { ErroDominio } from "../domain/errors";

/**
 * Executa operação idempotente dentro de uma transação isolada por empresa.
 * - Repetição com mesma chave e mesmo payload: devolve o resultado anterior sem efeitos duplicados.
 * - Repetição com mesma chave e payload divergente: rejeita com erro claro (409).
 */
export async function executarIdempotente<T>(
  tx: SqlExecutor,
  empresaId: string,
  acao: string,
  chave: string | undefined,
  payloadParaHash: unknown,
  operacao: () => Promise<T>
): Promise<{ resultado: T; repetido: boolean }> {
  if (!chave || !chave.trim()) {
    const resultado = await operacao();
    return { resultado, repetido: false };
  }

  const chaveLimpa = chave.trim();
  const requestHash = hashSha256(JSON.stringify(payloadParaHash ?? {}));

  const existente = await tx.query<{
    request_hash: string;
    response_json: T;
  }>(
    `SELECT request_hash, response_json
     FROM chaves_idempotencia
     WHERE empresa_id = $1 AND acao = $2 AND chave = $3
     FOR UPDATE`,
    [empresaId, acao, chaveLimpa]
  );

  const row = existente.rows[0];
  if (row) {
    if (row.request_hash !== requestHash) {
      throw new ErroDominio(
        "CONFLITO_IDEMPOTENCIA",
        "Esta operação já foi enviada anteriormente com dados diferentes. Atualize a tela antes de tentar novamente.",
        409
      );
    }
    return { resultado: row.response_json, repetido: true };
  }

  const resultado = await operacao();

  await tx.query(
    `INSERT INTO chaves_idempotencia (empresa_id, acao, chave, request_hash, status, response_json)
     VALUES ($1, $2, $3, $4, 'concluido', $5::jsonb)`,
    [empresaId, acao, chaveLimpa, requestHash, JSON.stringify(resultado)]
  );

  return { resultado, repetido: false };
}
