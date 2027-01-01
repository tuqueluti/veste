import { redirect } from "next/navigation";
import { obterSessaoAtual } from "@/lib/auth/session";
import { CaixaClient } from "@/components/CaixaClient";

export default async function CaixaPage() {
  const sessao = await obterSessaoAtual();
  if (!sessao) redirect("/entrar");
  return <CaixaClient sessao={sessao} />;
}
