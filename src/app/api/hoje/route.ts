import { NextResponse } from "next/server";
import { getDb } from "@/lib/db/client";
import { exigirSessaoAtual } from "@/lib/auth/session";
import { obterPainelHoje, obterRelatoriosGerenciais } from "@/lib/services/gestao-operacao";
import { gerarCsvSeguro } from "@/lib/domain/csv-safe";
import { formatarMoeda } from "@/lib/domain/money";
import { exigirPermissao } from "@/lib/auth/rbac";
import { responderErro, responderJson } from "@/lib/http/api";

export async function GET(req: Request) {
  try {
    const sessao = await exigirSessaoAtual();
    const { searchParams } = new URL(req.url);
    const db = await getDb();
    const tipo = searchParams.get("tipo") ?? "hoje";

    if (tipo === "relatorios") {
      return responderJson(await obterRelatoriosGerenciais(db, sessao));
    }

    if (tipo === "exportar_csv") {
      exigirPermissao(sessao.papel, "relatorios:exportar", sessao.permissoesExtras);
      const rel = await obterRelatoriosGerenciais(db, sessao);
      const csv = gerarCsvSeguro(
        ["Referência", "Modelo", "Peças vendidas", "Receita líquida", "Custo conhecido", "Margem bruta (%)", "Classe ABC"],
        rel.curvaAbc.map((m) => [
          m.referencia,
          m.nome,
          m.pecasVendidas,
          formatarMoeda(m.receitaLiquidaCentavos),
          formatarMoeda(m.custoConhecidoCentavos),
          m.margemBrutaPct !== null ? `${m.margemBrutaPct}%` : "Custo pendente",
          m.classeAbc,
        ])
      );
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="veste-relatorio-vendas.csv"`,
        },
      });
    }

    return responderJson(await obterPainelHoje(db, sessao));
  } catch (err) {
    return responderErro(err);
  }
}
