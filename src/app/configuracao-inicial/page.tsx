import { redirect } from "next/navigation";
import { obterSessaoAtual } from "@/lib/auth/session";
import { OnboardingClient } from "@/components/OnboardingClient";

export default async function ConfiguracaoInicialPage() {
  const sessao = await obterSessaoAtual();
  if (!sessao) redirect("/entrar");
  return <OnboardingClient sessao={sessao} />;
}
