import { redirect } from "next/navigation";
import { obterSessaoAtual } from "@/lib/auth/session";
import { HojeClient } from "@/components/HojeClient";

export default async function HojePage() {
  const sessao = await obterSessaoAtual();
  if (!sessao) redirect("/entrar");
  return <HojeClient sessao={sessao} />;
}
