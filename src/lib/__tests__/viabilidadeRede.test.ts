import { describe, expect, it } from "vitest";
import type { CaboRede } from "../cabosRede";
import type { CaixaRede, PortaCaixa } from "../caixasRede";
import { haversineDistance } from "../ctos";
import { calcularSinal } from "../sinalRede";
import { avaliar, caixasPerto, CONFIG_PADRAO, ordenarAvaliadas, recortarNoRaio, type CaixaPerto } from "../viabilidadeRede";

const el = (codigo: string, nome: string, tipo: CaixaRede["tipo"], extra: Partial<CaixaRede> = {}): CaixaRede =>
  ({ id: codigo, chave: `PT:${codigo}`, codigo, nome, tipo, portas: [], ...extra });
const cabo = (cod: string, caminho: string[], capacidade = 12): CaboRede => ({
  id: cod, chave: cod, nome: `${capacidade} FO [${cod}]`, capacidade, fibras: [],
  caminho: caminho.map((c) => `PT:${c}`), trechos: caminho.slice(1).map(() => ({ pontos: [], metros: 100 })),
});
const CORD = "1 FO [CB-000001]", A = "12 FO [CB-000002]";
const ocupadas = (n: number): PortaCaixa[] => Array.from({ length: n }, (_, i) => ({ numero: i + 1, status: "cliente" as const }));
const P = { lat: -28.7, lon: -49.37 };

const caixas = [
  el("1", "OLT", "olt", { cordoes: [{ porta: "0/1/1", para: { cabo: CORD, fibra: 1 } }] }),
  el("2", "DIO", "dio", { adaptadores: [{ n: 1, de: { cabo: CORD, fibra: 1 }, para: { cabo: A, fibra: 1 } }] }),
  el("3", "CTO A", "cto", { lat: -28.701, lon: -49.37, splitters: [{ id: "s1", relacao: "1:8", entrada: { fibra: { cabo: A, fibra: 1 } }, portas: ocupadas(3) }] }),
  el("4", "CTO apagada", "cto", { lat: -28.7005, lon: -49.37, splitters: [{ id: "s1", relacao: "1:8", entrada: {}, portas: [] }] }),
  el("5", "Prédio", "predio", { lat: -28.7001, lon: -49.37 }),
  el("6", "CDOI 1", "cdoi", { predio_id: "PT:5", splitters: [] }),
  el("7", "CTO sem lugar", "cto"),
];
const sinal = calcularSinal(caixas, [cabo("CB-000001", ["1", "2"], 1), cabo("CB-000002", ["2", "3"])], { txDe: () => 0 });
const perto = caixasPerto(P, caixas, sinal, () => undefined);
const de = (n: string) => perto.find((c) => c.nome === n)!;

describe("caixas perto do ponto", () => {
  it("só CTO e CDOI com lugar, da mais perto para a mais longe; a CDOI usa o lugar do prédio", () => {
    expect(perto.map((c) => c.nome)).toEqual(["CDOI 1", "CTO apagada", "CTO A"]);
    expect(de("CDOI 1").predio).toBe("Prédio");
  });
  it("conta as portas livres e pega uma livre de verdade", () => {
    expect(de("CTO A")).toMatchObject({ total: 8, livres: 5 });
    expect(de("CTO A").porta!.numero).toBeGreaterThan(3);
    expect(de("CTO A").pon).toContain("0/1/1");
  });
});

describe("veredito", () => {
  const a = de("CTO A");
  it("atende, com a folga no drop e o sinal descontando drop e conector", () => {
    const r = avaliar(a, 150, CONFIG_PADRAO);
    expect(r).toMatchObject({ veredito: "atende", drop_m: 200, motivos: [] });
    expect(r.ont).toBeCloseTo(a.porta!.pot! - 0.07 - 0.5, 2);
  });
  it("não atende: sem porta, projeto, drop longo; sem desenho (splitter ou luz) é conferir", () => {
    expect(avaliar(de("CTO apagada"), 10, CONFIG_PADRAO)).toMatchObject({ veredito: "conferir", motivos: ["Porta livre sem sinal no Diagrama"] });
    expect(avaliar(de("CTO apagada"), 900, CONFIG_PADRAO).veredito).toBe("nao");
    expect(avaliar({ ...a, livres: 0, porta: undefined }, 10, CONFIG_PADRAO).motivos).toEqual(["Sem porta livre"]);
    expect(avaliar({ ...a, projeto: true }, 10, CONFIG_PADRAO).veredito).toBe("nao");
    expect(avaliar(a, 251, CONFIG_PADRAO).veredito).toBe("nao");
    expect(avaliar(a, 250, CONFIG_PADRAO).veredito).toBe("atende");
    expect(avaliar(de("CDOI 1"), 0, CONFIG_PADRAO)).toMatchObject({ veredito: "conferir", motivos: ["Falta o splitter no Diagrama", "Só para quem mora no prédio"] });
  });
  it("ressalva: última porta, sinal no limite, forte demais, linha reta", () => {
    const com = (pot: number): CaixaPerto => ({ ...a, porta: { spl: "s1", numero: 4, pot } });
    expect(avaliar({ ...a, livres: 1 }, 10, CONFIG_PADRAO)).toMatchObject({ veredito: "ressalva", motivos: ["Última porta livre"] });
    expect(avaliar(com(-25.5), 10, CONFIG_PADRAO).motivos).toEqual(["Sinal no limite"]);
    expect(avaliar(com(-5), 10, CONFIG_PADRAO).veredito).toBe("ressalva");
    expect(avaliar(com(-27), 10, CONFIG_PADRAO).veredito).toBe("nao");
    expect(avaliar(a, 10, CONFIG_PADRAO, true).veredito).toBe("ressalva");
  });
  it("as que atendem vêm antes, mesmo mais longe", () => {
    const l = [{ n: "x", av: avaliar({ ...a, livres: 0 }, 5, CONFIG_PADRAO) }, { n: "y", av: avaliar(a, 200, CONFIG_PADRAO) }, { n: "z", av: avaliar(a, 100, CONFIG_PADRAO) }];
    expect(ordenarAvaliadas(l).map((i) => i.n)).toEqual(["z", "y", "x"]);
  });
});

describe("cabos na região", () => {
  const leste = (m: number, norte = 0) => ({ lat: P.lat + norte / 111_320, lon: P.lon + m / (111_320 * Math.cos((P.lat * Math.PI) / 180)) });
  it("cabo comprido que só passa perto é cortado no limite, dos dois lados", () => {
    const r = recortarNoRaio([leste(-5000, 100), leste(5000, 100)], P, 300);
    expect(r).toHaveLength(1);
    for (const p of r[0]) expect(Math.abs(haversineDistance(P.lat, P.lon, p.lat, p.lon) - 300)).toBeLessThan(2);
  });
  it("de fora não aparece; todo dentro fica igual; sai e volta vira dois pedaços", () => {
    expect(recortarNoRaio([leste(-5000, 400), leste(5000, 400)], P, 300)).toEqual([]);
    expect(recortarNoRaio([leste(0), leste(50), leste(50, 80)], P, 300)[0]).toHaveLength(3);
    expect(recortarNoRaio([leste(0), leste(900), leste(900, 100), leste(0, 100)], P, 300)).toHaveLength(2);
  });
});
