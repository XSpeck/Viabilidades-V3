// Última posição de cada técnico: só para a central ter noção de onde ele está.
// Um documento por técnico (sobrescreve, não guarda trajeto), gravado enquanto a tela Campo está aberta.
// Banco no plano gratuito: grava pouco (ver deveGravar) e a central lê só quando abre o mapa das demandas.

import { distanciaMetros } from "./rotaOptica";

export interface PosicaoTecnico {
  uid: string;
  nome: string;
  lat: number;
  lon: number;
  /** Margem de erro do aparelho, em metros */
  precisao?: number;
  quando: string;
}

/** Entre duas gravações: no mínimo este tempo, e só se andou */
export const INTERVALO_MIN_MS = 2 * 60_000;
export const ANDOU_M = 50;
/** Parado no mesmo lugar: renova de tempos em tempos, para a central saber que a posição ainda vale */
export const RENOVAR_MS = 15 * 60_000;
/** Mais velha que isto aparece apagada no mapa; mais velha que SOME_MS não aparece */
export const RECENTE_MS = 30 * 60_000;
export const SOME_MS = 12 * 60 * 60_000;

type Ponto = { lat: number; lon: number };

export function deveGravar(ultima: (Ponto & { em: number }) | null, nova: Ponto, agora: number): boolean {
  if (!ultima) return true;
  const passou = agora - ultima.em;
  if (passou >= RENOVAR_MS) return true;
  return passou >= INTERVALO_MIN_MS && distanciaMetros(ultima, nova) >= ANDOU_M;
}

/** "agora", "há 5 min", "há 2 h" */
export function haQuanto(quando: string, agora: number): string {
  const min = Math.max(0, Math.round((agora - new Date(quando).getTime()) / 60_000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  return `há ${Math.floor(min / 60)} h`;
}

/** As que ainda valem para o mapa, com a marca de "recente" */
export function posicoesNoMapa(ps: PosicaoTecnico[], agora: number): (PosicaoTecnico & { recente: boolean })[] {
  return ps.flatMap((p) => {
    const idade = agora - new Date(p.quando).getTime();
    return Number.isFinite(idade) && idade <= SOME_MS ? [{ ...p, recente: idade <= RECENTE_MS }] : [];
  });
}

const COLECAO = "posicoes_tecnico";

export async function gravarPosicao(p: PosicaoTecnico): Promise<void> {
  const { doc, setDoc } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  const arred = (n: number) => Math.round(n * 1e5) / 1e5;
  await setDoc(doc(db, COLECAO, p.uid), {
    uid: p.uid, nome: p.nome, lat: arred(p.lat), lon: arred(p.lon), quando: p.quando,
    ...(typeof p.precisao === "number" ? { precisao: Math.round(p.precisao) } : {}),
  });
}

export async function listarPosicoes(): Promise<PosicaoTecnico[]> {
  const { collection, getDocs } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  const snap = await getDocs(collection(db, COLECAO));
  return snap.docs.flatMap((d) => {
    const x = d.data();
    return typeof x.lat === "number" && typeof x.lon === "number" && typeof x.quando === "string"
      ? [{ uid: d.id, nome: String(x.nome ?? ""), lat: x.lat, lon: x.lon, precisao: typeof x.precisao === "number" ? x.precisao : undefined, quando: x.quando }]
      : [];
  });
}
