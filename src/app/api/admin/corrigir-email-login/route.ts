import { NextResponse } from "next/server";
import { adminAuth } from "@/lib/firebaseAdmin";
import { exigirAdm, exigirPoderNaConta, respostaDeErro } from "@/lib/servidor/exigirAdm";
import { conferirLogin } from "@/lib/servidor/conferirLogin";

export const runtime = "nodejs";

// Acerta o e-mail da conta de login para o e-mail do cadastro (o que aparece na tela de usuários). Só ADM.
// Só age no caso seguro: a conta do cadastro existe, tem outro e-mail, e nenhuma outra conta usa o e-mail do cadastro.
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const quem = await exigirAdm(request);
    const { uid } = (await request.json()) as { uid?: string };
    if (!uid) return NextResponse.json({ error: "Parâmetros inválidos." }, { status: 400 });
    await exigirPoderNaConta(quem, uid);
    const c = await conferirLogin(uid);
    if (!c.login) return NextResponse.json({ error: "O cadastro não tem e-mail." }, { status: 400 });
    if (!c.emailDaConta) return NextResponse.json({ error: c.problema ?? "O cadastro não tem conta de login." }, { status: 409 });
    if (c.uidDoEmail && c.uidDoEmail !== uid) {
      return NextResponse.json({ error: `O e-mail ${c.login} já é de outra conta de login. Não dá para usar o mesmo e-mail em duas contas.` }, { status: 409 });
    }
    const antes = c.emailDaConta;
    await adminAuth.updateUser(uid, { email: c.login.trim().toLowerCase() });
    return NextResponse.json({ ok: true, antes, depois: c.login.trim().toLowerCase() });
  } catch (e) {
    const { error, status } = respostaDeErro(e);
    return NextResponse.json({ error }, { status });
  }
}
