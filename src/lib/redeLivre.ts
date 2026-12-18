// =====================
// Rede livre: gravação dos elementos e cabos desenhados no mapa e a limpeza para começar do zero.
// As rotas (rotas_opticas) não são mais lidas; ficam como cópia de segurança.
// =====================

import { chaveCabo, codigoDoCabo, comCodigo, semCodigo, type CaboRede, type TrechoCaboRede } from "./cabosRede";
import type { CaixaRede, PontaFibra } from "./caixasRede";
import { comprimentoTracado, distanciaMetros, type TipoElementoRota } from "./rotaOptica";

/** Coleções do que está desenhado (as rotas antigas não entram: ficam como cópia) */
export const COLECOES_REDE = ["caixas_rede", "cabos_rede", "predios_rede"] as const;

/** Quantos documentos tem em cada coleção da rede */
export async function contarRedeDesenhada(): Promise<Record<(typeof COLECOES_REDE)[number], number>> {
  const { collection, getCountFromServer } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  const out = {} as Record<(typeof COLECOES_REDE)[number], number>;
  for (const c of COLECOES_REDE) out[c] = (await getCountFromServer(collection(db, c))).data().count;
  return out;
}

/** Apaga tudo o que está desenhado (elementos, cabos, prédios), em lotes. As rotas antigas ficam. */
export async function apagarRedeDesenhada(): Promise<number> {
  const { collection, getDocs, writeBatch } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  let total = 0;
  for (const c of COLECOES_REDE) {
    const snap = await getDocs(collection(db, c));
    for (let i = 0; i < snap.docs.length; i += 400) {
      const lote = writeBatch(db);
      snap.docs.slice(i, i + 400).forEach((d) => lote.delete(d.ref));
      await lote.commit();
    }
    total += snap.docs.length;
  }
  // fica um registro só no histórico do desenho, para saber quem zerou a rede
  const { registrarHistorico } = await import("./historicoRede");
  await registrarHistorico({ alvo: "caixa", doc: "*", nome: "toda a rede desenhada", acao: "apagou", nota: `Começar rede nova: ${total} registro(s) apagado(s) de uma vez` });
  return total;
}


type Pt = { lat: number; lon: number };

/**
 * A caixa sem nada ligado no cabo (cabo apagado ou que deixou de passar por ela). null = nada mudou.
 * Emendas, entradas de splitter, pernas, cordões e adaptadores daquele cabo saem.
 */
export function caixaSemCabo(c: CaixaRede, chave: string): CaixaRede | null {
  const deste = (p?: PontaFibra) => !!p && chaveCabo(p.cabo) === chave;
  const emendas = (c.emendas ?? []).filter((m) => !deste(m.de) && !deste(m.para));
  const regras = (c.regras_emenda ?? []).filter((g) => chaveCabo(g.de) !== chave && chaveCabo(g.para) !== chave);
  const splitters = (c.splitters ?? []).map((s) => ({
    ...s,
    entrada: deste(s.entrada.fibra) ? {} : s.entrada,
    portas: s.portas.map((p) => (deste(p.saida) ? { numero: p.numero, status: p.status === "cliente" ? p.status : ("livre" as const), ...(p.status === "cliente" ? { cliente_id: p.cliente_id, descricao: p.descricao } : {}) } : p)),
  }));
  const cordoes = (c.cordoes ?? []).filter((x) => !deste(x.para));
  const adaptadores = (c.adaptadores ?? []).map((a) => ({ n: a.n, ...(deste(a.de) ? {} : a.de ? { de: a.de } : {}), ...(deste(a.para) ? {} : a.para ? { para: a.para } : {}) })).filter((a) => a.de || a.para);
  const novo: CaixaRede = { ...c, emendas, regras_emenda: regras, splitters, cordoes, adaptadores };
  return JSON.stringify(novo) === JSON.stringify(c) ? null : novo;
}

/** Nome com as pontas trocadas: "12 FO · A → B [CB-…]" vira "12 FO · B → A [CB-…]". Sem uma seta só, fica igual. */
export function nomeInvertido(nome: string): string {
  const cod = codigoDoCabo(nome);
  const sem = semCodigo(nome);
  const partes = sem.split(" → ");
  if (partes.length !== 2) return nome;
  const [esq, dir] = partes;
  const corte = esq.lastIndexOf(" · ");
  const prefixo = corte >= 0 ? esq.slice(0, corte + 3) : "";
  const novo = `${prefixo}${dir} → ${esq.slice(prefixo.length)}`;
  return cod && sem !== cod ? comCodigo(novo, cod) : novo;
}

/**
 * O cabo no sentido contrário: caminho, trechos (e o traçado de cada um) e nome virados. Fibras e metros iguais.
 * Cabo antigo sem código CB fica com o nome (é pelo nome que as caixas acham ele).
 */
export function caboInvertido(c: CaboRede): CaboRede {
  return {
    ...c,
    nome: codigoDoCabo(c.nome) ? nomeInvertido(c.nome) : c.nome,
    ...(c.caminho ? { caminho: [...c.caminho].reverse() } : {}),
    ...(c.trechos ? { trechos: [...c.trechos].reverse().map((t) => ({ ...t, pontos: [...t.pontos].reverse() })) } : {}),
  };
}

/**
 * Numa caixa do meio do cabo, depois de inverter o cabo: o lado de cada fibra dele troca ("ant" ↔ "seg"; sem lado
 * conta como "ant"). Nas pontas o lado não existe e nada muda. null = nada ligado no cabo nesta caixa.
 */
export function caixaComCaboInvertido(c: CaixaRede, chave: string): CaixaRede | null {
  const vira = <T extends PontaFibra | undefined>(p: T): T =>
    p && chaveCabo(p.cabo) === chave ? ({ ...p, lado_cabo: (p.lado_cabo ?? "ant") === "ant" ? "seg" : "ant" } as T) : p;
  const novo: CaixaRede = {
    ...c,
    ...(c.emendas ? { emendas: c.emendas.map((m) => ({ ...m, de: vira(m.de), para: vira(m.para) })) } : {}),
    ...(c.splitters ? { splitters: c.splitters.map((s) => ({ ...s, entrada: s.entrada.fibra ? { ...s.entrada, fibra: vira(s.entrada.fibra) } : s.entrada, portas: s.portas.map((q) => (q.saida ? { ...q, saida: vira(q.saida) } : q)) })) } : {}),
    ...(c.cordoes ? { cordoes: c.cordoes.map((x) => ({ ...x, para: vira(x.para) })) } : {}),
    ...(c.adaptadores ? { adaptadores: c.adaptadores.map((x) => ({ ...x, ...(x.de ? { de: vira(x.de) } : {}), ...(x.para ? { para: vira(x.para) } : {}) })) } : {}),
  };
  return JSON.stringify(novo) === JSON.stringify(c) ? null : novo;
}

/** Metros de um trecho: da caixa de antes, pelas curvas, até a de depois */
export function metrosDoTrecho(a: Pt | undefined, pontos: Pt[], b: Pt | undefined): number {
  return Math.round(comprimentoTracado([...(a ? [a] : []), ...pontos, ...(b ? [b] : [])]));
}

/** Distância de um ponto a um segmento (metros, aproximado no plano) */
function distSegmento(p: Pt, a: Pt, b: Pt): number {
  const kx = Math.cos((p.lat * Math.PI) / 180);
  const ax = a.lon * kx, ay = a.lat, bx = b.lon * kx, by = b.lat, px = p.lon * kx, py = p.lat;
  const dx = bx - ax, dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return distanciaMetros(p, { lat: (ay + t * dy), lon: (ax + t * dx) / kx });
}

/**
 * Uma caixa nova colocada em cima do trecho t do cabo: o cabo passa a passar por ela.
 * O traçado do trecho se parte no segmento mais perto do clique.
 */
export function cortarTrechoNaCaixa(c: CaboRede, t: number, nova: CaixaRede & Pt, elDe: Map<string, CaixaRede>): CaboRede {
  const caminho = [...(c.caminho ?? [])];
  const trechos: TrechoCaboRede[] = [...(c.trechos ?? caminho.slice(1).map(() => ({ pontos: [] })))];
  const a = elDe.get(caminho[t]), b = elDe.get(caminho[t + 1]);
  const pa = a?.lat !== undefined && a.lon !== undefined ? { lat: a.lat, lon: a.lon } : undefined;
  const pb = b?.lat !== undefined && b.lon !== undefined ? { lat: b.lat, lon: b.lon } : undefined;
  const pts = trechos[t]?.pontos ?? [];
  const linha = [...(pa ? [pa] : []), ...pts, ...(pb ? [pb] : [])];
  let melhor = 0, dist = Infinity;
  for (let i = 0; i + 1 < linha.length; i++) {
    const d = distSegmento(nova, linha[i], linha[i + 1]);
    if (d < dist) { dist = d; melhor = i; }
  }
  // pontos do meio antes e depois do corte (linha[0] é a caixa de antes)
  const k = pa ? melhor : melhor + 1;
  const antes = pts.slice(0, k), depois = pts.slice(k);
  const pn = { lat: nova.lat, lon: nova.lon };
  caminho.splice(t + 1, 0, nova.chave);
  trechos.splice(t, 1,
    { pontos: antes, metros: metrosDoTrecho(pa, antes, pn) },
    { pontos: depois, metros: metrosDoTrecho(pn, depois, pb) },
  );
  return { ...c, caminho, trechos };
}

/** Um cabo que passa perto de uma caixa que já existe: o trecho t é o mais perto, a "metros" dela */
export interface CaboPerto { cabo: CaboRede; t: number; metros: number }

/**
 * Cabos que passam a até maxM metros da caixa sem entrar nela (para "passar o cabo por aqui").
 * Do mais perto ao mais longe; de cada cabo, só o trecho mais perto.
 */
export function cabosPertoDaCaixa(cx: CaixaRede & Pt, cabos: CaboRede[], elDe: Map<string, CaixaRede>, maxM = 40): CaboPerto[] {
  const out: CaboPerto[] = [];
  const p = { lat: cx.lat, lon: cx.lon };
  for (const c of cabos) {
    const caminho = c.caminho ?? [];
    if (caminho.length < 2 || caminho.includes(cx.chave)) continue;
    let melhor: CaboPerto | null = null;
    for (let t = 0; t + 1 < caminho.length; t++) {
      const a = elDe.get(caminho[t]), b = elDe.get(caminho[t + 1]);
      const linha = [
        ...(a?.lat !== undefined && a.lon !== undefined ? [{ lat: a.lat, lon: a.lon }] : []),
        ...(c.trechos?.[t]?.pontos ?? []),
        ...(b?.lat !== undefined && b.lon !== undefined ? [{ lat: b.lat, lon: b.lon }] : []),
      ];
      for (let i = 0; i + 1 < linha.length; i++) {
        const d = distSegmento(p, linha[i], linha[i + 1]);
        if (d <= maxM && (!melhor || d < melhor.metros)) melhor = { cabo: c, t, metros: Math.round(d) };
      }
    }
    if (melhor) out.push(melhor);
  }
  return out.sort((x, y) => x.metros - y.metros);
}

/**
 * Tira uma caixa do meio do cabo (ele só passava perto, não entra nela): os dois trechos viram um só,
 * o lugar da caixa vira uma curva (o traçado fica igual) e os metros se refazem. null se a caixa não é do meio.
 */
export function tirarCaixaDoCabo(c: CaboRede, chave: string, elDe: Map<string, CaixaRede>): CaboRede | null {
  const caminho = [...(c.caminho ?? [])];
  const i = caminho.indexOf(chave);
  if (i <= 0 || i >= caminho.length - 1) return null;
  const trechos: TrechoCaboRede[] = [...(c.trechos ?? caminho.slice(1).map(() => ({ pontos: [] })))];
  const pos = (k: string) => { const e = elDe.get(k); return e?.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : undefined; };
  const meio = pos(chave);
  const pontos = [...(trechos[i - 1]?.pontos ?? []), ...(meio ? [meio] : []), ...(trechos[i]?.pontos ?? [])];
  caminho.splice(i, 1);
  trechos.splice(i - 1, 2, { pontos, metros: metrosDoTrecho(pos(caminho[i - 1]), pontos, pos(caminho[i])) });
  return { ...c, caminho, trechos };
}

/** Recalcula os metros dos trechos do cabo que encostam na caixa (ela foi arrastada) */
export function caboComCaixaMovida(c: CaboRede, chave: string, elDe: Map<string, CaixaRede>): CaboRede | null {
  const i = c.caminho?.indexOf(chave) ?? -1;
  if (i < 0 || !c.caminho) return null;
  const pos = (k: string) => { const e = elDe.get(k); return e?.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : undefined; };
  const trechos = (c.trechos ?? c.caminho.slice(1).map((): TrechoCaboRede => ({ pontos: [] }))).map((tr, t) =>
    t === i - 1 || t === i ? { ...tr, metros: tr.mesmo_poste ? 0 : metrosDoTrecho(pos(c.caminho![t]), tr.pontos, pos(c.caminho![t + 1])) } : tr,
  );
  return { ...c, trechos };
}

/** Próximo código livre para um elemento novo (100001, 100002…), olhando os que já existem */
export function proximoCodigoElemento(codigos: (string | undefined)[], extra = 0): string {
  const nums = codigos.map((c) => (c && /^\d+$/.test(c.trim()) ? parseInt(c.trim(), 10) : 0));
  return String(Math.max(100000, ...nums) + 1 + extra);
}

/** Tipos de caixa que podem virar um no outro no mapa (a CEO vira CTO, a HUB vira CEO…) */
export const TIPOS_TROCAVEIS = ["ceo", "ct", "hub", "cto"] as const satisfies readonly TipoElementoRota[];
const PREFIXO_TIPO: Record<(typeof TIPOS_TROCAVEIS)[number], string> = { ceo: "CEO", ct: "CT", hub: "HUB", cto: "CTO" };
/** Só estes têm splitter no Diagrama */
const TEM_SPLITTER = new Set<TipoElementoRota>(["hub", "cto", "cdoi"]);

/** "CEO 3" → "CTO 3" ao trocar o tipo; nome sem o prefixo do tipo fica como está */
export function nomeComTipo(nome: string, para: (typeof TIPOS_TROCAVEIS)[number]): string {
  return nome.replace(/^(\s*)(CEO|CTO|HUB|CT|CE)(?=[\s\-_.:#/0-9]|$)/i, (_, esp: string) => `${esp}${PREFIXO_TIPO[para]}`);
}

/** O que sai da caixa na troca de tipo (CEO e CT não têm splitter; só a CT tem atendimento direto na fibra) */
export interface PerdaTroca { splitters: string[]; clientes: number; ramais: number; atendimento: number }

/**
 * A caixa com outro tipo. Código, lugar, cabos, emendas e cordões continuam (tudo aponta para o código PT).
 * Indo para CEO ou CT, os splitters saem (com os clientes e ramais deles); saindo da CT, o atendimento direto sai.
 */
export function trocarTipoCaixa(c: CaixaRede, para: (typeof TIPOS_TROCAVEIS)[number]): { caixa: CaixaRede; perde: PerdaTroca } {
  const perde: PerdaTroca = { splitters: [], clientes: 0, ramais: 0, atendimento: 0 };
  let caixa: CaixaRede = { ...c, tipo: para, nome: nomeComTipo(c.nome, para) };
  if (!TEM_SPLITTER.has(para)) {
    const spls = c.splitters?.length ? c.splitters : c.splitter ? [{ relacao: c.splitter, portas: c.portas ?? [] }] : [];
    for (const s of spls) {
      perde.splitters.push(s.relacao);
      for (const p of s.portas) { if (p.status === "cliente") perde.clientes++; else if (p.status === "ramal") perde.ramais++; }
    }
    caixa = { ...caixa, splitters: [], splitter: undefined, splitter_modelo: undefined, portas: [] };
  }
  if (para !== "ct" && c.atendimento?.length) {
    perde.atendimento = c.atendimento.filter((p) => p.status === "cliente").length;
    caixa = { ...caixa, atendimento: [] };
  }
  return { caixa, perde };
}
