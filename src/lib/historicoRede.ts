// =====================
// Histórico do desenho: quem gravou ou apagou cada caixa e cada cabo da rede, e como ficou.
// Cada gravação deixa um registro com um retrato curto do elemento (quantos splitters, fusões, onde está…);
// comparando com o registro anterior do mesmo elemento dá para ver o que a pessoa mudou.
// É só para consulta: gravar o histórico nunca impede nem atrasa a gravação da rede.
// =====================

import type { CaboRede } from "./cabosRede";
import type { CaixaRede } from "./caixasRede";

export type Retrato = Record<string, string | number>;

export interface RegistroHistorico {
  id: string;
  /** ISO */
  quando: string;
  quem: string;
  uid?: string;
  alvo: "caixa" | "cabo";
  /** Id do documento (igual para todos os registros do mesmo elemento) */
  doc: string;
  chave?: string;
  nome?: string;
  acao: "gravou" | "apagou";
  retrato?: Retrato;
  /** Ex.: "Aplicou o rascunho X, desenhado por Fulano" */
  nota?: string;
}

const lugar = (lat?: number, lon?: number) => (typeof lat === "number" && typeof lon === "number" ? `${lat.toFixed(5)}, ${lon.toFixed(5)}` : "");

/** O que interessa de uma caixa para saber o que mudou nela */
export function retratoCaixa(c: Partial<CaixaRede>): Retrato {
  const spls = c.splitters?.length ? c.splitters : c.splitter ? [{ relacao: c.splitter, portas: c.portas ?? [], entrada: {} }] : [];
  const pernas = spls.flatMap((s) => s.portas ?? []);
  const r: Retrato = {
    nome: c.nome ?? "",
    tipo: c.tipo ?? "",
    lugar: lugar(c.lat, c.lon),
    splitters: spls.map((s) => s.relacao).join(" + "),
    "splitters com entrada": spls.filter((s) => s.entrada && (("fibra" in s.entrada && s.entrada.fibra) || ("splitter" in s.entrada && s.entrada.splitter))).length,
    fusões: c.emendas?.length ?? 0,
    "regras cor com cor": c.regras_emenda?.length ?? 0,
    "pernas com ramal": pernas.filter((p) => p.saida).length,
    "pernas com cliente": pernas.filter((p) => p.cliente_id || p.status === "cliente").length + (c.atendimento?.filter((p) => p.cliente_id || p.status === "cliente").length ?? 0),
    "cordões PON": c.cordoes?.length ?? 0,
    "adaptadores do DIO": c.adaptadores?.length ?? 0,
  };
  return limpo(r);
}

/** O que interessa de um cabo */
export function retratoCabo(c: Partial<CaboRede>): Retrato {
  const metros = (c.trechos ?? []).reduce((s, t) => s + (t.metros ?? 0), 0);
  return limpo({
    nome: c.nome ?? "",
    fibras: c.capacidade ?? 0,
    "caixas no caminho": c.caminho?.length ?? 0,
    "pontos do traçado": (c.trechos ?? []).reduce((s, t) => s + t.pontos.length, 0),
    "metros informados": Math.round(metros),
    "fibras anotadas": c.fibras?.filter((f) => f.status !== "livre" || f.descricao?.trim()).length ?? 0,
  });
}

/** Sem zeros nem vazios: o retrato fica curto, e "não tem" e "0" são a mesma coisa na comparação */
function limpo(r: Retrato): Retrato {
  return Object.fromEntries(Object.entries(r).filter(([, v]) => v !== "" && v !== 0));
}

/** O que mudou de um retrato para o seguinte, em frases curtas ("fusões: 3 → 5") */
export function diferencas(antes: Retrato | undefined, depois: Retrato | undefined): string[] {
  const a = antes ?? {}, d = depois ?? {};
  return [...new Set([...Object.keys(a), ...Object.keys(d)])]
    .filter((k) => (a[k] ?? "") !== (d[k] ?? ""))
    .map((k) => (k === "lugar" ? (a[k] ? "mudou de lugar no mapa" : "ganhou lugar no mapa") : `${k}: ${a[k] ?? (typeof d[k] === "number" ? 0 : "—")} → ${d[k] ?? (typeof a[k] === "number" ? 0 : "—")}`));
}

/**
 * Para cada registro (lista do mais novo para o mais velho), o que ele mudou em relação ao registro anterior
 * do mesmo elemento que está na lista. Sem anterior na lista: null (mostra-se o retrato inteiro).
 */
export function comMudancas(lista: RegistroHistorico[]): (RegistroHistorico & { mudou: string[] | null })[] {
  return lista.map((r, i) => {
    const anterior = lista.slice(i + 1).find((x) => x.alvo === r.alvo && x.doc === r.doc);
    if (r.acao === "apagou") return { ...r, mudou: [] };
    return { ...r, mudou: anterior && anterior.acao !== "apagou" ? diferencas(anterior.retrato, r.retrato) : null };
  });
}

// ---------- banco ----------

const COLECAO = "historico_rede";

/** Deixa o registro (sem nunca derrubar quem chamou) */
export async function registrarHistorico(r: Omit<RegistroHistorico, "id" | "quando" | "quem" | "uid"> & { quem?: string }): Promise<void> {
  try {
    const { addDoc, collection } = await import("firebase/firestore");
    const { auth, db } = await import("./firebase");
    const uid = auth.currentUser?.uid;
    let quem = r.quem?.trim() ?? "";
    if (!quem && uid) {
      const { getUserData } = await import("./auth");
      quem = (await getUserData(uid))?.nome ?? "";
    }
    await addDoc(collection(db, COLECAO), JSON.parse(JSON.stringify({ ...r, quem: quem || "?", uid: uid ?? "", quando: new Date().toISOString() })));
  } catch (e) {
    console.warn("Histórico do desenho não gravado:", e);
  }
}

const doDoc = (id: string, x: Omit<RegistroHistorico, "id">): RegistroHistorico => ({ ...x, id });

/** Os registros mais novos primeiro */
export async function listarHistorico(quantos = 150, antesDe?: string): Promise<RegistroHistorico[]> {
  const { collection, getDocs, limit, orderBy, query, startAfter } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  const base = [orderBy("quando", "desc"), ...(antesDe ? [startAfter(antesDe)] : []), limit(quantos)];
  const snap = await getDocs(query(collection(db, COLECAO), ...base));
  return snap.docs.map((d) => doDoc(d.id, d.data() as Omit<RegistroHistorico, "id">));
}

/** Tudo o que já aconteceu com um elemento */
export async function historicoDoElemento(alvo: "caixa" | "cabo", doc: string): Promise<RegistroHistorico[]> {
  const { collection, getDocs, query, where } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  const snap = await getDocs(query(collection(db, COLECAO), where("doc", "==", doc)));
  return snap.docs.map((d) => doDoc(d.id, d.data() as Omit<RegistroHistorico, "id">)).filter((r) => r.alvo === alvo).sort((a, b) => b.quando.localeCompare(a.quando));
}
