"use client";

export interface ApiErro {
  codigo: string;
  mensagem: string;
  proximaAcao?: string;
  detalhes?: Record<string, unknown>;
}

export class ErroApiCliente extends Error {
  readonly codigo: string;
  readonly status: number;
  readonly proximaAcao?: string;
  readonly detalhes?: Record<string, unknown>;

  constructor(status: number, erro: ApiErro) {
    super(erro.mensagem);
    this.status = status;
    this.codigo = erro.codigo;
    this.proximaAcao = erro.proximaAcao;
    this.detalhes = erro.detalhes;
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ErroApiCliente(0, {
      codigo: "SEM_CONEXAO",
      mensagem: "Não foi possível falar com o servidor local agora.",
      proximaAcao: "Verifique sua conexão e tente novamente. Nenhuma venda foi duplicada.",
    });
  }

  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const errObj =
      json && typeof json === "object" && "erro" in json
        ? (json as { erro: ApiErro }).erro
        : {
            codigo: `HTTP_${res.status}`,
            mensagem: "Não foi possível concluir a operação agora.",
            proximaAcao: "Revise os dados e tente novamente.",
          };
    throw new ErroApiCliente(res.status, errObj);
  }

  return json as T;
}

export function formatarReais(centavos: number): string {
  const inteiro = Math.trunc(Number(centavos) || 0);
  const neg = inteiro < 0;
  const abs = Math.abs(inteiro);
  const reais = Math.floor(abs / 100);
  const cents = abs % 100;
  return `${neg ? "-" : ""}R$ ${reais.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${cents
    .toString()
    .padStart(2, "0")}`;
}

export function parseValorInputBR(texto: string): number {
  const limpo = texto.trim().replace(/^R\$\s*/i, "").replace(/\s+/g, "");
  if (!limpo) return 0;
  const match = /^(\d{1,3}(\.\d{3})*|\d+)(,\d{1,2})?$/.exec(limpo);
  if (!match) {
    throw new Error(`Valor "${texto}" inválido. Use vírgula nos centavos, ex.: 89,90.`);
  }
  const [r = "0", c = ""] = limpo.split(",");
  return Number(r.replace(/\./g, "")) * 100 + Number(c.padEnd(2, "0"));
}

export function formatarDataHoraLocal(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatarDataCurta(isoOuYmd: string): string {
  if (!isoOuYmd) return "-";
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOuYmd)) {
    const [a, m, d] = isoOuYmd.split("-");
    return `${d}/${m}/${a}`;
  }
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(isoOuYmd));
}
