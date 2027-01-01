-- Veste • Migração 0001: Esquema multiempresa completo com FKs compostas e RLS
-- Compatível com PostgreSQL 16+ (Supabase/RDS) e PGlite (PostgreSQL embutido local)

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Helpers de contexto de tenant para Row-Level Security
CREATE OR REPLACE FUNCTION veste_empresa_atual() RETURNS TEXT
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.current_empresa_id', true), '')
$$;

CREATE OR REPLACE FUNCTION veste_bypass_rls() RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(current_setting('app.bypass_rls', true), 'off') = 'on'
$$;

-- ============================================================================
-- 1. ACESSO, EMPRESAS, UNIDADES, USUÁRIOS E SUPORTE
-- ============================================================================

CREATE TABLE empresas (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  nome_fantasia TEXT NOT NULL,
  cnpj TEXT,
  cidade TEXT NOT NULL DEFAULT 'Araranguá',
  uf CHAR(2) NOT NULL DEFAULT 'SC',
  moeda CHAR(3) NOT NULL DEFAULT 'BRL',
  fuso_horario TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  ambiente TEXT NOT NULL DEFAULT 'treinamento' CHECK (ambiente IN ('treinamento', 'homologacao', 'producao')),
  plano TEXT NOT NULL DEFAULT 'boutique',
  status_assinatura TEXT NOT NULL DEFAULT 'teste' CHECK (status_assinatura IN ('teste', 'ativa', 'aviso_vencimento', 'inadimplente', 'cancelada')),
  assinatura_vence_em DATE,
  limite_desconto_vendedor_bps INTEGER NOT NULL DEFAULT 500 CHECK (limite_desconto_vendedor_bps >= 0 AND limite_desconto_vendedor_bps <= 10000),
  limite_desconto_caixa_bps INTEGER NOT NULL DEFAULT 500 CHECK (limite_desconto_caixa_bps >= 0 AND limite_desconto_caixa_bps <= 10000),
  limite_diferenca_caixa_centavos BIGINT NOT NULL DEFAULT 1000 CHECK (limite_diferenca_caixa_centavos >= 0),
  prazo_troca_dias INTEGER NOT NULL DEFAULT 30 CHECK (prazo_troca_dias >= 0),
  politica_troca_mesmo_preco BOOLEAN NOT NULL DEFAULT TRUE,
  politica_acumular_promocoes BOOLEAN NOT NULL DEFAULT FALSE,
  crediario_habilitado BOOLEAN NOT NULL DEFAULT TRUE,
  onboarding_passo INTEGER NOT NULL DEFAULT 1,
  onboarding_concluido BOOLEAN NOT NULL DEFAULT FALSE,
  atalhos_json JSONB NOT NULL DEFAULT '{"buscar":"F2","cliente":"F4","desconto":"F6","cobrar":"F8","voltar":"Escape"}'::jsonb,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE lojas (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  nome TEXT NOT NULL,
  codigo TEXT NOT NULL,
  endereco TEXT,
  cidade TEXT NOT NULL DEFAULT 'Araranguá',
  uf CHAR(2) NOT NULL DEFAULT 'SC',
  telefone TEXT,
  ativa BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, codigo)
);

CREATE TABLE terminais (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  codigo TEXT NOT NULL,
  impressora_largura_mm INTEGER NOT NULL DEFAULT 80 CHECK (impressora_largura_mm IN (58, 80)),
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, loja_id, codigo),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id)
);

CREATE TABLE usuarios (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  pin_aprovacao_hash TEXT,
  suporte_plataforma BOOLEAN NOT NULL DEFAULT FALSE,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  tentativas_login INTEGER NOT NULL DEFAULT 0,
  bloqueado_ate TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE vinculos_usuario (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  loja_id TEXT,
  papel TEXT NOT NULL CHECK (papel IN ('vendedor', 'caixa', 'estoquista', 'gerente', 'proprietario', 'contabilidade', 'suporte')),
  permissoes_extras JSONB NOT NULL DEFAULT '[]'::jsonb,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, usuario_id),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id)
);

CREATE TABLE convites (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  email TEXT NOT NULL,
  nome TEXT NOT NULL,
  papel TEXT NOT NULL CHECK (papel IN ('vendedor', 'caixa', 'estoquista', 'gerente', 'proprietario', 'contabilidade')),
  loja_id TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  expira_em TIMESTAMPTZ NOT NULL,
  aceito_em TIMESTAMPTZ,
  criado_por TEXT NOT NULL REFERENCES usuarios(id),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id)
);

CREATE TABLE sessoes (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  empresa_id TEXT REFERENCES empresas(id),
  loja_id TEXT,
  terminal_id TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  modo_suporte BOOLEAN NOT NULL DEFAULT FALSE,
  acesso_suporte_id TEXT,
  revogada_em TIMESTAMPTZ,
  expira_em TIMESTAMPTZ NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ultimo_uso_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE aprovacoes_gerenciais (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  tipo TEXT NOT NULL,
  entidade_tipo TEXT NOT NULL,
  entidade_id TEXT NOT NULL,
  solicitado_por TEXT NOT NULL REFERENCES usuarios(id),
  aprovado_por TEXT NOT NULL REFERENCES usuarios(id),
  motivo TEXT NOT NULL,
  valor_anterior TEXT,
  valor_posterior TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id)
);

-- ============================================================================
-- 2. CATÁLOGO DE MODA (GRADES, MODELOS, VARIANTES, PROMOÇÕES)
-- ============================================================================

CREATE TABLE grades (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('letras', 'numerica_roupa', 'calcados', 'infantil', 'unico', 'personalizada')),
  tamanhos_json JSONB NOT NULL,
  ativa BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, nome)
);

CREATE TABLE fornecedores (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  nome TEXT NOT NULL,
  cnpj TEXT,
  contato TEXT,
  telefone TEXT,
  email TEXT,
  prazo_entrega_dias INTEGER NOT NULL DEFAULT 7 CHECK (prazo_entrega_dias >= 0),
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id)
);

CREATE TABLE modelos (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  referencia TEXT NOT NULL,
  nome TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT 'Geral',
  marca TEXT,
  colecao TEXT,
  temporada TEXT,
  fornecedor_id TEXT,
  grade_id TEXT,
  preco_base_centavos BIGINT NOT NULL CHECK (preco_base_centavos >= 0),
  preco_promocional_centavos BIGINT CHECK (preco_promocional_centavos IS NULL OR preco_promocional_centavos >= 0),
  custo_medio_centavos NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (custo_medio_centavos >= 0),
  margem_pendente BOOLEAN NOT NULL DEFAULT FALSE,
  composicao TEXT,
  ncm TEXT,
  origem_fiscal TEXT DEFAULT '0',
  unidade_comercial TEXT NOT NULL DEFAULT 'UN',
  cest TEXT,
  cfop_padrao TEXT,
  csosn_cst TEXT,
  foto_principal TEXT,
  situacao TEXT NOT NULL DEFAULT 'ativo' CHECK (situacao IN ('rascunho', 'ativo', 'arquivado')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, referencia),
  FOREIGN KEY (empresa_id, fornecedor_id) REFERENCES fornecedores(empresa_id, id),
  FOREIGN KEY (empresa_id, grade_id) REFERENCES grades(empresa_id, id)
);

CREATE TABLE variantes (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  modelo_id TEXT NOT NULL,
  cor_nome TEXT NOT NULL,
  cor_hex TEXT NOT NULL DEFAULT '#1C2024',
  tamanho TEXT NOT NULL,
  ordem_tamanho INTEGER NOT NULL DEFAULT 0,
  caracteristica TEXT NOT NULL DEFAULT '',
  codigo_interno TEXT NOT NULL,
  codigo_barras TEXT,
  preco_centavos BIGINT NOT NULL CHECK (preco_centavos >= 0),
  custo_centavos NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (custo_centavos >= 0),
  estoque_minimo INTEGER NOT NULL DEFAULT 1 CHECK (estoque_minimo >= 0),
  localizacao_padrao TEXT NOT NULL DEFAULT 'Arara principal',
  foto_url TEXT,
  fabricada BOOLEAN NOT NULL DEFAULT TRUE,
  ativa BOOLEAN NOT NULL DEFAULT TRUE,
  busca_normalizada TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, codigo_interno),
  UNIQUE (empresa_id, modelo_id, cor_nome, tamanho, caracteristica),
  FOREIGN KEY (empresa_id, modelo_id) REFERENCES modelos(empresa_id, id)
);

CREATE UNIQUE INDEX idx_variantes_barras_unique
  ON variantes (empresa_id, codigo_barras)
  WHERE codigo_barras IS NOT NULL AND codigo_barras <> '';

CREATE INDEX idx_variantes_empresa_busca ON variantes (empresa_id, busca_normalizada);
CREATE INDEX idx_variantes_empresa_modelo ON variantes (empresa_id, modelo_id, ordem_tamanho);
CREATE INDEX idx_variantes_empresa_tamanho ON variantes (empresa_id, tamanho);

CREATE TABLE historico_precos (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  preco_anterior_centavos BIGINT NOT NULL,
  preco_novo_centavos BIGINT NOT NULL,
  motivo TEXT NOT NULL,
  alterado_por TEXT NOT NULL REFERENCES usuarios(id),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, variante_id) REFERENCES variantes(empresa_id, id)
);

CREATE TABLE regras_promocao (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('leve_x_por_y', 'desconto_segunda_peca', 'percentual_categoria', 'cupom_fixo')),
  codigo_cupom TEXT,
  categoria_alvo TEXT,
  quantidade_minima INTEGER NOT NULL DEFAULT 1,
  valor_alvo_centavos BIGINT,
  desconto_bps INTEGER,
  acumulavel BOOLEAN NOT NULL DEFAULT FALSE,
  inicio_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fim_em TIMESTAMPTZ,
  ativa BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id)
);

-- ============================================================================
-- 3. ESTOQUE, LIVRO DE MOVIMENTAÇÕES, RESERVAS, CONDICIONAL, INVENTÁRIO
-- ============================================================================

CREATE TABLE locais_estoque (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'loja' CHECK (tipo IN ('loja', 'deposito', 'vitrine', 'quarentena')),
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, loja_id, nome),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id)
);

CREATE TABLE saldos_estoque (
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  local_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  fisica_apta INTEGER NOT NULL DEFAULT 0 CHECK (fisica_apta >= 0),
  reservada INTEGER NOT NULL DEFAULT 0 CHECK (reservada >= 0),
  bloqueada INTEGER NOT NULL DEFAULT 0 CHECK (bloqueada >= 0),
  defeituosa INTEGER NOT NULL DEFAULT 0 CHECK (defeituosa >= 0),
  com_cliente INTEGER NOT NULL DEFAULT 0 CHECK (com_cliente >= 0),
  em_transito INTEGER NOT NULL DEFAULT 0 CHECK (em_transito >= 0),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, loja_id, local_id, variante_id),
  CHECK (fisica_apta - reservada - bloqueada >= 0),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, local_id) REFERENCES locais_estoque(empresa_id, id),
  FOREIGN KEY (empresa_id, variante_id) REFERENCES variantes(empresa_id, id)
);

CREATE INDEX idx_saldos_empresa_variante ON saldos_estoque (empresa_id, variante_id);

CREATE TABLE movimentos_estoque (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  local_origem_id TEXT,
  local_destino_id TEXT,
  variante_id TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  natureza TEXT NOT NULL CHECK (natureza IN (
    'saldo_inicial', 'entrada_compra', 'devolucao_fornecedor',
    'venda', 'devolucao_cliente', 'troca_retorno', 'troca_saida',
    'reserva_criada', 'reserva_liberada', 'reserva_convertida',
    'bloqueio_cobranca', 'bloqueio_liberado',
    'condicional_saida', 'condicional_retorno', 'condicional_venda',
    'avaria_quarentena', 'quarentena_liberada', 'perda', 'brinde', 'uso_interno',
    'transferencia_expedicao', 'transferencia_recebimento',
    'ajuste_inventario_entrada', 'ajuste_inventario_saida', 'estorno'
  )),
  saldo_anterior INTEGER NOT NULL,
  saldo_final INTEGER NOT NULL,
  custo_unitario_centavos NUMERIC(14,4) NOT NULL DEFAULT 0,
  motivo TEXT NOT NULL,
  documento_tipo TEXT,
  documento_id TEXT,
  autor_id TEXT NOT NULL REFERENCES usuarios(id),
  chave_idempotencia TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, local_origem_id) REFERENCES locais_estoque(empresa_id, id),
  FOREIGN KEY (empresa_id, local_destino_id) REFERENCES locais_estoque(empresa_id, id),
  FOREIGN KEY (empresa_id, variante_id) REFERENCES variantes(empresa_id, id)
);

CREATE UNIQUE INDEX idx_movimentos_idemp
  ON movimentos_estoque (empresa_id, chave_idempotencia)
  WHERE chave_idempotencia IS NOT NULL;
CREATE INDEX idx_movimentos_variante_data ON movimentos_estoque (empresa_id, variante_id, criado_em DESC);

CREATE TABLE bloqueios_estoque (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  local_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  origem_tipo TEXT NOT NULL CHECK (origem_tipo IN ('cobranca', 'conferencia', 'reserva_conversao')),
  origem_id TEXT NOT NULL,
  origem_reserva_item_id TEXT,
  status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'consumido', 'liberado', 'expirado')),
  operador_id TEXT NOT NULL REFERENCES usuarios(id),
  expira_em TIMESTAMPTZ NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, local_id) REFERENCES locais_estoque(empresa_id, id),
  FOREIGN KEY (empresa_id, variante_id) REFERENCES variantes(empresa_id, id)
);

-- ============================================================================
-- 4. CLIENTES, CRÉDITOS, RESERVAS, PROVADOR E CONDICIONAL
-- ============================================================================

CREATE TABLE clientes (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  nome TEXT NOT NULL,
  telefone TEXT,
  telefone_normalizado TEXT,
  cpf_cnpj TEXT,
  email TEXT,
  tamanhos_preferidos TEXT,
  observacoes TEXT,
  aceite_whatsapp BOOLEAN NOT NULL DEFAULT FALSE,
  aceite_marketing BOOLEAN NOT NULL DEFAULT FALSE,
  limite_crediario_centavos BIGINT NOT NULL DEFAULT 0 CHECK (limite_crediario_centavos >= 0),
  anonimizado_em TIMESTAMPTZ,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id)
);

CREATE INDEX idx_clientes_empresa_nome ON clientes (empresa_id, nome);
CREATE INDEX idx_clientes_empresa_tel ON clientes (empresa_id, telefone_normalizado);

CREATE TABLE reservas (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  local_id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('reserva', 'provador')),
  codigo_curto TEXT NOT NULL,
  cliente_id TEXT,
  nome_contato TEXT NOT NULL,
  telefone_contato TEXT,
  responsavel_id TEXT NOT NULL REFERENCES usuarios(id),
  sinal_centavos BIGINT NOT NULL DEFAULT 0 CHECK (sinal_centavos >= 0),
  validade_em TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa', 'convertida', 'liberada', 'expirada')),
  observacoes TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, codigo_curto),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, local_id) REFERENCES locais_estoque(empresa_id, id),
  FOREIGN KEY (empresa_id, cliente_id) REFERENCES clientes(empresa_id, id)
);

CREATE TABLE reserva_itens (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  reserva_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  quantidade_convertida INTEGER NOT NULL DEFAULT 0 CHECK (quantidade_convertida >= 0),
  quantidade_liberada INTEGER NOT NULL DEFAULT 0 CHECK (quantidade_liberada >= 0),
  preco_referencia_centavos BIGINT NOT NULL,
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, reserva_id) REFERENCES reservas(empresa_id, id),
  FOREIGN KEY (empresa_id, variante_id) REFERENCES variantes(empresa_id, id)
);

CREATE TABLE condicionais (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  local_id TEXT NOT NULL,
  codigo TEXT NOT NULL,
  cliente_id TEXT NOT NULL,
  vendedor_id TEXT NOT NULL REFERENCES usuarios(id),
  data_retorno_prevista DATE NOT NULL,
  termo_entrega TEXT NOT NULL,
  documento_auxiliar_ref TEXT,
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'parcial', 'encerrada')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, codigo),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, local_id) REFERENCES locais_estoque(empresa_id, id),
  FOREIGN KEY (empresa_id, cliente_id) REFERENCES clientes(empresa_id, id)
);

CREATE TABLE condicional_itens (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  condicional_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  quantidade_enviada INTEGER NOT NULL CHECK (quantidade_enviada > 0),
  quantidade_vendida INTEGER NOT NULL DEFAULT 0 CHECK (quantidade_vendida >= 0),
  quantidade_devolvida INTEGER NOT NULL DEFAULT 0 CHECK (quantidade_devolvida >= 0),
  quantidade_avariada INTEGER NOT NULL DEFAULT 0 CHECK (quantidade_avariada >= 0),
  preco_referencia_centavos BIGINT NOT NULL,
  CHECK (quantidade_vendida + quantidade_devolvida + quantidade_avariada <= quantidade_enviada),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, condicional_id) REFERENCES condicionais(empresa_id, id),
  FOREIGN KEY (empresa_id, variante_id) REFERENCES variantes(empresa_id, id)
);

-- ============================================================================
-- 5. TURNOS DE CAIXA, VENDAS, PAGAMENTOS, TROCAS, CRÉDITOS E CREDIÁRIO
-- ============================================================================

CREATE TABLE turnos_caixa (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  terminal_id TEXT NOT NULL,
  operador_id TEXT NOT NULL REFERENCES usuarios(id),
  data_referencia DATE NOT NULL,
  fundo_abertura_centavos BIGINT NOT NULL CHECK (fundo_abertura_centavos >= 0),
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'fechado')),
  aberto_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fechado_em TIMESTAMPTZ,
  esperado_especie_centavos BIGINT,
  contado_especie_centavos BIGINT,
  diferenca_especie_centavos BIGINT,
  contagem_notas_json JSONB,
  justificativa_diferenca TEXT,
  aprovado_por TEXT REFERENCES usuarios(id),
  resumo_fechamento_json JSONB,
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, terminal_id) REFERENCES terminais(empresa_id, id)
);

CREATE UNIQUE INDEX idx_turnos_ativo_terminal
  ON turnos_caixa (empresa_id, terminal_id)
  WHERE status = 'aberto';

CREATE TABLE eventos_caixa (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  turno_id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN (
    'abertura', 'venda_especie', 'suprimento', 'sangria',
    'despesa_gaveta', 'recebimento_parcela', 'devolucao_especie',
    'sinal_reserva', 'transferencia_operador'
  )),
  valor_centavos BIGINT NOT NULL CHECK (valor_centavos >= 0),
  sinal INTEGER NOT NULL CHECK (sinal IN (-1, 0, 1)),
  motivo TEXT NOT NULL,
  documento_tipo TEXT,
  documento_id TEXT,
  operador_id TEXT NOT NULL REFERENCES usuarios(id),
  chave_idempotencia TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, turno_id) REFERENCES turnos_caixa(empresa_id, id)
);

CREATE UNIQUE INDEX idx_eventos_caixa_idemp
  ON eventos_caixa (empresa_id, chave_idempotencia)
  WHERE chave_idempotencia IS NOT NULL;

CREATE TABLE vendas (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  local_id TEXT NOT NULL,
  terminal_id TEXT NOT NULL,
  turno_id TEXT NOT NULL,
  numero_sequencial INTEGER NOT NULL,
  canal TEXT NOT NULL DEFAULT 'balcao' CHECK (canal IN ('balcao', 'condicional', 'whatsapp', 'online')),
  ambiente TEXT NOT NULL DEFAULT 'treinamento' CHECK (ambiente IN ('treinamento', 'homologacao', 'producao')),
  cliente_id TEXT,
  vendedor_id TEXT NOT NULL REFERENCES usuarios(id),
  vendedor_secundario_id TEXT REFERENCES usuarios(id),
  operador_caixa_id TEXT NOT NULL REFERENCES usuarios(id),
  reserva_origem_id TEXT,
  condicional_origem_id TEXT,
  status_venda TEXT NOT NULL DEFAULT 'em_cobranca' CHECK (status_venda IN ('rascunho', 'em_cobranca', 'concluida', 'cancelada')),
  status_pagamento TEXT NOT NULL DEFAULT 'pendente' CHECK (status_pagamento IN ('pendente', 'parcial', 'incerto', 'pago', 'estornado')),
  status_fiscal TEXT NOT NULL DEFAULT 'pendente' CHECK (status_fiscal IN ('nao_aplicavel', 'pendente', 'enviado', 'resultado_incerto', 'autorizado', 'rejeitado', 'contingencia', 'cancelamento_pendente', 'cancelado')),
  subtotal_centavos BIGINT NOT NULL CHECK (subtotal_centavos >= 0),
  desconto_total_centavos BIGINT NOT NULL DEFAULT 0 CHECK (desconto_total_centavos >= 0),
  total_centavos BIGINT NOT NULL CHECK (total_centavos >= 0),
  troco_centavos BIGINT NOT NULL DEFAULT 0 CHECK (troco_centavos >= 0),
  motivo_desconto TEXT,
  aprovacao_desconto_id TEXT,
  politica_troca_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  observacoes TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  concluida_em TIMESTAMPTZ,
  cancelada_em TIMESTAMPTZ,
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, loja_id, numero_sequencial),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, local_id) REFERENCES locais_estoque(empresa_id, id),
  FOREIGN KEY (empresa_id, terminal_id) REFERENCES terminais(empresa_id, id),
  FOREIGN KEY (empresa_id, turno_id) REFERENCES turnos_caixa(empresa_id, id),
  FOREIGN KEY (empresa_id, cliente_id) REFERENCES clientes(empresa_id, id),
  FOREIGN KEY (empresa_id, reserva_origem_id) REFERENCES reservas(empresa_id, id),
  FOREIGN KEY (empresa_id, condicional_origem_id) REFERENCES condicionais(empresa_id, id)
);

CREATE INDEX idx_vendas_empresa_data ON vendas (empresa_id, criado_em DESC);
CREATE INDEX idx_vendas_empresa_turno ON vendas (empresa_id, turno_id);

CREATE TABLE venda_itens (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  venda_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  ordem INTEGER NOT NULL,
  referencia_snapshot TEXT NOT NULL,
  nome_snapshot TEXT NOT NULL,
  cor_snapshot TEXT NOT NULL,
  tamanho_snapshot TEXT NOT NULL,
  codigo_interno_snapshot TEXT NOT NULL,
  foto_snapshot TEXT,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  quantidade_devolvida INTEGER NOT NULL DEFAULT 0 CHECK (quantidade_devolvida >= 0 AND quantidade_devolvida <= quantidade),
  preco_tabela_centavos BIGINT NOT NULL,
  preco_aplicado_centavos BIGINT NOT NULL,
  desconto_item_centavos BIGINT NOT NULL DEFAULT 0,
  desconto_rateado_centavos BIGINT NOT NULL DEFAULT 0,
  total_liquido_centavos BIGINT NOT NULL,
  valor_unitario_liquido_centavos BIGINT NOT NULL,
  rateio_unidades_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  custo_unitario_snapshot NUMERIC(14,4) NOT NULL DEFAULT 0,
  motivo_preco_manual TEXT,
  regra_promocao_nome TEXT,
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, venda_id) REFERENCES vendas(empresa_id, id),
  FOREIGN KEY (empresa_id, variante_id) REFERENCES variantes(empresa_id, id)
);

CREATE TABLE tentativas_pagamento (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  venda_id TEXT,
  troca_id TEXT,
  meio TEXT NOT NULL CHECK (meio IN ('dinheiro', 'pix_manual', 'pix_integrado', 'debito_externo', 'credito_externo', 'cartao_integrado', 'credito_loja', 'crediario')),
  valor_centavos BIGINT NOT NULL CHECK (valor_centavos > 0),
  valor_recebido_centavos BIGINT NOT NULL CHECK (valor_recebido_centavos >= valor_centavos),
  troco_centavos BIGINT NOT NULL DEFAULT 0 CHECK (troco_centavos >= 0),
  parcelas INTEGER NOT NULL DEFAULT 1 CHECK (parcelas >= 1 AND parcelas <= 24),
  bandeira TEXT,
  adquirente TEXT,
  codigo_autorizacao TEXT,
  nsu TEXT,
  taxa_prevista_centavos BIGINT NOT NULL DEFAULT 0,
  valor_liquido_esperado_centavos BIGINT NOT NULL DEFAULT 0,
  vencimento_previsto DATE,
  modo_confirmacao TEXT NOT NULL DEFAULT 'simulado' CHECK (modo_confirmacao IN ('dinheiro', 'manual_conferido', 'externo_maquininha', 'integrado', 'simulado', 'credito_interno')),
  status TEXT NOT NULL DEFAULT 'iniciada' CHECK (status IN ('iniciada', 'pendente', 'incerto', 'aprovada', 'recusada', 'estornada', 'cancelada')),
  status_liquidacao TEXT NOT NULL DEFAULT 'pendente' CHECK (status_liquidacao IN ('pendente', 'liquidado', 'divergente', 'chargeback', 'antecipado')),
  provedor_referencia TEXT,
  qr_code_payload TEXT,
  mensagem_status TEXT,
  dono_pendencia_id TEXT REFERENCES usuarios(id),
  proxima_acao TEXT,
  chave_idempotencia TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, chave_idempotencia),
  FOREIGN KEY (empresa_id, venda_id) REFERENCES vendas(empresa_id, id)
);

CREATE TABLE creditos_cliente (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  cliente_id TEXT,
  codigo TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('credito_devolucao', 'vale_presente')),
  origem_tipo TEXT NOT NULL,
  origem_id TEXT NOT NULL,
  valor_inicial_centavos BIGINT NOT NULL CHECK (valor_inicial_centavos > 0),
  saldo_centavos BIGINT NOT NULL CHECK (saldo_centavos >= 0 AND saldo_centavos <= valor_inicial_centavos),
  validade DATE,
  status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'utilizado', 'expirado', 'cancelado')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, codigo),
  FOREIGN KEY (empresa_id, cliente_id) REFERENCES clientes(empresa_id, id)
);

CREATE TABLE trocas_devolucoes (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  local_id TEXT NOT NULL,
  turno_id TEXT NOT NULL,
  venda_original_id TEXT,
  cliente_id TEXT,
  operador_id TEXT NOT NULL REFERENCES usuarios(id),
  aprovador_id TEXT REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('troca', 'devolucao')),
  tipo_direito TEXT NOT NULL DEFAULT 'troca_comercial' CHECK (tipo_direito IN ('troca_comercial', 'defeito_cdc', 'arrependimento_distancia')),
  total_retornado_centavos BIGINT NOT NULL DEFAULT 0,
  total_novo_centavos BIGINT NOT NULL DEFAULT 0,
  diferenca_centavos BIGINT NOT NULL DEFAULT 0,
  resolucao_saldo TEXT NOT NULL CHECK (resolucao_saldo IN ('sem_diferenca', 'cobrar_diferenca', 'credito_loja', 'reembolso_dinheiro', 'reembolso_pix', 'estorno_cartao')),
  credito_gerado_id TEXT,
  motivo TEXT NOT NULL,
  chave_idempotencia TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, local_id) REFERENCES locais_estoque(empresa_id, id),
  FOREIGN KEY (empresa_id, turno_id) REFERENCES turnos_caixa(empresa_id, id),
  FOREIGN KEY (empresa_id, venda_original_id) REFERENCES vendas(empresa_id, id),
  FOREIGN KEY (empresa_id, cliente_id) REFERENCES clientes(empresa_id, id),
  FOREIGN KEY (empresa_id, credito_gerado_id) REFERENCES creditos_cliente(empresa_id, id)
);

CREATE UNIQUE INDEX idx_trocas_idemp
  ON trocas_devolucoes (empresa_id, chave_idempotencia)
  WHERE chave_idempotencia IS NOT NULL;

CREATE TABLE troca_itens_retorno (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  troca_id TEXT NOT NULL,
  venda_item_id TEXT,
  variante_id TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  valor_credito_centavos BIGINT NOT NULL CHECK (valor_credito_centavos >= 0),
  estado_peca TEXT NOT NULL CHECK (estado_peca IN ('integra', 'defeito')),
  destino TEXT NOT NULL CHECK (destino IN ('estoque_apto', 'quarentena')),
  motivo TEXT NOT NULL,
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, troca_id) REFERENCES trocas_devolucoes(empresa_id, id),
  FOREIGN KEY (empresa_id, venda_item_id) REFERENCES venda_itens(empresa_id, id),
  FOREIGN KEY (empresa_id, variante_id) REFERENCES variantes(empresa_id, id)
);

CREATE TABLE troca_itens_saida (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  troca_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  preco_tabela_centavos BIGINT NOT NULL,
  preco_aplicado_centavos BIGINT NOT NULL,
  preservou_preco_original BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, troca_id) REFERENCES trocas_devolucoes(empresa_id, id),
  FOREIGN KEY (empresa_id, variante_id) REFERENCES variantes(empresa_id, id)
);

CREATE TABLE parcelas_crediario (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  cliente_id TEXT NOT NULL,
  venda_id TEXT NOT NULL,
  numero_parcela INTEGER NOT NULL CHECK (numero_parcela >= 1),
  total_parcelas INTEGER NOT NULL CHECK (total_parcelas >= 1),
  valor_original_centavos BIGINT NOT NULL CHECK (valor_original_centavos > 0),
  valor_pago_centavos BIGINT NOT NULL DEFAULT 0 CHECK (valor_pago_centavos >= 0 AND valor_pago_centavos <= valor_original_centavos),
  vencimento DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'parcial', 'paga', 'renegociada', 'cancelada')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, cliente_id) REFERENCES clientes(empresa_id, id),
  FOREIGN KEY (empresa_id, venda_id) REFERENCES vendas(empresa_id, id)
);

CREATE TABLE baixas_crediario (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  parcela_id TEXT NOT NULL,
  turno_id TEXT,
  meio TEXT NOT NULL CHECK (meio IN ('dinheiro', 'pix_manual', 'debito_externo', 'credito_externo')),
  valor_centavos BIGINT NOT NULL CHECK (valor_centavos > 0),
  operador_id TEXT NOT NULL REFERENCES usuarios(id),
  estornada_em TIMESTAMPTZ,
  chave_idempotencia TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, parcela_id) REFERENCES parcelas_crediario(empresa_id, id),
  FOREIGN KEY (empresa_id, turno_id) REFERENCES turnos_caixa(empresa_id, id)
);

-- ============================================================================
-- 6. COMPRAS, INVENTÁRIOS, TRANSFERÊNCIAS, FINANCEIRO E COMISSÕES
-- ============================================================================

CREATE TABLE lotes_entrada (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  local_id TEXT NOT NULL,
  fornecedor_id TEXT,
  origem TEXT NOT NULL CHECK (origem IN ('manual', 'csv', 'xlsx', 'xml_nfe', 'pedido_compra')),
  chave_nfe TEXT,
  numero_documento TEXT,
  frete_centavos BIGINT NOT NULL DEFAULT 0,
  outros_custos_centavos BIGINT NOT NULL DEFAULT 0,
  total_pecas INTEGER NOT NULL DEFAULT 0,
  total_custo_centavos BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'confirmado' CHECK (status IN ('previa', 'confirmado', 'cancelado')),
  operador_id TEXT NOT NULL REFERENCES usuarios(id),
  chave_idempotencia TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, chave_idempotencia),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, local_id) REFERENCES locais_estoque(empresa_id, id),
  FOREIGN KEY (empresa_id, fornecedor_id) REFERENCES fornecedores(empresa_id, id)
);

CREATE UNIQUE INDEX idx_lotes_entrada_chave_nfe
  ON lotes_entrada (empresa_id, chave_nfe)
  WHERE chave_nfe IS NOT NULL AND chave_nfe <> '';

CREATE TABLE inventarios (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  local_id TEXT NOT NULL,
  escopo TEXT NOT NULL DEFAULT 'completo',
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'em_revisao', 'aprovado', 'cancelado')),
  iniciado_por TEXT NOT NULL REFERENCES usuarios(id),
  aprovado_por TEXT REFERENCES usuarios(id),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  aprovado_em TIMESTAMPTZ,
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, local_id) REFERENCES locais_estoque(empresa_id, id)
);

CREATE TABLE inventario_contagens (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  inventario_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  saldo_fotografia INTEGER NOT NULL,
  vendas_durante_contagem INTEGER NOT NULL DEFAULT 0,
  quantidade_contada INTEGER,
  divergencia INTEGER,
  explicacao TEXT,
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, inventario_id, variante_id),
  FOREIGN KEY (empresa_id, inventario_id) REFERENCES inventarios(empresa_id, id),
  FOREIGN KEY (empresa_id, variante_id) REFERENCES variantes(empresa_id, id)
);

CREATE TABLE transferencias (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_origem_id TEXT NOT NULL,
  local_origem_id TEXT NOT NULL,
  loja_destino_id TEXT NOT NULL,
  local_destino_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'solicitada' CHECK (status IN ('solicitada', 'em_transito', 'recebida_parcial', 'recebida', 'cancelada')),
  documento_fiscal_ref TEXT,
  solicitado_por TEXT NOT NULL REFERENCES usuarios(id),
  recebido_por TEXT REFERENCES usuarios(id),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, loja_origem_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, local_origem_id) REFERENCES locais_estoque(empresa_id, id),
  FOREIGN KEY (empresa_id, loja_destino_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, local_destino_id) REFERENCES locais_estoque(empresa_id, id)
);

CREATE TABLE transferencia_itens (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  transferencia_id TEXT NOT NULL,
  variante_id TEXT NOT NULL,
  quantidade_expedida INTEGER NOT NULL CHECK (quantidade_expedida > 0),
  quantidade_recebida INTEGER NOT NULL DEFAULT 0 CHECK (quantidade_recebida >= 0),
  divergencia_motivo TEXT,
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, transferencia_id) REFERENCES transferencias(empresa_id, id),
  FOREIGN KEY (empresa_id, variante_id) REFERENCES variantes(empresa_id, id)
);

CREATE TABLE titulos_financeiros (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('pagar', 'receber')),
  categoria TEXT NOT NULL,
  descricao TEXT NOT NULL,
  fornecedor_id TEXT,
  cliente_id TEXT,
  origem_tipo TEXT,
  origem_id TEXT,
  valor_centavos BIGINT NOT NULL CHECK (valor_centavos > 0),
  valor_pago_centavos BIGINT NOT NULL DEFAULT 0 CHECK (valor_pago_centavos >= 0),
  vencimento DATE NOT NULL,
  competencia DATE NOT NULL,
  recorrente BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'parcial', 'liquidado', 'cancelado')),
  pago_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, fornecedor_id) REFERENCES fornecedores(empresa_id, id),
  FOREIGN KEY (empresa_id, cliente_id) REFERENCES clientes(empresa_id, id)
);

CREATE TABLE regras_comissao (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  nome TEXT NOT NULL,
  vendedor_id TEXT REFERENCES usuarios(id),
  categoria_alvo TEXT,
  percentual_bps INTEGER NOT NULL CHECK (percentual_bps >= 0 AND percentual_bps <= 5000),
  base_calculo TEXT NOT NULL DEFAULT 'venda_liquida' CHECK (base_calculo IN ('venda_liquida', 'recebimento')),
  vigencia_inicio DATE NOT NULL,
  vigencia_fim DATE,
  prioridade INTEGER NOT NULL DEFAULT 10,
  ativa BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (empresa_id, id)
);

CREATE TABLE lancamentos_comissao (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  vendedor_id TEXT NOT NULL REFERENCES usuarios(id),
  venda_id TEXT,
  troca_id TEXT,
  base_centavos BIGINT NOT NULL,
  percentual_bps INTEGER NOT NULL,
  valor_centavos BIGINT NOT NULL,
  competencia DATE NOT NULL,
  periodo_fechado BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, venda_id) REFERENCES vendas(empresa_id, id),
  FOREIGN KEY (empresa_id, troca_id) REFERENCES trocas_devolucoes(empresa_id, id)
);

-- ============================================================================
-- 7. FISCAL (SEF/SC PAF-NFC-e / NF-e), CONFIABILIDADE, SUPORTE E RASCUNHOS
-- ============================================================================

CREATE TABLE config_fiscal (
  empresa_id TEXT PRIMARY KEY REFERENCES empresas(id),
  uf CHAR(2) NOT NULL DEFAULT 'SC',
  regime_tributario TEXT NOT NULL DEFAULT 'nao_validado' CHECK (regime_tributario IN ('nao_validado', 'simples_nacional', 'lucro_presumido', 'lucro_real')),
  inscricao_estadual TEXT,
  serie_nfce INTEGER NOT NULL DEFAULT 1,
  proximo_numero_nfce INTEGER NOT NULL DEFAULT 1,
  serie_nfe INTEGER NOT NULL DEFAULT 1,
  proximo_numero_nfe INTEGER NOT NULL DEFAULT 1,
  ambiente_fiscal TEXT NOT NULL DEFAULT 'treinamento' CHECK (ambiente_fiscal IN ('treinamento', 'homologacao', 'producao')),
  csc_id TEXT,
  csc_cifrado TEXT,
  certificado_titular TEXT,
  certificado_expira_em DATE,
  paf_credenciamento_status TEXT NOT NULL DEFAULT 'pendente' CHECK (paf_credenciamento_status IN ('pendente', 'em_analise', 'homologado')),
  laudo_lcl_referencia TEXT,
  contingencia_habilitada BOOLEAN NOT NULL DEFAULT FALSE,
  validado_por_contador TEXT,
  validado_em TIMESTAMPTZ,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE documentos_fiscais (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  venda_id TEXT,
  modelo_doc TEXT NOT NULL CHECK (modelo_doc IN ('NFCe', 'NFe')),
  ambiente TEXT NOT NULL CHECK (ambiente IN ('treinamento', 'homologacao', 'producao')),
  serie INTEGER NOT NULL,
  numero INTEGER NOT NULL,
  chave_acesso TEXT,
  status TEXT NOT NULL CHECK (status IN ('pendente', 'enviado', 'resultado_incerto', 'autorizado', 'rejeitado', 'contingencia', 'cancelamento_pendente', 'cancelado', 'inutilizado')),
  codigo_retorno TEXT,
  mensagem_retorno TEXT,
  variante_erro_id TEXT,
  protocolo TEXT,
  xml_conteudo TEXT,
  tentativas INTEGER NOT NULL DEFAULT 1,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, loja_id, modelo_doc, serie, numero),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, venda_id) REFERENCES vendas(empresa_id, id)
);

CREATE TABLE chaves_idempotencia (
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  acao TEXT NOT NULL,
  chave TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'concluido',
  response_json JSONB NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, acao, chave)
);

CREATE TABLE inbox_eventos (
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  provedor TEXT NOT NULL,
  evento_externo_id TEXT NOT NULL,
  tipo TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  processado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, provedor, evento_externo_id)
);

CREATE TABLE outbox_eventos (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  tipo TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'processado', 'erro', 'revisao')),
  tentativas INTEGER NOT NULL DEFAULT 0,
  ultimo_erro TEXT,
  proxima_tentativa_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id)
);

CREATE TABLE auditoria (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  usuario_id TEXT REFERENCES usuarios(id),
  acao TEXT NOT NULL,
  entidade TEXT NOT NULL,
  entidade_id TEXT,
  detalhes_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id)
);

CREATE INDEX idx_auditoria_empresa_data ON auditoria (empresa_id, criado_em DESC);

CREATE TABLE sacolas_rascunho (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL,
  loja_id TEXT NOT NULL,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  nome_atendimento TEXT NOT NULL,
  cliente_id TEXT,
  itens_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  desconto_json JSONB,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  FOREIGN KEY (empresa_id, loja_id) REFERENCES lojas(empresa_id, id),
  FOREIGN KEY (empresa_id, cliente_id) REFERENCES clientes(empresa_id, id)
);

CREATE TABLE chamados_suporte (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  protocolo TEXT NOT NULL UNIQUE,
  categoria TEXT NOT NULL CHECK (categoria IN ('caixa_parado', 'pagamento_duplicado', 'falha_fiscal', 'estoque', 'duvida', 'outro')),
  prioridade TEXT NOT NULL CHECK (prioridade IN ('critica', 'alta', 'normal')),
  titulo TEXT NOT NULL,
  descricao TEXT NOT NULL,
  diagnostico_sanitizado_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  sla_primeira_resposta_min INTEGER NOT NULL DEFAULT 60,
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'em_atendimento', 'aguardando_loja', 'resolvido')),
  aberto_por TEXT NOT NULL REFERENCES usuarios(id),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id)
);

CREATE TABLE acessos_suporte_temporario (
  id TEXT NOT NULL,
  empresa_id TEXT NOT NULL REFERENCES empresas(id),
  suporte_usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  autorizado_por TEXT NOT NULL REFERENCES usuarios(id),
  motivo TEXT NOT NULL,
  escopo TEXT NOT NULL DEFAULT 'leitura' CHECK (escopo IN ('leitura', 'diagnostico')),
  expira_em TIMESTAMPTZ NOT NULL,
  revogado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id)
);

-- ============================================================================
-- 8. ROW-LEVEL SECURITY (RLS) FORÇADA EM TODAS AS TABELAS MULTIEMPRESA
-- ============================================================================

DO $$
DECLARE
  tbl TEXT;
  tabelas TEXT[] := ARRAY[
    'lojas', 'terminais', 'vinculos_usuario', 'convites', 'aprovacoes_gerenciais',
    'grades', 'fornecedores', 'modelos', 'variantes', 'historico_precos', 'regras_promocao',
    'locais_estoque', 'saldos_estoque', 'movimentos_estoque', 'bloqueios_estoque',
    'clientes', 'reservas', 'reserva_itens', 'condicionais', 'condicional_itens',
    'turnos_caixa', 'eventos_caixa', 'vendas', 'venda_itens', 'tentativas_pagamento',
    'creditos_cliente', 'trocas_devolucoes', 'troca_itens_retorno', 'troca_itens_saida',
    'parcelas_crediario', 'baixas_crediario', 'lotes_entrada', 'inventarios',
    'inventario_contagens', 'transferencias', 'transferencia_itens',
    'titulos_financeiros', 'regras_comissao', 'lancamentos_comissao',
    'config_fiscal', 'documentos_fiscais', 'chaves_idempotencia',
    'inbox_eventos', 'outbox_eventos', 'auditoria', 'sacolas_rascunho',
    'chamados_suporte', 'acessos_suporte_temporario'
  ];
BEGIN
  FOREACH tbl IN ARRAY tabelas LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I FOR ALL USING (veste_bypass_rls() OR empresa_id = veste_empresa_atual()) WITH CHECK (veste_bypass_rls() OR empresa_id = veste_empresa_atual())',
      tbl
    );
  END LOOP;
END $$;

ALTER TABLE empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE empresas FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON empresas;
CREATE POLICY tenant_isolation ON empresas
  FOR ALL
  USING (veste_bypass_rls() OR id = veste_empresa_atual())
  WITH CHECK (veste_bypass_rls() OR id = veste_empresa_atual());

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'veste_app') THEN
    CREATE ROLE veste_app NOLOGIN NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO veste_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO veste_app;

INSERT INTO schema_migrations (version) VALUES ('0001_init') ON CONFLICT DO NOTHING;
