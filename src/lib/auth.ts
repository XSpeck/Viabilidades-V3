import {
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "./firebase";
import { inferFuncoesTecnico } from "./users";
import type { AppUser } from "@/types";

const _userCache = new Map<string, AppUser>();

export async function getUserData(uid: string): Promise<AppUser | null> {
  if (_userCache.has(uid)) return _userCache.get(uid)!;
  const snap = await getDoc(doc(db, "users", uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  const user: AppUser = {
    uid,
    nome: data.nome,
    login: data.login,
    nivel: data.nivel,
    cargo: data.cargo ?? (data.nivel === 1 ? "auditor" : "usuario"),
    funcoes_tecnico: inferFuncoesTecnico(data),
    papel_financeiro: data.papel_financeiro,
    papel_rede: data.papel_rede === "leitura" || data.papel_rede === "desenho" ? data.papel_rede : undefined,
    adm_master: data.adm_master === true ? true : undefined,
    ativo: data.ativo === false ? false : undefined,
  };
  _userCache.set(uid, user);
  return user;
}

export async function signIn(email: string, password: string): Promise<AppUser> {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  const userData = await getUserData(cred.user.uid);
  if (!userData) throw new Error("Usuário não encontrado no sistema.");
  if (userData.ativo === false) {
    await firebaseSignOut(auth);
    throw new Error("Usuário desativado. Fale com o administrador.");
  }
  return userData;
}

export async function signOut(): Promise<void> {
  _userCache.clear();
  // Os caches de tela (fila, resultados, CTOs…) ficam na sessão: limpa para o próximo login
  try { sessionStorage.clear(); } catch {}
  try { (await import("./colecaoVersionada")).limparColecoesLocais(); } catch {}
  await firebaseSignOut(auth);
  // apaga a cópia local do banco (computador compartilhado); quem chama recarrega a página
  try {
    const { db } = await import("./firebase");
    const { terminate, clearIndexedDbPersistence } = await import("firebase/firestore");
    await terminate(db);
    await clearIndexedDbPersistence(db);
  } catch {}
}

export function onAuthChange(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}
