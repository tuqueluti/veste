# Levantamento Fiscal — Primeira Implantação em Santa Catarina (Araranguá/SC)

- **Data da consulta técnica:** 31/12/2026
- **Primeira unidade alvo:** Loja de roupas em Araranguá, Santa Catarina (UF: `SC`)
- **Estado atual do módulo fiscal no Veste:** **SIMULADO / BLOQUEADO PARA PRODUÇÃO** até validação por contador habilitado, credenciamento da desenvolvedora na SEF/SC e cumprimento dos requisitos de PAF-NFC-e aplicáveis.

## 1. Fontes Oficiais e Normativas Consultadas em 31/12/2026

1. **Página de NFC-e da SEF/SC:** `https://www.sef.sc.gov.br/saiba-mais/nfc-e-nota-fiscal-de-consumidor-eletronica`
2. **Ato DIAT nº 54/2026 (SEF/SC, set/2026):** `https://legislacao.sef.sc.gov.br/html/atos_diat/2026/atodiat_26_054.htm`
   - Instituiu a **Especificação de Requisitos do PAF-NFC-e versão 03.00.00**, revogando disposições anteriores (como o Ato DIAT 38/2020) e consolidando a substituição dos antigos TTDs (706/707/708/709) pela **Autorização de Uso de PAF-NFC-e** no SAT.
   - Estabeleceu o retorno da obrigatoriedade do **Laudo de Conformidade à Legislação (LCL)** emitido por Órgão Técnico Homologador credenciado (ex.: LTS), com regime transitório para sistemas novos até **30/07/2027** e cronograma escalonado para sistemas legados de **16/08/2027 a 30/11/2028**.
   - Determinou que **contratar API ou mensageria fiscal de terceiros não exime a empresa desenvolvedora** de adequar o aplicativo de frente de caixa e obter credenciamento/laudo perante a SEF/SC.
   - Regulamentou dossiê digital único em PDF (até 10 MB) assinado com e-CNPJ para envio ao `cadastropaf@sef.sc.gov.br` (complementado pelo **Ato DIAT nº 62/2026**, que atualizou o modelo de Termo de Compromisso do Anexo III).
   - Inclui requisitos de **Menu Fiscal**, regras para emissão de **NF-e no PDV** em vendas para CNPJ/produtor rural e adequações às notas técnicas de transição tributária (Reforma Tributária / IBS / CBS).
3. **Portais nacionais de leiaute e Notas Técnicas:**
   - NF-e: `https://www.nfe.fazenda.gov.br/portal/principal.aspx`
   - NFC-e (SVRS): `https://dfe-portal.svrs.rs.gov.br/Nfce`

## 2. Matriz de Responsabilidades Fiscais (Antes de Produção)

| Responsabilidade | Quem executa hoje (Treinamento) | Requisito obrigatório para Produção em SC | Estado |
| --- | --- | --- | --- |
| Aplicativo de PDV (PAF-NFC-e) | Veste (adaptador simulado) | Desenvolvedora credenciada no DTEC + SAT (`CEI – Manutenção de Autorização de Uso de PAF-NFC-e`) + aderência ER PAF-NFC-e 03.00.00 + LCL conforme prazo legal | **Pendente** |
| Arquitetura PDV × Nuvem | Web Next.js local/servidor | Validar na ER 03.00.00 os limites de operação em nuvem, integração recíproca com retaguarda, Menu Fiscal e eventual agente local Windows para assinatura/impressão | **Pendente de validação técnica** |
| Assinatura Digital (e-CNPJ A1/A3) | Simulada em memória | Certificado ICP-Brasil A1/A3 do estabelecimento em cofre seguro (ou HSM/agente local validado), jamais exposto ao navegador | **Pendente de credencial** |
| Transmissão SEFAZ/SVRS (NFC-e e NF-e) | Adaptador de teste `SimuladoFiscalAdapter` | Provedor/transmissor homologado em ambiente de homologação e depois produção, com vínculo ativo no SAT e CSC gerado pelo contribuinte | **Pendente** |
| Guarda legal de XML e Protocolos | Tabela `documentos_fiscais` + armazenamento local | Armazenamento privado imutável por no mínimo 5 anos + exercício vigente, backup testado e exportação íntegra ao contador | **Implementado estruturalmente; validar retenção em nuvem** |
| Contingência (Off-line / EPEC / FS-DA) | Bloqueada por padrão ("indisponibilidade explícita") | Verificar se a UF/regime autoriza contingência off-line NFC-e, prazos de transmissão (24h), série dedicada e impressão obrigatória; não ativar automaticamente por queda de internet | **Bloqueada por segurança** |
| Parametrização tributária (NCM, CFOP, CST/CSOSN, IBS/CBS) | Campos editáveis sem valores inventados | Preenchimento e validação formal pelo contador da loja de Araranguá conforme regime tributário real (Simples Nacional / Regime Normal) | **Pendente de validação contábil** |
| Pré-venda, Provador e Condicional | Rastreio operacional interno | Validar com contador e ER PAF-NFC-e 03.00.00 quais documentos auxiliares podem ser emitidos na loja e qual CFOP/NF-e de remessa em demonstração/consignação se aplica à saída física de condicional ("malinha") | **Pendente de validação fiscal** |

## 3. O que já está implementado na arquitetura do Veste

- Camada fiscal desacoplada (`src/lib/integrations/fiscal.ts`) que escolhe o tipo de documento (`NFCe` vs `NFe`) conforme operação, destinatário (CPF/CNPJ/consumidor final) e UF, nunca deduzindo documento apenas pelo meio de pagamento.
- Máquina de estados fiscal completa por documento: `pendente`, `enviado`, `resultado_incerto`, `autorizado`, `rejeitado`, `contingencia`, `cancelamento_pendente`, `cancelado`, `inutilizado`.
- Consulta obrigatória antes de retransmitir, sem reutilização indevida de série/número.
- Separação rígida entre `treinamento`, `homologacao` e `producao`: em treinamento toda impressão exibe `SIMULAÇÃO • SEM VALOR FISCAL`.
- Tratamento de rejeição pós-pagamento (Caso 15): o pagamento aprovado permanece vinculado à venda, nova cobrança é impedida, o item com pendência cadastral é apontado diretamente e o operador pode corrigir e retransmitir sem criar outra venda.
- Menu de configuração fiscal assistida com alerta de expiração de certificado, vigência de regras tributárias e checklist de requisitos de produção com responsável e evidência.

## 4. Bloqueadores para ativação em Produção

> **Atenção:** O Veste **NÃO está liberado para emissão fiscal em produção** até que todos os itens abaixo sejam concluídos e assinados pelo responsável técnico e pelo contador da loja:
> 1. Credenciamento da empresa desenvolvedora na SEF/SC (`cadastropaf@sef.sc.gov.br`, DTEC, SAT) e adequação auditada à ER PAF-NFC-e 03.00.00 (Ato DIAT 54/2026 + 62/2026).
> 2. Vinculação do CNPJ da loja de Araranguá no SAT e geração do CSC oficial.
> 3. Instalação segura do certificado digital da loja e teste bem-sucedido em ambiente de **homologação** da SEFAZ/SVRS com XML e DANFE validados.
> 4. Validação contábil das tabelas de NCM, CFOP, CSOSN/CST, alíquotas e regras de devolução/condicional.
> 5. Definição jurídica da política de trocas comerciais × direito de arrependimento/defeito (CDC).
