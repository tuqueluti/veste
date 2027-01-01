/**
 * Utilitários financeiros determinísticos em centavos inteiros.
 * Regra absoluta: nunca usar ponto flutuante para totalização, troco ou rateio.
 */

export interface ItemRateavel {
  id: string;
  peso: number; // em centavos (inteiro >= 0)
}

/**
 * Converte texto em formato monetário brasileiro ("1.234,56", "R$ 89,90", "89,90", "100")
 * para centavos inteiros. Rejeita valores ambíguos ou malformados.
 */
export function parseMoedaBR(entrada: string): number {
  const limpo = entrada.trim().replace(/^R\$\s*/i, "").replace(/\s+/g, "");
  if (!limpo) {
    throw new Error("Informe um valor em reais, por exemplo 89,90.");
  }
  if (/^-/.test(limpo)) {
    throw new Error("Valor não pode ser negativo.");
  }

  // Aceita 1.234,56 | 1234,56 | 1234 | 89,9 | 89,90
  // Rejeita formatos ambíguos como 12.34 (ponto com 2 dígitos) para evitar confusão BR/US
  const regexBR = /^(\d{1,3}(\.\d{3})*|\d+)(,\d{1,2})?$/;
  if (!regexBR.test(limpo)) {
    throw new Error(
      `Valor "${entrada}" em formato inválido. Use vírgula para centavos, como 179,90.`
    );
  }

  const [parteInteira = "0", parteDecimal = ""] = limpo.split(",");
  const reais = Number(parteInteira.replace(/\./g, ""));
  const centavos = Number(parteDecimal.padEnd(2, "0"));
  const total = reais * 100 + centavos;

  if (!Number.isSafeInteger(total) || total < 0) {
    throw new Error("Valor monetário fora do limite suportado.");
  }
  return total;
}

/** Formata centavos inteiros em "R$ 1.234,56". */
export function formatarMoeda(centavos: number): string {
  const inteiro = Math.trunc(centavos);
  const negativo = inteiro < 0;
  const abs = Math.abs(inteiro);
  const reais = Math.floor(abs / 100);
  const cents = abs % 100;
  const reaisStr = reais.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const centsStr = cents.toString().padStart(2, "0");
  return `${negativo ? "-" : ""}R$ ${reaisStr},${centsStr}`;
}

/** Formata centavos sem símbolo ("1.234,56") para inputs. */
export function formatarValorInput(centavos: number): string {
  const abs = Math.abs(Math.trunc(centavos));
  const reais = Math.floor(abs / 100);
  const cents = abs % 100;
  const reaisStr = reais.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${reaisStr},${cents.toString().padStart(2, "0")}`;
}

/**
 * Calcula percentual (em basis points: 1000 = 10%, 10000 = 100%)
 * sobre centavos inteiros usando arredondamento meio-para-cima (half-up) determinístico.
 */
export function aplicarPercentualBps(baseCentavos: number, bps: number): number {
  if (!Number.isInteger(baseCentavos) || baseCentavos < 0) {
    throw new Error("Base monetária deve ser inteiro não negativo em centavos.");
  }
  if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
    throw new Error("Percentual deve estar entre 0% e 100% (0 a 10000 bps).");
  }
  // (base * bps + 5000) / 10000 em BigInt para evitar overflow
  const prod = BigInt(baseCentavos) * BigInt(bps);
  return Number((prod + 5000n) / 10000n);
}

/**
 * Rateia um valor inteiro em centavos proporcionalmente aos pesos informados
 * pelo método do Maior Resto (Hamilton) com desempate estável pela ordem de entrada.
 */
export function ratearCentavos(
  totalCentavos: number,
  itens: ItemRateavel[]
): Map<string, number> {
  const resultado = new Map<string, number>();
  if (itens.length === 0) return resultado;
  if (!Number.isInteger(totalCentavos) || totalCentavos < 0) {
    throw new Error("Total para rateio deve ser inteiro não negativo.");
  }

  const somaPesos = itens.reduce((acc, item) => acc + BigInt(item.peso), 0n);
  if (somaPesos === 0n || totalCentavos === 0) {
    for (const item of itens) resultado.set(item.id, 0);
    return resultado;
  }

  const totalBig = BigInt(totalCentavos);
  const quotas = itens.map((item, idx) => {
    const numerador = totalBig * BigInt(item.peso);
    const piso = Number(numerador / somaPesos);
    const resto = numerador % somaPesos;
    return { id: item.id, idx, piso, resto };
  });

  let distribuido = quotas.reduce((acc, q) => acc + q.piso, 0);
  const sobra = totalCentavos - distribuido;

  // Ordena por maior resto; empate preservado pela ordem original (menor idx primeiro)
  const ordenados = [...quotas].sort((a, b) => {
    if (b.resto !== a.resto) return b.resto > a.resto ? 1 : -1;
    return a.idx - b.idx;
  });

  for (let i = 0; i < sobra; i++) {
    const alvo = ordenados[i];
    if (alvo) {
      alvo.piso += 1;
      distribuido += 1;
    }
  }

  for (const q of quotas) {
    resultado.set(q.id, q.piso);
  }
  return resultado;
}

/**
 * Divide um valor em N parcelas iguais com centavos residuais alocados nas primeiras
 * parcelas (método do maior resto com desempate estável por índice).
 * Ex.: dividirEmParcelas(10000, 3) => [3334, 3333, 3333]
 */
export function dividirEmParcelas(totalCentavos: number, numeroParcelas: number): number[] {
  if (!Number.isInteger(totalCentavos) || totalCentavos < 0) {
    throw new Error("Total das parcelas inválido.");
  }
  if (!Number.isInteger(numeroParcelas) || numeroParcelas < 1) {
    throw new Error("Número de parcelas deve ser pelo menos 1.");
  }
  const base = Math.floor(totalCentavos / numeroParcelas);
  const resto = totalCentavos % numeroParcelas;
  return Array.from({ length: numeroParcelas }, (_, i) => base + (i < resto ? 1 : 0));
}

/**
 * Rateia o valor líquido total de uma linha com Q unidades para cada unidade individual.
 * Garante que devoluções parciais respeitem exatamente cada centavo pago.
 */
export function ratearPorUnidade(totalLinhaCentavos: number, quantidade: number): number[] {
  return dividirEmParcelas(totalLinhaCentavos, quantidade);
}
