import { adminAuth, adminDb } from "@/lib/firebaseAdmin";

/** O que o sistema sabe de um login: o cadastro (users) e a conta do Firebase Auth, que precisam apontar para o mesmo e-mail */
export interface ConferenciaLogin {
  /** E-mail gravado no cadastro (o que aparece na tela de usuários) */
  login: string | null;
  /** E-mail da conta de login com o mesmo id do cadastro (a conta cuja senha é trocada) */
  emailDaConta: string | null;
  desativada: boolean;
  ultimoLogin: string | null;
  /** Id da conta de login que tem o e-mail do cadastro (quem entra digitando esse e-mail) */
  uidDoEmail: string | null;
  ok: boolean;
  problema: string | null;
}

const igual = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

export async function conferirLogin(uid: string): Promise<ConferenciaLogin> {
  const perfil = await adminDb.collection("users").doc(uid).get();
  const login = (perfil.data()?.login as string | undefined) ?? null;
  const conta = await adminAuth.getUser(uid).catch(() => null);
  const pelaEmail = login ? await adminAuth.getUserByEmail(login.trim()).catch(() => null) : null;
  let problema: string | null = null;
  if (!perfil.exists) problema = "Não existe cadastro com este id.";
  else if (!conta) problema = pelaEmail
    ? `O cadastro não tem conta de login com o mesmo id; a conta do e-mail ${login} é outra. Trocar a senha por aqui não chega nela.`
    : `Não existe conta de login para este cadastro nem para o e-mail ${login}. É preciso criar o usuário de novo.`;
  else if (!igual(conta.email, login)) problema = `A conta de login deste cadastro é ${conta.email ?? "(sem e-mail)"}, mas o cadastro diz ${login}. A senha trocada vale para ${conta.email ?? "essa conta"}${pelaEmail ? `; o e-mail ${login} pertence a outra conta` : `; o e-mail ${login} não tem conta de login`}.`;
  else if (conta.disabled) problema = "A conta de login está desativada.";
  return {
    login,
    emailDaConta: conta?.email ?? null,
    desativada: !!conta?.disabled,
    ultimoLogin: conta?.metadata.lastSignInTime ?? null,
    uidDoEmail: pelaEmail?.uid ?? null,
    ok: problema === null,
    problema,
  };
}
