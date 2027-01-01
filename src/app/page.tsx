import { redirect } from "next/navigation";
import { obterSessaoAtual } from "@/lib/auth/session";
import { rotaInicialPorPapel } from "@/lib/auth/rbac";

export default async function HomePage() {
  const sessao = await obterSessaoAtual();
  if (!sessao) {
    redirect("/entrar");
  }
  redirect(rotaInicialPorPapel(sessao.papel));
}
