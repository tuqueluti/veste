# Decisões Arquiteturais e Hipóteses — Veste

Registro vivo das decisões técnicas adotadas durante a construção do **Veste**, mantendo tudo configurável e seguro por padrão.

## ADR-001 • Stack TypeScript estrito + Next.js App Router + PostgreSQL real
- **Decisão:** Next.js 15 (App Router) + React 19 + TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`) + Tailwind CSS v4 + validação compartilhada com `zod` + PostgreSQL real.
- **Execução local sem credenciais pagas:** O módulo `src/lib/db/client.ts` abstrai o executor SQL sobre **dois drivers 100% PostgreSQL**:
  1. `pg` (`node-postgres`) quando `DATABASE_URL` aponta para PostgreSQL/Supabase externo (`postgresql://...`).
  2. `@electric-sql/pglite` (PostgreSQL real embutido em WASM, persistido em `.veste-data/pgdata` no servidor local e `memory://` descartável por cenário nos testes) quando `DATABASE_URL` não está configurada.
- **Consequência:** Os mesmos scripts SQL, migrações, FKs compostas, `CHECK`, `UNIQUE`, transações ACID e políticas de Row-Level Security (RLS) rodam localmente, nos testes automatizados e em PostgreSQL/Supabase de produção.

## ADR-002 • Isolamento multiempresa em profundidade (Defesa em 3 camadas)
1. **Banco de dados:** Toda tabela de negócio possui `empresa_id TEXT NOT NULL`, chaves únicas `(empresa_id, id)` e chaves estrangeiras compostas `(empresa_id, entidade_id)` que impedem fisicamente referências cruzadas entre lojas de empresas distintas.
2. **Row-Level Security (RLS):** Políticas `ENABLE ROW LEVEL SECURITY` e `FORCE ROW LEVEL SECURITY` avaliam `current_setting('app.current_empresa_id', true)` dentro de cada transação autenticada (`withTenantTransaction`). A role sem bypass (`veste_app`) não consegue ler ou gravar linhas de outra empresa mesmo em caso de erro de consulta.
3. **Servidor / API:** Sessão assinada em cookie `HttpOnly` (`SameSite=Lax`) vinculada à tabela `sessoes` revogável no banco. O servidor nunca aceita `empresa_id`, `preco`, `desconto`, `saldo` ou `operador` confiando no corpo enviado pelo cliente.

## ADR-003 • Dinheiro em centavos inteiros e rateio pelo maior resto
- Todos os valores monetários finais são armazenados em `BIGINT` (centavos inteiros).
- Percentuais e custos médios usam `NUMERIC(14,4)` ou aritmética inteira controlada.
- O rateio de descontos e parcelamentos (`src/lib/domain/money.ts`) usa o método do **maior resto (Hamilton)** com desempate determinístico por índice da linha/parcela (ex.: R$ 100,00 em 3x = R$ 33,34 + R$ 33,33 + R$ 33,33; Blusa R$ 89,90 + Jeans R$ 179,90 com 10% = R$ 8,99 + R$ 17,99 = R$ 26,98 de desconto total, deixando a blusa com valor líquido exato de R$ 80,91 para devolução ou troca futura).

## ADR-004 • Contabilidade de estoque por livro de movimentações e estados disjuntos
- Nenhum saldo é editado diretamente. Toda alteração grava um registro imutável em `movimentos_estoque` (com chave de idempotência, natureza fiscal/operacional, custo unitário preservado, autor e documento de origem) e atualiza a projeção transacional em `saldos_estoque`.
- Estados por variante e local:
  - `fisica_apta` (na loja, apta à venda)
  - `reservada` (subconjunto de `fisica_apta` comprometido por reserva ou provador)
  - `bloqueada` (subconjunto de `fisica_apta` sob bloqueio temporário de cobrança ou conferência)
  - `defeituosa` (quarentena, fora de `fisica_apta`)
  - `com_cliente` (condicional/malinha fora da loja, fora de `fisica_apta`)
  - `em_transito` (transferência expedida entre unidades, indisponível em origem e destino)
- Regra invariante verificada por `CHECK` no banco:
  - `disponivel = fisica_apta - reservada - bloqueada >= 0`
  - Ao converter uma reserva em cobrança/venda, o saldo move `reservada -> bloqueada -> baixa de fisica_apta`, nunca subtraindo duas vezes.
  - No acerto de condicional, a venda sai diretamente de `com_cliente` e o retorno volta para `fisica_apta` (ou `defeituosa`), nunca descontando novamente da arara.

## ADR-005 • Separação permanente de ambientes e integrações simuladas
- Cada empresa possui flag explícito de ambiente (`treinamento` | `homologacao` | `producao`) e indicador visual permanente na interface e nos comprovantes (`SIMULAÇÃO • SEM VALOR FISCAL`).
- Vendas de treinamento jamais são promovidas a lançamentos reais.
- Pagamentos integrados (Pix/TEF), emissão fiscal (NFC-e/NF-e) e impressão térmica usam contratos tipados (`src/lib/integrations/`) com adaptadores simulados auditáveis e bloqueio explícito para produção enquanto não houver credenciais e homologação validadas.

## ADR-006 • Fuso horário, datas e códigos
- Instantes (`criado_em`, `atualizado_em`, `pago_em`, `fechado_em`) são armazenados em UTC (`TIMESTAMPTZ`) e formatados para `America/Sao_Paulo` (`DD/MM/AAAA HH:mm`) na apresentação.
- Datas de vencimento e competência (`vencimento`, `data_referencia`) são armazenadas como `DATE` local (`YYYY-MM-DD`).
- Códigos internos e de barras (GTIN / EAN / Code 128) são armazenados como `TEXT` para preservar zeros à esquerda (`0078912345601`).

## ADR-007 • Identidade Visual Oficial Bella Veste — Moda Feminina & Masculina (Manual Edição 2026)
- **Paleta oficial (Prancha 09 — proporção 55% / 25% / 15% / 5%):**
  - *Marfim Atelier* (`#F5EFE8`) e papel algodão (`#FCF9F5`) como base nobre principal;
  - *Espresso Couture* (`#231815`) e *Obsidiana Noir* (`#111010`) como âncoras institucionais AAA;
  - *Greige Milano* (`#C9BEB2` / `#E2D7CA`) como ponte neutra entre a moda feminina e a masculina;
  - *Champagne Sutil* (`#B89768`) restrito a filetes, ícones sobre fundo escuro, hot-stamping e detalhes (respeitando a Regra 03 de contraste AA — nunca aplicado como texto pequeno sobre fundo claro);
  - *Conhaque Sela* (`#8C4A2F` / `#723A23`) e *Blush Veludo* (`#D8B8AE`) como acentos quentes acionáveis.
- **Modo escuro expansivo (`html.dark`):** alterna entre *Marfim Atelier* e *Espresso Couture / Obsidiana Noir* com onda circular via View Transitions API, preservando `.keep-light` em hangtags Code 128 e comprovantes térmicos.
- **Tipografia oficial (Prancha 10):** `Bodoni Moda` (`--font-display`, títulos e assinatura editorial *"Estilo, conforto e elegância"*), `Jost` (`--font-arch`, kickers e menus em caixa alta espaçada) e `Lato` (`--font-sans`, balcão PDV, fichas e valores `tabular-nums`).
- **Logos e materialidade (Pranchas 05–13):** vetores oficiais em curvas matemáticas em `public/marca/` (monograma entrelaçado **BV** sem contornos simulados, wordmark **BELLA VESTE**, assinatura horizontal, selo circular e padrão *Risca Atelier*), favicon oficial `src/app/icon.svg` e hangtag Code 128 com monograma **BV**.
- **Navegação e microinterações (`src/components/VesteMotion.tsx`):** barra lateral esquerda com módulos de operação e seção **Ativos da Loja**, ícones animados em GPU (`prefers-reduced-motion: reduce`) e as 10 transições interativas do dashboard e da sacola.
