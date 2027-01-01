# Guia Técnico de Suporte, Recuperação, LGPD e Estrutura de Custos — Veste

## 1. Operação de Backup, Restauração e Reconciliação

- **Backup lógico consistente:** `pnpm db:backup [caminho.json]`
  - Exporta todas as tabelas de negócio em ordem de integridade referencial, **excluindo propositalmente a tabela `sessoes`** para impedir vazamento de tokens antigos após restauração.
- **Restauração em ambiente separado:** `pnpm db:restore <caminho.json>`
  - Limpa e restaura o banco respeitando chaves compostas e confirma `sessoesAtivas = 0`.
- **Metas sugeridas para produção (a formalizar em contrato):**
  - Frequência de backup: diário automático + PITR (Point-in-Time Recovery) do PostgreSQL gerenciado.
  - Retenção mínima: 30 dias operacionais + guarda legal de XMLs fiscais por no mínimo 5 anos + exercício vigente.
  - RPO alvo: até 5 minutos (com WAL archiving/PITR). RTO alvo: até 60 minutos.
  - Ensaio de restauração: trimestral em banco descartável, conferindo saldos de estoque, fechamentos de caixa e documentos fiscais.

## 2. Procedimentos de Contingência Operacional

| Incidente | Diagnóstico | Ação segura |
| --- | --- | --- |
| **Queda de internet na loja** | Banner "Sem conexão" no topo; erro `SEM_CONEXAO` nas APIs | Preservar rascunhos locais por usuário. Não finalizar vendas desconectadas em múltiplos terminais sem garantia de saldo único e regra fiscal SC validada. |
| **Pagamento incerto após timeout** | Tentativa em status `incerto` com dono e horário | Nunca cobrar novamente. Acionar **Consultar** na tela de cobrança ou conferir no painel do provedor antes de concluir ou estornar. |
| **Rejeição fiscal pós-pagamento** | Venda concluída + pagamento `pago` + fiscal `rejeitado` | Abrir variação apontada por `varianteErroId`, corrigir dado fiscal (ex.: NCM) e clicar em **Retransmitir fiscal**. |
| **Impressora desligada / sem papel** | Retorno `sucesso: false` com dados preservados | Trocar bobina/reconectar cabo e clicar em **2ª via** em **Vendas**. |
| **Certificado A1 próximo do vencimento** | Campo `certificado_expira_em` em **Fiscal** | Emitir renovação ICP-Brasil com pelo menos 30 dias de antecedência e atualizar no cofre do servidor. |
| **Divergência no extrato da maquininha** | Diferença entre `tentativas_pagamento` e extrato adquirente | Marcar liquidação como `divergente` ou `chargeback`, anexar protocolo da adquirente e abrir contestação sem apagar a venda. |

## 3. Privacidade e LGPD (Lei 13.709/2018 e Orientações ANPD)

- **Bases legais e separação de finalidades:**
  - Dados de identificação fiscal na venda (obrigação legal / execução de contrato) ficam separados de `aceite_whatsapp` e `aceite_marketing` (consentimento revogável).
  - Rascunhos locais do navegador são limpos ao clicar em **Sair do turno**; nenhuma chave administrativa ou credencial fiscal é entregue ao navegador.
- **Direitos do titular:** A gerência pode executar **Anonimizar (LGPD)** em **Clientes**, apagando nome, telefone, CPF/CNPJ, e-mail e observações pessoais enquanto mantém a integridade contábil e fiscal exigida por lei (com registro em `auditoria`).
- **Acesso do suporte da plataforma:** O painel `/suporte` mostra apenas saúde técnica, chamados sanitizados e assinatura. Acesso aos dados da loja depende de autorização explícita da loja com validade máxima (15–240 min), escopo de leitura e revogação imediata.

## 4. Estrutura de Custos Fixos e Variáveis (Sem Preços Inventados)

> **Importante:** Os valores monetários abaixo dependem de cotação vigente junto a cada fornecedor na data da contratação e não são estimados artificialmente aqui.

| Categoria | Item / Fornecedor | Natureza | Fator de escala |
| --- | --- | --- | --- |
| **Infraestrutura Web** | Hospedagem da aplicação (ex.: Vercel ou servidor próprio) | Fixo + Variável | Número de lojas, requisições e banda |
| **Banco e Arquivos** | PostgreSQL gerenciado + Storage privado (ex.: Supabase/RDS) | Fixo + Variável | Volume de dados, backups PITR e armazenamento de fotos/XML |
| **Fiscal SC (Obrigatório)** | Credenciamento SEF/SC (DARE estadual), Órgão Técnico Homologador (Laudo LCL PAF-NFC-e) e eventual provedor transmissor | Fixo (homologação) + Variável (por CNPJ/filial) | Por desenvolvedora (LCL) e por loja/CNPJ emissor |
| **Certificado Digital** | Certificado ICP-Brasil e-CNPJ A1/A3 (desenvolvedora + cada loja) | Fixo anual | Por CNPJ ativo |
| **Pagamentos** | Taxas de Pix integrado, débito, crédito à vista/parcelado e TEF | Variável (% ou tarifa fixa por transação) | Volume transacionado (TPV) por loja |
| **Hardware da Loja** | Leitor USB, impressora térmica 58/80 mm, etiquetadora e bobinas/etiquetas | Fixo inicial + insumos variáveis | Por caixa/terminal e volume de peças recebidas |
| **Assessoria** | Contador fiscal (SC) e revisão jurídica (CDC/LGPD) | Fixo / sob demanda | Implantação e acompanhamento regulatório |
