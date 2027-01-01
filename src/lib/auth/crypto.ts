import crypto from "node:crypto";

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 32;

export function hashSenha(senha: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivado = crypto
    .scryptSync(senha, salt, KEY_LEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P })
    .toString("hex");
  return `scrypt$${salt}$${derivado}`;
}

export function verificarSenha(senha: string, hashSalvo: string): boolean {
  const partes = hashSalvo.split("$");
  if (partes.length !== 3 || partes[0] !== "scrypt") return false;
  const [, salt, esperadoHex] = partes;
  if (!salt || !esperadoHex) return false;
  const calculado = crypto.scryptSync(senha, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  const esperado = Buffer.from(esperadoHex, "hex");
  if (calculado.length !== esperado.length) return false;
  return crypto.timingSafeEqual(calculado, esperado);
}

/** Cifra segredos (ex.: CSC fiscal) em repouso usando AES-256-GCM. Nunca retorna ao navegador. */
export function cifrarSegredo(textoClaro: string): string {
  const chaveBase =
    process.env.VESTE_VAULT_KEY ||
    "chave-local-apenas-treinamento-substituir-em-producao";
  const key = crypto.createHash("sha256").update(chaveBase).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(textoClaro, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decifrarSegredo(cifrado: string): string {
  const [versao, ivHex, tagHex, encHex] = cifrado.split(":");
  if (versao !== "v1" || !ivHex || !tagHex || !encHex) {
    throw new Error("Formato de segredo cifrado inválido.");
  }
  const chaveBase =
    process.env.VESTE_VAULT_KEY ||
    "chave-local-apenas-treinamento-substituir-em-producao";
  const key = crypto.createHash("sha256").update(chaveBase).digest();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(encHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}

export function gerarTokenSessao(): { tokenClaro: string; tokenHash: string } {
  const tokenClaro = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(tokenClaro).digest("hex");
  return { tokenClaro, tokenHash };
}
