import { describe, expect, it } from "vitest";
import { criarBancoPglite, type VesteDatabase } from "@/lib/db/client";
import { aplicarMigracoes } from "@/lib/db/migrate";
import { semearTreinamento, type DadosSeed } from "@/lib/db/seed";
import { autenticarUsuario, revogarSessao, resolverSessaoPorToken, type ContextoSessao } from "@/lib/auth/session";
import { alterarPrecoVariante, buscarCatalogo, cadastrarModeloComGrade } from "@/lib/services/catalogo";
import {
  concluirVenda,
  consultarRecuperarPagamento,
  emitirOuReemitirFiscalVenda,
  iniciarCobranca,
  listarVendas,
  processarWebhookPagamento,
  registrarPagamentoVenda,
} from "@/lib/services/vendas";
import { abrirTurno, fecharTurno, obterTurnoAtivoTerminal, registrarEventoCaixa } from "@/lib/services/caixa";
import { acertarCondicional, criarCondicional, criarReservaOuProvador } from "@/lib/services/reservas";
import { processarTrocaOuDevolucao } from "@/lib/services/trocas";
import { analisarCsvEntrada, analisarXmlNfeSeguro, confirmarLoteEntrada } from "@/lib/services/compras-inventario";
import { baixarParcelaCrediario, listarParcelasCliente } from "@/lib/services/gestao-operacao";
import { exportarBackupLogico, restaurarBackupLogico } from "@/lib/db/backup";
import { limparRegistroSimuladoPagamento } from "@/lib/integrations/pagamentos";

interface AmbienteTeste {
  db: VesteDatabase;
  meta: DadosSeed;
  caixa: ContextoSessao;
  gerente: ContextoSessao;
  vendedora: ContextoSessao;
  vizinha: ContextoSessao;
  tokenCaixa: string;
}

async function criarAmbienteIsolado(): Promise<AmbienteTeste> {
  limparRegistroSimuladoPagamento();
  const db = await criarBancoPglite("memory://");
  await aplicarMigracoes(db);
  const meta = await semearTreinamento(db);

  const authCaixa = await autenticarUsuario(db, {
    email: meta.usuarios.caixaEmail,
    senha: meta.usuarios.senhaPadrao,
    terminalId: meta.terminal1Id,
  });
  const authGerente = await autenticarUsuario(db, {
    email: meta.usuarios.gerenteEmail,
    senha: meta.usuarios.senhaPadrao,
    terminalId: meta.terminal1Id,
  });
  const authVendedora = await autenticarUsuario(db, {
    email: meta.usuarios.vendedoraEmail,
    senha: meta.usuarios.senhaPadrao,
    terminalId: meta.terminal1Id,
  });
  const authVizinha = await autenticarUsuario(db, {
    email: meta.usuarios.vizinhaEmail,
    senha: meta.usuarios.senhaPadrao,
  });

  return {
    db,
    meta,
    caixa: authCaixa.sessao,
    gerente: authGerente.sessao,
    vendedora: authVendedora.sessao,
    vizinha: authVizinha.sessao,
    tokenCaixa: authCaixa.tokenClaro,
  };
}

describe("Veste — 20 Cenários Obrigatórios em PostgreSQL real descartável", () => {
  it("Caso 01: Cadastrar grade completa no padrão CJ101 (13 peças, 8 azuis, 5 pretas, 5 tamanho 40)", async () => {
    const env = await criarAmbienteIsolado();
    try {
      const criado = await cadastrarModeloComGrade(env.db, env.gerente, {
        referencia: "CJ201",
        nome: "Calça Jeans Wide Leg Teste",
        categoria: "Calças",
        precoBaseCentavos: 17990,
        custoCentavos: 8800,
        celulas: [
          { corNome: "Azul médio", tamanho: "36", ordemTamanho: 1, quantidadeInicial: 1 },
          { corNome: "Azul médio", tamanho: "38", ordemTamanho: 2, quantidadeInicial: 2 },
          { corNome: "Azul médio", tamanho: "40", ordemTamanho: 3, quantidadeInicial: 3 },
          { corNome: "Azul médio", tamanho: "42", ordemTamanho: 4, quantidadeInicial: 2 },
          { corNome: "Azul médio", tamanho: "44", ordemTamanho: 5, quantidadeInicial: 0 },
          { corNome: "Preto", tamanho: "36", ordemTamanho: 1, quantidadeInicial: 0 },
          { corNome: "Preto", tamanho: "38", ordemTamanho: 2, quantidadeInicial: 1 },
          { corNome: "Preto", tamanho: "40", ordemTamanho: 3, quantidadeInicial: 2 },
          { corNome: "Preto", tamanho: "42", ordemTamanho: 4, quantidadeInicial: 1 },
          { corNome: "Preto", tamanho: "44", ordemTamanho: 5, quantidadeInicial: 1 },
        ],
      });

      expect(criado.totalPecas).toBe(13);
      const busca = await buscarCatalogo(env.db, env.caixa, { termo: "CJ201" });
      const totalAzuis = busca.variantes
        .filter((v) => v.corNome === "Azul médio")
        .reduce((a, b) => a + b.fisicaApta, 0);
      const totalPretas = busca.variantes
        .filter((v) => v.corNome === "Preto")
        .reduce((a, b) => a + b.fisicaApta, 0);
      const total40 = busca.variantes
        .filter((v) => v.tamanho === "40")
        .reduce((a, b) => a + b.fisicaApta, 0);

      expect(totalAzuis).toBe(8);
      expect(totalPretas).toBe(5);
      expect(total40).toBe(5);
    } finally {
      await env.db.close();
    }
  });

  it("Caso 02: Reservar 1 das 3 azuis 40, vender outra e depois converter a reserva sem dupla baixa", async () => {
    const env = await criarAmbienteIsolado();
    try {
      const reserva = await criarReservaOuProvador(env.db, env.vendedora, {
        tipo: "reserva",
        nomeContato: "Cliente Banco",
        itens: [{ varianteId: "var_cj101_az_40", quantidade: 1 }],
      });

      // Vende outra unidade livre da azul 40
      const v1 = await iniciarCobranca(env.db, env.caixa, {
        itens: [{ varianteId: "var_cj101_az_40", quantidade: 1 }],
      });
      await registrarPagamentoVenda(env.db, env.caixa, v1.vendaId, {
        meio: "pix_manual",
        valorCentavos: v1.cotacao.totalCentavos,
        conferidoManualmente: true,
      });
      await concluirVenda(env.db, env.caixa, v1.vendaId);

      // Confere: 2 físicas, 1 reservada, 1 livre
      const aposVendaAvulsa = await buscarCatalogo(env.db, env.caixa, { termo: "CJ101-AZ-40" });
      expect(aposVendaAvulsa.matchExato?.fisicaApta).toBe(2);
      expect(aposVendaAvulsa.matchExato?.reservada).toBe(1);
      expect(aposVendaAvulsa.matchExato?.disponivel).toBe(1);

      // Converte a reserva em venda
      const v2 = await iniciarCobranca(env.db, env.caixa, {
        reservaOrigemId: reserva.reservaId,
        itens: [
          {
            varianteId: "var_cj101_az_40",
            quantidade: 1,
            reservaItemId: reserva.itens[0]!.reservaItemId,
          },
        ],
      });
      await registrarPagamentoVenda(env.db, env.caixa, v2.vendaId, {
        meio: "pix_manual",
        valorCentavos: v2.cotacao.totalCentavos,
        conferidoManualmente: true,
      });
      await concluirVenda(env.db, env.caixa, v2.vendaId);

      // Confere: 1 física, 0 reservada, 1 livre!
      const aposConversao = await buscarCatalogo(env.db, env.caixa, { termo: "CJ101-AZ-40" });
      expect(aposConversao.matchExato?.fisicaApta).toBe(1);
      expect(aposConversao.matchExato?.reservada).toBe(0);
      expect(aposConversao.matchExato?.disponivel).toBe(1);
    } finally {
      await env.db.close();
    }
  });

  it("Caso 03: Dois caixas disputam a última peça — apenas um consegue bloquear e iniciar cobrança", async () => {
    const env = await criarAmbienteIsolado();
    try {
      // var_cj101_az_36 tem exatamente 1 unidade no seed!
      // Abre também o Caixa 02 para a disputa real entre dois terminais
      const authCaixa2 = await autenticarUsuario(env.db, {
        email: env.meta.usuarios.gerenteEmail,
        senha: env.meta.usuarios.senhaPadrao,
        terminalId: env.meta.terminal2Id,
      });
      await abrirTurno(env.db, authCaixa2.sessao, { fundoAberturaCentavos: 5000 });

      const resultados = await Promise.allSettled([
        iniciarCobranca(env.db, env.caixa, {
          itens: [{ varianteId: "var_cj101_az_36", quantidade: 1 }],
        }),
        iniciarCobranca(env.db, authCaixa2.sessao, {
          itens: [{ varianteId: "var_cj101_az_36", quantidade: 1 }],
        }),
      ]);

      const sucessos = resultados.filter((r) => r.status === "fulfilled");
      const falhas = resultados.filter((r) => r.status === "rejected");
      expect(sucessos.length).toBe(1);
      expect(falhas.length).toBe(1);

      const saldo = await buscarCatalogo(env.db, env.caixa, { termo: "CJ101-AZ-36" });
      expect(saldo.matchExato?.fisicaApta).toBe(1);
      expect(saldo.matchExato?.bloqueada).toBe(1);
      expect(saldo.matchExato?.disponivel).toBe(0);
    } finally {
      await env.db.close();
    }
  });

  it("Caso 04: Ler duas vezes a mesma etiqueta e tirar uma unidade — nenhuma baixa antes de concluir", async () => {
    const env = await criarAmbienteIsolado();
    try {
      const scan1 = await buscarCatalogo(env.db, env.caixa, { termo: "CJ101-AZ-40" });
      const scan2 = await buscarCatalogo(env.db, env.caixa, { termo: "CJ101-AZ-40" });
      expect(scan1.matchExato?.varianteId).toBe("var_cj101_az_40");
      expect(scan2.matchExato?.varianteId).toBe("var_cj101_az_40");

      // Simula estado de sacola: +1, +1, -1 = 1 unidade; nenhuma baixa de estoque ocorreu
      const sacola = new Map<string, number>();
      sacola.set(scan1.matchExato!.varianteId, (sacola.get(scan1.matchExato!.varianteId) ?? 0) + 1);
      sacola.set(scan2.matchExato!.varianteId, (sacola.get(scan2.matchExato!.varianteId) ?? 0) + 1);
      sacola.set(scan1.matchExato!.varianteId, (sacola.get(scan1.matchExato!.varianteId) ?? 0) - 1);

      expect(sacola.size).toBe(1);
      expect(sacola.get("var_cj101_az_40")).toBe(1);

      const saldoAindaIntacto = await buscarCatalogo(env.db, env.caixa, { termo: "CJ101-AZ-40" });
      expect(saldoAindaIntacto.matchExato?.fisicaApta).toBe(3);
      expect(saldoAindaIntacto.matchExato?.disponivel).toBe(3);
    } finally {
      await env.db.close();
    }
  });

  it("Casos 05, 06 e 07: Blusa 89,90 + Jeans 179,90 (-10%) -> Pix 100 + Espécie 150 (troco 7,18; gaveta +142,82) -> Troca blusa por Saia 110 (crédito 80,91; cobrar 29,09)", async () => {
    const env = await criarAmbienteIsolado();
    try {
      const turnoAntes = await obterTurnoAtivoTerminal(env.db, env.caixa);
      expect(turnoAntes?.esperadoEspecieCentavos).toBe(10000); // fundo R$ 100,00

      // Caso 05: Blusa R$ 89,90 + Jeans R$ 179,90 com 10%
      const cob = await iniciarCobranca(env.db, env.caixa, {
        itens: [
          { varianteId: "var_bl204_ow_m", quantidade: 1 },
          { varianteId: "var_cj101_az_40", quantidade: 1 },
        ],
        descontoGeralTipo: "percentual",
        descontoGeralValor: 1000, // 10%
        motivoDesconto: "Desconto cliente balcão",
      });

      expect(cob.cotacao.subtotalCentavos).toBe(26980);
      expect(cob.cotacao.descontoTotalCentavos).toBe(2698);
      expect(cob.cotacao.totalCentavos).toBe(24282);

      // Caso 06: R$ 100,00 Pix confirmado + R$ 150,00 em espécie
      await registrarPagamentoVenda(env.db, env.caixa, cob.vendaId, {
        meio: "pix_integrado",
        valorCentavos: 10000,
      });
      const pgDinheiro = await registrarPagamentoVenda(env.db, env.caixa, cob.vendaId, {
        meio: "dinheiro",
        valorCentavos: 14282,
        valorRecebidoCentavos: 15000,
      });
      expect(pgDinheiro.trocoCentavos).toBe(718); // R$ 7,18

      await concluirVenda(env.db, env.caixa, cob.vendaId);

      const turnoDepois = await obterTurnoAtivoTerminal(env.db, env.caixa);
      // Gaveta sobe R$ 142,82 (10000 fundo + 14282 espécie líquido = 24282)
      expect(turnoDepois?.vendasEspecieLiquidoCentavos).toBe(14282);
      expect(turnoDepois?.esperadoEspecieCentavos).toBe(24282);
      expect(turnoDepois?.totaisPorMeio.pix_integrado).toBe(10000);
      expect(turnoDepois?.totaisPorMeio.dinheiro).toBe(14282);

      // Caso 07: Trocar a blusa (valor líquido pago R$ 80,91) pela saia de R$ 110,00 sem promoção
      const troca = await processarTrocaOuDevolucao(env.db, env.caixa, {
        vendaOriginalId: cob.vendaId,
        motivo: "Cliente preferiu levar saia midi",
        retornos: [
          {
            varianteId: "var_bl204_ow_m",
            quantidade: 1,
            estadoPeca: "integra",
            motivo: "Troca comercial",
          },
        ],
        saidas: [{ varianteId: "var_sa302_ar_m", quantidade: 1 }],
        meioPagamentoDiferenca: "pix_manual",
      });

      expect(troca.totalRetornadoCentavos).toBe(8091); // R$ 80,91
      expect(troca.totalNovoCentavos).toBe(11000); // R$ 110,00
      expect(troca.diferencaCentavos).toBe(2909); // Cobrar R$ 29,09
      expect(troca.resumoPrincipal).toBe("Cobrar R$ 29,09");

      // Confere que o Jeans permanece vendido (caiu de 3 para 2)
      const jeans = await buscarCatalogo(env.db, env.caixa, { termo: "CJ101-AZ-40" });
      expect(jeans.matchExato?.fisicaApta).toBe(2);
    } finally {
      await env.db.close();
    }
  });

  it("Caso 08: Trocar M por G da mesma referência, peça íntegra -> M volta, G sai, sem entrada financeira adicional", async () => {
    const env = await criarAmbienteIsolado();
    try {
      // Vende Blusa M (inicial: M=4, G=3)
      const cob = await iniciarCobranca(env.db, env.caixa, {
        itens: [{ varianteId: "var_bl204_ow_m", quantidade: 1 }],
      });
      await registrarPagamentoVenda(env.db, env.caixa, cob.vendaId, {
        meio: "pix_manual",
        valorCentavos: 8990,
        conferidoManualmente: true,
      });
      await concluirVenda(env.db, env.caixa, cob.vendaId);

      // Mesmo se o preço de tabela mudar para R$ 99,90 depois, troca M->G preserva o preço original!
      await alterarPrecoVariante(env.db, env.gerente, {
        varianteId: "var_bl204_ow_g",
        novoPrecoCentavos: 9990,
        motivo: "Reajuste teste",
      });

      const troca = await processarTrocaOuDevolucao(env.db, env.caixa, {
        vendaOriginalId: cob.vendaId,
        motivo: "Troca de tamanho M para G",
        retornos: [{ varianteId: "var_bl204_ow_m", quantidade: 1, estadoPeca: "integra", motivo: "Tamanho" }],
        saidas: [{ varianteId: "var_bl204_ow_g", quantidade: 1 }],
      });

      expect(troca.diferencaCentavos).toBe(0);
      expect(troca.resolucaoSaldo).toBe("sem_diferenca");
      expect(troca.resumoPrincipal).toBe("Sem diferença");

      const m = await buscarCatalogo(env.db, env.caixa, { termo: "BL204-OW-M" });
      const g = await buscarCatalogo(env.db, env.caixa, { termo: "BL204-OW-G" });
      expect(m.matchExato?.fisicaApta).toBe(4);
      expect(g.matchExato?.fisicaApta).toBe(2);
    } finally {
      await env.db.close();
    }
  });

  it("Caso 09: Devolver peça com defeito -> quarentena uma vez, disponível não aumenta, repetição recusada", async () => {
    const env = await criarAmbienteIsolado();
    try {
      const cob = await iniciarCobranca(env.db, env.caixa, {
        itens: [{ varianteId: "var_bl204_ow_p", quantidade: 1 }],
      });
      await registrarPagamentoVenda(env.db, env.caixa, cob.vendaId, {
        meio: "dinheiro",
        valorCentavos: 8990,
      });
      await concluirVenda(env.db, env.caixa, cob.vendaId);

      // Após venda: fisicaApta caiu de 3 para 2
      const dev1 = await processarTrocaOuDevolucao(env.db, env.caixa, {
        vendaOriginalId: cob.vendaId,
        tipoDireito: "defeito_cdc",
        motivo: "Costura solta na gola",
        retornos: [{ varianteId: "var_bl204_ow_p", quantidade: 1, estadoPeca: "defeito", motivo: "Costura solta" }],
        saidas: [],
        preferenciaSaldoAFavor: "reembolso_dinheiro",
      });
      expect(dev1.resolucaoSaldo).toBe("reembolso_dinheiro");

      const posDev = await buscarCatalogo(env.db, env.caixa, { termo: "BL204-OW-P" });
      expect(posDev.matchExato?.fisicaApta).toBe(2);
      expect(posDev.matchExato?.disponivel).toBe(2);
      expect(posDev.matchExato?.defeituosa).toBe(1);

      // Segunda tentativa de devolver a mesma peça vendida deve ser recusada!
      await expect(
        processarTrocaOuDevolucao(env.db, env.caixa, {
          vendaOriginalId: cob.vendaId,
          motivo: "Tentativa duplicada",
          retornos: [{ varianteId: "var_bl204_ow_p", quantidade: 1, estadoPeca: "defeito", motivo: "Duplicada" }],
          saidas: [],
        })
      ).rejects.toThrow(/devolvida|devolvível/i);
    } finally {
      await env.db.close();
    }
  });

  it("Caso 10: Condicional de 5 peças -> vender 2, devolver 2 -> 1 ainda com cliente, 2 disponíveis de novo, faturamento de 2", async () => {
    const env = await criarAmbienteIsolado();
    try {
      // CM118-BR-M tem 6 unidades no seed
      const cond = await criarCondicional(env.db, env.vendedora, {
        clienteId: "cli_ana",
        dataRetornoPrevista: "2027-01-05",
        itens: [{ varianteId: "var_cm118_br_m", quantidade: 5 }],
      });

      const aposSaida = await buscarCatalogo(env.db, env.caixa, { termo: "CM118-BR-M" });
      expect(aposSaida.matchExato?.fisicaApta).toBe(1);
      expect(aposSaida.matchExato?.comCliente).toBe(5);

      const acerto = await acertarCondicional(env.db, env.caixa, {
        condicionalId: cond.condicionalId,
        meioPagamento: "pix_manual",
        decisoes: [
          {
            condicionalItemId: cond.itens[0]!.condicionalItemId,
            vendida: 2,
            devolvida: 2,
          },
        ],
      });

      expect(acerto.status).toBe("parcial");
      expect(acerto.pecasAindaComCliente).toBe(1);
      expect(acerto.totalFaturadoCentavos).toBe(13000); // 2 * R$ 65,00

      const finalSaldo = await buscarCatalogo(env.db, env.caixa, { termo: "CM118-BR-M" });
      expect(finalSaldo.matchExato?.fisicaApta).toBe(3); // 1 que ficou + 2 devolvidas (sem baixar 2x!)
      expect(finalSaldo.matchExato?.disponivel).toBe(3);
      expect(finalSaldo.matchExato?.comCliente).toBe(1);
    } finally {
      await env.db.close();
    }
  });

  it("Caso 11: Crediário de R$ 100,00 em 3 parcelas (33,34 + 33,33 + 33,33) e baixa da 1ª deixando R$ 66,66", async () => {
    const env = await criarAmbienteIsolado();
    try {
      // Usa preço manual autorizado pelo gerente = R$ 100,00 exato para testar a divisão exata
      const cob = await iniciarCobranca(env.db, env.gerente, {
        clienteId: "cli_ana",
        itens: [{ varianteId: "var_sa302_ar_p", quantidade: 1, precoManualCentavos: 10000, motivoPrecoManual: "Ajuste cenário R$ 100" }],
      });
      await registrarPagamentoVenda(env.db, env.gerente, cob.vendaId, {
        meio: "crediario",
        valorCentavos: 10000,
        parcelas: 3,
      });
      await concluirVenda(env.db, env.gerente, cob.vendaId);

      const parcelas = await listarParcelasCliente(env.db, env.caixa, "cli_ana");
      const daVenda = parcelas.filter((p) => p.venda_id === cob.vendaId);
      expect(daVenda.map((p) => Number(p.valor_original_centavos))).toEqual([3334, 3333, 3333]);

      const baixa = await baixarParcelaCrediario(env.db, env.caixa, {
        parcelaId: String(daVenda[0]!.id),
        valorCentavos: 3334,
        meio: "dinheiro",
      });
      expect(baixa.statusParcela).toBe("paga");
      expect(baixa.saldoRestanteVendaCentavos).toBe(6666); // R$ 66,66
    } finally {
      await env.db.close();
    }
  });

  it("Caso 12: Turno com fundo 100, espécie 250, Pix 300, suprimento 20, sangria 50, devolução 30 -> esperado 290; contar 285 exige justificativa", async () => {
    const env = await criarAmbienteIsolado();
    try {
      const turno = (await obterTurnoAtivoTerminal(env.db, env.caixa))!;

      // Venda de R$ 550,00 (R$ 250 dinheiro + R$ 300 Pix)
      const cob = await iniciarCobranca(env.db, env.gerente, {
        itens: [
          { varianteId: "var_bz505_bg_m", quantidade: 1, precoManualCentavos: 25000, motivoPrecoManual: "Cenário caixa" },
          { varianteId: "var_vs410_ol_m", quantidade: 1, precoManualCentavos: 30000, motivoPrecoManual: "Cenário caixa" },
        ],
      });
      await registrarPagamentoVenda(env.db, env.gerente, cob.vendaId, {
        meio: "dinheiro",
        valorCentavos: 25000,
      });
      await registrarPagamentoVenda(env.db, env.gerente, cob.vendaId, {
        meio: "pix_manual",
        valorCentavos: 30000,
        conferidoManualmente: true,
      });
      await concluirVenda(env.db, env.gerente, cob.vendaId);

      // Suprimento R$ 20 e Sangria R$ 50
      await registrarEventoCaixa(env.db, env.caixa, {
        turnoId: turno.turnoId,
        tipo: "suprimento",
        valorCentavos: 2000,
        motivo: "Troco adicional",
      });
      await registrarEventoCaixa(env.db, env.caixa, {
        turnoId: turno.turnoId,
        tipo: "sangria",
        valorCentavos: 5000,
        motivo: "Depósito cofre",
      });

      // Devolução em espécie de R$ 30,00 (venda separada de R$ 30 devolvida em espécie)
      const vDev = await iniciarCobranca(env.db, env.gerente, {
        itens: [{ varianteId: "var_cm118_pt_m", quantidade: 1, precoManualCentavos: 3000, motivoPrecoManual: "Peça devolução" }],
      });
      await registrarPagamentoVenda(env.db, env.gerente, vDev.vendaId, {
        meio: "pix_manual",
        valorCentavos: 3000,
        conferidoManualmente: true,
      });
      await concluirVenda(env.db, env.gerente, vDev.vendaId);

      await processarTrocaOuDevolucao(env.db, env.gerente, {
        vendaOriginalId: vDev.vendaId,
        tipoDireito: "defeito_cdc",
        motivo: "Devolução em espécie",
        retornos: [{ varianteId: "var_cm118_pt_m", quantidade: 1, estadoPeca: "integra", motivo: "Devolução" }],
        saidas: [],
        preferenciaSaldoAFavor: "reembolso_dinheiro",
      });

      const resumo = (await obterTurnoAtivoTerminal(env.db, env.gerente))!;
      expect(resumo.esperadoEspecieCentavos).toBe(29000); // R$ 290,00

      // Fechar contando R$ 285,00 SEM justificativa deve falhar exigindo explicação
      await expect(
        fecharTurno(env.db, env.caixa, {
          turnoId: turno.turnoId,
          contadoEspecieCentavos: 28500,
        })
      ).rejects.toThrow(/falta de R\$ 5,00/i);

      // Com justificativa (diferença R$ 5 <= limite R$ 10), fecha registrando -R$ 5,00
      const fechado = await fecharTurno(env.db, env.caixa, {
        turnoId: turno.turnoId,
        contadoEspecieCentavos: 28500,
        justificativaDiferenca: "Troco dado a mais em nota de R$ 5",
      });
      expect(fechado.status).toBe("fechado");
      expect(fechado.diferencaEspecieCentavos).toBe(-500);
    } finally {
      await env.db.close();
    }
  });

  it("Caso 13: Reenviar mesmo XML, repetir webhook e clicar duas vezes em concluir -> apenas um efeito cada", async () => {
    const env = await criarAmbienteIsolado();
    try {
      const xmlExemplo = `<?xml version="1.0"?>
        <nfeProc><NFe><infNFe Id="NFe42261211222333000144550010000001231000000123">
          <ide><nNF>123</nNF></ide>
          <emit><CNPJ>11222333000144</CNPJ><xNome>Sul Denim SC</xNome></emit>
          <dest><CNPJ>00000000000101</CNPJ></dest>
          <det><prod><cProd>SD1</cProd><xProd>Camiseta Teste XML</xProd><NCM>61091000</NCM><cEAN>SEM GTIN</cEAN><qCom>4</qCom><vUnCom>35.00</vUnCom></prod></det>
        </infNFe></NFe></nfeProc>`;

      const parsed = analisarXmlNfeSeguro(xmlExemplo);
      const loteInput = {
        origem: "xml_nfe" as const,
        chaveNfe: parsed.chaveNfe,
        numeroDocumento: parsed.numeroNota,
        chaveIdempotencia: "xml_nfe_123",
        itens: [
          {
            linhaNumero: 1,
            referencia: "XML01",
            nome: "Camiseta Teste XML",
            cor: "Branco",
            tamanho: "M",
            codigoInterno: "XML01-BR-M",
            quantidade: 4,
            custoCentavos: 3500,
            precoCentavos: 7990,
          },
        ],
      };

      const ent1 = await confirmarLoteEntrada(env.db, env.gerente, loteInput);
      const ent2 = await confirmarLoteEntrada(env.db, env.gerente, {
        ...loteInput,
        chaveIdempotencia: "xml_nfe_123_reenvio", // mesmo com outra chave, chaveNfe trava!
      });
      expect(ent1.duplicado).toBe(false);
      expect(ent2.duplicado).toBe(true);

      const saldoXml = await buscarCatalogo(env.db, env.caixa, { termo: "XML01-BR-M" });
      expect(saldoXml.matchExato?.fisicaApta).toBe(4); // jamais 8!

      // Venda + webhook repetido + clique duplo em concluir
      const cob = await iniciarCobranca(env.db, env.caixa, {
        itens: [{ varianteId: saldoXml.matchExato!.varianteId, quantidade: 1 }],
      });
      const pg = await registrarPagamentoVenda(env.db, env.caixa, cob.vendaId, {
        meio: "pix_integrado",
        valorCentavos: 7990,
        simularFalha: "timeout_pos_aprovacao",
      });

      const wh1 = await processarWebhookPagamento(env.db, env.meta.empresaAraranguaId, {
        provedor: "simulado",
        eventoExternoId: "evt_001",
        chaveIdempotenciaTentativa: pg.chaveIdempotencia,
        novoStatus: "aprovada",
        codigoAutorizacao: "WH123",
        payload: { ok: true },
      });
      const wh2 = await processarWebhookPagamento(env.db, env.meta.empresaAraranguaId, {
        provedor: "simulado",
        eventoExternoId: "evt_001",
        chaveIdempotenciaTentativa: pg.chaveIdempotencia,
        novoStatus: "aprovada",
        codigoAutorizacao: "WH123",
        payload: { ok: true },
      });
      expect(wh1.duplicado).toBe(false);
      expect(wh2.duplicado).toBe(true);

      const [c1, c2] = await Promise.all([
        concluirVenda(env.db, env.caixa, cob.vendaId, { chaveIdempotencia: "click_concluir_1" }),
        concluirVenda(env.db, env.caixa, cob.vendaId, { chaveIdempotencia: "click_concluir_1" }),
      ]);
      expect(c1.vendaId).toBe(c2.vendaId);
      expect(c1.repetido || c2.repetido).toBe(true);

      const saldoPos = await buscarCatalogo(env.db, env.caixa, { termo: "XML01-BR-M" });
      expect(saldoPos.matchExato?.fisicaApta).toBe(3); // baixou apenas 1 unidade!
    } finally {
      await env.db.close();
    }
  });

  it("Caso 14: Interromper conexão depois da aprovação -> recupera resultado original sem cobrar de novo", async () => {
    const env = await criarAmbienteIsolado();
    try {
      const cob = await iniciarCobranca(env.db, env.caixa, {
        itens: [{ varianteId: "var_cm118_br_p", quantidade: 1 }],
      });

      const pgIncerto = await registrarPagamentoVenda(env.db, env.caixa, cob.vendaId, {
        meio: "cartao_integrado",
        valorCentavos: 6500,
        simularFalha: "timeout_pos_aprovacao",
      });
      expect(pgIncerto.status).toBe("incerto");
      expect(pgIncerto.mensagem).toContain("Não cobre de novo");

      // Tentar concluir enquanto incerto é bloqueado
      await expect(concluirVenda(env.db, env.caixa, cob.vendaId)).rejects.toThrow(/incerto/i);

      // Consulta recupera aprovação original
      const recuperado = await consultarRecuperarPagamento(env.db, env.caixa, pgIncerto.tentativaId);
      expect(recuperado.recuperado).toBe(true);
      expect(recuperado.status).toBe("aprovada");

      const fim = await concluirVenda(env.db, env.caixa, cob.vendaId);
      expect(fim.statusVenda).toBe("concluida");
    } finally {
      await env.db.close();
    }
  });

  it("Caso 15: Rejeição fiscal pós-pagamento + impressora desligada -> preserva pagamento, recupera fiscal e reimprime sem nova venda", async () => {
    const env = await criarAmbienteIsolado();
    try {
      const cob = await iniciarCobranca(env.db, env.caixa, {
        itens: [{ varianteId: "var_cm118_br_p", quantidade: 1 }],
      });
      await registrarPagamentoVenda(env.db, env.caixa, cob.vendaId, {
        meio: "pix_integrado",
        valorCentavos: 6500,
      });

      const fim = await concluirVenda(env.db, env.caixa, cob.vendaId, {
        simularRejeicaoFiscal: {
          codigo: "778",
          mensagem: "NCM inválido na peça CM118-BR-P",
          varianteId: "var_cm118_br_p",
        },
        simularImpressoraDesligada: true,
      });

      expect(fim.statusVenda).toBe("concluida");
      expect(fim.fiscal.status).toBe("rejeitado");
      expect(fim.fiscal.varianteErroId).toBe("var_cm118_br_p");
      expect(fim.impressao.sucesso).toBe(false);
      expect(fim.impressao.erro).toContain("reimprimir");

      // Recupera fiscal sem criar nova venda nem nova cobrança
      const reemitido = await emitirOuReemitirFiscalVenda(env.db, env.caixa, cob.vendaId);
      expect(reemitido.status).toBe("autorizado");

      const vendas = await listarVendas(env.db, env.caixa);
      expect(vendas.length).toBe(1);
      expect(vendas[0]!.status_pagamento).toBe("pago");
      expect(vendas[0]!.status_fiscal).toBe("autorizado");
    } finally {
      await env.db.close();
    }
  });

  it("Caso 16: Isolamento total entre empresas (RLS + API) — empresa vizinha não vê peças, vendas nem clientes", async () => {
    const env = await criarAmbienteIsolado();
    try {
      // Empresa 1 cria venda
      const cob = await iniciarCobranca(env.db, env.caixa, {
        itens: [{ varianteId: "var_cj101_az_40", quantidade: 1 }],
      });
      await registrarPagamentoVenda(env.db, env.caixa, cob.vendaId, {
        meio: "dinheiro",
        valorCentavos: 17990,
      });
      await concluirVenda(env.db, env.caixa, cob.vendaId);

      // Empresa vizinha busca CJ101 (da Araranguá) -> zero resultados
      const buscaViz = await buscarCatalogo(env.db, env.vizinha, { termo: "CJ101" });
      expect(buscaViz.variantes.length).toBe(0);
      expect(buscaViz.matchExato).toBeNull();

      // Empresa vizinha tenta listar vendas -> zero resultados (RLS impede acesso)
      const vendasViz = await listarVendas(env.db, env.vizinha);
      expect(vendasViz.length).toBe(0);

      // Mesmo tentando consultar diretamente por ID da venda da empresa 1 dentro do contexto da vizinha via SQL
      const vazamento = await env.db.withTenantTx(env.vizinha.empresaId, (tx) =>
        tx.query(`SELECT id FROM vendas WHERE id = $1`, [cob.vendaId])
      );
      expect(vazamento.rows.length).toBe(0);
    } finally {
      await env.db.close();
    }
  });

  it("Caso 17: Sair (revogar sessão) e restaurar backup em banco descartável -> dados reconciliados sem vazamento de sessão", async () => {
    const env = await criarAmbienteIsolado();
    const dbRestaurado = await criarBancoPglite("memory://");
    try {
      const cob = await iniciarCobranca(env.db, env.caixa, {
        itens: [{ varianteId: "var_cj101_az_40", quantidade: 1 }],
      });
      await registrarPagamentoVenda(env.db, env.caixa, cob.vendaId, {
        meio: "dinheiro",
        valorCentavos: 17990,
      });
      await concluirVenda(env.db, env.caixa, cob.vendaId);

      // Logout revoga token no banco
      await revogarSessao(env.db, env.tokenCaixa);
      expect(await resolverSessaoPorToken(env.db, env.tokenCaixa)).toBeNull();

      // Backup e restauração em novo PostgreSQL
      const snapshot = await exportarBackupLogico(env.db);
      await aplicarMigracoes(dbRestaurado);
      const resRestore = await restaurarBackupLogico(dbRestaurado, snapshot);
      expect(resRestore.registrosRestaurados).toBeGreaterThan(20);
      expect(resRestore.sessoesAtivas).toBe(0); // nenhuma sessão antiga vazada!

      // Nova autenticação no banco restaurado enxerga a venda e o estoque reconciliados
      const authNovo = await autenticarUsuario(dbRestaurado, {
        email: env.meta.usuarios.caixaEmail,
        senha: env.meta.usuarios.senhaPadrao,
      });
      const saldoRest = await buscarCatalogo(dbRestaurado, authNovo.sessao, { termo: "CJ101-AZ-40" });
      expect(saldoRest.matchExato?.fisicaApta).toBe(2);
    } finally {
      await env.db.close();
      await dbRestaurado.close();
    }
  });

  it("Caso 18: Código com zero inicial intacto, permissão de preço respeitada e venda antiga preserva preço histórico", async () => {
    const env = await criarAmbienteIsolado();
    try {
      // Código 0078912345601 preservado como texto
      const buscaZero = await buscarCatalogo(env.db, env.caixa, { termo: "0078912345601" });
      expect(buscaZero.matchExato?.codigoBarras).toBe("0078912345601");

      // Faz venda pelo preço antigo (R$ 179,90)
      const cob = await iniciarCobranca(env.db, env.caixa, {
        itens: [{ varianteId: "var_cj101_az_40", quantidade: 1 }],
      });
      await registrarPagamentoVenda(env.db, env.caixa, cob.vendaId, {
        meio: "dinheiro",
        valorCentavos: 17990,
      });
      await concluirVenda(env.db, env.caixa, cob.vendaId);

      // Caixa NÃO pode alterar preço
      await expect(
        alterarPrecoVariante(env.db, env.caixa, {
          varianteId: "var_cj101_az_40",
          novoPrecoCentavos: 19990,
          motivo: "Tentativa sem permissão",
        })
      ).rejects.toThrow(/gerente|proprietário|permissão/i);

      // Gerente altera preço para R$ 199,90
      await alterarPrecoVariante(env.db, env.gerente, {
        varianteId: "var_cj101_az_40",
        novoPrecoCentavos: 19990,
        motivo: "Nova coleção",
      });

      // Venda antiga preserva exatamente R$ 179,90
      const vendas = await listarVendas(env.db, env.caixa);
      expect(Number(vendas[0]!.total_centavos)).toBe(17990);
      const novoPreco = await buscarCatalogo(env.db, env.caixa, { termo: "0078912345601" });
      expect(novoPreco.matchExato?.precoCentavos).toBe(19990);
    } finally {
      await env.db.close();
    }
  });

  it("Caso 19: Turno de ontem bloqueado, desconto acima da alçada exige gerente e crédito já usado recusado", async () => {
    const env = await criarAmbienteIsolado();
    try {
      // 1) Desconto de 25% pelo caixa (limite é 10%) sem gerente -> recusado
      await expect(
        iniciarCobranca(env.db, env.caixa, {
          itens: [{ varianteId: "var_bl204_ow_m", quantidade: 1 }],
          descontoGeralTipo: "percentual",
          descontoGeralValor: 2500,
          motivoDesconto: "Pedido especial",
        })
      ).rejects.toThrow(/aprovação|gerente/i);

      // 2) Gera crédito em loja via devolução, usa todo o saldo e tenta reutilizar -> recusado
      const v1 = await iniciarCobranca(env.db, env.caixa, {
        itens: [{ varianteId: "var_bl204_ow_m", quantidade: 1 }],
      });
      await registrarPagamentoVenda(env.db, env.caixa, v1.vendaId, {
        meio: "dinheiro",
        valorCentavos: 8990,
      });
      await concluirVenda(env.db, env.caixa, v1.vendaId);

      const dev = await processarTrocaOuDevolucao(env.db, env.caixa, {
        vendaOriginalId: v1.vendaId,
        motivo: "Gerar vale",
        retornos: [{ varianteId: "var_bl204_ow_m", quantidade: 1, estadoPeca: "integra", motivo: "Vale" }],
        saidas: [],
        preferenciaSaldoAFavor: "credito_loja",
      });
      const codigoVale = dev.creditoGerado!.codigo;

      const v2 = await iniciarCobranca(env.db, env.caixa, {
        itens: [{ varianteId: "var_bl204_ow_m", quantidade: 1 }],
      });
      await registrarPagamentoVenda(env.db, env.caixa, v2.vendaId, {
        meio: "credito_loja",
        valorCentavos: 8990,
        creditoCodigo: codigoVale,
      });
      await concluirVenda(env.db, env.caixa, v2.vendaId);

      // Tentar usar o mesmo vale novamente
      const v3 = await iniciarCobranca(env.db, env.caixa, {
        itens: [{ varianteId: "var_bl204_ow_m", quantidade: 1 }],
      });
      await expect(
        registrarPagamentoVenda(env.db, env.caixa, v3.vendaId, {
          meio: "credito_loja",
          valorCentavos: 8990,
          creditoCodigo: codigoVale,
        })
      ).rejects.toThrow(/já foi utilizado/i);

      // 3) Simula turno aberto do dia anterior no terminal 2 -> venda bloqueada explicando como resolver
      const authT2 = await autenticarUsuario(env.db, {
        email: env.meta.usuarios.gerenteEmail,
        senha: env.meta.usuarios.senhaPadrao,
        terminalId: env.meta.terminal2Id,
      });
      await abrirTurno(env.db, authT2.sessao, {
        fundoAberturaCentavos: 10000,
        dataReferencia: "2025-01-01",
      });

      await expect(
        iniciarCobranca(env.db, authT2.sessao, {
          itens: [{ varianteId: "var_cm118_br_p", quantidade: 1 }],
        })
      ).rejects.toThrow(/dia anterior/i);
    } finally {
      await env.db.close();
    }
  });

  it("Caso 20: Interromper importação CSV na metade -> rollback total e reenvio sem duplicação", async () => {
    const env = await criarAmbienteIsolado();
    try {
      const csv = [
        "referencia;nome;cor;tamanho;codigo_interno;codigo_barras;quantidade;custo;preco;local",
        "IMP01;Regata Seda;Preto;P;IMP01-PT-P;;4;45,00;119,90;Arara 1",
        "IMP01;Regata Seda;Preto;M;IMP01-PT-M;;6;45,00;119,90;Arara 1",
      ].join("\n");

      const previa = analisarCsvEntrada(csv);
      expect(previa.erros.length).toBe(0);
      expect(previa.totalPecas).toBe(10);

      // Interrompe na 2ª linha -> toda a transação é revertida
      await expect(
        confirmarLoteEntrada(env.db, env.gerente, {
          origem: "csv",
          itens: previa.validas,
          chaveIdempotencia: "lote_csv_imp01",
          simularFalhaNaLinha: 1,
        })
      ).rejects.toThrow(/interrompida/i);

      // Nada foi parcialmente salvo!
      const aposFalha = await buscarCatalogo(env.db, env.caixa, { termo: "IMP01" });
      expect(aposFalha.variantes.length).toBe(0);

      // Reenvio bem-sucedido aplica uma única vez; terceiro envio idêntico não duplica
      const ok1 = await confirmarLoteEntrada(env.db, env.gerente, {
        origem: "csv",
        itens: previa.validas,
        chaveIdempotencia: "lote_csv_imp01",
      });
      const ok2 = await confirmarLoteEntrada(env.db, env.gerente, {
        origem: "csv",
        itens: previa.validas,
        chaveIdempotencia: "lote_csv_imp01",
      });
      expect(ok1.duplicado).toBe(false);
      expect(ok2.duplicado).toBe(true);

      const aposSucesso = await buscarCatalogo(env.db, env.caixa, { termo: "IMP01" });
      const soma = aposSucesso.variantes.reduce((a, b) => a + b.fisicaApta, 0);
      expect(soma).toBe(10);
    } finally {
      await env.db.close();
    }
  });
});
