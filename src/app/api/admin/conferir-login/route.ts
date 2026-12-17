import { NextResponse } from "next/server";
import { exigirAdm, respostaDeErro } from "@/lib/servidor/exigirAdm";
import { conferirLogin } from "@/lib/servidor/conferirLogin";

export const runtime = "nodejs";

// Só leitura: confere se o cadastro e a conta de login apontam para o mesmo e-mail. Só ADM.
export async function POST(request: Request): Promise<NextResponse> {
  try {
    await exigirAdm(request);
    const { uid } = (await request.json()) as { uid?: string };
    if (!uid) return NextResponse.json({ error: "Parâmetros inválidos." }, { status: 400 });
    return NextResponse.json(await conferirLogin(uid));
  } catch (e) {
    const { error, status } = respostaDeErro(e);
    return NextResponse.json({ error }, { status });
  }
}
