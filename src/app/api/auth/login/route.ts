import { cookies } from "next/headers";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { semearTreinamento } from "@/lib/db/seed";
import { autenticarUsuario, COOKIE_SESSAO } from "@/lib/auth/session";
import { rotaInicialPorPapel } from "@/lib/auth/rbac";
import { responderErro, responderJson } from "@/lib/http/api";

const schema = z.object({
  email: z.string().email("Informe um e-mail válido"),
  senha: z.string().min(1, "Informe a senha"),
  terminalId: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());
    const db = await getDb();
    await semearTreinamento(db); // Garante dados iniciais se for a primeira execução
    const { tokenClaro, sessao } = await autenticarUsuario(db, body);

    const cookieStore = await cookies();
    cookieStore.set(COOKIE_SESSAO, tokenClaro, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 14,
    });

    return responderJson({
      sessao,
      rotaInicial: rotaInicialPorPapel(sessao.papel),
    });
  } catch (err) {
    return responderErro(err);
  }
}
