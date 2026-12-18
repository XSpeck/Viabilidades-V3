// =====================
// Viabilidade pela rede desenhada (aba Viabilidade da Rota Óptica): quais CTOs e CDOIs estão perto de um ponto,
// se têm porta livre e o sinal previsto na ONT. Só leitura: nada daqui grava, e a viabilidade do comercial
// (lista de CTOs importada) não passa por aqui.
// =====================
import { portasFinais, splittersDaCaixa, type CaixaRede } from "./caixasRede";
import { entradasDaCaixa, faixaOnt } from "./clienteSinal";
import { haversineDistance } from "./ctos";
import { potenciaPortasFinais } from "./potenciaCaixa";
import { CALCULO_PADRAO } from "./rotaOptica";
import type { SinalRede } from "./sinalRede";

/** CDOI atende quem mora no prédio: só entra na conta com o ponto a até isto dela (linha reta) */
export const RAIO_PREDIO_M = 60;

export interface ConfigViabilidade {
  /** Metros a mais no drop: subida no poste, entrada na casa, sobra */
  folga_m: number;
  /** Drop máximo que a equipe lança */
  drop_max_m: number;
}
export const CONFIG_PADRAO: ConfigViabilidade = { folga_m: 50, drop_max_m: 300 };

export interface CaixaPerto {
  chave: string;
  nome: string;
  tipo: "cto" | "cdoi";
  /** Nome do prédio da CDOI */
  predio?: string;
  lat: number;
  lon: number;
  projeto: boolean;
  total: number;
  livres: number;
  /** A porta livre com o melhor sinal */
  porta?: { spl: string; numero: number; pot?: number };
  pon?: string;
  atualizado_em?: string;
  /** Linha reta até o ponto (m) */
  reta_m: number;
}

/** CTOs e CDOIs com lugar no mapa, da mais perto para a mais longe (linha reta) */
export function caixasPerto(
  ponto: { lat: number; lon: number },
  caixas: CaixaRede[],
  sinal: SinalRede,
  perdaModelo: (id?: string) => number | undefined,
): CaixaPerto[] {
  const porChave = new Map(caixas.map((c) => [c.chave, c]));
  const out: CaixaPerto[] = [];
  for (const c of caixas) {
    if (c.tipo !== "cto" && c.tipo !== "cdoi") continue;
    const predio = c.predio_id ? porChave.get(c.predio_id) : undefined;
    const lat = c.lat ?? predio?.lat, lon = c.lon ?? predio?.lon;
    if (lat === undefined || lon === undefined) continue;
    const spls = splittersDaCaixa(c);
    const finais = portasFinais(spls);
    const pots = potenciaPortasFinais(spls, entradasDaCaixa(c.chave, sinal), perdaModelo);
    const livres = finais
      .filter((f) => f.porta.status === "livre")
      .map((f) => ({ spl: f.spl.id, numero: f.porta.numero, pot: pots.get(`${f.spl.id}|${f.porta.numero}`) }))
      .sort((a, b) => (b.pot ?? -Infinity) - (a.pot ?? -Infinity) || 0);
    const acesa = [...sinal.entradas].find((k) => k.startsWith(`${c.chave}#`) && sinal.pontos.get(k));
    out.push({
      chave: c.chave, nome: c.nome, tipo: c.tipo, predio: predio?.nome, lat, lon,
      projeto: c.situacao === "projeto" || predio?.situacao === "projeto",
      total: finais.length, livres: livres.length, porta: livres[0],
      pon: acesa ? sinal.pontos.get(acesa)!.rotulo : undefined,
      atualizado_em: c.atualizado_em,
      reta_m: haversineDistance(ponto.lat, ponto.lon, lat, lon),
    });
  }
  return out.sort((a, b) => a.reta_m - b.reta_m);
}

/** "conferir": falta desenho para responder (sem splitter ou sem luz no Diagrama), não é um "não" */
export type Veredito = "atende" | "ressalva" | "conferir" | "nao";

export interface Avaliacao {
  veredito: Veredito;
  /** Por que não atende, ou o que olhar antes de prometer */
  motivos: string[];
  /** Metros de drop com a folga */
  drop_m: number;
  /** dBm previsto na ONT pela melhor porta livre */
  ont?: number;
}

/** A resposta para uma caixa. `rua_m`: distância a pé (na CDOI do prédio, 0); `estimada`: sem rota, foi a linha reta */
export function avaliar(c: CaixaPerto, rua_m: number, conf: ConfigViabilidade, estimada = false): Avaliacao {
  const drop_m = Math.round(rua_m + conf.folga_m);
  const ont = c.porta?.pot !== undefined
    ? Math.round((c.porta.pot - (drop_m / 1000) * CALCULO_PADRAO.atenuacao_db_km - CALCULO_PADRAO.conector_db) * 100) / 100
    : undefined;
  const nao: string[] = [], falta: string[] = [], olhar: string[] = [];
  const faixa = faixaOnt(ont);

  if (c.projeto) nao.push("Caixa ainda é projeto: só atende depois de implantada");
  if (!c.total) falta.push("Falta o splitter no Diagrama");
  else if (!c.livres) nao.push("Sem porta livre");
  else if (faixa === "sem") falta.push("Porta livre sem sinal no Diagrama");
  else if (faixa === "ruim") nao.push("Sinal previsto abaixo de −27 dBm");
  if (drop_m > conf.drop_max_m) nao.push(`Drop passa do máximo de ${conf.drop_max_m} m`);

  if (faixa === "limite") olhar.push("Sinal no limite");
  if (faixa === "forte") olhar.push("Sinal forte demais: prever atenuador");
  if (c.livres === 1) olhar.push("Última porta livre");
  if (c.tipo === "cdoi") olhar.push("Só para quem mora no prédio");
  if (estimada) olhar.push("Sem rota a pé: distância em linha reta");

  const veredito: Veredito = nao.length ? "nao" : falta.length ? "conferir" : olhar.length ? "ressalva" : "atende";
  return { veredito, motivos: nao.length ? [...nao, ...falta] : [...falta, ...olhar], drop_m, ont };
}

const ORDEM: Record<Veredito, number> = { atende: 0, ressalva: 1, conferir: 2, nao: 3 };
/** As que atendem primeiro; dentro de cada grupo, o menor drop */
export function ordenarAvaliadas<T extends { av: Avaliacao }>(l: T[]): T[] {
  return [...l].sort((a, b) => ORDEM[a.av.veredito] - ORDEM[b.av.veredito] || a.av.drop_m - b.av.drop_m);
}

/** Os pedaços de um traçado que ficam a até `raio_m` do centro (o cabo que só passa perto aparece cortado no limite) */
export function recortarNoRaio(pts: { lat: number; lon: number }[], centro: { lat: number; lon: number }, raio_m: number): { lat: number; lon: number }[][] {
  // em metros, com o centro na origem: no alcance de um drop a Terra é plana
  const ky = 111_320, kx = ky * Math.cos((centro.lat * Math.PI) / 180);
  const out: { lat: number; lon: number }[][] = [];
  let atual: { lat: number; lon: number }[] = [];
  const fecha = () => { if (atual.length >= 2) out.push(atual); atual = []; };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const ax = (a.lon - centro.lon) * kx, ay = (a.lat - centro.lat) * ky;
    const dx = (b.lon - a.lon) * kx, dy = (b.lat - a.lat) * ky;
    // |a + t·d| = raio → onde o segmento entra (t0) e sai (t1) do círculo
    const A = dx * dx + dy * dy, B = 2 * (ax * dx + ay * dy), C = ax * ax + ay * ay - raio_m * raio_m;
    const delta = B * B - 4 * A * C;
    if (A === 0) continue;
    if (delta <= 0) { fecha(); continue; }
    const t0 = Math.max(0, (-B - Math.sqrt(delta)) / (2 * A)), t1 = Math.min(1, (-B + Math.sqrt(delta)) / (2 * A));
    if (t0 >= t1) { fecha(); continue; }
    const em = (t: number) => ({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t });
    if (t0 > 0) fecha();
    if (!atual.length) atual.push(em(t0));
    atual.push(em(t1));
    if (t1 < 1) fecha();
  }
  fecha();
  return out;
}
