# Diagrama de Dados e Isolamento Multiempresa — Veste

## Arquitetura de Segurança em 3 Camadas

1. **Chaves estrangeiras compostas `(empresa_id, entidade_id)`:** Toda tabela de negócio possui `empresa_id TEXT NOT NULL` e chave primária/única composta com `empresa_id`. O próprio PostgreSQL impede vincular uma venda, cliente ou estoque de uma loja a outra empresa.
2. **Row-Level Security (RLS) forçada via role `veste_app` (`NOBYPASSRLS`):** Dentro de `withTenantTx(empresaId)`, o banco executa `SET LOCAL ROLE veste_app` e `set_config('app.current_empresa_id', $1, true)`. Nenhuma consulta consegue ler ou alterar linhas de outra empresa mesmo em caso de bug na camada de aplicação.
3. **Integridade monetária e física no banco:** Valores monetários em centavos (`BIGINT`), quantidades inteiras (`INTEGER`), invariante físico `CHECK (fisica_apta - reservada - bloqueada >= 0)` em `saldos_estoque` e índice parcial único garantindo um único turno aberto por terminal.

## Diagrama Entidade-Relacionamento (Núcleo Operacional)

```mermaid
erDiagram
  empresas ||--o{ lojas : possui
  lojas ||--o{ terminais : possui
  lojas ||--o{ locais_estoque : possui
  empresas ||--o{ vinculos_usuario : vincula
  usuarios ||--o{ vinculos_usuario : participa
  usuarios ||--o{ sessoes : autentica

  empresas ||--o{ modelos : cataloga
  modelos ||--o{ variantes : gera_grade
  variantes ||--o{ saldos_estoque : controla
  variantes ||--o{ movimentos_estoque : rastreia
  variantes ||--o{ bloqueios_estoque : trava_cobranca

  clientes ||--o{ reservas : solicita
  reservas ||--o{ reserva_itens : reserva
  clientes ||--o{ condicionais : leva_malinha
  condicionais ||--o{ condicional_itens : controla_retorno

  terminais ||--o{ turnos_caixa : abre_turno
  turnos_caixa ||--o{ eventos_caixa : registra_gaveta
  turnos_caixa ||--o{ vendas : movimenta
  vendas ||--o{ venda_itens : snapshot_item
  vendas ||--o{ tentativas_pagamento : cobra
  vendas ||--o{ documentos_fiscais : emite
  vendas ||--o{ parcelas_crediario : financia
  vendas ||--o{ trocas_devolucoes : origina

  trocas_devolucoes ||--o{ troca_itens_retorno : recebe
  trocas_devolucoes ||--o{ troca_itens_saida : entrega
  trocas_devolucoes ||--o| creditos_cliente : gera_vale

  empresas ||--o{ lotes_entrada : importa
  empresas ||--o{ inventarios : conta
  empresas ||--o{ titulos_financeiros : gerencia
  empresas ||--o{ chaves_idempotencia : deduplica
  empresas ||--o{ auditoria : audita
```

## Política de Datas, Códigos e Dinheiro

- **Dinheiro:** Centavos inteiros (`BIGINT`). Rateios de desconto e parcelamentos pelo método do maior resto (`src/lib/domain/money.ts`).
- **Custos médios e tributos:** `NUMERIC(14,4)` no PostgreSQL.
- **Instantes:** `TIMESTAMPTZ` (UTC no banco, exibição `DD/MM/AAAA HH:mm` 24h em `America/Sao_Paulo`).
- **Vencimentos e competência:** `DATE` local (`YYYY-MM-DD`).
- **Códigos internos e barras:** `TEXT` para preservar zeros à esquerda (ex.: `0078912345601`).
