import { redirect } from "next/navigation";
import { obterSessaoAtual } from "@/lib/auth/session";
import { SuporteClient } from "@/components/SuporteClient";

export default async function SuportePage() {
  const sessao = await obterSessaoAtual();
  if (!sessao) redirect("/entrar");
  return <SuporteClient sessao={sessao} />;
}
