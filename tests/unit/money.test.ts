import { describe, expect, it } from "vitest";
import {
  aplicarPercentualBps,
  dividirEmParcelas,
  formatarMoeda,
  parseMoedaBR,
  ratearCentavos,
} from "@/lib/domain/money";
import { gerarSvgCode128 } from "@/lib/domain/code128";
import { gerarCsvSeguro } from "@/lib/domain/csv-safe";
import { validarGtin } from "@/lib/domain/format";

describe("Domínio financeiro exato em centavos", () => {
  it("converte e valida valores monetários brasileiros sem ambiguidade", () => {
    expect(parseMoedaBR("89,90")).toBe(8990);
    expect(parseMoedaBR("R$ 1.234,56")).toBe(123456);
    expect(parseMoedaBR("100")).toBe(10000);
    expect(formatarMoeda(24282)).toBe("R$ 242,82");
    expect(formatarMoeda(-500)).toBe("-R$ 5,00");
    expect(() => parseMoedaBR("12.34")).toThrow();
    expect(() => parseMoedaBR("-10,00")).toThrow();
    expect(() => parseMoedaBR("abc")).toThrow();
  });

  it("calcula Caso 05: R$ 89,90 + R$ 179,90 com 10% de desconto e rateio exato", () => {
    const subtotal = 8990 + 17990; // 26980
    const desconto = aplicarPercentualBps(subtotal, 1000); // 2698
    expect(subtotal).toBe(26980);
    expect(desconto).toBe(2698);
    expect(subtotal - desconto).toBe(24282);

    const rateio = ratearCentavos(desconto, [
      { id: "blusa", peso: 8990 },
      { id: "jeans", peso: 17990 },
    ]);
    expect(rateio.get("blusa")).toBe(899);
    expect(rateio.get("jeans")).toBe(1799);
    expect(8990 - (rateio.get("blusa") ?? 0)).toBe(8091); // R$ 80,91 (usado no Caso 07)
  });

  it("calcula Caso 11: R$ 100,00 em 3 parcelas = R$ 33,34 + R$ 33,33 + R$ 33,33", () => {
    expect(dividirEmParcelas(10000, 3)).toEqual([3334, 3333, 3333]);
  });

  it("gera etiqueta vetorial Code 128 preservando zeros à esquerda", () => {
    const svg = gerarSvgCode128("0078912345601");
    expect(svg).toContain("<svg");
    expect(svg).toContain("0078912345601");
  });

  it("protege exportação CSV contra injeção de fórmulas", () => {
    const csv = gerarCsvSeguro(["Nome", "Valor"], [["=CMD|' /C calc'!A0", "R$ 10,00"]]);
    expect(csv).toContain("'=CMD|' /C calc'!A0");
  });

  it("valida dígito verificador GTIN-13", () => {
    expect(validarGtin("7891000315507")).toBe(true);
    expect(validarGtin("7891000315500")).toBe(false);
  });
});
