# Integrações Externas e Hardware de Balcão — Veste

> Todas as integrações externas rodam hoje com **adaptadores simulados auditáveis** identificados de forma permanente (`SIMULAÇÃO • SEM VALOR FISCAL` / `sem cobrança real`). Nenhuma credencial paga é exigida para rodar ou testar o projeto localmente.

## 1. Pagamentos (`src/lib/integrations/pagamentos.ts`)

- **Contrato:** `ProvedorPagamentoAdapter` com operações `processar`, `consultar` e `estornar`.
- **Adaptador atual:** `simuladoPagamentoAdapter` (`VESTE_PAGAMENTO_DRIVER=simulado`).
- **Falhas ensaiadas e testadas:**
  - `timeout_pos_aprovacao` (Caso 14): retorna status `incerto` com mensagem *"Estamos conferindo. Não cobre de novo."* e recupera o resultado real via `consultarRecuperarPagamento` sem cobrar duas vezes.
  - `webhook` repetido (Caso 13): deduplicação garantida por chave composta em `inbox_eventos`.
  - `recusado` e `indisponivel`: mantêm pagamentos parciais já aprovados protegidos para recuperação, complemento ou estorno assistido.
- **Ativação real (futuro):**
  1. Contratar adquirente/gateway Pix + TEF homologado.
  2. Implementar novo adaptador respeitando `ProvedorPagamentoAdapter` e configurar credenciais em cofre do servidor (jamais no navegador).
  3. Validar webhook assinado (HMAC/mTLS), conciliação de extrato e estorno parcial/integral em homologação antes de produção.

## 2. Emissão Fiscal SC (`src/lib/integrations/fiscal.ts`)

- **Contrato:** `emitirDocumentoFiscal` + `decidirModeloDocumento` (NFC-e vs NF-e por operação, destinatário e UF, nunca só pelo meio de pagamento).
- **Adaptador atual:** Simulador de treinamento/homologação com bloqueio explícito para `ambiente = 'producao'`.
- **Falhas ensaiadas e testadas:**
  - Rejeição cadastral pós-pagamento (Caso 15): mantém venda e pagamento vinculados, aponta a variação exata com erro (`varianteErroId`) e permite corrigir e retransmitir sem nova venda ou nova cobrança.
  - Indisponibilidade do autorizador: registra `resultado_incerto` sem ativar contingência off-line automaticamente.
- **Ativação real (SC):** Seguir integralmente `docs/fiscal-sc.md` (Ato DIAT 54/2026, ER PAF-NFC-e 03.00.00, credenciamento DTEC/SAT, Laudo LCL, CSC, certificado A1/A3 e validação contábil).

## 3. Hardware de Balcão (Windows, Leitores USB, Impressoras 58/80 mm e Etiquetadoras)

- **Leitor de código de barras USB (HID teclado):** Suportado nativamente no campo de busca (`F2`). O código enviado com `Enter` adiciona 1 unidade da peça exata na sacola e **nunca** dispara conclusão de cobrança ou exclusão por `Enter`.
- **Impressoras térmicas 58 mm / 80 mm (`src/lib/integrations/impressora.ts`):** Formatação de cupom adaptada a 32 colunas (58 mm) ou 44 colunas (80 mm), incluindo **comprovante de presente sem preços** e tolerância a impressora desligada (Caso 15).
- **Etiquetadoras (Code 128):** Geração vetorial SVG pura em `src/lib/domain/code128.ts` preservando zeros à esquerda, com visualização e impressão de teste na tela **Estoque**.
- **Nota de compatibilidade física:** Impressão silenciosa direta em porta USB/serial/ESC-POS ou ZPL no Windows (sem diálogo do navegador) requer um agente local instalado na máquina do caixa e testes presenciais nos modelos físicos da loja antes de prometer compatibilidade fechada.
