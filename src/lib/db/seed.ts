import type { VesteDatabase } from "./client";
import { hashSenha } from "../auth/crypto";
import { dataLocalHoje, normalizarBusca, normalizarTelefone } from "../domain/format";

export interface DadosSeed {
  empresaAraranguaId: string;
  empresaVizinhaId: string;
  lojaMatrizId: string;
  localLojaId: string;
  terminal1Id: string;
  terminal2Id: string;
  usuarios: {
    proprietariaEmail: string;
    gerenteEmail: string;
    caixaEmail: string;
    vendedoraEmail: string;
    estoquistaEmail: string;
    vizinhaEmail: string;
    suporteEmail: string;
    senhaPadrao: string;
    pinGerente: string;
  };
}

/**
 * Popula o ambiente de treinamento completo (Boutique em Araranguá/SC) +
 * uma segunda empresa isolada ("Casa Atlântico Moda") para comprovar multi-tenancy.
 * Idempotente: se já houver empresas cadastradas e reset=false, preserva os dados existentes.
 */
export async function semearTreinamento(
  db: VesteDatabase,
  opcoes: { resetTreinamento?: boolean } = {}
): Promise<DadosSeed> {
  const emp1 = "emp_veste_ararangua";
  const emp2 = "emp_casa_atlantico";
  const loja1 = "loj_ararangua_centro";
  const loja2 = "loj_atlantico_centro";
  const local1 = "loc_ararangua_arara";
  const local2 = "loc_atlantico_arara";
  const term1 = "ter_ararangua_01";
  const term2 = "ter_ararangua_02";
  const termViz = "ter_atlantico_01";

  const senhaPadrao = "Veste@2026";
  const pinGerente = "4321";

  const meta: DadosSeed = {
    empresaAraranguaId: emp1,
    empresaVizinhaId: emp2,
    lojaMatrizId: loja1,
    localLojaId: local1,
    terminal1Id: term1,
    terminal2Id: term2,
    usuarios: {
      proprietariaEmail: "camila@vesteararangua.exemplo",
      gerenteEmail: "rafaela@vesteararangua.exemplo",
      caixaEmail: "juliana@vesteararangua.exemplo",
      vendedoraEmail: "bia@vesteararangua.exemplo",
      estoquistaEmail: "lucas@vesteararangua.exemplo",
      vizinhaEmail: "dona@casaatlantico.exemplo",
      suporteEmail: "suporte@veste.plataforma",
      senhaPadrao,
      pinGerente,
    },
  };

  await db.withSystemTx(async (tx) => {
    const existe = await tx.query<{ id: string }>(
      "SELECT id FROM empresas WHERE id = $1",
      [emp1]
    );
    if (existe.rows.length > 0 && !opcoes.resetTreinamento) {
      return;
    }

    if (opcoes.resetTreinamento) {
      // Limpa apenas empresas marcadas como treinamento, jamais produção
      const empsTreino = await tx.query<{ id: string }>(
        "SELECT id FROM empresas WHERE ambiente = 'treinamento'"
      );
      const ids = empsTreino.rows.map((r) => r.id);
      if (ids.length > 0) {
        const tabelasFilhas = [
          "acessos_suporte_temporario",
          "chamados_suporte",
          "sacolas_rascunho",
          "auditoria",
          "outbox_eventos",
          "inbox_eventos",
          "chaves_idempotencia",
          "documentos_fiscais",
          "config_fiscal",
          "lancamentos_comissao",
          "regras_comissao",
          "titulos_financeiros",
          "transferencia_itens",
          "transferencias",
          "inventario_contagens",
          "inventarios",
          "lotes_entrada",
          "baixas_crediario",
          "parcelas_crediario",
          "troca_itens_saida",
          "troca_itens_retorno",
          "trocas_devolucoes",
          "creditos_cliente",
          "tentativas_pagamento",
          "venda_itens",
          "vendas",
          "eventos_caixa",
          "turnos_caixa",
          "condicional_itens",
          "condicionais",
          "reserva_itens",
          "reservas",
          "clientes",
          "bloqueios_estoque",
          "movimentos_estoque",
          "saldos_estoque",
          "locais_estoque",
          "regras_promocao",
          "historico_precos",
          "variantes",
          "modelos",
          "fornecedores",
          "grades",
          "aprovacoes_gerenciais",
          "sessoes",
          "convites",
          "vinculos_usuario",
          "terminais",
          "lojas",
        ];
        for (const t of tabelasFilhas) {
          await tx.query(`DELETE FROM ${t} WHERE empresa_id = ANY($1::text[])`, [ids]);
        }
        await tx.query(`DELETE FROM empresas WHERE id = ANY($1::text[])`, [ids]);
      }
    }

    const senhaHash = hashSenha(senhaPadrao);
    const pinHash = hashSenha(pinGerente);
    const hoje = dataLocalHoje();

    // 1. Empresas (1ª cliente Araranguá/SC + 2ª empresa isolada)
    await tx.query(
      `INSERT INTO empresas (
         id, nome, nome_fantasia, cnpj, cidade, uf, ambiente, plano, status_assinatura,
         assinatura_vence_em, limite_desconto_vendedor_bps, limite_desconto_caixa_bps,
         limite_diferenca_caixa_centavos, prazo_troca_dias, onboarding_passo, onboarding_concluido
       ) VALUES
       ($1, 'Bella Veste Moda Feminina & Masculina Ltda (Treinamento)', 'Bella Veste • Araranguá', '00.000.000/0001-01', 'Araranguá', 'SC', 'treinamento', 'boutique', 'teste', ($3::date + INTERVAL '30 days')::date, 500, 1000, 1000, 30, 5, TRUE),
       ($2, 'Casa Atlântico Moda Ltda (Treinamento)', 'Casa Atlântico', '00.000.000/0001-02', 'Criciúma', 'SC', 'treinamento', 'boutique', 'ativa', ($3::date + INTERVAL '30 days')::date, 500, 1000, 1000, 30, 6, TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [emp1, emp2, hoje]
    );

    // 2. Lojas, Locais e Terminais
    await tx.query(
      `INSERT INTO lojas (id, empresa_id, nome, codigo, endereco, cidade, uf, telefone) VALUES
       ($1, $2, 'Loja Centro • Av. Sete de Setembro', 'ARA-01', 'Av. Sete de Setembro, 1420 - Centro', 'Araranguá', 'SC', '(48) 3524-0100'),
       ($3, $4, 'Loja Criciúma Centro', 'CRI-01', 'Rua Coronel Pedro Benedet, 310', 'Criciúma', 'SC', '(48) 3433-0200')
       ON CONFLICT DO NOTHING`,
      [loja1, emp1, loja2, emp2]
    );

    await tx.query(
      `INSERT INTO locais_estoque (id, empresa_id, loja_id, nome, tipo) VALUES
       ($1, $2, $3, 'Salão e Araras', 'loja'),
       ('loc_ararangua_dep', $2, $3, 'Estoque Interno', 'deposito'),
       ($4, $5, $6, 'Salão Principal', 'loja')
       ON CONFLICT DO NOTHING`,
      [local1, emp1, loja1, local2, emp2, loja2]
    );

    await tx.query(
      `INSERT INTO terminais (id, empresa_id, loja_id, nome, codigo, impressora_largura_mm) VALUES
       ($1, $2, $3, 'Caixa 01 • Balcão Principal', 'CX-01', 80),
       ($4, $2, $3, 'Caixa 02 • Apoio', 'CX-02', 58),
       ($5, $6, $7, 'Caixa Único Atlântico', 'CX-01', 80)
       ON CONFLICT DO NOTHING`,
      [term1, emp1, loja1, term2, termViz, emp2, loja2]
    );

    // 3. Usuários e vínculos
    const usuarios = [
      { id: "usr_camila", nome: "Camila Mendes", email: meta.usuarios.proprietariaEmail, pin: pinHash, sup: false, emp: emp1, loja: loja1, papel: "proprietario" },
      { id: "usr_rafaela", nome: "Rafaela Souza", email: meta.usuarios.gerenteEmail, pin: pinHash, sup: false, emp: emp1, loja: loja1, papel: "gerente" },
      { id: "usr_juliana", nome: "Juliana Costa", email: meta.usuarios.caixaEmail, pin: null, sup: false, emp: emp1, loja: loja1, papel: "caixa" },
      { id: "usr_bia", nome: "Bia Oliveira", email: meta.usuarios.vendedoraEmail, pin: null, sup: false, emp: emp1, loja: loja1, papel: "vendedor" },
      { id: "usr_lucas", nome: "Lucas Cardoso", email: meta.usuarios.estoquistaEmail, pin: null, sup: false, emp: emp1, loja: loja1, papel: "estoquista" },
      { id: "usr_vizinha", nome: "Marina Atlântico", email: meta.usuarios.vizinhaEmail, pin: pinHash, sup: false, emp: emp2, loja: loja2, papel: "proprietario" },
      { id: "usr_suporte", nome: "Suporte Veste", email: meta.usuarios.suporteEmail, pin: null, sup: true, emp: emp1, loja: loja1, papel: "suporte" },
    ];

    for (const u of usuarios) {
      await tx.query(
        `INSERT INTO usuarios (id, nome, email, senha_hash, pin_aprovacao_hash, suporte_plataforma)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (email) DO UPDATE SET nome = EXCLUDED.nome, senha_hash = EXCLUDED.senha_hash, pin_aprovacao_hash = EXCLUDED.pin_aprovacao_hash`,
        [u.id, u.nome, u.email, senhaHash, u.pin, u.sup]
      );
      await tx.query(
        `INSERT INTO vinculos_usuario (id, empresa_id, usuario_id, loja_id, papel)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (empresa_id, usuario_id) DO NOTHING`,
        [`vin_${u.id}`, u.emp, u.id, u.loja, u.papel]
      );
    }

    // 4. Configuração Fiscal inicial (Treinamento / SC)
    await tx.query(
      `INSERT INTO config_fiscal (empresa_id, uf, regime_tributario, ambiente_fiscal, paf_credenciamento_status, contingencia_habilitada)
       VALUES ($1, 'SC', 'nao_validado', 'treinamento', 'pendente', FALSE),
              ($2, 'SC', 'nao_validado', 'treinamento', 'pendente', FALSE)
       ON CONFLICT (empresa_id) DO NOTHING`,
      [emp1, emp2]
    );

    // 5. Grades prontas
    await tx.query(
      `INSERT INTO grades (id, empresa_id, nome, tipo, tamanhos_json) VALUES
       ('grd_letras', $1, 'PP ao XGG', 'letras', '["PP","P","M","G","GG","XGG"]'::jsonb),
       ('grd_calca', $1, 'Calças 36 ao 46', 'numerica_roupa', '["36","38","40","42","44","46"]'::jsonb),
       ('grd_calcado', $1, 'Calçados 34 ao 40', 'calcados', '["34","35","36","37","38","39","40"]'::jsonb),
       ('grd_unico', $1, 'Tamanho Único', 'unico', '["U"]'::jsonb),
       ('grd_viz_letras', $2, 'P ao GG', 'letras', '["P","M","G","GG"]'::jsonb)
       ON CONFLICT DO NOTHING`,
      [emp1, emp2]
    );

    // 6. Fornecedores
    await tx.query(
      `INSERT INTO fornecedores (id, empresa_id, nome, cnpj, contato, telefone, prazo_entrega_dias) VALUES
       ('for_sul_denim', $1, 'Sul Denim Confecções SC', '11.222.333/0001-44', 'Fernanda', '(48) 3522-9900', 5),
       ('for_atelier_linho', $1, 'Atelier Linho & Trama', '22.333.444/0001-55', 'Diego', '(47) 3344-1188', 7),
       ('for_vizinho', $2, 'Fornecedor Privado Atlântico', '33.444.555/0001-66', 'Paulo', '(48) 3431-8080', 10)
       ON CONFLICT DO NOTHING`,
      [emp1, emp2]
    );

    // 7. Modelos e Variantes da Boutique Araranguá (inclui exatamente CJ101 e peças dos cenários)
    const modelos: Array<{
      id: string;
      emp: string;
      loja: string;
      local: string;
      ref: string;
      nome: string;
      cat: string;
      marca: string;
      colecao: string;
      forn: string;
      grade: string;
      preco: number;
      custo: number;
      foto: string;
      ncm: string;
      variantes: Array<{
        id: string;
        cor: string;
        hex: string;
        tam: string;
        ord: number;
        cod: string;
        barras?: string;
        qtd: number;
        loc: string;
        fabricada?: boolean;
      }>;
    }> = [
      {
        id: "mod_cj101",
        emp: emp1,
        loja: loja1,
        local: local1,
        ref: "CJ101",
        nome: "Calça Jeans Wide Leg",
        cat: "Calças",
        marca: "Sul Denim",
        colecao: "Verão 2027",
        forn: "for_sul_denim",
        grade: "grd_calca",
        preco: 17990,
        custo: 8800,
        foto: "/pecas/calca-wide-leg.svg",
        ncm: "62046200",
        variantes: [
          { id: "var_cj101_az_36", cor: "Azul médio", hex: "#4D739B", tam: "36", ord: 1, cod: "CJ101-AZ-36", qtd: 1, loc: "Arara 2" },
          { id: "var_cj101_az_38", cor: "Azul médio", hex: "#4D739B", tam: "38", ord: 2, cod: "CJ101-AZ-38", qtd: 2, loc: "Arara 2" },
          { id: "var_cj101_az_40", cor: "Azul médio", hex: "#4D739B", tam: "40", ord: 3, cod: "CJ101-AZ-40", barras: "0078912345601", qtd: 3, loc: "Arara 2" },
          { id: "var_cj101_az_42", cor: "Azul médio", hex: "#4D739B", tam: "42", ord: 4, cod: "CJ101-AZ-42", qtd: 2, loc: "Arara 2" },
          { id: "var_cj101_az_44", cor: "Azul médio", hex: "#4D739B", tam: "44", ord: 5, cod: "CJ101-AZ-44", qtd: 0, loc: "Arara 2" },
          { id: "var_cj101_pt_36", cor: "Preto", hex: "#1F2429", tam: "36", ord: 1, cod: "CJ101-PT-36", qtd: 0, loc: "Arara 2" },
          { id: "var_cj101_pt_38", cor: "Preto", hex: "#1F2429", tam: "38", ord: 2, cod: "CJ101-PT-38", qtd: 1, loc: "Arara 2" },
          { id: "var_cj101_pt_40", cor: "Preto", hex: "#1F2429", tam: "40", ord: 3, cod: "CJ101-PT-40", qtd: 2, loc: "Arara 2" },
          { id: "var_cj101_pt_42", cor: "Preto", hex: "#1F2429", tam: "42", ord: 4, cod: "CJ101-PT-42", qtd: 1, loc: "Arara 2" },
          { id: "var_cj101_pt_44", cor: "Preto", hex: "#1F2429", tam: "44", ord: 5, cod: "CJ101-PT-44", qtd: 1, loc: "Arara 2" },
        ],
      },
      {
        id: "mod_bl204",
        emp: emp1,
        loja: loja1,
        local: local1,
        ref: "BL204",
        nome: "Blusa Tricô Modal Manga Curta",
        cat: "Blusas",
        marca: "Linho & Trama",
        colecao: "Verão 2027",
        forn: "for_atelier_linho",
        grade: "grd_letras",
        preco: 8990,
        custo: 4200,
        foto: "/pecas/blusa-trico.svg",
        ncm: "61062000",
        variantes: [
          { id: "var_bl204_ow_p", cor: "Off-white", hex: "#F0ECE1", tam: "P", ord: 2, cod: "BL204-OW-P", qtd: 3, loc: "Arara 1" },
          { id: "var_bl204_ow_m", cor: "Off-white", hex: "#F0ECE1", tam: "M", ord: 3, cod: "BL204-OW-M", qtd: 4, loc: "Arara 1" },
          { id: "var_bl204_ow_g", cor: "Off-white", hex: "#F0ECE1", tam: "G", ord: 4, cod: "BL204-OW-G", qtd: 3, loc: "Arara 1" },
          { id: "var_bl204_vd_m", cor: "Verde-petróleo", hex: "#0F5C5E", tam: "M", ord: 3, cod: "BL204-VD-M", qtd: 2, loc: "Arara 1" },
          { id: "var_bl204_vd_g", cor: "Verde-petróleo", hex: "#0F5C5E", tam: "G", ord: 4, cod: "BL204-VD-G", qtd: 1, loc: "Arara 1" },
        ],
      },
      {
        id: "mod_sa302",
        emp: emp1,
        loja: loja1,
        local: local1,
        ref: "SA302",
        nome: "Saia Midi Plissada Linho",
        cat: "Saias",
        marca: "Linho & Trama",
        colecao: "Verão 2027",
        forn: "for_atelier_linho",
        grade: "grd_letras",
        preco: 11000,
        custo: 5400,
        foto: "/pecas/saia-midi.svg",
        ncm: "62045900",
        variantes: [
          { id: "var_sa302_ar_p", cor: "Areia", hex: "#D6C5AE", tam: "P", ord: 2, cod: "SA302-AR-P", qtd: 2, loc: "Arara 3" },
          { id: "var_sa302_ar_m", cor: "Areia", hex: "#D6C5AE", tam: "M", ord: 3, cod: "SA302-AR-M", qtd: 3, loc: "Arara 3" },
          { id: "var_sa302_ar_g", cor: "Areia", hex: "#D6C5AE", tam: "G", ord: 4, cod: "SA302-AR-G", qtd: 2, loc: "Arara 3" },
          { id: "var_sa302_tc_m", cor: "Terracota", hex: "#B56249", tam: "M", ord: 3, cod: "SA302-TC-M", qtd: 0, loc: "Arara 3" },
        ],
      },
      {
        id: "mod_vs410",
        emp: emp1,
        loja: loja1,
        local: local1,
        ref: "VS410",
        nome: "Vestido Midi Viscose Alça Larga",
        cat: "Vestidos",
        marca: "Linho & Trama",
        colecao: "Resort SC",
        forn: "for_atelier_linho",
        grade: "grd_letras",
        preco: 21990,
        custo: 10500,
        foto: "/pecas/vestido-midi.svg",
        ncm: "62044400",
        variantes: [
          { id: "var_vs410_ol_p", cor: "Oliva", hex: "#5F6F52", tam: "P", ord: 2, cod: "VS410-OL-P", qtd: 2, loc: "Vitrine" },
          { id: "var_vs410_ol_m", cor: "Oliva", hex: "#5F6F52", tam: "M", ord: 3, cod: "VS410-OL-M", qtd: 2, loc: "Arara 4" },
          { id: "var_vs410_ol_g", cor: "Oliva", hex: "#5F6F52", tam: "G", ord: 4, cod: "VS410-OL-G", qtd: 1, loc: "Arara 4" },
        ],
      },
      {
        id: "mod_bz505",
        emp: emp1,
        loja: loja1,
        local: local1,
        ref: "BZ505",
        nome: "Blazer Alfaiataria Linho Misto",
        cat: "Casacos",
        marca: "Linho & Trama",
        colecao: "Essenciais",
        forn: "for_atelier_linho",
        grade: "grd_letras",
        preco: 28990,
        custo: 14500,
        foto: "/pecas/blazer-linho.svg",
        ncm: "62043900",
        variantes: [
          { id: "var_bz505_bg_p", cor: "Bege cru", hex: "#DDD2C0", tam: "P", ord: 2, cod: "BZ505-BG-P", qtd: 1, loc: "Arara 5" },
          { id: "var_bz505_bg_m", cor: "Bege cru", hex: "#DDD2C0", tam: "M", ord: 3, cod: "BZ505-BG-M", qtd: 2, loc: "Arara 5" },
          { id: "var_bz505_pt_m", cor: "Preto", hex: "#1C2024", tam: "M", ord: 3, cod: "BZ505-PT-M", qtd: 1, loc: "Arara 5" },
        ],
      },
      {
        id: "mod_cm118",
        emp: emp1,
        loja: loja1,
        local: local1,
        ref: "CM118",
        nome: "Camiseta Algodão Pima Básica",
        cat: "Básicos",
        marca: "Sul Denim",
        colecao: "Essenciais",
        forn: "for_sul_denim",
        grade: "grd_letras",
        preco: 6500,
        custo: 2800,
        foto: "/pecas/camiseta-basica.svg",
        ncm: "61091000",
        variantes: [
          { id: "var_cm118_br_p", cor: "Branco", hex: "#F7F7F5", tam: "P", ord: 2, cod: "CM118-BR-P", qtd: 5, loc: "Mesa Central" },
          { id: "var_cm118_br_m", cor: "Branco", hex: "#F7F7F5", tam: "M", ord: 3, cod: "CM118-BR-M", qtd: 6, loc: "Mesa Central" },
          { id: "var_cm118_pt_m", cor: "Preto", hex: "#1C2024", tam: "M", ord: 3, cod: "CM118-PT-M", qtd: 4, loc: "Mesa Central" },
        ],
      },
      // Produto exclusivo da empresa vizinha para provar isolamento
      {
        id: "mod_viz_900",
        emp: emp2,
        loja: loja2,
        local: local2,
        ref: "ATL900",
        nome: "Jaqueta Exclusiva Casa Atlântico",
        cat: "Casacos",
        marca: "Atlântico",
        colecao: "Inverno",
        forn: "for_vizinho",
        grade: "grd_viz_letras",
        preco: 39900,
        custo: 18000,
        foto: "/pecas/blazer-linho.svg",
        ncm: "62029300",
        variantes: [
          { id: "var_viz_900_m", cor: "Marinho", hex: "#1B2E4B", tam: "M", ord: 2, cod: "ATL900-MR-M", qtd: 4, loc: "Arara Exclusiva" },
        ],
      },
    ];

    for (const m of modelos) {
      await tx.query(
        `INSERT INTO modelos
           (id, empresa_id, referencia, nome, categoria, marca, colecao, fornecedor_id, grade_id,
            preco_base_centavos, custo_medio_centavos, ncm, foto_principal, situacao)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'ativo')
         ON CONFLICT DO NOTHING`,
        [m.id, m.emp, m.ref, m.nome, m.cat, m.marca, m.colecao, m.forn, m.grade, m.preco, m.custo, m.ncm, m.foto]
      );

      const autorId = m.emp === emp1 ? "usr_camila" : "usr_vizinha";

      for (const v of m.variantes) {
        const busca = normalizarBusca(
          `${m.ref} ${m.nome} ${m.cat} ${m.marca} ${v.cor} ${v.tam} ${v.cod} ${v.barras ?? ""}`
        );
        await tx.query(
          `INSERT INTO variantes
             (id, empresa_id, modelo_id, cor_nome, cor_hex, tamanho, ordem_tamanho, codigo_interno,
              codigo_barras, preco_centavos, custo_centavos, localizacao_padrao, foto_url, fabricada, busca_normalizada)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
           ON CONFLICT DO NOTHING`,
          [
            v.id,
            m.emp,
            m.id,
            v.cor,
            v.hex,
            v.tam,
            v.ord,
            v.cod,
            v.barras ?? null,
            m.preco,
            m.custo,
            v.loc,
            m.foto,
            v.fabricada ?? true,
            busca,
          ]
        );

        await tx.query(
          `INSERT INTO saldos_estoque (empresa_id, loja_id, local_id, variante_id, fisica_apta)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT DO NOTHING`,
          [m.emp, m.loja, m.local, v.id, v.qtd]
        );

        if (v.qtd > 0) {
          await tx.query(
            `INSERT INTO movimentos_estoque
               (id, empresa_id, loja_id, local_destino_id, variante_id, quantidade, natureza,
                saldo_anterior, saldo_final, custo_unitario_centavos, motivo, documento_tipo, autor_id, chave_idempotencia)
             VALUES ($1, $2, $3, $4, $5, $6, 'saldo_inicial', 0, $6, $7, 'Carga inicial de treinamento', 'seed', $8, $9)
             ON CONFLICT DO NOTHING`,
            [
              `mov_seed_${v.id}`,
              m.emp,
              m.loja,
              m.local,
              v.id,
              v.qtd,
              m.custo,
              autorId,
              `seed_inicial_${v.id}`,
            ]
          );
        }
      }
    }

    // 8. Promoção de exemplo: "3 Camisetas Básicas por R$ 150,00"
    await tx.query(
      `INSERT INTO regras_promocao
         (id, empresa_id, nome, tipo, categoria_alvo, quantidade_minima, valor_alvo_centavos, acumulavel, ativa)
       VALUES
         ('prm_3por150', $1, '3 Básicos por R$ 150,00', 'leve_x_por_y', 'Básicos', 3, 15000, FALSE, TRUE),
         ('prm_2peca20', $1, '20% na 2ª Blusa', 'desconto_segunda_peca', 'Blusas', 2, NULL, FALSE, FALSE)
       ON CONFLICT DO NOTHING`,
      [emp1]
    );

    // 9. Clientes fictícios (Araranguá + 1 cliente na empresa vizinha)
    await tx.query(
      `INSERT INTO clientes (id, empresa_id, nome, telefone, telefone_normalizado, tamanhos_preferidos, aceite_whatsapp, limite_crediario_centavos) VALUES
       ('cli_ana', $1, 'Ana Paula Cardoso', '(48) 99912-3401', $3, 'Calça 40 · Blusa M', TRUE, 80000),
       ('cli_patricia', $1, 'Patrícia Vieira', '(48) 99844-5120', $4, 'Vestido P · Calça 38', TRUE, 60000),
       ('cli_fernanda', $1, 'Fernanda Silveira', '(48) 99610-7788', $5, 'Blusa G · Calça 42', FALSE, 40000),
       ('cli_vizinha', $2, 'Cliente Confidencial Atlântico', '(48) 99111-2222', '48991112222', 'M', FALSE, 50000)
       ON CONFLICT DO NOTHING`,
      [
        emp1,
        emp2,
        normalizarTelefone("(48) 99912-3401"),
        normalizarTelefone("(48) 99844-5120"),
        normalizarTelefone("(48) 99610-7788"),
      ]
    );

    // 10. Regra de comissão padrão da loja Araranguá (3% sobre venda líquida)
    await tx.query(
      `INSERT INTO regras_comissao (id, empresa_id, nome, percentual_bps, base_calculo, vigencia_inicio, prioridade, ativa)
       VALUES ('com_padrao', $1, 'Comissão padrão equipe (3%)', 300, 'venda_liquida', '2026-01-01', 10, TRUE)
       ON CONFLICT DO NOTHING`,
      [emp1]
    );

    // 11. Reserva vencendo hoje (para demonstrar no painel Hoje e em Reservas)
    // Reserva 1 unidade do Vestido Oliva P (fisica_apta=2, reservada=1, disponivel=1)
    await tx.query(
      `INSERT INTO reservas (id, empresa_id, loja_id, local_id, tipo, codigo_curto, cliente_id, nome_contato, telefone_contato, responsavel_id, validade_em, status, observacoes)
       VALUES ('res_demo_01', $1, $2, $3, 'reserva', 'RES-101', 'cli_patricia', 'Patrícia Vieira', '(48) 99844-5120', 'usr_bia', NOW() + INTERVAL '4 hours', 'ativa', 'Cliente foi ao banco e retorna ainda hoje')
       ON CONFLICT DO NOTHING`,
      [emp1, loja1, local1]
    );
    await tx.query(
      `INSERT INTO reserva_itens (id, empresa_id, reserva_id, variante_id, quantidade, preco_referencia_centavos)
       VALUES ('rit_demo_01', $1, 'res_demo_01', 'var_vs410_ol_p', 1, 21990)
       ON CONFLICT DO NOTHING`,
      [emp1]
    );
    await tx.query(
      `UPDATE saldos_estoque SET reservada = 1
       WHERE empresa_id = $1 AND loja_id = $2 AND local_id = $3 AND variante_id = 'var_vs410_ol_p' AND reservada = 0`,
      [emp1, loja1, local1]
    );

    // 12. Um turno aberto de hoje no Caixa 01 pronto para uso imediato no balcão
    await tx.query(
      `INSERT INTO turnos_caixa (id, empresa_id, loja_id, terminal_id, operador_id, data_referencia, fundo_abertura_centavos, status)
       VALUES ('tur_demo_hoje', $1, $2, $3, 'usr_juliana', $4::date, 10000, 'aberto')
       ON CONFLICT DO NOTHING`,
      [emp1, loja1, term1, hoje]
    );
    await tx.query(
      `INSERT INTO eventos_caixa (id, empresa_id, turno_id, tipo, valor_centavos, sinal, motivo, operador_id, chave_idempotencia)
       VALUES ('evc_demo_abertura', $1, 'tur_demo_hoje', 'abertura', 10000, 1, 'Fundo de troco inicial do turno de treinamento', 'usr_juliana', 'seed_abertura_tur_demo_hoje')
       ON CONFLICT DO NOTHING`,
      [emp1]
    );

    // 13. Despesa recorrente de exemplo no financeiro
    await tx.query(
      `INSERT INTO titulos_financeiros (id, empresa_id, loja_id, tipo, categoria, descricao, valor_centavos, vencimento, competencia, recorrente, status)
       VALUES
         ('tit_aluguel', $1, $2, 'pagar', 'Aluguel', 'Aluguel sala comercial Av. Sete de Setembro', 320000, ($3::date + INTERVAL '5 days')::date, $3::date, TRUE, 'aberto'),
         ('tit_energia', $1, $2, 'pagar', 'Energia elétrica', 'Celesc • Loja Centro', 48000, ($3::date + INTERVAL '10 days')::date, $3::date, TRUE, 'aberto')
       ON CONFLICT DO NOTHING`,
      [emp1, loja1, hoje]
    );
  });

  return meta;
}
