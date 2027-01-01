import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { serializarErroHttp } from "../domain/errors";

export function responderJson<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function responderErro(err: unknown) {
  if (err instanceof ZodError) {
    const primeiro = err.issues[0];
    return NextResponse.json(
      {
        erro: {
          codigo: "VALIDACAO_ENTRADA",
          mensagem: primeiro
            ? `Campo "${primeiro.path.join(".")}": ${primeiro.message}`
            : "Alguns campos preenchidos estão inválidos.",
          proximaAcao: "Revise os campos destacados e tente novamente.",
        },
      },
      { status: 400 }
    );
  }

  const { status, body } = serializarErroHttp(err);
  return NextResponse.json(body, { status });
}
