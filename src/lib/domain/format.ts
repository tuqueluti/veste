import crypto from "node:crypto";

/**
 * Gera identificadores ordenáveis por tempo (prefixo UTC ms + aleatoriedade)
 * reduzindo fragmentação de índices B-Tree no PostgreSQL.
 */
export function gerarId(prefixo: string): string {
  const ts = Date.now().toString(36).padStart(9, "0");
  const rand = crypto.randomBytes(6).toString("hex");
  return `${prefixo}_${ts}_${rand}`;
}

export function hashSha256(valor: string): string {
  return crypto.createHash("sha256").update(valor).digest("hex");
}

export function normalizarBusca(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizarTelefone(telefone?: string | null): string | null {
  if (!telefone) return null;
  const digitos = telefone.replace(/\D/g, "");
  return digitos.length >= 8 ? digitos : null;
}

/** Formata data ISO/Date para DD/MM/AAAA no fuso America/Sao_Paulo. */
export function formatarDataBR(data: string | Date): string {
  if (typeof data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data)) {
    const [ano, mes, dia] = data.split("-");
    return `${dia}/${mes}/${ano}`;
  }
  const d = typeof data === "string" ? new Date(data) : data;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

/** Formata instante UTC para DD/MM/AAAA HH:mm (24h) em America/Sao_Paulo. */
export function formatarDataHoraBR(data: string | Date): string {
  const d = typeof data === "string" ? new Date(data) : data;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

/** Retorna a data local atual em America/Sao_Paulo como YYYY-MM-DD. */
export function dataLocalHoje(agora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(agora);
  const ano = partes.find((p) => p.type === "year")?.value ?? "2026";
  const mes = partes.find((p) => p.type === "month")?.value ?? "01";
  const dia = partes.find((p) => p.type === "day")?.value ?? "01";
  return `${ano}-${mes}-${dia}`;
}

/** Valida dígito verificador GTIN-8, GTIN-12, GTIN-13 ou GTIN-14 sem jamais inventar código. */
export function validarGtin(codigo: string): boolean {
  const limpo = codigo.trim();
  if (!/^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(limpo)) {
    return false;
  }
  const digitos = limpo.split("").map(Number);
  const verificador = digitos[digitos.length - 1] ?? -1;
  let soma = 0;
  for (let i = digitos.length - 2, pos = 1; i >= 0; i--, pos++) {
    const d = digitos[i] ?? 0;
    soma += pos % 2 === 1 ? d * 3 : d;
  }
  const esperado = (10 - (soma % 10)) % 10;
  return verificador === esperado;
}
