import { obterSessaoAtual } from "@/lib/auth/session";
import { rotaInicialPorPapel } from "@/lib/auth/rbac";
import { responderErro, responderJson } from "@/lib/http/api";

export async function GET() {
  try {
    const sessao = await obterSessaoAtual();
    if (!sessao) {
      return responderJson({ autenticado: false, sessao: null });
    }
    return responderJson({
      autenticado: true,
      sessao,
      rotaInicial: rotaInicialPorPapel(sessao.papel),
    });
  } catch (err) {
    return responderErro(err);
  }
}
