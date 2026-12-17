// Texto do erro de login: o motivo real (travado por tentativas, desativado, sem cadastro…) em vez de
// "senha incorreta" para tudo. O Firebase protege contra descobrir e-mails: e-mail que não existe e senha
// errada chegam com o mesmo código, por isso esses dois ficam juntos.

const MENSAGENS: Record<string, string> = {
  "auth/too-many-requests": "Muitas tentativas erradas seguidas: o login desta conta ficou travado por alguns minutos (proteção do sistema). Espere um pouco e tente uma vez só, com calma. Trocar a senha não destrava.",
  "auth/user-disabled": "Usuário desativado. Fale com o administrador.",
  "auth/invalid-credential": "E-mail ou senha incorretos. Confira o e-mail letra por letra (o mesmo do cadastro) e a senha.",
  "auth/invalid-login-credentials": "E-mail ou senha incorretos. Confira o e-mail letra por letra (o mesmo do cadastro) e a senha.",
  "auth/wrong-password": "Senha incorreta.",
  "auth/user-not-found": "Não existe usuário com este e-mail. Confira o e-mail com o administrador.",
  "auth/invalid-email": "E-mail em formato inválido.",
  "auth/network-request-failed": "Sem conexão com a internet. Confira a rede e tente de novo.",
  "auth/internal-error": "O serviço de login não respondeu. Tente de novo em instantes.",
};

export function mensagemErroLogin(e: unknown): string {
  const codigo = typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : "";
  if (codigo && MENSAGENS[codigo]) return MENSAGENS[codigo];
  // erros do próprio sistema depois do login (sem cadastro, desativado) já vêm com o texto certo
  if (!codigo && e instanceof Error && e.message) return e.message;
  if (/permission|insufficient/i.test(codigo)) return "Login feito, mas o cadastro desta conta não pôde ser lido. Fale com o administrador.";
  return `Não foi possível entrar${codigo ? ` (${codigo})` : ""}. Fale com o administrador.`;
}
