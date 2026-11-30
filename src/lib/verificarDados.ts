// =====================
// Verificação dos dados da rede (só leitura): restos que ficaram sem dono no banco
// (cabo apontando para caixa apagada, ligação de cabo que não passa mais pela caixa, cliente que sumiu…).
// Não apaga nada: só lista, para o dono decidir.
// =====================
import { chaveCabo, type CaboRede } from "./cabosRede";
import { idCaixa, type CaixaRede, type PontaFibra } from "./caixasRede";
import type { ClienteRede } from "./clientesRede";
import type { PredioRede } from "./prediosRede";

export type GrupoAchado =
  | "caixa_solta"
  | "caixa_sem_lugar"
  | "cdoi_sem_predio"
  | "cabo_quebrado"
  | "ligacao_orfa"
  | "cliente_sumido"
  | "predio_orfao"
  | "marca_fora";

export const TITULO_GRUPO: Record<GrupoAchado, string> = {
  caixa_solta: "Registro de caixa sem tipo (resto do modelo antigo ou de arrumação)",
  caixa_sem_lugar: "Elemento sem lugar no mapa",
  cdoi_sem_predio: "CDOI de prédio que não existe mais",
  cabo_quebrado: "Cabo com caminho quebrado",
  ligacao_orfa: "Ligação dentro da caixa apontando para cabo que não passa por ela",
  cliente_sumido: "Porta com cliente que não existe mais",
  predio_orfao: "Prédio (blocos/CDOIs) sem o elemento no mapa",
  marca_fora: "Marca de fibra acima da capacidade do cabo",
};

export interface AchadoDados {
  grupo: GrupoAchado;
  texto: string;
  /** Caixa onde está (para abrir no Unifilar) */
  caixa?: string;
}

export function verificarDados(d: { caixas: CaixaRede[]; cabos: CaboRede[]; clientes: ClienteRede[]; predios: PredioRede[] }): AchadoDados[] {
  const out: AchadoDados[] = [];
  const caixaDe = new Map(d.caixas.map((c) => [c.chave, c]));
  const caboDe = new Map(d.cabos.map((c) => [chaveCabo(c.nome), c]));
  const clientes = new Set(d.clientes.map((c) => c.id));

  // caixas
  for (const c of d.caixas) {
    if (!c.tipo) { out.push({ grupo: "caixa_solta", texto: `${c.nome || c.chave} (${c.chave})` }); continue; }
    if (c.tipo === "cdoi" && c.predio_id && !caixaDe.has(c.predio_id)) out.push({ grupo: "cdoi_sem_predio", texto: `${c.nome} aponta para o prédio ${c.predio_id}`, caixa: c.chave });
    if (!c.predio_id && (c.lat === undefined || c.lon === undefined)) out.push({ grupo: "caixa_sem_lugar", texto: `${c.nome} (${c.tipo.toUpperCase()})`, caixa: c.chave });
  }

  // cabos
  for (const c of d.cabos) {
    const cam = c.caminho ?? [];
    if (cam.length < 2) { out.push({ grupo: "cabo_quebrado", texto: `${c.nome}: caminho com ${cam.length} caixa(s)` }); continue; }
    const faltam = cam.filter((k) => !caixaDe.has(k));
    if (faltam.length) out.push({ grupo: "cabo_quebrado", texto: `${c.nome}: passa por caixa apagada (${faltam.join(", ")})` });
    if (c.trechos && c.trechos.length !== cam.length - 1) out.push({ grupo: "cabo_quebrado", texto: `${c.nome}: ${c.trechos.length} trecho(s) para ${cam.length} caixas` });
    for (const f of c.fibras ?? []) if (c.capacidade && f.numero > c.capacidade) out.push({ grupo: "marca_fora", texto: `${c.nome}: fibra ${f.numero} marcada, mas o cabo tem ${c.capacidade}` });
  }

  // ligações dentro das caixas
  for (const c of d.caixas) {
    if (!c.tipo) continue;
    const ruim = new Set<string>();
    const confere = (p: PontaFibra | undefined, onde: string) => {
      if (!p?.cabo) return;
      const cb = caboDe.get(chaveCabo(p.cabo));
      if (!cb) { ruim.add(`${onde}: cabo ${p.cabo} não existe`); return; }
      if (!cb.caminho?.includes(c.chave)) { ruim.add(`${onde}: o cabo ${cb.nome} não passa por aqui`); return; }
      if (cb.capacidade && p.fibra > cb.capacidade) ruim.add(`${onde}: fibra ${p.fibra} num cabo de ${cb.capacidade}`);
    };
    for (const e of c.emendas ?? []) { confere(e.de, "emenda"); confere(e.para, "emenda"); }
    for (const x of c.cordoes ?? []) confere(x.para, `cordão da PON ${x.porta}`);
    for (const a of c.adaptadores ?? []) { confere(a.de, `adaptador ${a.n}`); confere(a.para, `adaptador ${a.n}`); }
    const ids = new Set((c.splitters ?? []).map((s) => s.id));
    for (const s of c.splitters ?? []) {
      confere(s.entrada.fibra, `entrada do splitter ${s.relacao}`);
      if (s.entrada.splitter && !ids.has(s.entrada.splitter.id)) ruim.add(`splitter ${s.relacao}: alimentado por um splitter que não existe`);
      for (const pt of s.portas) {
        confere(pt.saida, `perna ${pt.numero} do splitter ${s.relacao}`);
        if (pt.status === "cliente" && pt.cliente_id && !clientes.has(pt.cliente_id)) out.push({ grupo: "cliente_sumido", texto: `${c.nome}: perna ${pt.numero} do splitter ${s.relacao} (${pt.descricao ?? "cliente"})`, caixa: c.chave });
      }
    }
    for (const r of ruim) out.push({ grupo: "ligacao_orfa", texto: `${c.nome}: ${r}`, caixa: c.chave });
  }

  // prédios
  const predios = new Map(d.caixas.filter((c) => c.tipo === "predio").map((c) => [idCaixa(c.chave), c]));
  for (const p of d.predios) {
    if (!predios.has(p.id)) { out.push({ grupo: "predio_orfao", texto: `${p.nome || p.id}: ${p.pontos.length} CDOI(s) cadastradas` }); continue; }
    for (const o of p.pontos) if (o.chave && !caixaDe.has(o.chave)) out.push({ grupo: "predio_orfao", texto: `${p.nome}: a ${o.nome} não existe mais como caixa` });
  }
  return out;
}
