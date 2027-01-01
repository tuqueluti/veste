import { formatarDataHoraBR } from "../domain/format";
import { formatarMoeda } from "../domain/money";

export interface CupomImpressaoDados {
  empresaNome: string;
  lojaNome: string;
  ambiente: "treinamento" | "homologacao" | "producao";
  numeroVenda: number;
  dataIso: string;
  vendedorNome: string;
  clienteNome?: string | null;
  modoPresente?: boolean;
  larguraMm?: 58 | 80;
  itens: Array<{
    nome: string;
    cor: string;
    tamanho: string;
    quantidade: number;
    totalCentavos: number;
  }>;
  subtotalCentavos: number;
  descontoCentavos: number;
  totalCentavos: number;
  trocoCentavos: number;
  pagamentos: Array<{ meio: string; valorCentavos: number; parcelas: number }>;
  statusFiscal: string;
  chaveFiscal?: string | null;
}

export interface ResultadoImpressao {
  sucesso: boolean;
  simulado: boolean;
  textoComprovante: string;
  erro?: string;
}

export function montarTextoComprovanteTermico(dados: CupomImpressaoDados): string {
  const col = dados.larguraMm === 58 ? 32 : 44;
  const linha = "-".repeat(col);
  const linhas: string[] = [];

  if (dados.ambiente !== "producao") {
    linhas.push("============================================".slice(0, col));
    linhas.push("SIMULAÇÃO • SEM VALOR FISCAL");
    linhas.push("============================================".slice(0, col));
  }

  linhas.push(dados.empresaNome.toUpperCase());
  linhas.push("MODA FEMININA & MASCULINA");
  linhas.push(dados.lojaNome);
  linhas.push(linha);
  linhas.push(
    dados.modoPresente
      ? `COMPROVANTE DE PRESENTE • Venda #${dados.numeroVenda}`
      : `COMPROVANTE DE VENDA #${dados.numeroVenda}`
  );
  linhas.push(`Data: ${formatarDataHoraBR(dados.dataIso)}`);
  linhas.push(`Atendimento: ${dados.vendedorNome}`);
  if (dados.clienteNome) linhas.push(`Cliente: ${dados.clienteNome}`);
  linhas.push(linha);

  for (const item of dados.itens) {
    linhas.push(`${item.quantidade}x ${item.nome}`);
    const detalhe = `   ${item.cor} · Tam ${item.tamanho}`;
    linhas.push(
      dados.modoPresente
        ? detalhe
        : `${detalhe}  ${formatarMoeda(item.totalCentavos)}`
    );
  }

  if (!dados.modoPresente) {
    linhas.push(linha);
    linhas.push(`Subtotal: ${formatarMoeda(dados.subtotalCentavos)}`);
    if (dados.descontoCentavos > 0) {
      linhas.push(`Desconto: -${formatarMoeda(dados.descontoCentavos)}`);
    }
    linhas.push(`TOTAL:    ${formatarMoeda(dados.totalCentavos)}`);
    if (dados.trocoCentavos > 0) {
      linhas.push(`Troco:    ${formatarMoeda(dados.trocoCentavos)}`);
    }
    linhas.push(linha);
    for (const p of dados.pagamentos) {
      const parc = p.parcelas > 1 ? ` (${p.parcelas}x)` : "";
      linhas.push(`Pgto ${p.meio}${parc}: ${formatarMoeda(p.valorCentavos)}`);
    }
  } else {
    linhas.push(linha);
    linhas.push("Troca conforme política da loja.");
  }

  linhas.push(linha);
  linhas.push(`Situação fiscal: ${dados.statusFiscal}`);
  if (dados.chaveFiscal) {
    linhas.push(`Chave: ${dados.chaveFiscal}`);
  }
  linhas.push("Estilo, conforto e elegância.");
  if (dados.ambiente !== "producao") {
    linhas.push("SIMULAÇÃO • SEM VALOR FISCAL");
  }

  return linhas.join("\n");
}

export async function imprimirComprovanteTermico(
  dados: CupomImpressaoDados,
  opcoes: { simularImpressoraDesligada?: boolean } = {}
): Promise<ResultadoImpressao> {
  const textoComprovante = montarTextoComprovanteTermico(dados);

  if (opcoes.simularImpressoraDesligada) {
    return {
      sucesso: false,
      simulado: true,
      textoComprovante,
      erro: "Impressora térmica sem resposta ou desligada. A venda foi salva e você pode reimprimir em Vendas.",
    };
  }

  return {
    sucesso: true,
    simulado: true,
    textoComprovante,
  };
}
