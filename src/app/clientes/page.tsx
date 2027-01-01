import { redirect } from "next/navigation";
import { obterSessaoAtual } from "@/lib/auth/session";
import { ClientesClient } from "@/components/ClientesClient";

export default async function ClientesPage() {
  const sessao = await obterSessaoAtual();
  if (!sessao) redirect("/entrar");
  return <ClientesClient sessao={sessao} />;
}
