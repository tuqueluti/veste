-- Veste • Reversão controlada da Migração 0001
-- Uso restrito a ambiente de teste/desenvolvimento ou rollback planejado.

DROP TABLE IF EXISTS
  acessos_suporte_temporario, chamados_suporte, sacolas_rascunho, auditoria,
  outbox_eventos, inbox_eventos, chaves_idempotencia, documentos_fiscais, config_fiscal,
  lancamentos_comissao, regras_comissao, titulos_financeiros,
  transferencia_itens, transferencias, inventario_contagens, inventarios, lotes_entrada,
  baixas_crediario, parcelas_crediario, troca_itens_saida, troca_itens_retorno,
  trocas_devolucoes, creditos_cliente, tentativas_pagamento, venda_itens, vendas,
  eventos_caixa, turnos_caixa, condicional_itens, condicionais, reserva_itens, reservas,
  clientes, bloqueios_estoque, movimentos_estoque, saldos_estoque, locais_estoque,
  regras_promocao, historico_precos, variantes, modelos, fornecedores, grades,
  aprovacoes_gerenciais, sessoes, convites, vinculos_usuario, usuarios,
  terminais, lojas, empresas
CASCADE;

DROP FUNCTION IF EXISTS veste_empresa_atual();
DROP FUNCTION IF EXISTS veste_bypass_rls();
DELETE FROM schema_migrations WHERE version = '0001_init';
