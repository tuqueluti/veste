# Veste • Sistema para Loja de Roupas

Aplicação web executável em português do Brasil para operação de balcão, estoque por grade de moda (modelo × cor × tamanho), reservas, provador, condicional (malinha), trocas com rateio exato em centavos, crediário opcional, fechamento cego de caixa, relatórios gerenciais e preparação fiscal para Santa Catarina (primeira loja em **Araranguá/SC**).

## Requisitos de ambiente

- Node.js 22+
- `pnpm` 10+
- **Zero credenciais pagas para rodar localmente:** por padrão, se `DATABASE_URL` estiver vazia, o Veste executa **PostgreSQL real embutido via `@electric-sql/pglite`** persistido em `.veste-data/pgdata`. Quando `DATABASE_URL=postgresql://...` for informada, utiliza o mesmo esquema SQL, migrações e políticas RLS no PostgreSQL/Supabase externo via `pg`.

## Como instalar e executar

```bash
# 1. Instalar dependências
pnpm install

# 2. Aplicar migrações SQL no PostgreSQL
pnpm db:migrate

# 3. Popular ambiente de treinamento (Araranguá/SC + 2ª empresa isolada)
pnpm db:seed

# 4. Iniciar servidor de desenvolvimento
pnpm dev
```

Acesse `http://localhost:3000`. Na tela inicial, clique em **Experimentar com peças fictícias** (entra como Juliana Costa — Caixa, abrindo direto em **Vender**) ou **Configurar minha loja** (assistente em 6 passos).

### Contas de treinamento (Senha padrão: `Veste@2026` · PIN gerência: `4321`)

- **Caixa:** `juliana@vesteararangua.exemplo` (abre em `/vender`)
- **Vendedora:** `bia@vesteararangua.exemplo` (abre em `/vender`)
- **Gerente:** `rafaela@vesteararangua.exemplo` (abre em `/hoje`)
- **Proprietária:** `camila@vesteararangua.exemplo` (abre em `/hoje`)
- **Estoquista:** `lucas@vesteararangua.exemplo` (abre em `/estoque`)
- **Empresa vizinha isolada (Casa Atlântico):** `dona@casaatlantico.exemplo`
- **Suporte da plataforma (sem vendas):** `suporte@veste.plataforma`

## Comandos do repositório

| Comando | O que faz |
| --- | --- |
| `pnpm dev` | Servidor de desenvolvimento em `http://localhost:3000` |
| `pnpm typecheck` | Verificação TypeScript estrita (`tsc --noEmit`) |
| `pnpm build` | Build otimizado de produção Next.js |
| `pnpm start` | Executa build de produção |
| `pnpm db:migrate` | Aplica migrações pendentes (`db/migrations/*.sql`) |
| `pnpm db:rollback` | Reverte última migração (`db/migrations/*.down.sql`) |
| `pnpm db:seed` | Popula ambiente de treinamento (idempotente) |
| `pnpm db:reset-treinamento` | Limpa e recria apenas empresas marcadas como `treinamento` |
| `pnpm db:backup` | Exporta snapshot lógico JSON excluindo `sessoes` |
| `pnpm db:restore <arquivo>` | Restaura snapshot lógico em banco limpo com `0` sessões ativas |
| `pnpm test` | Roda testes unitários + os 20 cenários obrigatórios em PostgreSQL descartável |
| `pnpm test:e2e` | Roda testes ponta a ponta no Chrome real (1366×768, 390×844 e 320px) |
| `pnpm bench:catalogo` | Mede p95 de leitura exata e busca em catálogo com 10.000+ variações |

## Medições reais (Prova de Simplicidade)

- **Hardware de referência:** Windows 11 Pro x64, Intel Core i5-12600KF, 32 GB DDR5, banco PostgreSQL local (PGlite) com **10.000+ variações**.
- **Leitura exata de etiqueta p95:** `19,7 ms` (meta `< 200 ms`).
- **Busca por termos no catálogo p95:** `22,6 ms` (meta `< 500 ms`).
- **Teste com pessoas reais (usuária inédita no balcão):** **a medir** presencialmente com a equipe da loja em Araranguá/SC (não simulamos nem inventamos resultado humano).

## Documentação incluída

- [docs/escopo.md](docs/escopo.md) — Referência de escopo preservada
- [docs/progresso.md](docs/progresso.md) — Matriz requisito × tela × serviço × teste × evidência
- [docs/decisoes.md](docs/decisoes.md) — Decisões arquiteturais (ADRs)
- [docs/diagrama-dados.md](docs/diagrama-dados.md) — Diagrama ER e isolamento multiempresa com RLS
- [docs/fiscal-sc.md](docs/fiscal-sc.md) — Levantamento fiscal SEF/SC (Ato DIAT 54/2026 e PAF-NFC-e v03.00.00)
- [docs/integracoes.md](docs/integracoes.md) — Contratos externos, falhas ensaiadas e hardware
- [docs/manual-operacao.md](docs/manual-operacao.md) — Manual curto da vendedora e da gerente
- [docs/guia-suporte-recuperacao.md](docs/guia-suporte-recuperacao.md) — Suporte, backup/restore, LGPD e estrutura de custos

## Estado de prontidão (Transparência obrigatória)

> **Este sistema NÃO está liberado para produção fiscal/financeira real.**
> - **O que funciona e foi testado:** Todas as 5 etapas em modo local/treinamento, os 20 cenários obrigatórios em PostgreSQL descartável com RLS real (`veste_app`), build de produção, benchmark de 10 mil variações e fluxos E2E no Chrome.
> - **O que permanece simulado:** Pagamentos integrados Pix/Cartão, emissão fiscal NFC-e/NF-e (`SIMULAÇÃO • SEM VALOR FISCAL`) e impressão térmica direta.
> - **Bloqueadores para produção:** Credenciamento da desenvolvedora na SEF/SC (Ato DIAT 54/2026, DTEC, SAT, Laudo LCL), certificado ICP-Brasil + CSC da loja, validação tributária pelo contador, revisão jurídica da política de trocas/CDC, credenciais de pagamento real e testes físicos em impressoras/leitores da loja.
