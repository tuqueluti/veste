import { redirect } from "next/navigation";
import { obterSessaoAtual } from "@/lib/auth/session";
import { VenderClient } from "@/components/VenderClient";

export default async function VenderPage() {
  const sessao = await obterSessaoAtual();
  if (!sessao) redirect("/entrar");
  return <VenderClient sessao={sessao} />;
}
