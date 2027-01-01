import { redirect } from "next/navigation";
import { obterSessaoAtual } from "@/lib/auth/session";
import { ReservasClient } from "@/components/ReservasClient";

export default async function ReservasPage() {
  const sessao = await obterSessaoAtual();
  if (!sessao) redirect("/entrar");
  return <ReservasClient sessao={sessao} />;
}
