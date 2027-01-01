"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  Bookmark,
  Percent,
  User,
  CheckCircle2,
  Printer,
  Gift,
  Save,
  X,
  RefreshCw,
  AlertTriangle,
  Wallet,
} from "lucide-react";
import type { ContextoSessao } from "@/lib/auth/session";
import type { VarianteComSaldo } from "@/lib/services/catalogo";
import type { ResumoTurnoCaixa } from "@/lib/services/caixa";
import type { MeioPagamento } from "@/lib/integrations/pagamentos";
import { AppShell } from "./AppShell";
import { BannerFeedback, StatusBadge } from "./UiPrimitives";
import { AnimatedCheckSvg, RollingNumber, SwipeActionRow } from "./VesteMotion";
import {
  apiFetch,
  ErroApiCliente,
  formatarReais,
  parseValorInputBR,
} from "@/lib/client/api";

interface ItemSacolaLocal {
  variante: VarianteComSaldo;
  quantidade: number;
  precoManualCentavos?: number;
  motivoPrecoManual?: string;
}

interface ClienteResumo {
  id: string;
  nome: string;
  telefone: string | null;
  credito_disponivel_centavos: string;
  limite_crediario_centavos: string;
}

interface PagamentoAplicado {
  tentativaId: string;
  meio: MeioPagamento;
  valorCentavos: number;
  trocoCentavos: number;
  status: string;
  mensagem: string;
}

const CATEGORIAS = ["Todas", "Calças", "Blusas", "Saias", "Vestidos", "Casacos", "Básicos"];

export function VenderClient({ sessao }: { sessao: ContextoSessao }) {
  const buscaRef = useRef<HTMLInputElement>(null);

  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("Todas");
  const [variantes, setVariantes] = useState<VarianteComSaldo[]>([]);
  const [carregandoCatalogo, setCarregandoCatalogo] = useState(true);
  const [turno, setTurno] = useState<ResumoTurnoCaixa | null>(null);
  const [clientes, setClientes] = useState<ClienteResumo[]>([]);
  const [clienteSelecionado, setClienteSelecionado] = useState<ClienteResumo | null>(null);

  // Sacola (persistida em rascunho local segregado por usuário)
  const [sacola, setSacola] = useState<ItemSacolaLocal[]>([]);
  const [sacolaMobileAberta, setSacolaMobileAberta] = useState(false);

  // Modelo selecionado para escolher cor e tamanho
  const [modeloModalRef, setModeloModalRef] = useState<string | null>(null);

  // Desconto
  const [modalDesconto, setModalDesconto] = useState(false);
  const [descontoTipo, setDescontoTipo] = useState<"percentual" | "valor">("percentual");
  const [descontoEntrada, setDescontoEntrada] = useState("");
  const [motivoDesconto, setMotivoDesconto] = useState("");
  const [aprovadorEmail, setAprovadorEmail] = useState("");
  const [aprovadorSenha, setAprovadorSenha] = useState("");

  // Modal Cliente
  const [modalCliente, setModalCliente] = useState(false);
  const [buscaCliente, setBuscaCliente] = useState("");

  // Modal Reserva rápida
  const [modalReserva, setModalReserva] = useState(false);
  const [reservaNome, setReservaNome] = useState("");
  const [reservaTel, setReservaTel] = useState("");
  const [reservaTipo, setReservaTipo] = useState<"reserva" | "provador">("reserva");

  // Modal Cobrança
  const [modalCobranca, setModalCobranca] = useState(false);
  const [vendaAtivaId, setVendaAtivaId] = useState<string | null>(null);
  const [vendaNumero, setVendaNumero] = useState<number | null>(null);
  const [totalCobrarCentavos, setTotalCobrarCentavos] = useState(0);
  const [subtotalCobrarCentavos, setSubtotalCobrarCentavos] = useState(0);
  const [descontoCobrarCentavos, setDescontoCobrarCentavos] = useState(0);
  const [pagamentos, setPagamentos] = useState<PagamentoAplicado[]>([]);
  const [meioAtual, setMeioAtual] = useState<MeioPagamento>("pix_manual");
  const [valorPgtoInput, setValorPgtoInput] = useState("");
  const [valorRecebidoDinheiroInput, setValorRecebidoDinheiroInput] = useState("");
  const [parcelasInput, setParcelasInput] = useState(1);
  const [bandeiraInput, setBandeiraInput] = useState("");
  const [nsuInput, setNsuInput] = useState("");
  const [creditoCodigoInput, setCreditoCodigoInput] = useState("");
  const [pixConferido, setPixConferido] = useState(true);
  const [simularQuedaConexao, setSimularQuedaConexao] = useState(false);
  const [simularImpressoraOff, setSimularImpressoraOff] = useState(false);

  // Venda concluída (comprovante)
  const [comprovanteFinal, setComprovanteFinal] = useState<{
    vendaId: string;
    numero: number;
    texto: string;
    statusFiscal: string;
    mensagemFiscal: string;
    erroImpressao?: string;
  } | null>(null);

  const [processando, setProcessando] = useState(false);
  const [feedback, setFeedback] = useState<{
    tipo: "ok" | "erro" | "aviso" | "info";
    titulo: string;
    detalhe?: string;
  } | null>(null);

  const chaveRascunhoLocal = `veste_rascunho_${sessao.usuarioId}`;

  // Restaura rascunho local da sacola ao recarregar página (Caso 17)
  useEffect(() => {
    try {
      const salvo = localStorage.getItem(chaveRascunhoLocal);
      if (salvo) {
        const parsed = JSON.parse(salvo) as ItemSacolaLocal[];
        if (Array.isArray(parsed) && parsed.length > 0) setSacola(parsed);
      }
    } catch {
      // ignora rascunho corrompido
    }
  }, [chaveRascunhoLocal]);

  useEffect(() => {
    try {
      if (sacola.length > 0) {
        localStorage.setItem(chaveRascunhoLocal, JSON.stringify(sacola));
      } else {
        localStorage.removeItem(chaveRascunhoLocal);
      }
    } catch {
      // ignora quota
    }
  }, [sacola, chaveRascunhoLocal]);

  const carregarDados = useCallback(
    async (termoAtual = busca, catAtual = categoria) => {
      setCarregandoCatalogo(true);
      try {
        const qs = new URLSearchParams();
        if (termoAtual.trim()) qs.set("q", termoAtual.trim());
        if (catAtual !== "Todas") qs.set("categoria", catAtual);
        const [catRes, cxRes, cliRes] = await Promise.all([
          apiFetch<{ matchExato: VarianteComSaldo | null; variantes: VarianteComSaldo[] }>(
            `/api/catalogo?${qs.toString()}`
          ),
          apiFetch<{ turnoAtivo: ResumoTurnoCaixa | null }>("/api/caixa"),
          apiFetch<{ clientes: ClienteResumo[] }>("/api/clientes"),
        ]);
        setVariantes(catRes.variantes);
        setTurno(cxRes.turnoAtivo);
        setClientes(cliRes.clientes);
      } catch (err) {
        if (err instanceof ErroApiCliente) {
          setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
        }
      } finally {
        setCarregandoCatalogo(false);
      }
    },
    [busca, categoria]
  );

  useEffect(() => {
    carregarDados();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoria]);

  // Agrupa variantes por modelo para mostrar cartões limpos de boutique
  const modelosAgrupados = useMemo(() => {
    const mapa = new Map<
      string,
      {
        referencia: string;
        modeloId: string;
        nome: string;
        categoria: string;
        precoCentavos: number;
        fotoUrl: string | null;
        totalDisponivel: number;
        variantes: VarianteComSaldo[];
      }
    >();

    for (const v of variantes) {
      const atual = mapa.get(v.referencia);
      if (!atual) {
        mapa.set(v.referencia, {
          referencia: v.referencia,
          modeloId: v.modeloId,
          nome: v.modeloNome,
          categoria: v.categoria,
          precoCentavos: v.precoCentavos,
          fotoUrl: v.fotoUrl,
          totalDisponivel: v.disponivel,
          variantes: [v],
        });
      } else {
        atual.totalDisponivel += v.disponivel;
        atual.variantes.push(v);
      }
    }
    return [...mapa.values()];
  }, [variantes]);

  const modeloAtivoModal = useMemo(
    () => modelosAgrupados.find((m) => m.referencia === modeloModalRef) ?? null,
    [modelosAgrupados, modeloModalRef]
  );

  const adicionarNaSacola = useCallback((v: VarianteComSaldo) => {
    if (v.disponivel <= 0) {
      setFeedback({
        tipo: "aviso",
        titulo: `${v.modeloNome} (${v.corNome} · ${v.tamanho}) está esgotada nesta loja.`,
        detalhe: "Escolha outra cor/tamanho ou consulte outra unidade em Estoque.",
      });
      return;
    }

    setSacola((prev) => {
      const idx = prev.findIndex((i) => i.variante.varianteId === v.varianteId);
      if (idx >= 0) {
        const atual = prev[idx]!;
        if (atual.quantidade + 1 > v.disponivel) {
          setFeedback({
            tipo: "aviso",
            titulo: `Limite disponível atingido para ${v.modeloNome} (${v.corNome} ${v.tamanho}).`,
            detalhe: `Existem ${v.disponivel} peça(s) livre(s) na arara agora.`,
          });
          return prev;
        }
        const copia = [...prev];
        copia[idx] = { ...atual, quantidade: atual.quantidade + 1 };
        return copia;
      }
      return [...prev, { variante: v, quantidade: 1 }];
    });

    setFeedback({
      tipo: "ok",
      titulo: `Adicionada: ${v.modeloNome} (${v.corNome} · ${v.tamanho})`,
    });
  }, []);

  // Leitor de código de barras / Enter na busca: apenas adiciona peça exata, NUNCA finaliza cobrança!
  async function aoEnviarBusca(e: React.FormEvent) {
    e.preventDefault();
    const termo = busca.trim();
    if (!termo) {
      carregarDados("", categoria);
      return;
    }
    try {
      const res = await apiFetch<{
        matchExato: VarianteComSaldo | null;
        variantes: VarianteComSaldo[];
      }>(`/api/catalogo?q=${encodeURIComponent(termo)}`);
      setVariantes(res.variantes);
      if (res.matchExato) {
        adicionarNaSacola(res.matchExato);
        setBusca("");
      } else if (res.variantes.length === 0) {
        setFeedback({
          tipo: "aviso",
          titulo: `Nenhuma peça encontrada para "${termo}".`,
          detalhe: "Tente outro código ou chame quem cadastra peças em Estoque.",
        });
      }
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    }
  }

  // Totais preliminares da sacola (servidor sempre recalcula na cobrança!)
  const subtotalSacola = useMemo(
    () =>
      sacola.reduce(
        (acc, i) => acc + (i.precoManualCentavos ?? i.variante.precoCentavos) * i.quantidade,
        0
      ),
    [sacola]
  );

  const descontoPreliminar = useMemo(() => {
    if (!descontoEntrada.trim()) return 0;
    try {
      if (descontoTipo === "percentual") {
        const pct = Number(descontoEntrada.replace(",", "."));
        if (!Number.isFinite(pct) || pct <= 0) return 0;
        const bps = Math.min(10000, Math.round(pct * 100));
        return Math.round((subtotalSacola * bps) / 10000);
      }
      return Math.min(subtotalSacola, parseValorInputBR(descontoEntrada));
    } catch {
      return 0;
    }
  }, [descontoEntrada, descontoTipo, subtotalSacola]);

  const totalSacola = Math.max(0, subtotalSacola - descontoPreliminar);
  const qtdTotalPecas = sacola.reduce((a, i) => a + i.quantidade, 0);

  // Atalhos de teclado F2, F4, F6, F8 e Esc (somente fora de inputs de outros modais)
  useEffect(() => {
    function onKeyDown(ev: KeyboardEvent) {
      if (ev.key === "F2") {
        ev.preventDefault();
        buscaRef.current?.focus();
      } else if (ev.key === "F4") {
        ev.preventDefault();
        setModalCliente(true);
      } else if (ev.key === "F6") {
        ev.preventDefault();
        setModalDesconto(true);
      } else if (ev.key === "F8" && sacola.length > 0 && !modalCobranca) {
        ev.preventDefault();
        iniciarFluxoCobranca();
      } else if (ev.key === "Escape") {
        if (modeloModalRef) setModeloModalRef(null);
        else if (modalDesconto) setModalDesconto(false);
        else if (modalCliente) setModalCliente(false);
        else if (modalReserva) setModalReserva(false);
        else if (sacolaMobileAberta) setSacolaMobileAberta(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sacola, modalCobranca, modeloModalRef, modalDesconto, modalCliente, modalReserva, sacolaMobileAberta]);

  async function iniciarFluxoCobranca() {
    if (sacola.length === 0) return;
    setFeedback(null);
    setProcessando(true);
    try {
      let descontoValorParam = 0;
      if (descontoEntrada.trim()) {
        if (descontoTipo === "percentual") {
          const pct = Number(descontoEntrada.replace(",", "."));
          descontoValorParam = Math.round(pct * 100);
        } else {
          descontoValorParam = parseValorInputBR(descontoEntrada);
        }
      }

      const res = await apiFetch<{
        vendaId: string;
        numeroSequencial: number;
        cotacao: {
          subtotalCentavos: number;
          descontoTotalCentavos: number;
          totalCentavos: number;
        };
      }>("/api/vendas", {
        method: "POST",
        body: JSON.stringify({
          acao: "iniciar",
          itens: sacola.map((i) => ({
            varianteId: i.variante.varianteId,
            quantidade: i.quantidade,
            precoManualCentavos: i.precoManualCentavos,
            motivoPrecoManual: i.motivoPrecoManual,
          })),
          clienteId: clienteSelecionado?.id ?? null,
          descontoGeralTipo: descontoValorParam > 0 ? descontoTipo : undefined,
          descontoGeralValor: descontoValorParam > 0 ? descontoValorParam : undefined,
          motivoDesconto: motivoDesconto || undefined,
          aprovadorEmail: aprovadorEmail || undefined,
          aprovadorSenhaOuPin: aprovadorSenha || undefined,
        }),
      });

      setVendaAtivaId(res.vendaId);
      setVendaNumero(res.numeroSequencial);
      setSubtotalCobrarCentavos(res.cotacao.subtotalCentavos);
      setDescontoCobrarCentavos(res.cotacao.descontoTotalCentavos);
      setTotalCobrarCentavos(res.cotacao.totalCentavos);
      setPagamentos([]);
      setValorPgtoInput((res.cotacao.totalCentavos / 100).toFixed(2).replace(".", ","));
      setValorRecebidoDinheiroInput("");
      setModalCobranca(true);
      setSacolaMobileAberta(false);
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        if (err.codigo === "APROVACAO_GERENCIAL_OBRIGATORIA") {
          setModalDesconto(true);
        }
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    } finally {
      setProcessando(false);
    }
  }

  const totalAprovadoCobranca = pagamentos
    .filter((p) => p.status === "aprovada")
    .reduce((a, b) => a + b.valorCentavos, 0);
  const temPagamentoIncerto = pagamentos.some((p) => p.status === "incerto");
  const restanteCobranca = Math.max(0, totalCobrarCentavos - totalAprovadoCobranca);

  async function adicionarPagamento() {
    if (!vendaAtivaId) return;
    setProcessando(true);
    setFeedback(null);
    try {
      const valorAplicar = parseValorInputBR(valorPgtoInput);
      const valorRecebido =
        meioAtual === "dinheiro" && valorRecebidoDinheiroInput.trim()
          ? parseValorInputBR(valorRecebidoDinheiroInput)
          : valorAplicar;

      const res = await apiFetch<PagamentoAplicado>("/api/vendas", {
        method: "POST",
        body: JSON.stringify({
          acao: "pagar",
          vendaId: vendaAtivaId,
          meio: meioAtual,
          valorCentavos: valorAplicar,
          valorRecebidoCentavos: valorRecebido,
          parcelas: parcelasInput,
          bandeira: bandeiraInput || undefined,
          nsu: nsuInput || undefined,
          creditoCodigo: creditoCodigoInput || undefined,
          conferidoManualmente: pixConferido,
          simularFalha: simularQuedaConexao ? "timeout_pos_aprovacao" : undefined,
        }),
      });

      const novos = [...pagamentos, { ...res, meio: meioAtual }];
      setPagamentos(novos);

      const novoAprovado = novos
        .filter((p) => p.status === "aprovada")
        .reduce((a, b) => a + b.valorCentavos, 0);
      const novoRestante = Math.max(0, totalCobrarCentavos - novoAprovado);
      setValorPgtoInput((novoRestante / 100).toFixed(2).replace(".", ","));
      setValorRecebidoDinheiroInput("");
      setSimularQuedaConexao(false);
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      } else if (err instanceof Error) {
        setFeedback({ tipo: "erro", titulo: err.message });
      }
    } finally {
      setProcessando(false);
    }
  }

  async function consultarPagamentoIncerto(tentativaId: string) {
    setProcessando(true);
    try {
      const res = await apiFetch<{ status: string; mensagem: string }>("/api/vendas", {
        method: "POST",
        body: JSON.stringify({ acao: "consultar_pagamento", tentativaId }),
      });
      setPagamentos((prev) =>
        prev.map((p) =>
          p.tentativaId === tentativaId ? { ...p, status: res.status, mensagem: res.mensagem } : p
        )
      );
      setFeedback({ tipo: "ok", titulo: res.mensagem });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    } finally {
      setProcessando(false);
    }
  }

  async function finalizarVendaCompleta() {
    if (!vendaAtivaId) return;
    setProcessando(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        vendaId: string;
        numeroSequencial: number;
        fiscal: { status: string; mensagem: string };
        impressao: { sucesso: boolean; textoComprovante: string; erro?: string };
      }>("/api/vendas", {
        method: "POST",
        body: JSON.stringify({
          acao: "concluir",
          vendaId: vendaAtivaId,
          chaveIdempotencia: `ui_concluir_${vendaAtivaId}`,
          simularImpressoraDesligada: simularImpressoraOff,
        }),
      });

      setComprovanteFinal({
        vendaId: res.vendaId,
        numero: res.numeroSequencial,
        texto: res.impressao.textoComprovante,
        statusFiscal: res.fiscal.status,
        mensagemFiscal: res.fiscal.mensagem,
        erroImpressao: res.impressao.erro,
      });
      setModalCobranca(false);
      setVendaAtivaId(null);
      setSacola([]);
      setDescontoEntrada("");
      setMotivoDesconto("");
      setClienteSelecionado(null);
      await carregarDados();
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    } finally {
      setProcessando(false);
    }
  }

  async function cancelarCobrancaEmAndamento() {
    if (!vendaAtivaId) {
      setModalCobranca(false);
      return;
    }
    try {
      await apiFetch("/api/vendas", {
        method: "POST",
        body: JSON.stringify({ acao: "desistir", vendaId: vendaAtivaId }),
      });
      setVendaAtivaId(null);
      setPagamentos([]);
      setModalCobranca(false);
      await carregarDados();
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    }
  }

  async function salvarReservaDaSacola(e: React.FormEvent) {
    e.preventDefault();
    if (sacola.length === 0) return;
    setProcessando(true);
    try {
      const res = await apiFetch<{ codigoCurto: string }>("/api/reservas", {
        method: "POST",
        body: JSON.stringify({
          acao: "criar_reserva",
          tipo: reservaTipo,
          clienteId: clienteSelecionado?.id ?? null,
          nomeContato: reservaNome || clienteSelecionado?.nome || "Cliente balcão",
          telefoneContato: reservaTel || clienteSelecionado?.telefone || undefined,
          itens: sacola.map((i) => ({
            varianteId: i.variante.varianteId,
            quantidade: i.quantidade,
          })),
        }),
      });
      setModalReserva(false);
      setReservaNome("");
      setReservaTel("");
      setSacola([]);
      await carregarDados();
      setFeedback({
        tipo: "ok",
        titulo: `Peças separadas sob código ${res.codigoCurto}.`,
        detalhe: "Acompanhe ou converta em venda na aba Reservas.",
      });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message, detalhe: err.proximaAcao });
      }
    } finally {
      setProcessando(false);
    }
  }

  async function guardarRascunhoServidor() {
    if (sacola.length === 0) return;
    try {
      await apiFetch("/api/operacao", {
        method: "POST",
        body: JSON.stringify({
          acao: "salvar_rascunho",
          nomeAtendimento: clienteSelecionado?.nome || `Atendimento ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`,
          clienteId: clienteSelecionado?.id ?? null,
          itens: sacola.map((i) => ({
            varianteId: i.variante.varianteId,
            quantidade: i.quantidade,
          })),
        }),
      });
      setFeedback({
        tipo: "ok",
        titulo: "Atendimento salvo para depois (sem bloquear estoque).",
      });
    } catch (err) {
      if (err instanceof ErroApiCliente) {
        setFeedback({ tipo: "erro", titulo: err.message });
      }
    }
  }

  const painelSacola = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-[#E4E4E7] px-4 py-3">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-[#EB5A1E]" aria-hidden="true" />
          <h2 className="text-sm font-bold">Sacola ({qtdTotalPecas})</h2>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setModalCliente(true)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E4E4E7] px-2.5 text-xs font-semibold text-[#3E3E44] hover:bg-[#EAEAEF]"
          >
            <User className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{clienteSelecionado ? clienteSelecionado.nome.split(" ")[0] : "Cliente (F4)"}</span>
          </button>
          {sacolaMobileAberta && (
            <button
              type="button"
              onClick={() => setSacolaMobileAberta(false)}
              aria-label="Fechar sacola"
              className="rounded-lg p-2 text-[#64646C]"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* Lista de itens da sacola */}
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {sacola.length === 0 ? (
          <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-[#D4D4D8] px-4 text-center">
            <p className="text-sm font-semibold text-[#3E3E44]">Sacola vazia</p>
            <p className="mt-1 text-xs text-[#64646C]">
              Leia uma etiqueta (ex.: CJ101-AZ-40) ou toque em uma peça ao lado.
            </p>
          </div>
        ) : (
          sacola.map((item) => (
            <SwipeActionRow
              key={item.variante.varianteId}
              rotuloArquivar="Separar"
              onArquivar={() => setModalReserva(true)}
              onApagar={() =>
                setSacola((prev) =>
                  prev.filter((i) => i.variante.varianteId !== item.variante.varianteId)
                )
              }
            >
              <div className="flex items-center gap-2.5 rounded-xl border border-[#E4E4E7] bg-[#F5F5F6] p-2.5">
                <img
                  src={item.variante.fotoUrl || "/pecas/blusa-trico.svg"}
                  alt={item.variante.modeloNome}
                  className="h-14 w-11 shrink-0 rounded-lg border border-[#E4E4E7] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-[#0B0B0C]">
                    {item.variante.modeloNome}
                  </p>
                  <p className="text-[11px] text-[#64646C]">
                    {item.variante.corNome} · Tam {item.variante.tamanho}
                  </p>
                  <p className="tabular-nums text-xs font-semibold text-[#EB5A1E]">
                    {formatarReais(
                      (item.precoManualCentavos ?? item.variante.precoCentavos) * item.quantidade
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Diminuir quantidade"
                    onClick={() =>
                      setSacola((prev) =>
                        prev
                          .map((i) =>
                            i.variante.varianteId === item.variante.varianteId
                              ? { ...i, quantidade: i.quantidade - 1 }
                              : i
                          )
                          .filter((i) => i.quantidade > 0)
                      )
                    }
                    className="veste-press flex h-9 w-9 min-h-[36px] items-center justify-center rounded-lg border border-[#D4D4D8] bg-white hover:bg-[#EAEAEF]"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="tabular-nums w-6 text-center text-xs font-bold">
                    {item.quantidade}
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar quantidade"
                    onClick={() => adicionarNaSacola(item.variante)}
                    className="veste-press flex h-9 w-9 min-h-[36px] items-center justify-center rounded-lg border border-[#D4D4D8] bg-white hover:bg-[#EAEAEF]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remover peça"
                    onClick={() =>
                      setSacola((prev) =>
                        prev.filter((i) => i.variante.varianteId !== item.variante.varianteId)
                      )
                    }
                    className="veste-press flex h-9 w-9 min-h-[36px] items-center justify-center rounded-lg text-[#991B1B] hover:bg-[#FDF0EE]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </SwipeActionRow>
          ))
        )}
      </div>

      {/* Rodapé da sacola: totais e ação principal */}
      <div className="border-t border-[#E4E4E7] bg-white p-4">
        <div className="mb-3 space-y-1 text-xs">
          <div className="flex justify-between text-[#64646C]">
            <span>Subtotal</span>
            <span className="tabular-nums font-medium">{formatarReais(subtotalSacola)}</span>
          </div>
          {descontoPreliminar > 0 && (
            <div className="flex justify-between text-[#166534]">
              <span>Desconto</span>
              <span className="tabular-nums font-semibold">
                -{formatarReais(descontoPreliminar)}
              </span>
            </div>
          )}
          <div className="flex justify-between border-t border-[#E4E4E7] pt-2 text-base font-bold text-[#0B0B0C]">
            <span>Total</span>
            <RollingNumber valor={formatarReais(totalSacola)} />
          </div>
        </div>

        <div className="mb-2.5 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={sacola.length === 0}
            onClick={() => setModalDesconto(true)}
            className="veste-press veste-icon-trigger flex items-center justify-center gap-1 rounded-xl border border-[#D4D4D8] bg-white px-2 py-2 text-xs font-semibold text-[#0B0B0C] hover:bg-[#EAEAEF] disabled:opacity-40"
          >
            <Percent className="veste-anim-swing h-3.5 w-3.5" aria-hidden="true" />
            <span>Desc. (F6)</span>
          </button>
          <button
            type="button"
            disabled={sacola.length === 0}
            onClick={() => setModalReserva(true)}
            className="veste-press veste-icon-trigger flex items-center justify-center gap-1 rounded-xl border border-[#D4D4D8] bg-white px-2 py-2 text-xs font-semibold text-[#0B0B0C] hover:bg-[#EAEAEF] disabled:opacity-40"
          >
            <Bookmark className="veste-anim-bob h-3.5 w-3.5" aria-hidden="true" />
            <span>Separar</span>
          </button>
          <button
            type="button"
            disabled={sacola.length === 0}
            onClick={guardarRascunhoServidor}
            className="veste-press veste-icon-trigger flex items-center justify-center gap-1 rounded-xl border border-[#D4D4D8] bg-white px-2 py-2 text-xs font-semibold text-[#0B0B0C] hover:bg-[#EAEAEF] disabled:opacity-40"
          >
            <Save className="veste-anim-bob h-3.5 w-3.5" aria-hidden="true" />
            <span>Guardar</span>
          </button>
        </div>

        {!turno ? (
          <Link
            href="/caixa"
            className="btn-touch flex w-full items-center justify-center gap-2 rounded-xl bg-[#92400E] px-4 py-3 text-sm font-bold text-white hover:opacity-95"
          >
            <Wallet className="h-4 w-4" aria-hidden="true" />
            <span>Abrir caixa antes de cobrar</span>
          </Link>
        ) : turno.deDiaAnterior ? (
          <Link
            href="/caixa"
            className="btn-touch flex w-full items-center justify-center gap-2 rounded-xl bg-[#991B1B] px-4 py-3 text-sm font-bold text-white"
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>Fechar turno de ontem</span>
          </Link>
        ) : (
          <button
            type="button"
            disabled={sacola.length === 0 || processando}
            onClick={iniciarFluxoCobranca}
            className="veste-press tabular-nums flex w-full items-center justify-center gap-2 rounded-full bg-[#EB5A1E] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#D14A13] disabled:opacity-40"
          >
            <span>
              {processando
                ? "Preparando cobrança..."
                : `Receber ${formatarReais(totalSacola)} (F8)`}
            </span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <AppShell
      sessao={sessao}
      titulo="Vender"
      subtitulo={`${sessao.lojaNome} · ${turno ? `Turno aberto (${turno.operadorNome})` : "Caixa fechado (consulta liberada)"}`}
      semPaddingConteudo
      acoesCabecalho={
        <div className="flex items-center gap-2">
          {turno ? (
            <StatusBadge
              tipo={turno.deDiaAnterior ? "erro" : "ok"}
              texto={turno.deDiaAnterior ? "Turno de ontem aberto" : "Caixa aberto"}
            />
          ) : (
            <Link
              href="/caixa"
              className="btn-touch inline-flex items-center gap-1.5 rounded-full bg-[#EB5A1E] px-3 py-2 text-xs font-bold text-white"
            >
              Abrir caixa
            </Link>
          )}
        </div>
      }
    >
      {/* Layout principal 1366×768: catálogo + sacola fixa à direita */}
      <div className="flex min-h-[calc(100vh-105px)] flex-col lg:flex-row">
        {/* Coluna de busca e grade de peças */}
        <section className="min-w-0 flex-1 p-4 lg:p-5">
          {feedback && (
            <div className="mb-3">
              <BannerFeedback
                tipo={feedback.tipo}
                titulo={feedback.titulo}
                detalhe={feedback.detalhe}
                onFechar={() => setFeedback(null)}
              />
            </div>
          )}

          {/* Barra de busca + leitor de etiqueta */}
          <form onSubmit={aoEnviarBusca} className="mb-3 flex gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64646C]"
                aria-hidden="true"
              />
              <input
                ref={buscaRef}
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar peça, cor, tamanho ou ler etiqueta (F2) — ex.: CJ101-AZ-40"
                aria-label="Buscar peça ou ler código de etiqueta"
                className="w-full rounded-xl border border-[#D4D4D8] bg-white pl-10 pr-4 text-sm text-[#0B0B0C]"
              />
            </div>
            <button
              type="submit"
              className="rounded-full bg-[#0B0B0C] px-4 text-sm font-semibold text-white hover:bg-[#31373E]"
            >
              Buscar
            </button>
          </form>

          {/* Filtros de categoria */}
          <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Categorias">
            {CATEGORIAS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoria(cat)}
                className={`min-h-[38px] rounded-full px-3.5 text-xs font-semibold transition ${
                  categoria === cat
                    ? "bg-[#EB5A1E] text-white"
                    : "border border-[#E4E4E7] bg-white text-[#3E3E44] hover:bg-[#EAEAEF]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Grade de cartões de boutique: 2 colunas no celular (390px), 3-4 no desktop */}
          {carregandoCatalogo ? (
            <p className="py-10 text-center text-sm text-[#64646C]">Carregando peças...</p>
          ) : modelosAgrupados.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D4D4D8] bg-white p-8 text-center">
              <p className="font-semibold text-[#0B0B0C]">Nenhuma peça encontrada</p>
              <p className="mt-1 text-xs text-[#64646C]">
                Tente buscar por outra palavra ou limpe o filtro de categoria.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {modelosAgrupados.map((m) => (
                <button
                  key={m.referencia}
                  type="button"
                  onClick={() => setModeloModalRef(m.referencia)}
                  className="veste-card-lift veste-press group flex flex-col overflow-hidden rounded-[24px] border border-[#E4E4E7] bg-white text-left shadow-[0_1px_4px_rgba(0,0,0,0.04)] transition hover:border-[#EB5A1E]"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#EAEAEF]">
                    <img
                      src={m.fotoUrl || "/pecas/blusa-trico.svg"}
                      alt={m.nome}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                    />
                    <span className="absolute left-2 top-2 rounded-md bg-white/95 px-2 py-0.5 text-[11px] font-bold text-[#0B0B0C]">
                      {m.referencia}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-3">
                    <div>
                      <p className="line-clamp-2 text-xs font-bold leading-snug text-[#0B0B0C] sm:text-sm">
                        {m.nome}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#64646C]">
                        {m.totalDisponivel > 0
                          ? `${m.totalDisponivel} disponível(is)`
                          : "Esgotada na loja"}
                      </p>
                    </div>
                    <p className="tabular-nums mt-2 text-sm font-bold text-[#EB5A1E]">
                      {formatarReais(m.precoCentavos)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Sacola fixa à direita no computador */}
        <aside
          aria-label="Sacola de compras"
          className="hidden w-[348px] shrink-0 p-4 pl-0 lg:block"
        >
          <div className="sticky top-3 h-[calc(100vh-124px)] overflow-hidden rounded-[26px] border border-[#E4E4E7] bg-white shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
            {painelSacola}
          </div>
        </aside>
      </div>

      {/* Faixa fixa da sacola no celular (acima da navegação inferior) */}
      <div className="no-print fixed bottom-[60px] left-0 right-0 z-20 border-t border-[#D4D4D8] bg-white px-4 py-2 shadow-md lg:hidden">
        <button
          type="button"
          onClick={() => setSacolaMobileAberta(true)}
          className="flex w-full items-center justify-between rounded-full bg-[#EB5A1E] px-4 py-2.5 text-sm font-bold text-white"
        >
          <span>
            Ver sacola · {qtdTotalPecas} {qtdTotalPecas === 1 ? "peça" : "peças"}
          </span>
          <span className="tabular-nums">{formatarReais(totalSacola)}</span>
        </button>
      </div>

      {/* Drawer em tela cheia da sacola no celular */}
      {sacolaMobileAberta && (
        <div className="fixed inset-0 z-50 bg-white lg:hidden">{painelSacola}</div>
      )}

      {/* Modal de seleção de cor e tamanho (Pergunta 1: "Tem essa calça no 40 em outra cor?") */}
      {modeloAtivoModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Escolher cor e tamanho de ${modeloAtivoModal.nome}`}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#EB5A1E]">
                  Ref. {modeloAtivoModal.referencia}
                </p>
                <h3 className="text-lg font-bold text-[#0B0B0C]">{modeloAtivoModal.nome}</h3>
                <p className="tabular-nums text-sm font-semibold text-[#64646C]">
                  {formatarReais(modeloAtivoModal.precoCentavos)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModeloModalRef(null)}
                aria-label="Fechar seleção"
                className="rounded-xl p-2 text-[#64646C] hover:bg-[#EAEAEF]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              {Object.entries(
                modeloAtivoModal.variantes.reduce<Record<string, VarianteComSaldo[]>>((acc, v) => {
                  const list = acc[v.corNome] ?? [];
                  list.push(v);
                  acc[v.corNome] = list;
                  return acc;
                }, {})
              ).map(([cor, lista]) => (
                <div key={cor} className="rounded-xl border border-[#E4E4E7] bg-[#F5F5F6] p-3">
                  <div className="mb-2 flex items-center gap-2">
                    <span
                      className="h-4 w-4 rounded-full border border-black/20"
                      style={{ backgroundColor: lista[0]?.corHex || "#0B0B0C" }}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-bold text-[#0B0B0C]">{cor}</span>
                    <span className="text-xs text-[#64646C]">
                      · {lista[0]?.localizacaoPadrao}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {lista.map((v) => (
                      <button
                        key={v.varianteId}
                        type="button"
                        disabled={v.disponivel <= 0}
                        onClick={() => {
                          adicionarNaSacola(v);
                          setModeloModalRef(null);
                        }}
                        className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                          v.disponivel > 0
                            ? "border-[#D4D4D8] bg-white hover:border-[#EB5A1E] hover:bg-[#FFF1EB]"
                            : "cursor-not-allowed border-[#E4E4E7] bg-[#EAEAEF] opacity-60"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="text-sm font-bold">Tam {v.tamanho}</span>
                          <span className="tabular-nums text-xs font-bold text-[#EB5A1E]">
                            {v.disponivel > 0 ? `${v.disponivel} livre` : "Esgotada"}
                          </span>
                        </div>
                        <span className="mt-0.5 text-[11px] text-[#64646C]">
                          {v.fisicaApta} na loja
                          {v.reservada > 0 ? ` · ${v.reservada} separada` : ""}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal Desconto + Alçada gerencial */}
      {modalDesconto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Aplicar desconto na sacola"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">Desconto na sacola</h3>
              <button type="button" onClick={() => setModalDesconto(false)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDescontoTipo("percentual")}
                  className={`rounded-xl border py-2 text-xs font-bold ${
                    descontoTipo === "percentual"
                      ? "border-[#EB5A1E] bg-[#FFF1EB] text-[#D14A13]"
                      : "border-[#D4D4D8]"
                  }`}
                >
                  Percentual (%)
                </button>
                <button
                  type="button"
                  onClick={() => setDescontoTipo("valor")}
                  className={`rounded-xl border py-2 text-xs font-bold ${
                    descontoTipo === "valor"
                      ? "border-[#EB5A1E] bg-[#FFF1EB] text-[#D14A13]"
                      : "border-[#D4D4D8]"
                  }`}
                >
                  Valor fixo (R$)
                </button>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  {descontoTipo === "percentual" ? "Percentual (ex.: 10)" : "Valor em reais (ex.: 20,00)"}
                </label>
                <input
                  value={descontoEntrada}
                  onChange={(e) => setDescontoEntrada(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D4D8] px-3 text-sm"
                  placeholder={descontoTipo === "percentual" ? "10" : "20,00"}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Motivo</label>
                <input
                  value={motivoDesconto}
                  onChange={(e) => setMotivoDesconto(e.target.value)}
                  className="w-full rounded-xl border border-[#D4D4D8] px-3 text-sm"
                  placeholder="Ex.: Cliente fidelidade / pagamento à vista"
                />
              </div>
              <details className="rounded-xl border border-[#E4E4E7] bg-[#F5F5F6] p-3">
                <summary className="cursor-pointer text-xs font-semibold text-[#3E3E44]">
                  Aprovação gerencial (necessária acima do seu limite)
                </summary>
                <div className="mt-2 space-y-2">
                  <input
                    type="email"
                    value={aprovadorEmail}
                    onChange={(e) => setAprovadorEmail(e.target.value)}
                    placeholder="E-mail da gerência (ex.: rafaela@vesteararangua.exemplo)"
                    className="w-full rounded-lg border border-[#D4D4D8] bg-white px-3 text-xs"
                  />
                  <input
                    type="password"
                    value={aprovadorSenha}
                    onChange={(e) => setAprovadorSenha(e.target.value)}
                    placeholder="Senha ou PIN da gerência (ex.: 4321)"
                    className="w-full rounded-lg border border-[#D4D4D8] bg-white px-3 text-xs"
                  />
                </div>
              </details>
              <button
                type="button"
                onClick={() => setModalDesconto(false)}
                className="w-full rounded-full bg-[#EB5A1E] py-3 text-sm font-bold text-white"
              >
                Aplicar desconto
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Selecionar Cliente */}
      {modalCliente && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Selecionar cliente"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">Identificar cliente (opcional)</h3>
              <button type="button" onClick={() => setModalCliente(false)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              value={buscaCliente}
              onChange={(e) => setBuscaCliente(e.target.value)}
              placeholder="Filtrar por nome ou telefone..."
              className="mb-3 w-full rounded-xl border border-[#D4D4D8] px-3 text-sm"
            />
            <div className="max-h-60 space-y-1.5 overflow-y-auto">
              <button
                type="button"
                onClick={() => {
                  setClienteSelecionado(null);
                  setModalCliente(false);
                }}
                className="w-full rounded-xl border border-[#E4E4E7] px-3 py-2 text-left text-xs font-semibold hover:bg-[#EAEAEF]"
              >
                Venda sem cliente identificada
              </button>
              {clientes
                .filter((c) =>
                  c.nome.toLowerCase().includes(buscaCliente.toLowerCase()) ||
                  (c.telefone ?? "").includes(buscaCliente)
                )
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setClienteSelecionado(c);
                      setModalCliente(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-[#E4E4E7] px-3 py-2.5 text-left hover:border-[#EB5A1E] hover:bg-[#FFF1EB]"
                  >
                    <div>
                      <p className="text-sm font-semibold">{c.nome}</p>
                      <p className="text-xs text-[#64646C]">{c.telefone ?? "Sem telefone"}</p>
                    </div>
                    {Number(c.credito_disponivel_centavos) > 0 && (
                      <StatusBadge
                        tipo="ok"
                        texto={`Crédito ${formatarReais(Number(c.credito_disponivel_centavos))}`}
                      />
                    )}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal Reserva / Provador */}
      {modalReserva && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Separar peças em reserva ou provador"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <form onSubmit={salvarReservaDaSacola} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Separar peças da sacola</h3>
              <button type="button" onClick={() => setModalReserva(false)} className="p-2">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setReservaTipo("reserva")}
                className={`rounded-xl border py-2 text-xs font-bold ${
                  reservaTipo === "reserva"
                    ? "border-[#EB5A1E] bg-[#FFF1EB] text-[#D14A13]"
                    : "border-[#D4D4D8]"
                }`}
              >
                Reserva (24h)
              </button>
              <button
                type="button"
                onClick={() => setReservaTipo("provador")}
                className={`rounded-xl border py-2 text-xs font-bold ${
                  reservaTipo === "provador"
                    ? "border-[#EB5A1E] bg-[#FFF1EB] text-[#D14A13]"
                    : "border-[#D4D4D8]"
                }`}
              >
                Provador (2h)
              </button>
            </div>
            <input
              required
              value={reservaNome}
              onChange={(e) => setReservaNome(e.target.value)}
              placeholder="Nome da cliente (ex.: Carla - foi ao banco)"
              className="w-full rounded-xl border border-[#D4D4D8] px-3 text-sm"
            />
            <input
              value={reservaTel}
              onChange={(e) => setReservaTel(e.target.value)}
              placeholder="Telefone (opcional)"
              className="w-full rounded-xl border border-[#D4D4D8] px-3 text-sm"
            />
            <button
              type="submit"
              disabled={processando}
              className="w-full rounded-full bg-[#EB5A1E] py-3 text-sm font-bold text-white"
            >
              Confirmar separação ({qtdTotalPecas} peça(s))
            </button>
          </form>
        </div>
      )}

      {/* Modal de Cobrança Combinada */}
      {modalCobranca && vendaAtivaId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Receber pagamento da venda"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#EB5A1E]">
                  Cobrança · Venda #{vendaNumero}
                </p>
                <h3 className="tabular-nums text-xl font-bold">
                  Total {formatarReais(totalCobrarCentavos)}
                </h3>
                {descontoCobrarCentavos > 0 && (
                  <p className="tabular-nums text-xs text-[#166534]">
                    Subtotal {formatarReais(subtotalCobrarCentavos)} · Economia de{" "}
                    {formatarReais(descontoCobrarCentavos)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={cancelarCobrancaEmAndamento}
                className="rounded-xl border border-[#E4E4E7] px-3 py-2 text-xs font-semibold text-[#64646C]"
              >
                Voltar
              </button>
            </div>

            {feedback && (
              <div className="mb-3">
                <BannerFeedback
                  tipo={feedback.tipo}
                  titulo={feedback.titulo}
                  detalhe={feedback.detalhe}
                />
              </div>
            )}

            {/* Pagamentos já lançados */}
            {pagamentos.length > 0 && (
              <div className="mb-4 space-y-2 rounded-xl border border-[#E4E4E7] bg-[#F5F5F6] p-3">
                <p className="text-xs font-bold text-[#3E3E44]">Pagamentos registrados</p>
                {pagamentos.map((p) => (
                  <div
                    key={p.tentativaId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-bold uppercase">{p.meio.replace("_", " ")}</span>{" "}
                      <span className="tabular-nums font-semibold">
                        {formatarReais(p.valorCentavos)}
                      </span>
                      {p.trocoCentavos > 0 && (
                        <span className="ml-1.5 text-[#166534]">
                          (Troco {formatarReais(p.trocoCentavos)})
                        </span>
                      )}
                      <p className="text-[11px] text-[#64646C]">{p.mensagem}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        tipo={
                          p.status === "aprovada"
                            ? "ok"
                            : p.status === "incerto"
                              ? "aviso"
                              : "erro"
                        }
                        texto={p.status}
                      />
                      {p.status === "incerto" && (
                        <button
                          type="button"
                          onClick={() => consultarPagamentoIncerto(p.tentativaId)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#EB5A1E] px-2.5 text-xs font-bold text-white"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Consultar</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Novo lançamento de pagamento se ainda houver restante */}
            {restanteCobranca > 0 && (
              <div className="space-y-3 rounded-xl border border-[#E4E4E7] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#3E3E44]">Falta receber</span>
                  <span className="tabular-nums text-base font-bold text-[#EB5A1E]">
                    {formatarReais(restanteCobranca)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {(
                    [
                      ["pix_manual", "Pix manual"],
                      ["dinheiro", "Dinheiro"],
                      ["debito_externo", "Débito"],
                      ["credito_externo", "Crédito"],
                      ["pix_integrado", "Pix QR (Sim)"],
                      ["cartao_integrado", "Cartão (Sim)"],
                      ["credito_loja", "Vale loja"],
                      ["crediario", "Crediário"],
                    ] as Array<[MeioPagamento, string]>
                  ).map(([id, rotulo]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMeioAtual(id)}
                      className={`min-h-[40px] rounded-lg border px-2 text-xs font-semibold ${
                        meioAtual === id
                          ? "border-[#EB5A1E] bg-[#FFF1EB] text-[#D14A13]"
                          : "border-[#E4E4E7] bg-white text-[#3E3E44]"
                      }`}
                    >
                      {rotulo}
                    </button>
                  ))}
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">
                      Valor a pagar neste meio (R$)
                    </label>
                    <input
                      value={valorPgtoInput}
                      onChange={(e) => setValorPgtoInput(e.target.value)}
                      className="tabular-nums w-full rounded-xl border border-[#D4D4D8] px-3 text-sm font-semibold"
                    />
                  </div>

                  {meioAtual === "dinheiro" && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold">
                        Recebido em dinheiro (para troco)
                      </label>
                      <input
                        value={valorRecebidoDinheiroInput}
                        onChange={(e) => setValorRecebidoDinheiroInput(e.target.value)}
                        placeholder={valorPgtoInput}
                        className="tabular-nums w-full rounded-xl border border-[#D4D4D8] px-3 text-sm"
                      />
                    </div>
                  )}

                  {(meioAtual === "credito_externo" ||
                    meioAtual === "cartao_integrado" ||
                    meioAtual === "crediario") && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Parcelas</label>
                      <select
                        value={parcelasInput}
                        onChange={(e) => setParcelasInput(Number(e.target.value))}
                        className="w-full rounded-xl border border-[#D4D4D8] bg-white px-3 text-sm"
                      >
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                          <option key={n} value={n}>
                            {n}x
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {meioAtual === "dinheiro" && (
                  <div className="flex flex-wrap gap-1.5">
                    {[5000, 10000, 15000, 20000].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          setValorRecebidoDinheiroInput((v / 100).toFixed(2).replace(".", ","))
                        }
                        className="min-h-[34px] rounded-lg border border-[#E4E4E7] bg-[#F5F5F6] px-2.5 text-xs font-semibold"
                      >
                        Nota {formatarReais(v)}
                      </button>
                    ))}
                  </div>
                )}

                {meioAtual === "pix_manual" && (
                  <label className="flex items-center gap-2 text-xs font-medium text-[#3E3E44]">
                    <input
                      type="checkbox"
                      checked={pixConferido}
                      onChange={(e) => setPixConferido(e.target.checked)}
                      className="h-4 w-4 min-h-0"
                    />
                    <span>Conferido manualmente na conta da loja</span>
                  </label>
                )}

                {(meioAtual === "debito_externo" || meioAtual === "credito_externo") && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={bandeiraInput}
                      onChange={(e) => setBandeiraInput(e.target.value)}
                      placeholder="Bandeira (conferir no recibo)"
                      className="rounded-lg border border-[#D4D4D8] px-2.5 text-xs"
                    />
                    <input
                      value={nsuInput}
                      onChange={(e) => setNsuInput(e.target.value)}
                      placeholder="NSU / Autorização"
                      className="rounded-lg border border-[#D4D4D8] px-2.5 text-xs"
                    />
                  </div>
                )}

                {meioAtual === "credito_loja" && (
                  <input
                    value={creditoCodigoInput}
                    onChange={(e) => setCreditoCodigoInput(e.target.value)}
                    placeholder="Código do vale/crédito (ex.: VALE-123456)"
                    className="w-full rounded-xl border border-[#D4D4D8] px-3 text-sm"
                  />
                )}

                {(meioAtual === "pix_integrado" || meioAtual === "cartao_integrado") && (
                  <label className="flex items-center gap-2 text-xs text-[#92400E]">
                    <input
                      type="checkbox"
                      checked={simularQuedaConexao}
                      onChange={(e) => setSimularQuedaConexao(e.target.checked)}
                      className="h-4 w-4 min-h-0"
                    />
                    <span>Ensaiar queda de conexão pós-aprovação (teste Caso 14)</span>
                  </label>
                )}

                <button
                  type="button"
                  disabled={processando}
                  onClick={adicionarPagamento}
                  className="w-full rounded-full bg-[#0B0B0C] py-3 text-sm font-bold text-white hover:bg-[#31373E] disabled:opacity-50"
                >
                  Registrar pagamento
                </button>
              </div>
            )}

            {/* Botão final de conclusão (nunca dispara por Enter acidental) */}
            {restanteCobranca === 0 && !temPagamentoIncerto && (
              <div className="mt-4 space-y-2.5">
                <label className="flex items-center gap-2 text-xs text-[#64646C]">
                  <input
                    type="checkbox"
                    checked={simularImpressoraOff}
                    onChange={(e) => setSimularImpressoraOff(e.target.checked)}
                    className="h-4 w-4 min-h-0"
                  />
                  <span>Ensaiar impressora desligada (preserva venda e libera reimpressão)</span>
                </label>
                <button
                  type="button"
                  disabled={processando}
                  onClick={finalizarVendaCompleta}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[#EB5A1E] py-3.5 text-sm font-bold text-white hover:bg-[#D14A13]"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{processando ? "Concluindo..." : "Concluir venda e emitir comprovante"}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Comprovante pós-venda */}
      {comprovanteFinal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Venda concluída"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5">
            <div className="mb-3 flex items-center gap-2.5 text-[#166534]">
              <AnimatedCheckSvg ativo tamanho={28} />
              <h3 className="text-base font-bold">
                Venda #{comprovanteFinal.numero} concluída!
              </h3>
            </div>
            <p className="mb-3 text-xs text-[#64646C]">{comprovanteFinal.mensagemFiscal}</p>
            {comprovanteFinal.erroImpressao && (
              <div className="mb-3">
                <BannerFeedback
                  tipo="aviso"
                  titulo="Impressora sem resposta"
                  detalhe={comprovanteFinal.erroImpressao}
                />
              </div>
            )}
            <pre className="keep-light overflow-x-auto rounded-xl border border-[#E4E4E7] bg-[#F5F5F6] p-3 font-mono text-[11px] leading-relaxed text-[#0B0B0C]">
              {comprovanteFinal.texto}
            </pre>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D4D8] py-2.5 text-xs font-bold"
              >
                <Printer className="h-4 w-4" />
                <span>Imprimir</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await apiFetch<{ textoComprovante: string }>("/api/vendas", {
                    method: "POST",
                    body: JSON.stringify({
                      acao: "reimprimir",
                      vendaId: comprovanteFinal.vendaId,
                      modoPresente: true,
                    }),
                  });
                  setComprovanteFinal({ ...comprovanteFinal, texto: res.textoComprovante });
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D4D8] py-2.5 text-xs font-bold"
              >
                <Gift className="h-4 w-4" />
                <span>Cupom presente</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setComprovanteFinal(null)}
              className="mt-2.5 w-full rounded-full bg-[#EB5A1E] py-3 text-sm font-bold text-white"
            >
              Nova venda
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
