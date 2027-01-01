import { redirect } from "next/navigation";
import { obterSessaoAtual } from "@/lib/auth/session";
import { MaisClient } from "@/components/MaisClient";

export default async function MaisPage({
  searchParams,
}: {
  searchParams: Promise<{ secao?: string }>;
}) {
  const sessao = await obterSessaoAtual();
  if (!sessao) redirect("/entrar");
  const sp = await searchParams;
  return <MaisClient sessao={sessao} secaoInicial={sp.secao} />;
}
