import { ErroDominio } from "../domain/errors";
import { gerarId } from "../domain/format";

export type ModeloDocumentoFiscal = "NFCe" | "NFe";

export interface ItemEmissaoFiscal {
  varianteId: string;
  codigo: string;
  descricao: string;
  ncm?: string | null;
  quantidade: number;
  valorTotalCentavos: number;
}

export interface SolicitacaoEmissaoFiscal {
  empresaId: string;
  ambiente: "treinamento" | "homologacao" | "producao";
  ufOrigem: string;
  ufDestino?: string;
  destinatarioTipo: "consumidor_final" | "cnpj" | "produtor_rural";
  operacao: "venda_presencial" | "venda_entrega_interestadual" | "devolucao" | "condicional_remessa";
  serie: number;
  numero: number;
  totalCentavos: number;
  itens: ItemEmissaoFiscal[];
  simularRejeicao?: {
    codigo: string;
    mensagem: string;
    varianteId?: string;
  };
  simularIndisponibilidade?: boolean;
}

export interface ResultadoEmissaoFiscal {
  simulado: boolean;
  modeloDoc: ModeloDocumentoFiscal;
  status: "autorizado" | "rejeitado" | "resultado_incerto";
  chaveAcesso?: string;
  protocolo?: string;
  codigoRetorno: string;
  mensagemRetorno: string;
  varianteErroId?: string;
  xmlConteudo?: string;
  marcaDagua: string;
}

/**
 * Define NFC-e ou NF-e pela operação, destinatário e UF (nunca pelo meio de pagamento).
 */
export function decidirModeloDocumento(params: {
  ufOrigem: string;
  ufDestino?: string;
  destinatarioTipo: "consumidor_final" | "cnpj" | "produtor_rural";
  operacao: "venda_presencial" | "venda_entrega_interestadual" | "devolucao" | "condicional_remessa";
}): ModeloDocumentoFiscal {
  if (
    params.destinatarioTipo === "cnpj" ||
    params.destinatarioTipo === "produtor_rural" ||
    params.operacao === "venda_entrega_interestadual" ||
    params.operacao === "devolucao" ||
    params.operacao === "condicional_remessa" ||
    (params.ufDestino && params.ufDestino.toUpperCase() !== params.ufOrigem.toUpperCase())
  ) {
    return "NFe";
  }
  return "NFCe";
}

export async function emitirDocumentoFiscal(
  req: SolicitacaoEmissaoFiscal
): Promise<ResultadoEmissaoFiscal> {
  const modeloDoc = decidirModeloDocumento({
    ufOrigem: req.ufOrigem,
    ufDestino: req.ufDestino,
    destinatarioTipo: req.destinatarioTipo,
    operacao: req.operacao,
  });

  if (req.ambiente === "producao") {
    throw new ErroDominio(
      "PRODUCAO_FISCAL_BLOQUEADA",
      "A emissão fiscal em produção em Santa Catarina está bloqueada até a homologação PAF-NFC-e (Ato DIAT 54/2026), vinculação no SAT, certificado digital e validação contábil.",
      403,
      "Consulte Fiscal > Requisitos de Produção e docs/fiscal-sc.md antes de habilitar."
    );
  }

  if (req.simularIndisponibilidade) {
    return {
      simulado: true,
      modeloDoc,
      status: "resultado_incerto",
      codigoRetorno: "999",
      mensagemRetorno:
        "Autorizador fiscal temporariamente indisponível. Consulte o documento antes de retransmitir (contingência não é ativada automaticamente).",
      marcaDagua: "SIMULAÇÃO • SEM VALOR FISCAL",
    };
  }

  if (req.simularRejeicao) {
    return {
      simulado: true,
      modeloDoc,
      status: "rejeitado",
      codigoRetorno: req.simularRejeicao.codigo,
      mensagemRetorno: req.simularRejeicao.mensagem,
      varianteErroId: req.simularRejeicao.varianteId,
      marcaDagua: "SIMULAÇÃO • SEM VALOR FISCAL",
    };
  }

  // Validação cadastral real: exige NCM com 8 dígitos numéricos
  const itemSemNcm = req.itens.find((i) => !i.ncm || !/^\d{8}$/.test(i.ncm.trim()));
  if (itemSemNcm) {
    return {
      simulado: true,
      modeloDoc,
      status: "rejeitado",
      codigoRetorno: "778",
      mensagemRetorno: `Rejeição cadastral simulada: a peça "${itemSemNcm.descricao}" (${itemSemNcm.codigo}) está sem NCM válido de 8 dígitos.`,
      varianteErroId: itemSemNcm.varianteId,
      marcaDagua: "SIMULAÇÃO • SEM VALOR FISCAL",
    };
  }

  const chaveSimulada = `42261200000000000101${modeloDoc === "NFCe" ? "65" : "55"}${String(
    req.serie
  ).padStart(3, "0")}${String(req.numero).padStart(9, "0")}1000000019`;
  const protocolo = `SIMSC${gerarId("p").slice(-10).toUpperCase()}`;

  const xmlSimulado = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!-- SIMULACAO • SEM VALOR FISCAL • AMBIENTE ${req.ambiente.toUpperCase()} -->`,
    `<docFiscalSimulado modelo="${modeloDoc}" uf="${req.ufOrigem}" serie="${req.serie}" numero="${req.numero}" chave="${chaveSimulada}" protocolo="${protocolo}">`,
    `  <aviso>SIMULAÇÃO • SEM VALOR FISCAL</aviso>`,
    `  <totalCentavos>${req.totalCentavos}</totalCentavos>`,
    `  <itens>`,
    ...req.itens.map(
      (i) =>
        `    <item codigo="${i.codigo}" ncm="${i.ncm ?? ""}" qtd="${i.quantidade}" totalCentavos="${i.valorTotalCentavos}" />`
    ),
    `  </itens>`,
    `</docFiscalSimulado>`,
  ].join("\n");

  return {
    simulado: true,
    modeloDoc,
    status: "autorizado",
    chaveAcesso: chaveSimulada,
    protocolo,
    codigoRetorno: "100",
    mensagemRetorno: `SIMULAÇÃO (${modeloDoc} nº ${req.numero}): Autorizado em ambiente de treinamento. Sem valor fiscal.`,
    xmlConteudo: xmlSimulado,
    marcaDagua: "SIMULAÇÃO • SEM VALOR FISCAL",
  };
}
