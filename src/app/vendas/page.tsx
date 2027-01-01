import { redirect } from "next/navigation";
import { obterSessaoAtual } from "@/lib/auth/session";
import { VendasTrocasClient } from "@/components/VendasTrocasClient";

export default async function VendasPage() {
  const sessao = await obterSessaoAtual();
  if (!sessao) redirect("/entrar");
  return <VendasTrocasClient sessao={sessao} />;
}
