// =====================
// O cliente na rede livre: em que porta de splitter ele está, a potência que chega nessa porta (pelo sinal)
// e a que chega na ONT dele (menos o drop e o conector da ONT). Compara com a medida no local.
// =====================
import type { CaixaRede } from "./caixasRede";
import type { ClienteRede } from "./clientesRede";
import { potenciaPortasFinais } from "./potenciaCaixa";
import { CALCULO_PADRAO } from "./rotaOptica";
import type { SinalRede } from "./sinalRede";

/** Diferença (dB) entre a medida e a calculada que já vale um alerta */
export const DIFERENCA_ALERTA = 3;

export interface OndeCliente {
  caixa: CaixaRede;
  spl: string;
  porta: number;
}

/** A porta de splitter onde o cliente está ligado */
export function ondeEstaCliente(id: string, caixas: CaixaRede[]): OndeCliente | null {
  for (const c of caixas) for (const s of c.splitters ?? []) for (const p of s.portas) if (p.status === "cliente" && p.cliente_id === id) return { caixa: c, spl: s.id, porta: p.numero };
  return null;
}

/** Potência (dBm) que chega em cada fibra de entrada da caixa, pelo sinal */
export function entradasDaCaixa(chave: string, sinal: SinalRede): { cabo: string; fibra: number; pot?: number }[] {
  const out: { cabo: string; fibra: number; pot?: number }[] = [];
  for (const k of sinal.entradas) {
    if (!k.startsWith(`${chave}#`)) continue;
    const m = /^f:(.+)\|(\d+)\|(ant|seg)$/.exec(k.slice(chave.length + 1));
    if (m) out.push({ cabo: m[1], fibra: +m[2], pot: sinal.pontos.get(k)?.pot });
  }
  return out;
}

/** dBm na porta do splitter (já com o conector da porta) */
export function potenciaNaPorta(caixa: CaixaRede, spl: string, porta: number, sinal: SinalRede, perdaModelo: (id?: string) => number | undefined): number | undefined {
  if (!caixa.splitters?.length) return undefined;
  return potenciaPortasFinais(caixa.splitters, entradasDaCaixa(caixa.chave, sinal), perdaModelo).get(`${spl}|${porta}`);
}

export interface SinalCliente {
  onde: OndeCliente | null;
  /** dBm na porta da CTO/CDOI */
  porta?: number;
  /** dBm calculado na ONT (porta − drop − conector da ONT) */
  ont?: number;
  /** medida − calculada (dB), quando há medida */
  diferenca?: number;
  /** PON que acende o cliente */
  pon?: string;
}

export function sinalDoCliente(c: ClienteRede, caixas: CaixaRede[], sinal: SinalRede, perdaModelo: (id?: string) => number | undefined): SinalCliente {
  const onde = ondeEstaCliente(c.id, caixas);
  if (!onde) return { onde: null };
  const porta = potenciaNaPorta(onde.caixa, onde.spl, onde.porta, sinal, perdaModelo);
  const drop = ((c.drop_m ?? 0) / 1000) * CALCULO_PADRAO.atenuacao_db_km;
  const ont = porta !== undefined ? Math.round((porta - drop - CALCULO_PADRAO.conector_db) * 100) / 100 : undefined;
  const diferenca = ont !== undefined && c.pot_medida !== undefined ? Math.round((c.pot_medida - ont) * 10) / 10 : undefined;
  const pon = [...(sinal.caixas.get(onde.caixa.chave) ?? [])][0];
  return { onde, porta, ont, diferenca, pon };
}

/** O caminho (rota do sinal) que termina na caixa do cliente e passa pelo splitter dele */
export function caminhoDoCliente(onde: OndeCliente | null, sinal: SinalRede) {
  if (!onde) return null;
  const daCaixa = sinal.rotas.filter((r) => r.id.split(">")[1] === onde.caixa.chave);
  return daCaixa.find((r) => r.id.split(">").slice(2).includes(onde.spl)) ?? daCaixa[0] ?? null;
}

export type FaixaOnt = "boa" | "limite" | "ruim" | "forte" | "sem";

/** Faixa da potência na ONT (GPON): boa até −25, limite até −27, abaixo disso ruim; acima de −8 é forte demais */
export function faixaOnt(v?: number): FaixaOnt {
  if (v === undefined) return "sem";
  if (v > -8) return "forte";
  if (v >= -25) return "boa";
  if (v >= -27) return "limite";
  return "ruim";
}

export const COR_FAIXA: Record<FaixaOnt, string> = { boa: "#16a34a", limite: "#d97706", ruim: "#dc2626", forte: "#7c3aed", sem: "#94a3b8" };
export const TEXTO_FAIXA: Record<FaixaOnt, string> = { boa: "boa", limite: "no limite", ruim: "ruim", forte: "forte demais", sem: "sem sinal" };
