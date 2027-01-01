import { gerarId } from "../domain/format";
import { aplicarPercentualBps } from "../domain/money";
import { ErroDominio } from "../domain/errors";

export type MeioPagamento =
  | "dinheiro"
  | "pix_manual"
  | "pix_integrado"
  | "debito_externo"
  | "credito_externo"
  | "cartao_integrado"
  | "credito_loja"
  | "crediario";

export interface SolicitacaoPagamentoProvedor {
  empresaId: string;
  tentativaId: string;
  meio: MeioPagamento;
  valorCentavos: number;
  parcelas: number;
  chaveIdempotencia: string;
  simularFalha?: "timeout_pos_aprovacao" | "recusado" | "indisponivel";
}

export interface ResultadoPagamentoProvedor {
  provedor: string;
  simulado: boolean;
  referenciaExterna: string;
  status: "aprovada" | "pendente" | "incerto" | "recusada";
  codigoAutorizacao?: string;
  nsu?: string;
  qrCodePayload?: string;
  mensagem: string;
}

export interface ProvedorPagamentoAdapter {
  readonly nome: string;
  readonly simulado: boolean;
  processar(req: SolicitacaoPagamentoProvedor): Promise<ResultadoPagamentoProvedor>;
  consultar(chaveIdempotencia: string): Promise<ResultadoPagamentoProvedor | null>;
  estornar(referenciaExterna: string, valorCentavos: number): Promise<{ ok: boolean; protocolo: string }>;
}

// Registro em memória do adaptador simulado para ensaiar timeout pós-aprovação (Caso 14)
const registroSimulado = new Map<string, ResultadoPagamentoProvedor>();

export const simuladoPagamentoAdapter: ProvedorPagamentoAdapter = {
  nome: "Simulador Veste Pagamentos (Sem cobrança real)",
  simulado: true,

  async processar(req) {
    const existente = registroSimulado.get(req.chaveIdempotencia);
    if (existente) {
      return existente;
    }

    if (req.simularFalha === "indisponivel") {
      throw new ErroDominio(
        "PROVEDOR_PAGAMENTO_INDISPONIVEL",
        "O provedor de pagamento não respondeu agora. Nenhuma cobrança foi confirmada.",
        503,
        "Aguarde alguns segundos e consulte o status antes de tentar novamente."
      );
    }

    if (req.simularFalha === "recusado") {
      const res: ResultadoPagamentoProvedor = {
        provedor: "simulado",
        simulado: true,
        referenciaExterna: gerarId("pay_rec"),
        status: "recusada",
        mensagem: "SIMULAÇÃO: Pagamento recusado pelo emissor de teste.",
      };
      registroSimulado.set(req.chaveIdempotencia, res);
      return res;
    }

    const ref = gerarId("pay_sim");
    const codigoAutorizacao = `SIM${Math.floor(100000 + Math.random() * 899999)}`;
    const nsu = String(Date.now()).slice(-9);

    const aprovadoReal: ResultadoPagamentoProvedor = {
      provedor: "simulado",
      simulado: true,
      referenciaExterna: ref,
      status: "aprovada",
      codigoAutorizacao,
      nsu,
      qrCodePayload:
        req.meio === "pix_integrado"
          ? `00020126580014BR.GOV.BCB.PIX0136SIMULACAO-VESTE-${ref}5204000053039865802BR`
          : undefined,
      mensagem: "SIMULAÇÃO: Pagamento aprovado no ambiente de teste (sem cobrança real).",
    };

    // Salva a aprovação real no provedor simulado
    registroSimulado.set(req.chaveIdempotencia, aprovadoReal);

    // Se o teste simular queda de conexão DEPOIS da aprovação, retorna estado incerto na primeira resposta
    if (req.simularFalha === "timeout_pos_aprovacao") {
      return {
        provedor: "simulado",
        simulado: true,
        referenciaExterna: ref,
        status: "incerto",
        mensagem:
          "A conexão caiu durante a resposta do pagamento. Estamos conferindo. Não cobre de novo.",
      };
    }

    return aprovadoReal;
  },

  async consultar(chaveIdempotencia) {
    return registroSimulado.get(chaveIdempotencia) ?? null;
  },

  async estornar(referenciaExterna, _valorCentavos) {
    return {
      ok: true,
      protocolo: `EST-SIM-${referenciaExterna.slice(-8)}`,
    };
  },
};

export function obterProvedorPagamento(): ProvedorPagamentoAdapter {
  const driver = (process.env.VESTE_PAGAMENTO_DRIVER || "simulado").toLowerCase();
  if (driver !== "simulado") {
    throw new ErroDominio(
      "PAGAMENTO_REAL_NAO_CONFIGURADO",
      "A integração real de pagamento requer credenciais homologadas e ativação explícita.",
      503,
      "Configure o provedor em Configurações > Integrações ou utilize o modo simulado de treinamento."
    );
  }
  return simuladoPagamentoAdapter;
}

/**
 * Calcula prévia de taxa e prazo de liquidação estimados para conciliação.
 * Valores parametrizáveis futuramente por adquirente; mantidos explícitos como estimativa.
 */
export function estimarTaxaELiquidacao(
  meio: MeioPagamento,
  valorCentavos: number,
  parcelas: number
): { taxaCentavos: number; liquidoCentavos: number; diasLiquidacao: number } {
  let bps = 0;
  let dias = 0;
  if (meio === "debito_externo") {
    bps = 149; // 1,49% estimativa padrão
    dias = 1;
  } else if (meio === "credito_externo" || meio === "cartao_integrado") {
    bps = parcelas <= 1 ? 299 : 349 + Math.min(parcelas, 12) * 35;
    dias = 30;
  } else if (meio === "pix_integrado") {
    bps = 45;
    dias = 0;
  }
  const taxaCentavos = aplicarPercentualBps(valorCentavos, bps);
  return {
    taxaCentavos,
    liquidoCentavos: Math.max(0, valorCentavos - taxaCentavos),
    diasLiquidacao: dias,
  };
}

export function limparRegistroSimuladoPagamento(): void {
  registroSimulado.clear();
}
