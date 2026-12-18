// =====================
// Rotas enviadas ao técnico de campo: um recorte da rede (algumas caixas e os cabos que tocam nelas) que o ADM
// direciona a um ou mais técnicos. É uma cópia do momento do envio: o técnico só olha, e a rede em produção pode
// continuar mudando sem mexer no que ele recebeu (o ADM reenvia quando quiser atualizar).
// Fica na coleção rotas_tecnico; cada técnico lê só as dele.
// =====================

import type { CaboRede, StatusFibra } from "./cabosRede";
import type { CaixaRede } from "./caixasRede";
import { calcularSinal } from "./sinalRede";
import type { DemandaRede } from "@/types";

export interface RotaTecnico {
  id: string;
  titulo: string;
  obs?: string;
  /** uid dos técnicos que recebem (a regra do banco lê este campo) */
  tecnicos: string[];
  tecnicos_nomes: string[];
  caixas: CaixaRede[];
  cabos: CaboRede[];
  /** Só o lugar das caixas de fora da rota onde os cabos dela chegam (para o traçado ir até a ponta) */
  vizinhas?: CaixaVizinha[];
  /** De qual porta da OLT vem a luz de cada fibra (rota enviada antes de isto existir não tem) */
  portas?: PortaDaRota[];
  criado_por?: string;
  criado_em?: string;
  atualizado_em?: string;
}

export interface CaixaVizinha { chave: string; nome: string; tipo?: CaixaRede["tipo"]; lat: number; lon: number }

/** Uma porta da OLT e os pontos de fibra das caixas da rota onde a luz dela passa ("<caixa>#<idPontoRede da fibra>") */
export interface PortaDaRota { rotulo: string; pontos: string[] }

/** A porta de cada fibra nas caixas da rota, pela rede inteira: o técnico só recebe o recorte, sem a OLT, e não teria como calcular */
export function portasDasFibras(chaves: string[], caixas: CaixaRede[], cabos: CaboRede[]): PortaDaRota[] {
  const quer = new Set(chaves);
  const por = new Map<string, string[]>();
  for (const [k, p] of calcularSinal(caixas, cabos).pontos) {
    const i = k.indexOf("#");
    if (!quer.has(k.slice(0, i)) || !k.startsWith("f:", i + 1)) continue;
    const l = por.get(p.rotulo);
    if (l) l.push(k); else por.set(p.rotulo, [k]);
  }
  return [...por].map(([rotulo, pontos]) => ({ rotulo, pontos }));
}

/** Fibras marcadas pela central (observação, defeito ou reserva) nos cabos da rota, para listar ao técnico */
export function fibrasMarcadas(cabos: Pick<CaboRede, "nome" | "fibras">[]): { cabo: string; fibra: number; status: StatusFibra; obs?: string }[] {
  return cabos.flatMap((c) => [...(c.fibras ?? [])]
    .filter((f) => f.status === "rompida" || f.status === "reservada" || f.descricao?.trim())
    .sort((a, b) => a.numero - b.numero)
    .map((f) => ({ cabo: c.nome, fibra: f.numero, status: f.status, ...(f.descricao?.trim() ? { obs: f.descricao.trim() } : {}) })));
}

/** O recorte: as caixas escolhidas, todo cabo que passa por alguma delas e o lugar da caixa vizinha de cada trecho que sai */
export function recorteDaRede(chaves: string[], caixas: CaixaRede[], cabos: CaboRede[]): { caixas: CaixaRede[]; cabos: CaboRede[]; vizinhas: CaixaVizinha[]; portas: PortaDaRota[] } {
  const quer = new Set(chaves);
  const doRecorte = cabos.filter((c) => c.caminho?.some((k) => quer.has(k)));
  const fora = new Set<string>();
  for (const c of doRecorte) (c.caminho ?? []).forEach((k, i, cam) => { if (!quer.has(k) && (quer.has(cam[i - 1]) || quer.has(cam[i + 1]))) fora.add(k); });
  return {
    caixas: caixas.filter((c) => quer.has(c.chave)),
    cabos: doRecorte,
    vizinhas: caixas.flatMap((c) => (fora.has(c.chave) && typeof c.lat === "number" && typeof c.lon === "number"
      ? [{ chave: c.chave, nome: c.nome, ...(c.tipo ? { tipo: c.tipo } : {}), lat: c.lat, lon: c.lon }] : [])),
    portas: portasDasFibras(chaves, caixas, cabos),
  };
}

/** As caixas na ordem em que os cabos passam por elas (de onde o sinal vem para onde vai), para o unifilar
 *  desenhar uma ao lado da outra sem o cabo cruzar por cima de uma caixa que não é vizinha. */
export function ordemPelosCabos(caixas: Pick<CaixaRede, "chave">[], cabos: Pick<CaboRede, "caminho">[]): string[] {
  const dentro = new Set(caixas.map((c) => c.chave));
  const depois = new Map<string, string[]>(), antes = new Map<string, number>();
  for (const c of cabos) {
    const passo = (c.caminho ?? []).filter((k) => dentro.has(k));
    for (let i = 0; i + 1 < passo.length; i++) {
      const a = passo[i], b = passo[i + 1];
      if (a === b || depois.get(a)?.includes(b)) continue;
      depois.set(a, [...(depois.get(a) ?? []), b]);
      antes.set(b, (antes.get(b) ?? 0) + 1);
    }
  }
  const ordem: string[] = [], visto = new Set<string>();
  const andar = (k: string) => { if (visto.has(k)) return; visto.add(k); ordem.push(k); for (const p of depois.get(k) ?? []) andar(p); };
  // começa por quem não recebe cabo de ninguém da rota; o que sobrar (laço ou caixa solta) entra no fim
  for (const c of caixas) if (!antes.get(c.chave) && depois.has(c.chave)) andar(c.chave);
  for (const c of caixas) andar(c.chave);
  return ordem;
}

type Ponto = { lat: number; lon: number };

/** O que desenhar no mapa do técnico: as caixas com lugar e o traçado dos cabos entre elas */
export function mapaDaRota(r: Pick<RotaTecnico, "caixas" | "cabos" | "vizinhas">): {
  pontos: (Ponto & { chave: string; nome: string; tipo?: CaixaRede["tipo"] })[];
  vizinhas: CaixaVizinha[];
  linhas: { nome: string; capacidade?: number; projeto: boolean; metros?: number; pontos: Ponto[]; entre: boolean }[];
} {
  const dentro = new Set(r.caixas.map((c) => c.chave));
  const pontos = r.caixas.flatMap((c) => (typeof c.lat === "number" && typeof c.lon === "number" ? [{ chave: c.chave, nome: c.nome, tipo: c.tipo, lat: c.lat, lon: c.lon }] : []));
  const vizinhas = (r.vizinhas ?? []).filter((v) => !dentro.has(v.chave));
  const lugar = new Map([...pontos, ...vizinhas].map((p) => [p.chave, { lat: p.lat, lon: p.lon }]));
  const linhas = r.cabos.flatMap((c) => (c.trechos ?? []).flatMap((t, i) => {
    const a = c.caminho?.[i], b = c.caminho?.[i + 1];
    if (!a || !b || (!dentro.has(a) && !dentro.has(b))) return [];
    // o trecho guarda só as curvas do meio: as pontas são o lugar das duas caixas (a de fora da rota não vem, fica sem ponta)
    const linha = [...(lugar.has(a) ? [lugar.get(a)!] : []), ...(t.pontos ?? []), ...(lugar.has(b) ? [lugar.get(b)!] : [])];
    if (linha.length < 2) return [];
    // entre duas caixas da rota: linha cheia; trecho que sai para fora da rota: tracejado
    return [{ nome: c.nome, capacidade: c.capacidade, projeto: c.situacao === "projeto", metros: t.metros, pontos: linha, entre: dentro.has(a) && dentro.has(b) }];
  }));
  return { pontos, vizinhas, linhas };
}

// ---------- banco ----------

const COLECAO = "rotas_tecnico";
const semUndefined = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function doDoc(id: string, x: Omit<RotaTecnico, "id">): RotaTecnico {
  return { ...x, id, tecnicos: x.tecnicos ?? [], tecnicos_nomes: x.tecnicos_nomes ?? [], caixas: x.caixas ?? [], cabos: x.cabos ?? [] };
}
const maisNova = (a: RotaTecnico, b: RotaTecnico) => (b.atualizado_em ?? "").localeCompare(a.atualizado_em ?? "");

/** Todas as rotas enviadas (ADM) */
export async function listarRotasTecnico(): Promise<RotaTecnico[]> {
  const { collection, getDocs } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  const snap = await getDocs(collection(db, COLECAO));
  return snap.docs.map((d) => doDoc(d.id, d.data() as Omit<RotaTecnico, "id">)).sort(maisNova);
}

/** As rotas direcionadas a um técnico */
export async function rotasDoTecnico(uid: string): Promise<RotaTecnico[]> {
  const { collection, getDocs, query, where } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  const snap = await getDocs(query(collection(db, COLECAO), where("tecnicos", "array-contains", uid)));
  return snap.docs.map((d) => doDoc(d.id, d.data() as Omit<RotaTecnico, "id">)).sort(maisNova);
}

/** Envia (ou reenvia, com id) uma rota */
export async function salvarRotaTecnico(r: Omit<RotaTecnico, "id"> & { id?: string }): Promise<RotaTecnico> {
  const { collection, doc, setDoc } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  const agora = new Date().toISOString();
  const ref = r.id ? doc(db, COLECAO, r.id) : doc(collection(db, COLECAO));
  const { id: _id, ...resto } = r;
  void _id;
  const dados = semUndefined({ ...resto, criado_em: r.criado_em ?? agora, atualizado_em: agora });
  await setDoc(ref, dados);
  return { ...dados, id: ref.id };
}

export async function excluirRotaTecnico(id: string): Promise<void> {
  const { doc, deleteDoc } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  await deleteDoc(doc(db, COLECAO, id));
}

// ---------- demandas do técnico ----------


const PESO: Record<string, number> = { urgente: 0, alta: 1, media: 2, baixa: 3 };

/** Ordem da tela do técnico: primeiro o que tem data (a mais próxima antes), depois por prioridade */
export function ordemDoTecnico(a: DemandaRede, b: DemandaRede): number {
  // as que ele já marcou como prontas vão para o fim
  if (!!a.pronto_em !== !!b.pronto_em) return a.pronto_em ? 1 : -1;
  const da = a.data_agendamento ?? "", db_ = b.data_agendamento ?? "";
  if (!!da !== !!db_) return da ? -1 : 1;
  return da.localeCompare(db_) || (PESO[a.prioridade] ?? 9) - (PESO[b.prioridade] ?? 9) || a.data_criacao.localeCompare(b.data_criacao);
}

/** O técnico sinaliza que terminou o serviço (ou desfaz). Devolve os campos gravados. */
export async function sinalizarPronto(id: string, pronto: boolean, obs = ""): Promise<Pick<DemandaRede, "pronto_em" | "pronto_por" | "pronto_obs">> {
  const { auth } = await import("./firebase");
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Faça login de novo.");
  let res: Response;
  try {
    res = await fetch("/api/demandas-rede/pronto", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ id, pronto, obs }) });
  } catch {
    throw new Error("Sem internet: não foi enviado. Tente de novo quando o sinal voltar.");
  }
  const r = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((r as { error?: string }).error ?? "Não deu para enviar. Tente de novo.");
  return r;
}

/** Demandas em aberto direcionadas ao técnico (o cadastro guarda o nome dele) */
export async function demandasDoTecnico(nome: string): Promise<DemandaRede[]> {
  const { collection, getDocs, query, where } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  const snap = await getDocs(query(collection(db, "demandas_rede"), where("tecnicos", "array-contains", nome)));
  return snap.docs
    .map((d) => ({ ...(d.data() as Omit<DemandaRede, "id">), id: d.id }))
    .filter((d) => d.status !== "concluida" && d.status !== "arquivada")
    .sort(ordemDoTecnico);
}
