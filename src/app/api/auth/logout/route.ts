import { cookies } from "next/headers";
import { getDb } from "@/lib/db/client";
import { COOKIE_SESSAO, revogarSessao } from "@/lib/auth/session";
import { responderErro, responderJson } from "@/lib/http/api";

export async function POST() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_SESSAO)?.value;
    if (token) {
      const db = await getDb();
      await revogarSessao(db, token);
    }
    cookieStore.delete(COOKIE_SESSAO);
    return responderJson({ ok: true });
  } catch (err) {
    return responderErro(err);
  }
}
