// =====================
// Rascunhos de caixa: uma caixa provisória, fora da rede em produção, para desenhar rápido (com o técnico na linha)
// e copiar depois, com calma, para a caixa de verdade no Unifilar.
// O rascunho tem a caixa (splitters, emendas…) e cabos "soltos": só o nome, as fibras e se chega ou sai. Nada dele
// entra no mapa, no sinal ou nos relatórios: fica na coleção rascunhos_rede.
// =====================

import { chaveCabo, codigoDoCabo, comCodigo, normalizar, semCodigo, type CaboRede } from "./cabosRede";
import { registroCaixa, type CaixaRede, type PontaFibra, type SplitterCaixa } from "./caixasRede";
import { cadastroDe, type CadastroRede } from "./unifilarRede";
import { caixaSemCabo, TIPOS_TROCAVEIS } from "./redeLivre";

export type TipoRascunho = (typeof TIPOS_TROCAVEIS)[number];

/**
 * Onde o rascunho está no caminho até a produção: quem tem só leitura desenha e envia para revisão;
 * quem desenha a rede devolve (com o motivo) ou aplica numa caixa de verdade.
 */
export type SituacaoRascunho = "rascunho" | "revisao" | "devolvido" | "aplicado";
export const SITUACAO_LABEL: Record<SituacaoRascunho, string> = { rascunho: "Rascunho", revisao: "Para revisar", devolvido: "Devolvido", aplicado: "Aplicado" };

export interface RevisaoRascunho {
  pedido_por?: string;
  pedido_em?: string;
  devolvido_por?: string;
  devolvido_em?: string;
  motivo?: string;
  aplicado_por?: string;
  aplicado_em?: string;
  aplicado_na?: { chave: string; nome: string };
}

export interface RascunhoRede {
  id: string;
  nome: string;
  /** A caixa provisória (chave RASC:<id>) */
  caixa: CaixaRede;
  /** Cabos soltos: o caminho só tem a caixa e uma ponta de mentira (chega: [ponta, caixa]; sai: [caixa, ponta]) */
  cabos: CaboRede[];
  /** Caixa da rede de onde o rascunho foi copiado */
  origem?: { chave: string; nome: string };
  situacao?: SituacaoRascunho;
  revisao?: RevisaoRascunho;
  criado_por?: string;
  criado_em?: string;
  atualizado_por?: string;
  atualizado_em?: string;
}

const PREFIXO = "RASC:";
export const chaveRascunho = (id: string) => `${PREFIXO}${id}`;
export const ehChaveRascunho = (chave?: string) => !!chave?.startsWith(PREFIXO);
/** Id do rascunho dono desta chave (da caixa ou de uma ponta de mentira) */
export const idDoRascunho = (chave: string) => (ehChaveRascunho(chave) ? chave.slice(PREFIXO.length).split("~")[0] : null);

/** Cabos de rascunho usam códigos de CB-900000 para cima: nunca batem com os da rede (que sobem de 1 em 1) */
export const ehCaboRascunho = (nome?: string) => { const c = codigoDoCabo(nome); return !!c && parseInt(c.slice(3), 10) >= 900000; };

export function novoIdRascunho(agora = Date.now(), sorte = Math.random()): string {
  return `${agora.toString(36)}${Math.floor(sorte * 1296).toString(36).padStart(2, "0")}`;
}

/** Um código livre de cabo de rascunho (sorteado, conferindo os que já existem) */
export function codigoCaboRascunho(usados: Iterable<string>, sorte: () => number = Math.random): string {
  const tem = new Set(usados);
  for (let i = 0; i < 1000; i++) {
    const c = `CB-9${String(Math.floor(sorte() * 100000)).padStart(5, "0")}`;
    if (!tem.has(c)) return c;
  }
  throw new Error("Sem código livre para o cabo do rascunho.");
}

const codigosDe = (rascunhos: RascunhoRede[]) => rascunhos.flatMap((r) => r.cabos.map((c) => c.chave));

export interface CaboNovo { nome: string; capacidade: number; lado: "chega" | "sai" }

/** Um cabo solto do rascunho */
function caboSolto(id: string, n: CaboNovo, k: number, codigo: string): CaboRede {
  const caixa = chaveRascunho(id);
  const ponta = `${caixa}~${codigo}`;
  return {
    id: codigo, chave: codigo, nome: comCodigo(n.nome.trim() || `Cabo ${k + 1}`, codigo), capacidade: n.capacidade, fibras: [],
    caminho: n.lado === "chega" ? [ponta, caixa] : [caixa, ponta],
  };
}

/** Rascunho em branco: o tipo da caixa e os cabos digitados */
export function rascunhoEmBranco(
  dados: { nome: string; tipo: TipoRascunho; cabos: CaboNovo[] }, existentes: RascunhoRede[], usuario: string,
  id = novoIdRascunho(), sorte: () => number = Math.random,
): RascunhoRede {
  const usados = new Set(codigosDe(existentes));
  const cabos = dados.cabos.map((n, k) => { const c = codigoCaboRascunho(usados, sorte); usados.add(c); return caboSolto(id, n, k, c); });
  const chave = chaveRascunho(id);
  return {
    id, nome: dados.nome.trim() || "Rascunho", cabos, criado_por: usuario, atualizado_por: usuario,
    caixa: { id: chave, chave, nome: dados.nome.trim() || "Rascunho", tipo: dados.tipo, portas: [] },
  };
}

/** Mais um cabo solto no rascunho */
export function comCaboNovo(r: RascunhoRede, n: CaboNovo, existentes: RascunhoRede[], sorte: () => number = Math.random): RascunhoRede {
  const codigo = codigoCaboRascunho([...codigosDe(existentes), ...r.cabos.map((c) => c.chave)], sorte);
  return { ...r, cabos: [...r.cabos, caboSolto(r.id, n, r.cabos.length, codigo)] };
}

/** Tira um cabo do rascunho: o que estava ligado nele, na caixa, é desligado */
export function semCabo(r: RascunhoRede, chave: string): RascunhoRede {
  return { ...r, cabos: r.cabos.filter((c) => c.chave !== chave), caixa: caixaSemCabo(r.caixa, chave) ?? r.caixa };
}

/**
 * Rascunho a partir de uma caixa da rede: copia splitters, emendas e a arrumação, e cada cabo que toca a caixa
 * vira um cabo solto com o mesmo nome e outro código (para não se confundir com o de verdade). Cabo que só
 * passa pela caixa continua com os dois lados. Clientes das portas não vêm junto (o rascunho é só o desenho).
 */
export function rascunhoDaCaixa(
  caixa: CaixaRede, cabos: CaboRede[], existentes: RascunhoRede[], usuario: string,
  id = novoIdRascunho(), sorte: () => number = Math.random,
): RascunhoRede {
  const chave = chaveRascunho(id);
  const usados = new Set(codigosDe(existentes));
  const troca = new Map<string, string>();
  const novos: CaboRede[] = [];
  for (const c of cabos) {
    const i = c.caminho?.indexOf(caixa.chave) ?? -1;
    if (i < 0 || !c.caminho) continue;
    const codigo = codigoCaboRascunho(usados, sorte);
    usados.add(codigo);
    const nome = comCodigo(semCodigo(c.nome) || "Cabo", codigo);
    troca.set(chaveCabo(c.nome), nome);
    const antes = i > 0 ? [`${chave}~${codigo}a`] : [];
    const depois = i < c.caminho.length - 1 ? [`${chave}~${codigo}b`] : [];
    novos.push({ id: codigo, chave: codigo, nome, capacidade: c.capacidade, tipo_id: c.tipo_id, fibras: c.fibras.map((f) => ({ ...f })), caminho: [...antes, chave, ...depois] });
  }
  const p = (x: PontaFibra): PontaFibra | null => { const n = troca.get(chaveCabo(x.cabo)); return n ? { ...x, cabo: n } : null; };
  const emendas = (caixa.emendas ?? []).flatMap((m) => { const de = p(m.de), para = p(m.para); return de && para ? [{ ...m, de, para }] : []; });
  const regras = (caixa.regras_emenda ?? []).flatMap((g) => { const de = troca.get(chaveCabo(g.de)), para = troca.get(chaveCabo(g.para)); return de && para ? [{ de, para }] : []; });
  const base = caixa.splitters?.length ? caixa.splitters
    : caixa.splitter ? [{ id: "s1", relacao: caixa.splitter, modelo_id: caixa.splitter_modelo, entrada: {}, portas: caixa.portas ?? [] }] : [];
  const splitters = base.map((s) => ({
    ...s,
    entrada: s.entrada.fibra ? (p(s.entrada.fibra) ? { fibra: p(s.entrada.fibra)! } : {}) : s.entrada,
    portas: s.portas.flatMap((q) => {
      const saida = q.saida ? p(q.saida) : null;
      // perna de ramal continua ligada; perna de cliente volta a ficar livre
      return saida ? [{ numero: q.numero, status: "ramal" as const, descricao: q.descricao, saida, ...(q.slot !== undefined ? { slot: q.slot } : {}) }] : [];
    }),
  }));
  const tipo = (TIPOS_TROCAVEIS as readonly string[]).includes(caixa.tipo ?? "") ? (caixa.tipo as TipoRascunho) : "ceo";
  return {
    id, nome: caixa.nome, cabos: novos, origem: { chave: caixa.chave, nome: caixa.nome }, criado_por: usuario, atualizado_por: usuario,
    caixa: { id: chave, chave, nome: caixa.nome, tipo, portas: [], emendas, regras_emenda: regras, splitters, layout_unifilar: caixa.layout_unifilar },
  };
}

/** Caixas e cabos dos rascunhos, para o Unifilar desenhar junto com a rede */
export function redeDosRascunhos(rascunhos: RascunhoRede[]): { caixas: CaixaRede[]; cabos: CaboRede[] } {
  return { caixas: rascunhos.map((r) => ({ ...r.caixa, nome: r.nome })), cabos: rascunhos.flatMap((r) => r.cabos) };
}

// ---------- revisão e aplicação na rede ----------

export const paraRevisao = (r: RascunhoRede, quem: string, agora = new Date().toISOString()): RascunhoRede =>
  ({ ...r, situacao: "revisao", revisao: { pedido_por: quem, pedido_em: agora } });
export const devolvido = (r: RascunhoRede, quem: string, motivo: string, agora = new Date().toISOString()): RascunhoRede =>
  ({ ...r, situacao: "devolvido", revisao: { ...r.revisao, devolvido_por: quem, devolvido_em: agora, motivo: motivo.trim() } });
export const aplicado = (r: RascunhoRede, quem: string, na: { chave: string; nome: string }, agora = new Date().toISOString()): RascunhoRede =>
  ({ ...r, situacao: "aplicado", revisao: { ...r.revisao, aplicado_por: quem, aplicado_em: agora, aplicado_na: na } });

/**
 * Para cada cabo do rascunho (pelo código dele), o cabo de verdade da caixa alvo que parece ser o mesmo:
 * primeiro pelo nome, depois pelo número de fibras quando só sobra um candidato. "" = ninguém (quem aplica escolhe).
 */
export function casarCabos(r: RascunhoRede, alvo: string, cabosRede: CaboRede[]): Record<string, string> {
  const livres = cabosRede.filter((c) => c.caminho?.includes(alvo) && !ehCaboRascunho(c.nome));
  const par: Record<string, string> = {};
  const usa = (rasc: CaboRede, real: CaboRede) => { par[rasc.chave] = real.chave; livres.splice(livres.indexOf(real), 1); };
  for (const c of r.cabos) {
    const igual = livres.find((x) => normalizar(semCodigo(x.nome)) === normalizar(semCodigo(c.nome)));
    if (igual) usa(c, igual);
  }
  for (const c of r.cabos) {
    if (par[c.chave]) continue;
    const mesmaCap = livres.filter((x) => (x.capacidade ?? 0) === (c.capacidade ?? 0));
    const outrosIguais = r.cabos.filter((x) => !par[x.chave] && (x.capacidade ?? 0) === (c.capacidade ?? 0)).length;
    if (mesmaCap.length === 1 && outrosIguais === 1) usa(c, mesmaCap[0]);
    else par[c.chave] = "";
  }
  return par;
}

/**
 * As ligações do rascunho escritas com os cabos de verdade da caixa alvo.
 * - Ligação num cabo que ficou sem par não vai (conta em `fora`).
 * - Cliente já ligado numa perna da caixa de verdade continua lá; se o rascunho usava a mesma perna para um
 *   ramal, o cliente ganha e a ligação conta em `fora`.
 * - Cordões da OLT e adaptadores do DIO não são do rascunho: ficam como estão.
 */
export function aplicarRascunho(
  r: RascunhoRede, alvo: CaixaRede, casamento: Record<string, string>, cabosRede: CaboRede[],
): { cadastro: CadastroRede; fora: number } {
  let fora = 0;
  const real = new Map<string, CaboRede>();
  const doRasc = new Map<string, CaboRede>();
  for (const c of r.cabos) {
    doRasc.set(chaveCabo(c.nome), c);
    const x = cabosRede.find((k) => k.chave === casamento[c.chave]);
    if (x) real.set(chaveCabo(c.nome), x);
  }
  const ponta = (x: PontaFibra): PontaFibra | null => {
    const k = chaveCabo(x.cabo), para = real.get(k), de = doRasc.get(k);
    if (!para) return null;
    const i = para.caminho?.indexOf(alvo.chave) ?? -1;
    const passa = i > 0 && i < (para.caminho?.length ?? 0) - 1;
    // na ponta do cabo o lado é um só; passando pela caixa, o lado vem do rascunho (chega = antes, sai = depois)
    const lado = passa ? x.lado_cabo ?? (de?.caminho?.[0] === r.caixa.chave ? "seg" : "ant") : undefined;
    return { cabo: para.nome, fibra: x.fibra, ...(lado ? { lado_cabo: lado } : {}) };
  };
  const atual = cadastroDe(alvo);
  const emendas = (r.caixa.emendas ?? []).flatMap((m) => { const de = ponta(m.de), para = ponta(m.para); if (de && para) return [{ ...m, de, para }]; fora++; return []; });
  const regras_emenda = (r.caixa.regras_emenda ?? []).flatMap((g) => {
    const de = real.get(chaveCabo(g.de)), para = real.get(chaveCabo(g.para));
    if (de && para) return [{ de: de.nome, para: para.nome }];
    fora++; return [];
  });
  const temCliente = (s: SplitterCaixa) => s.portas.some((q) => q.status === "cliente" || q.cliente_id);
  const novos: SplitterCaixa[] = (r.caixa.splitters ?? []).map((s) => {
    const velho = atual.splitters.find((x) => x.id === s.id);
    const clientes = (velho?.portas ?? []).filter((q) => q.status === "cliente" || q.cliente_id);
    const ramais = s.portas.flatMap((q) => {
      if (!q.saida) return [];
      const saida = ponta(q.saida);
      if (!saida || clientes.some((c) => c.numero === q.numero)) { fora++; return []; }
      return [{ ...q, saida }];
    });
    let entrada = s.entrada;
    if (s.entrada.fibra) { const f = ponta(s.entrada.fibra); if (f) entrada = { fibra: f }; else { fora++; entrada = {}; } }
    return { ...s, entrada, portas: [...clientes, ...ramais].sort((a, b) => a.numero - b.numero) };
  });
  // splitter da caixa de verdade que o rascunho não tem: só continua se tiver cliente pendurado
  const guardados = atual.splitters.filter((x) => !novos.some((n) => n.id === x.id) && temCliente(x));
  return { cadastro: { ...atual, emendas, regras_emenda, splitters: [...guardados, ...novos] }, fora };
}

// ---------- banco ----------

const COLECAO = "rascunhos_rede";

/** O que vai para o banco (sem undefined, que o Firestore recusa) */
function registro(r: RascunhoRede) {
  const { registro: caixa } = registroCaixa({ ...r.caixa, nome: r.nome });
  return JSON.parse(JSON.stringify({
    nome: r.nome, caixa: { ...caixa, layout_unifilar: r.caixa.layout_unifilar ?? {} }, cabos: r.cabos,
    origem: r.origem ?? null, situacao: r.situacao ?? "rascunho", revisao: r.revisao ?? {}, criado_por: r.criado_por ?? "", atualizado_por: r.atualizado_por ?? "",
  })) as Record<string, unknown>;
}

export async function listarRascunhos(): Promise<RascunhoRede[]> {
  const { collection, getDocs } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  const snap = await getDocs(collection(db, COLECAO));
  return snap.docs.map((d) => {
    const x = d.data() as Omit<RascunhoRede, "id" | "caixa"> & { caixa: Omit<CaixaRede, "id">; origem?: RascunhoRede["origem"] | null };
    const situacao = (["rascunho", "revisao", "devolvido", "aplicado"] as const).find((k) => k === x.situacao) ?? "rascunho";
    const chave = chaveRascunho(d.id);
    return {
      id: d.id, nome: x.nome, cabos: x.cabos ?? [], origem: x.origem ?? undefined, situacao, revisao: x.revisao && Object.keys(x.revisao).length ? x.revisao : undefined,
      caixa: { ...x.caixa, id: chave, chave, layout_unifilar: Object.keys(x.caixa.layout_unifilar ?? {}).length ? x.caixa.layout_unifilar : undefined },
      criado_por: x.criado_por, atualizado_por: x.atualizado_por, criado_em: x.criado_em, atualizado_em: x.atualizado_em,
    };
  }).sort((a, b) => (b.atualizado_em ?? "").localeCompare(a.atualizado_em ?? ""));
}

/** Grava o rascunho inteiro (sem merge: o que saiu do desenho sai do banco) */
export async function salvarRascunho(r: RascunhoRede): Promise<RascunhoRede> {
  const { doc, setDoc } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  const agora = new Date().toISOString();
  const pronto = { ...r, criado_em: r.criado_em ?? agora, atualizado_em: agora };
  await setDoc(doc(db, COLECAO, r.id), { ...registro(pronto), criado_em: pronto.criado_em, atualizado_em: agora });
  return pronto;
}

export async function excluirRascunho(id: string): Promise<void> {
  const { doc, deleteDoc } = await import("firebase/firestore");
  const { db } = await import("./firebase");
  await deleteDoc(doc(db, COLECAO, id));
}
