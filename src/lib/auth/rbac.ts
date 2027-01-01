import { ErroDominio } from "../domain/errors";

export type Papel =
  | "vendedor"
  | "caixa"
  | "estoquista"
  | "gerente"
  | "proprietario"
  | "contabilidade"
  | "suporte";

export type Permissao =
  | "estoque:ver"
  | "estoque:cadastrar"
  | "estoque:alterar_preco"
  | "estoque:ver_custo"
  | "estoque:receber"
  | "estoque:inventariar"
  | "estoque:aprovar_inventario"
  | "estoque:transferir"
  | "estoque:liberar_quarentena"
  | "venda:montar_sacola"
  | "venda:cobrar"
  | "venda:ver_historico"
  | "venda:cancelar"
  | "venda:dividir_comissao"
  | "reserva:gerenciar"
  | "condicional:gerenciar"
  | "troca:operar"
  | "troca:aprovar_excecao"
  | "caixa:operar_turno"
  | "caixa:ver_esperado"
  | "caixa:aprovar_diferenca"
  | "cliente:ver"
  | "cliente:cadastrar"
  | "cliente:unificar"
  | "crediario:operar"
  | "crediario:receber"
  | "financeiro:ver"
  | "financeiro:editar"
  | "relatorios:ver"
  | "relatorios:exportar"
  | "fiscal:ver"
  | "fiscal:configurar"
  | "equipe:gerenciar"
  | "configuracoes:editar"
  | "filiais:gerenciar"
  | "suporte:abrir_chamado"
  | "suporte:autorizar_acesso"
  | "suporte:painel_plataforma";

const PERMISSOES_POR_PAPEL: Record<Papel, Permissao[]> = {
  vendedor: [
    "estoque:ver",
    "venda:montar_sacola",
    "venda:ver_historico",
    "reserva:gerenciar",
    "condicional:gerenciar",
    "cliente:ver",
    "cliente:cadastrar",
    "suporte:abrir_chamado",
  ],
  caixa: [
    "estoque:ver",
    "venda:montar_sacola",
    "venda:cobrar",
    "venda:ver_historico",
    "reserva:gerenciar",
    "condicional:gerenciar",
    "troca:operar",
    "caixa:operar_turno",
    "cliente:ver",
    "cliente:cadastrar",
    "crediario:operar",
    "crediario:receber",
    "fiscal:ver",
    "suporte:abrir_chamado",
  ],
  estoquista: [
    "estoque:ver",
    "estoque:cadastrar",
    "estoque:receber",
    "estoque:inventariar",
    "estoque:transferir",
    "reserva:gerenciar",
    "suporte:abrir_chamado",
  ],
  gerente: [
    "estoque:ver",
    "estoque:cadastrar",
    "estoque:alterar_preco",
    "estoque:ver_custo",
    "estoque:receber",
    "estoque:inventariar",
    "estoque:aprovar_inventario",
    "estoque:transferir",
    "estoque:liberar_quarentena",
    "venda:montar_sacola",
    "venda:cobrar",
    "venda:ver_historico",
    "venda:cancelar",
    "venda:dividir_comissao",
    "reserva:gerenciar",
    "condicional:gerenciar",
    "troca:operar",
    "troca:aprovar_excecao",
    "caixa:operar_turno",
    "caixa:ver_esperado",
    "caixa:aprovar_diferenca",
    "cliente:ver",
    "cliente:cadastrar",
    "cliente:unificar",
    "crediario:operar",
    "crediario:receber",
    "financeiro:ver",
    "financeiro:editar",
    "relatorios:ver",
    "relatorios:exportar",
    "fiscal:ver",
    "equipe:gerenciar",
    "suporte:abrir_chamado",
    "suporte:autorizar_acesso",
  ],
  proprietario: [
    "estoque:ver",
    "estoque:cadastrar",
    "estoque:alterar_preco",
    "estoque:ver_custo",
    "estoque:receber",
    "estoque:inventariar",
    "estoque:aprovar_inventario",
    "estoque:transferir",
    "estoque:liberar_quarentena",
    "venda:montar_sacola",
    "venda:cobrar",
    "venda:ver_historico",
    "venda:cancelar",
    "venda:dividir_comissao",
    "reserva:gerenciar",
    "condicional:gerenciar",
    "troca:operar",
    "troca:aprovar_excecao",
    "caixa:operar_turno",
    "caixa:ver_esperado",
    "caixa:aprovar_diferenca",
    "cliente:ver",
    "cliente:cadastrar",
    "cliente:unificar",
    "crediario:operar",
    "crediario:receber",
    "financeiro:ver",
    "financeiro:editar",
    "relatorios:ver",
    "relatorios:exportar",
    "fiscal:ver",
    "fiscal:configurar",
    "equipe:gerenciar",
    "configuracoes:editar",
    "filiais:gerenciar",
    "suporte:abrir_chamado",
    "suporte:autorizar_acesso",
  ],
  contabilidade: [
    "venda:ver_historico",
    "financeiro:ver",
    "relatorios:ver",
    "relatorios:exportar",
    "fiscal:ver",
  ],
  suporte: ["suporte:painel_plataforma"],
};

export function temPermissao(
  papel: Papel,
  permissao: Permissao,
  extras: string[] = []
): boolean {
  const base = PERMISSOES_POR_PAPEL[papel] ?? [];
  return base.includes(permissao) || extras.includes(permissao);
}

export function exigirPermissao(
  papel: Papel,
  permissao: Permissao,
  extras: string[] = [],
  mensagemCustom?: string
): void {
  if (!temPermissao(papel, permissao, extras)) {
    throw new ErroDominio(
      "ACESSO_NEGADO",
      mensagemCustom ??
        `Seu perfil (${papel}) não tem permissão para esta ação (${permissao}).`,
      403,
      "Peça autorização ao gerente ou proprietário da loja."
    );
  }
}

export function rotaInicialPorPapel(papel: Papel): string {
  if (papel === "gerente" || papel === "proprietario") return "/hoje";
  if (papel === "estoquista") return "/estoque";
  if (papel === "contabilidade") return "/relatorios";
  if (papel === "suporte") return "/suporte";
  return "/vender";
}

export function descreverPapel(papel: Papel): { titulo: string; resumo: string } {
  const mapa: Record<Papel, { titulo: string; resumo: string }> = {
    vendedor: {
      titulo: "Vendedor",
      resumo: "Consulta disponibilidade, cadastra cliente mínimo, monta sacola e reserva peças.",
    },
    caixa: {
      titulo: "Caixa",
      resumo: "Cobra vendas, recebe parcelas, opera o próprio turno e solicita exceções.",
    },
    estoquista: {
      titulo: "Estoquista",
      resumo: "Recebe mercadoria, cadastra grade, realiza inventário e transfere peças.",
    },
    gerente: {
      titulo: "Gerente",
      resumo: "Aprova descontos, trocas e diferenças de caixa, vê custos, equipe e relatórios.",
    },
    proprietario: {
      titulo: "Proprietário",
      resumo: "Acesso total a configurações, permissões, custos, fiscal, filiais e exportações.",
    },
    contabilidade: {
      titulo: "Contabilidade",
      resumo: "Leitura e exportação fiscal/financeira autorizada do período.",
    },
    suporte: {
      titulo: "Suporte da plataforma",
      resumo: "Saúde técnica sem vendas por padrão; acesso temporário somente com autorização da loja.",
    },
  };
  return mapa[papel];
}
