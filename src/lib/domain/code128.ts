/**
 * Codificador Code 128-B vetorial (SVG puro, sem dependência de canvas nativo).
 * Preserva integralmente caracteres e zeros à esquerda para etiquetas térmicas.
 */

const CODE128_PATTERNS: readonly string[] = [
  "212222","222122","222221","121223","121322","131222","122213","122312","132212","221213",
  "221312","231212","112232","122132","122231","113222","123122","123221","223211","221132",
  "221231","213212","223112","312131","311222","321122","321221","312212","322112","322211",
  "212123","212321","232121","111323","131123","131321","112313","132113","132311","211313",
  "231113","231311","112133","112331","132131","113123","113321","133121","313121","211331",
  "231131","213113","213311","213131","311123","311321","331121","312113","312311","332111",
  "314111","221411","431111","111224","111422","121124","121421","141122","141221","112214",
  "112412","122114","122411","142112","142211","241211","221114","413111","241112","134111",
  "111242","121142","121241","114212","124112","124211","411212","421112","421211","212141",
  "214121","412121","111143","111341","131141","114113","114311","411113","411311","113141",
  "114131","311141","411131","211412","211214","211232","2331112"
];

const START_B = 104;
const STOP = 106;

export function gerarSvgCode128(
  codigo: string,
  opcoes: { altura?: number; larguraModulo?: number; mostrarTexto?: boolean } = {}
): string {
  const altura = opcoes.altura ?? 44;
  const modulo = opcoes.larguraModulo ?? 1.6;
  const mostrarTexto = opcoes.mostrarTexto ?? true;
  const limpo = codigo.trim();
  if (!limpo) return "";

  const valores: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < limpo.length; i++) {
    const code = limpo.charCodeAt(i);
    if (code < 32 || code > 126) {
      throw new Error(`Caractere não suportado no Code 128-B: "${limpo[i]}"`);
    }
    const val = code - 32;
    valores.push(val);
    checksum += val * (i + 1);
  }

  valores.push(checksum % 103);
  valores.push(STOP);

  const quietZone = 10 * modulo;
  let x = quietZone;
  const barras: string[] = [];

  for (const v of valores) {
    const padrao = CODE128_PATTERNS[v];
    if (!padrao) continue;
    for (let j = 0; j < padrao.length; j++) {
      const largura = Number(padrao[j]) * modulo;
      const ehBarra = j % 2 === 0;
      if (ehBarra) {
        barras.push(`<rect x="${x.toFixed(2)}" y="0" width="${largura.toFixed(2)}" height="${altura}" fill="#111827"/>`);
      }
      x += largura;
    }
  }

  const larguraTotal = x + quietZone;
  const alturaTotal = mostrarTexto ? altura + 16 : altura;
  const textoSeguro = limpo
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${larguraTotal.toFixed(2)} ${alturaTotal}" width="100%" height="${alturaTotal}" role="img" aria-label="Código de barras ${textoSeguro}">`,
    `<rect width="100%" height="100%" fill="#FFFFFF"/>`,
    ...barras,
    mostrarTexto
      ? `<text x="${(larguraTotal / 2).toFixed(2)}" y="${altura + 13}" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, monospace" font-size="11" fill="#111827">${textoSeguro}</text>`
      : "",
    `</svg>`,
  ].join("");
}
