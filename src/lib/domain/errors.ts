export class ErroDominio extends Error {
  readonly codigo: string;
  readonly statusHttp: number;
  readonly proximaAcao?: string;
  readonly detalhes?: Record<string, unknown>;

  constructor(
    codigo: string,
    mensagem: string,
    statusHttp = 400,
    proximaAcao?: string,
    detalhes?: Record<string, unknown>
  ) {
    super(mensagem);
    this.name = "ErroDominio";
    this.codigo = codigo;
    this.statusHttp = statusHttp;
    this.proximaAcao = proximaAcao;
    this.detalhes = detalhes;
  }
}

export function serializarErroHttp(err: unknown): {
  status: number;
  body: {
    erro: {
      codigo: string;
      mensagem: string;
      proximaAcao?: string;
      detalhes?: Record<string, unknown>;
    };
  };
} {
  if (err instanceof ErroDominio) {
    return {
      status: err.statusHttp,
      body: {
        erro: {
          codigo: err.codigo,
          mensagem: err.message,
          proximaAcao: err.proximaAcao,
          detalhes: err.detalhes,
        },
      },
    };
  }

  if (err && typeof err === "object" && "code" in err) {
    const pgCode = String((err as { code?: string }).code);
    if (pgCode === "23505") {
      return {
        status: 409,
        body: {
          erro: {
            codigo: "REGISTRO_DUPLICADO",
            mensagem: "Já existe um cadastro com esse mesmo identificador nesta loja.",
            proximaAcao: "Verifique o código ou referência informados e tente novamente.",
          },
        },
      };
    }
    if (pgCode === "23514") {
      return {
        status: 409,
        body: {
          erro: {
            codigo: "REGRA_INTEGRIDADE",
            mensagem: "A operação deixaria o saldo ou valor em estado inválido.",
            proximaAcao: "Atualize o estoque ou o valor informado antes de repetir.",
          },
        },
      };
    }
  }

  const msg = err instanceof Error ? err.message : "Erro inesperado ao processar solicitação.";
  return {
    status: 500,
    body: {
      erro: {
        codigo: "ERRO_INTERNO",
        mensagem: msg,
        proximaAcao: "Tente novamente ou abra um chamado em Ajuda se o problema continuar.",
      },
    },
  };
}
