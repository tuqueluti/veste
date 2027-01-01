# Veste • Referência de Escopo Original

> Documento preservado integralmente a partir da especificação fornecida pelo responsável do produto em 31/12/2026 para rastreabilidade de requisitos em `docs/progresso.md`.

## Visão geral

- **Nome de trabalho editável:** Veste
- **Primeiro cliente:** Loja de roupas em Araranguá, Santa Catarina (SC)
- **Modelo multiempresa:** Permite vender o serviço para outras lojas no futuro sem misturar dados. A primeira loja vê apenas a própria operação, sem seletor de empresa desnecessário. Proprietário pode administrar filiais. Suporte da plataforma tem acesso restrito e auditado.
- **As 4 perguntas do primeiro dia de trabalho:**
  1. "Tem essa calça no 40 em outra cor?"
  2. "Consigo separar uma peça enquanto a cliente vai ao banco?"
  3. "Ela quer trocar a blusa M pela G e levar mais uma saia. Quanto falta pagar?"
  4. "Fechei o caixa. Por que o dinheiro na gaveta está diferente?"

## Áreas e Navegação

- **Vender** (abertura padrão para vendedor/caixa): busca, categorias, peças, sacola fixa à direita (desktop) ou barra fixa + tela cheia (mobile), atalhos F2/F4/F6/F8/Esc, Enter seguro.
- **Vendas**: histórico por data, cliente ou número; consultar, trocar, devolver, reimprimir.
- **Estoque**: busca e grade de tamanhos (modelo × cor × tamanho); cadastrar peça, receber, contar (inventário), transferir, etiquetas Code 128.
- **Reservas**: vencem hoje, em aberto e atrasadas; provador, reserva e condicional/malinha.
- **Clientes**: busca por nome/telefone normalizado, histórico, tamanhos, créditos e parcelas (crediário opcional).
- **Caixa**: turno atual por terminal, abertura, suprimento, sangria, despesas, fechamento cego com contagem de notas/moedas, bloqueio de turno de ontem.
- **Hoje** (abertura padrão para gerência): resultado do dia, alertas acionáveis, curva ABC, ruptura, giro, margem, sugestão de compra.
- **Mais**: compras (pedidos/CSV/XLSX/XML NF-e), financeiro, comissões, fiscal (SC/PAF-NFC-e), relatórios, equipe/permissões, ajuda/suporte, assinatura SaaS, backup/recuperação e configuração inicial guiada (6 passos).

## Etapas de Entrega e 20 Cenários Obrigatórios

- **Etapa 1 • Balcão:** Autenticação, duas empresas isoladas, grade, entrada, abertura, venda de treinamento, baixa de estoque, histórico e fechamento persistentes.
- **Etapa 2 • Moda:** Leitor, etiquetas, busca, reserva, condicional, inventário, troca parcial, avaria e créditos.
- **Etapa 3 • Gestão:** Compras, importações, clientes, crediário, despesas, comissões, conciliação, relatórios e permissões.
- **Etapa 4 • Integrações:** Adaptadores de pagamento e fiscal, falhas ensaiadas, impressoras e análise dos requisitos para produção.
- **Etapa 5 • Operação:** Suporte, assinatura, alertas, recuperação, revisão de privacidade (LGPD), capacitação e ensaio de implantação.
- **Cenários obrigatórios:** Casos 01 a 20 definidos na especificação original e cobertos na suíte `tests/integration/cenarios-obrigatorios.test.ts` e `tests/e2e/balcao.spec.ts`.
