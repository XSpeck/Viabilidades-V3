import { NextResponse } from "next/server";
import { adminAuth } from "@/lib/firebaseAdmin";
import { exigirAdm, exigirPoderNaConta, respostaDeErro } from "@/lib/servidor/exigirAdm";
import { conferirLogin } from "@/lib/servidor/conferirLogin";

export const runtime = "nodejs";

// Troca a senha de um usuário. Só ADM, conferido pelo token de login (nunca por um id vindo no corpo).
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const quem = await exigirAdm(request);
    const { uid, newPassword } = (await request.json()) as { uid?: string; newPassword?: string };
    if (!uid || !newPassword) return NextResponse.json({ error: "Parâmetros inválidos." }, { status: 400 });
    await exigirPoderNaConta(quem, uid, true);
    if (newPassword.length < 6) return NextResponse.json({ error: "Senha deve ter no mínimo 6 caracteres." }, { status: 400 });
    // antes de trocar, confere se a conta de login é mesmo a do e-mail do cadastro: senão a senha nova iria para
    // outra conta e a pessoa continuaria sem entrar, sem ninguém saber por quê
    const c = await conferirLogin(uid);
    if (!c.emailDaConta || (c.problema && !c.desativada)) return NextResponse.json({ error: c.problema ?? "Conta de login não encontrada." }, { status: 409 });
    await adminAuth.updateUser(uid, { password: newPassword });
    return NextResponse.json({ ok: true, email: c.emailDaConta, desativada: c.desativada });
  } catch (e) {
    const { error, status } = respostaDeErro(e);
    return NextResponse.json({ error }, { status });
  }
}
