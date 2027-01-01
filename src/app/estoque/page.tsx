import { redirect } from "next/navigation";
import { obterSessaoAtual } from "@/lib/auth/session";
import { EstoqueClient } from "@/components/EstoqueClient";

export default async function EstoquePage() {
  const sessao = await obterSessaoAtual();
  if (!sessao) redirect("/entrar");
  return <EstoqueClient sessao={sessao} />;
}
