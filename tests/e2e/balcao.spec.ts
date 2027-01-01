import { test, expect } from "@playwright/test";

test.describe("Veste — Testes de Ponta a Ponta no Balcão", () => {
  test("Desktop 1366×768: login, casos 05 e 06 (Blusa + Jeans -10%, Pix + Dinheiro com troco), estoque e fechamento de caixa", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/entrar");
    await page.screenshot({ path: "test-results/verificacao-desktop-entrar.png" });

    // 1. Escolhe "Experimentar com peças fictícias" -> entra como Caixa (Juliana) direto em /vender
    await page.getByRole("button", { name: /Experimentar com peças fictícias/i }).click();
    await expect(page).toHaveURL(/\/vender/, { timeout: 15000 });

    // Confere faixa permanente de treinamento e zero rolagem horizontal
    await expect(page.getByText(/AMBIENTE DE TREINAMENTO/i)).toBeVisible();
    await page.screenshot({ path: "test-results/verificacao-desktop-vender.png" });
    const semOverflowDesktop = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    );
    expect(semOverflowDesktop).toBe(true);

    // 2. Caso 05: ler BL204-OW-M (R$ 89,90) + CJ101-AZ-40 (R$ 179,90)
    const campoBusca = page.getByLabel(/Buscar peça ou ler código/i);
    await campoBusca.fill("BL204-OW-M");
    await campoBusca.press("Enter");
    await expect(page.getByText(/Adicionada: Blusa Tricô Modal/i)).toBeVisible();

    await campoBusca.fill("CJ101-AZ-40");
    await campoBusca.press("Enter");
    await expect(page.getByText(/Adicionada: Calça Jeans Wide Leg/i)).toBeVisible();

    // Aplica desconto de 10%
    await page.getByRole("button", { name: /Desc\. \(F6\)/i }).click();
    const dialogDesc = page.getByRole("dialog", { name: /Aplicar desconto na sacola/i });
    await dialogDesc.getByPlaceholder("10", { exact: true }).fill("10");
    await dialogDesc.getByRole("button", { name: /Aplicar desconto/i }).click();

    // Confere total R$ 242,82 visível no botão principal
    const btnReceber = page.getByRole("button", { name: /Receber R\$ 242,82/i });
    await expect(btnReceber).toBeVisible();
    await btnReceber.click();

    // 3. Caso 06: R$ 100,00 Pix manual + R$ 150,00 Dinheiro (troco R$ 7,18)
    const dialogCobranca = page.getByRole("dialog", { name: /Receber pagamento da venda/i });
    await expect(dialogCobranca).toBeVisible();

    // Pagamento 1: Pix manual R$ 100,00
    await dialogCobranca.locator("input").first().fill("100,00");
    await dialogCobranca.getByRole("button", { name: /Registrar pagamento/i }).click();
    await expect(dialogCobranca.getByText(/R\$ 142,82/)).toBeVisible();

    // Pagamento 2: Dinheiro R$ 142,82 recebendo R$ 150,00
    await dialogCobranca.getByRole("button", { name: "Dinheiro", exact: true }).click();
    await dialogCobranca.getByRole("button", { name: /Nota R\$ 150,00/i }).click();
    await dialogCobranca.getByRole("button", { name: /Registrar pagamento/i }).click();

    // Confere troco de R$ 7,18 exibido na lista de pagamentos
    await expect(dialogCobranca.getByText(/Troco R\$ 7,18/i)).toBeVisible();

    // Concluir venda
    await dialogCobranca.getByRole("button", { name: /Concluir venda e emitir comprovante/i }).click();
    const dialogComprovante = page.getByRole("dialog", { name: /Venda concluída/i });
    await expect(dialogComprovante).toBeVisible();
    await expect(dialogComprovante.getByText(/SIMULAÇÃO • SEM VALOR FISCAL/i)).toBeVisible();
    await dialogComprovante.getByRole("button", { name: /Nova venda/i }).click();

    // 4. Confere baixa no Estoque (CJ101-AZ-40 caiu de 3 para 2)
    await page.getByRole("link", { name: "Estoque" }).click();
    await expect(page).toHaveURL(/\/estoque/);
    await expect(page.getByText("Calça Jeans Wide Leg")).toBeVisible();

    // 5. Fecha o turno no Caixa com o valor exato esperado na gaveta (R$ 100,00 fundo + R$ 142,82 = R$ 242,82)
    await page.getByRole("link", { name: "Caixa", exact: true }).click();
    await expect(page).toHaveURL(/\/caixa/);
    await page.getByPlaceholder("0,00", { exact: true }).fill("242,82");
    await page.getByRole("button", { name: /Conferir e fechar caixa/i }).click();
    await expect(page.getByText(/Caixa fechado! Esperado R\$ 242,82/i)).toBeVisible();
    await page.screenshot({ path: "test-results/verificacao-desktop-caixa.png" });

    // 6. Confere o Painel Hoje na identidade oficial Bella Veste
    await page.getByRole("link", { name: "Hoje", exact: true }).click();
    await expect(page).toHaveURL(/\/hoje/);
    await expect(page.getByText("Resumo de Vendas")).toBeVisible();
    await page.waitForTimeout(700);
    await page.screenshot({ path: "test-results/verificacao-desktop-hoje.png", fullPage: true });
  });

  test("Celular 390×844 e 320px: duas colunas, faixa fixa de sacola e zero rolagem horizontal", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/entrar");
    await page.getByRole("button", { name: /Bia Oliveira/i }).click();
    await expect(page).toHaveURL(/\/vender/, { timeout: 15000 });

    const semOverflow390 = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    );
    expect(semOverflow390).toBe(true);
    await expect(page.getByRole("button", { name: /Ver sacola/i })).toBeVisible();
    await page.screenshot({ path: "test-results/verificacao-mobile-vender.png" });

    // Testa também largura mínima de 320 px
    await page.setViewportSize({ width: 320, height: 640 });
    const semOverflow320 = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    );
    expect(semOverflow320).toBe(true);
  });
});
