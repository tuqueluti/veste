# Matriz de Progresso e Rastreabilidade — Veste

> Última atualização: 31/12/2026 — todas as etapas 1 a 5 implementadas e verificadas em ambiente local/treinamento com PostgreSQL descartável e Chrome real.

| Etapa | Requisito / Módulo | Tela / Rota | Serviço / Banco | Teste / Evidência | Estado |
| --- | --- | --- | --- | --- | --- |
| 0 | Levantamento fiscal SC (SEF/SC, Ato DIAT 54/2026 e 62/2026, PAF-NFC-e v03.00.00) | `/fiscal`, `/configuracao-inicial` | `docs/fiscal-sc.md`, `config_fiscal` | Consulta oficial registrada em 31/12/2026; bloqueio de produção ativo | Concluído (homologação externa pendente) |
| 1 | Banco PostgreSQL multi-tenant + RLS (`veste_app`) + FKs compostas | — | `db/migrations/0001_init.sql`, `src/lib/db/client.ts` | `tests/integration/cenarios-obrigatorios.test.ts` (Caso 16 passou) | Concluído e testado |
| 1 | Autenticação, papéis, sessões revogáveis e aprovação gerencial independente | `/entrar`, `/mais?secao=equipe` | `src/lib/auth/session.ts`, `rbac.ts`, `crypto.ts` | Casos 16, 17, 18, 19 passaram | Concluído e testado |
| 1 | Cadastro em grade (modelo × cor × tamanho), saldo inicial e código com zero à esquerda | `/estoque` | `src/lib/services/catalogo.ts` | Casos 01 e 18 passaram | Concluído e testado |
| 1 | Frente de caixa (sacola fixa, leitor, atalhos, desconto, cobrança combinada, troco só em espécie) | `/vender` | `src/lib/services/vendas.ts` | Casos 03, 04, 05, 06, 13, 14 passaram + E2E Chrome | Concluído e testado |
| 1 | Turno de caixa (abertura, reforço, sangria, despesa, contagem cega, bloqueio turno de ontem) | `/caixa` | `src/lib/services/caixa.ts` | Casos 12 e 19 passaram + E2E Chrome | Concluído e testado |
| 2 | Etiquetas Code 128 vetoriais, busca acento-insensível e benchmark 10k | `/estoque`, `/vender` | `src/lib/domain/code128.ts`, `scripts/bench-catalogo.ts` | Leitura p95 `19,7 ms`, busca p95 `22,6 ms` (10.000+ variações) | Concluído e medido |
| 2 | Reservas, provador, conversão sem dupla baixa e condicional (malinha) | `/reservas` | `src/lib/services/reservas.ts` | Casos 02 e 10 passaram | Concluído e testado |
| 2 | Trocas em duas listas, rateio exato, mesmo preço, quarentena e créditos | `/vendas`, `/trocas` | `src/lib/services/trocas.ts` | Casos 07, 08, 09 e 19 passaram | Concluído e testado |
| 2 | Inventário cego com fotografia e transferências com `em_transito` | `/mais?secao=compras` | `src/lib/services/compras-inventario.ts` | Serviços + API + UI ativos | Concluído |
| 3 | Compras, importação CSV/XML NF-e sem XXE, idempotência e rollback | `/mais?secao=compras` | `src/lib/services/compras-inventario.ts` | Casos 13 e 20 passaram | Concluído e testado |
| 3 | Clientes, crediário opcional, parcelas e anonimização LGPD | `/clientes` | `src/lib/services/gestao-operacao.ts` | Caso 11 passou | Concluído e testado |
| 3 | Financeiro, conciliação, comissões, painel Hoje e exportação CSV segura | `/hoje`, `/mais?secao=relatorios` | `src/lib/services/gestao-operacao.ts`, `csv-safe.ts` | Testes unitários + API + UI | Concluído e testado |
| 4 | Adaptadores simulados de pagamento, fiscal SC e impressora + falhas ensaiadas | `/vender`, `/vendas`, `/fiscal` | `src/lib/integrations/` | Casos 13, 14 e 15 passaram | Concluído (simulado) |
| 5 | Suporte separado sem vendas, chamados, acesso revogável, assinatura, backup/restore e onboarding 6 passos | `/ajuda`, `/suporte`, `/configuracao-inicial` | `src/lib/db/backup.ts`, `scripts/db-backup.ts`, `gestao-operacao.ts` | Caso 17 passou | Concluído e testado |
