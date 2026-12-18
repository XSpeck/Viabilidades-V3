import { collection, getDocs, doc, setDoc, updateDoc, deleteField, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import type { AppUser, UserCargo, PapelFinanceiro, PapelRede, FuncaoTecnico } from "@/types";

/** Fallback pra usuários técnicos cadastrados antes da função virar checkbox (campo antigo `funcao_tecnico`, texto livre). */
export function inferFuncoesTecnico(data: { funcoes_tecnico?: unknown; funcao_tecnico?: unknown }): FuncaoTecnico[] {
  if (Array.isArray(data.funcoes_tecnico)) return data.funcoes_tecnico as FuncaoTecnico[];
  const legado = typeof data.funcao_tecnico === "string" ? data.funcao_tecnico.toLowerCase() : "";
  const funcoes: FuncaoTecnico[] = [];
  if (legado.includes("rede")) funcoes.push("rede");
  if (legado.includes("manuten")) funcoes.push("manutencao");
  return funcoes;
}

const USERS_CACHE_KEY = "viab_users_v2";
const USERS_CACHE_TTL = 5 * 60 * 1000;

function getUsersCache(): AppUser[] | null {
  try {
    const raw = sessionStorage.getItem(USERS_CACHE_KEY);
    if (!raw) return null;
    const { data, ts } = JSON.parse(raw) as { data: AppUser[]; ts: number };
    if (Date.now() - ts > USERS_CACHE_TTL) { sessionStorage.removeItem(USERS_CACHE_KEY); return null; }
    return data;
  } catch { return null; }
}

function setUsersCache(data: AppUser[]): void {
  try { sessionStorage.setItem(USERS_CACHE_KEY, JSON.stringify({ data, ts: Date.now() })); } catch {}
}

function bustUsersCache(): void {
  try { sessionStorage.removeItem(USERS_CACHE_KEY); } catch {}
}

export async function listUsers(): Promise<AppUser[]> {
  const cached = getUsersCache();
  if (cached) return cached;
  const snap = await getDocs(collection(db, "users"));
  const data = snap.docs.map((d) => {
    const u = d.data();
    return {
      uid: d.id,
      nome: u.nome,
      login: u.login,
      nivel: u.nivel,
      cargo: u.cargo ?? (u.nivel === 1 ? "auditor" : "usuario"),
      funcoes_tecnico: inferFuncoesTecnico(u),
      papel_financeiro: u.papel_financeiro,
      papel_rede: u.papel_rede === "leitura" || u.papel_rede === "desenho" ? u.papel_rede : undefined,
      adm_master: u.adm_master === true ? true : undefined,
      ativo: u.ativo === false ? false : undefined,
    };
  });
  setUsersCache(data);
  return data;
}

export async function listTecnicos(funcao?: FuncaoTecnico): Promise<AppUser[]> {
  const users = await listUsers();
  return users
    .filter((u) => u.cargo === "tecnico" && u.ativo !== false && (!funcao || u.funcoes_tecnico?.includes(funcao)))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Injeta o valor atual (legado, fora da lista filtrada) como opção extra rotulada "(atual)", pra não sumir de um select. */
export function withCurrentOption<T extends { uid: string; nome: string }>(
  list: T[],
  current: string
): (T | { uid: string; nome: string })[] {
  if (!current || list.some((t) => t.nome === current)) return list;
  return [{ uid: "atual", nome: current }, ...list];
}

function parseFirebaseAuthError(message: string): string {
  if (message.includes("EMAIL_EXISTS")) return "Email já cadastrado.";
  if (message.includes("WEAK_PASSWORD")) return "Senha fraca (mínimo 6 caracteres).";
  if (message.includes("INVALID_EMAIL")) return "Email inválido.";
  if (message.includes("TOO_MANY_ATTEMPTS")) return "Muitas tentativas. Tente mais tarde.";
  return message;
}

export async function createUser(
  email: string,
  password: string,
  nome: string,
  cargo: UserCargo,
  funcoesTecnico?: FuncaoTecnico[],
  papelFinanceiro?: PapelFinanceiro,
  papelRede?: PapelRede,
  admMaster?: boolean
): Promise<void> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY!;
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: false }),
    }
  );
  if (!res.ok) {
    const err = await res.json();
    throw new Error(parseFirebaseAuthError(err.error?.message ?? "Erro ao criar usuário"));
  }
  const { localId } = await res.json();
  const nivel = cargo === "usuario" ? 2 : 1;
  const docData: Record<string, unknown> = { nome, login: email, nivel, cargo };
  if (funcoesTecnico && funcoesTecnico.length > 0) docData.funcoes_tecnico = funcoesTecnico;
  if (papelFinanceiro) docData.papel_financeiro = papelFinanceiro;
  if (papelRede) docData.papel_rede = papelRede;
  if (admMaster) docData.adm_master = true;
  await setDoc(doc(db, "users", localId), docData);
  bustUsersCache();
}

export async function updateUser(
  uid: string,
  data: {
    nome?: string;
    cargo?: UserCargo;
    funcoes_tecnico?: FuncaoTecnico[] | null;
    papel_financeiro?: PapelFinanceiro | null;
    papel_rede?: PapelRede | null;
    adm_master?: boolean;
  }
): Promise<void> {
  const updates: Record<string, unknown> = {};
  if (data.nome !== undefined) updates.nome = data.nome;
  if (data.cargo !== undefined) {
    updates.cargo = data.cargo;
    updates.nivel = data.cargo === "usuario" ? 2 : 1;
  }
  // "equipe" não existe mais (só servia para o Telegram): sai do cadastro ao editar
  updates.equipe = deleteField();
  if (data.funcoes_tecnico !== undefined) {
    updates.funcoes_tecnico = (data.funcoes_tecnico === null || data.funcoes_tecnico.length === 0)
      ? deleteField() : data.funcoes_tecnico;
  }
  if (data.papel_financeiro !== undefined) {
    updates.papel_financeiro = data.papel_financeiro === null ? deleteField() : data.papel_financeiro;
  }
  if (data.papel_rede !== undefined) {
    updates.papel_rede = data.papel_rede === null ? deleteField() : data.papel_rede;
  }
  if (data.adm_master !== undefined) updates.adm_master = data.adm_master ? true : deleteField();
  await updateDoc(doc(db, "users", uid), updates);
  bustUsersCache();
}

/**
 * O primeiro ADM Master: só existe enquanto ninguém é (depois, a regra do banco só deixa um Master criar outro).
 * Na mesma gravação, os outros ADMs sem permissão marcada ficam em Ver na Rota Óptica.
 */
export async function assumirMaster(uid: string): Promise<void> {
  const snap = await getDocs(collection(db, "users"));
  if (snap.docs.some((d) => d.data().adm_master === true)) throw new Error("Já existe um ADM Master.");
  const lote = writeBatch(db);
  lote.update(doc(db, "users", uid), { adm_master: true });
  snap.docs.forEach((d) => {
    const u = d.data();
    if (d.id !== uid && u.cargo === "adm" && !u.papel_rede) lote.update(d.ref, { papel_rede: "leitura" });
  });
  await lote.commit();
  bustUsersCache();
}

/** Chama uma rota de administração mandando o token de login (o servidor confere se é ADM) */
async function chamarAdmin<T = unknown>(caminho: string, corpo: Record<string, unknown>): Promise<T> {
  const { auth } = await import("./firebase");
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Faça login de novo.");
  const res = await fetch(caminho, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(corpo),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? "Não foi possível concluir.");
  }
  return (await res.json().catch(() => ({}))) as T;
}

/** Troca a senha; devolve o e-mail da conta de login que recebeu a senha nova */
export async function changeUserPassword(uid: string, newPassword: string): Promise<{ email?: string; desativada?: boolean }> {
  return chamarAdmin("/api/admin/change-password", { uid, newPassword });
}

/** Só leitura: o cadastro e a conta de login apontam para o mesmo e-mail? */
export async function conferirLoginUsuario(uid: string): Promise<{ login: string | null; emailDaConta: string | null; desativada: boolean; ultimoLogin: string | null; uidDoEmail: string | null; ok: boolean; problema: string | null }> {
  return chamarAdmin("/api/admin/conferir-login", { uid });
}

/** Acerta o e-mail da conta de login para o e-mail do cadastro */
export async function corrigirEmailLogin(uid: string): Promise<{ antes: string; depois: string }> {
  return chamarAdmin("/api/admin/corrigir-email-login", { uid });
}

/** Desativa (bloqueia o login) ou reativa um usuário */
export async function definirUsuarioAtivo(uid: string, ativo: boolean): Promise<void> {
  await chamarAdmin("/api/admin/usuario-ativo", { uid, ativo });
  bustUsersCache();
}
