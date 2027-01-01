/**
 * Exportação CSV segura com proteção contra CSV/Formula Injection (OWASP).
 */

const PREFIXOS_PERIGOSOS = /^[=+\-@\t\r]/;

export function sanitizarCelulaPlanilha(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined) return "";
  const texto = String(valor);
  if (PREFIXOS_PERIGOSOS.test(texto)) {
    return `'${texto}`;
  }
  return texto;
}

export function gerarCsvSeguro(
  cabecalhos: string[],
  linhas: Array<Array<string | number | null | undefined>>,
  separador = ";"
): string {
  const escapar = (v: string | number | null | undefined): string => {
    const seguro = sanitizarCelulaPlanilha(v);
    if (
      seguro.includes(separador) ||
      seguro.includes('"') ||
      seguro.includes("\n") ||
      seguro.includes("\r")
    ) {
      return `"${seguro.replace(/"/g, '""')}"`;
    }
    return seguro;
  };

  const rows = [
    cabecalhos.map(escapar).join(separador),
    ...linhas.map((linha) => linha.map(escapar).join(separador)),
  ];

  // BOM UTF-8 para abertura correta de acentos no Excel em Windows PT-BR
  return "\uFEFF" + rows.join("\r\n");
}
