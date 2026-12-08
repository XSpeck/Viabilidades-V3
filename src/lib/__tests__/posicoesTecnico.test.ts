import { describe, expect, it } from "vitest";
import { deveGravar, haQuanto, posicoesNoMapa, type PosicaoTecnico } from "../posicoesTecnico";

const MIN = 60_000;
const aqui = { lat: -28.68, lon: -49.37 };
const perto = { lat: -28.6801, lon: -49.37 }; // ~11 m
const longe = { lat: -28.681, lon: -49.37 }; // ~111 m

describe("posicoesTecnico", () => {
  it("grava a primeira e depois só se passou o tempo e andou", () => {
    expect(deveGravar(null, aqui, 0)).toBe(true);
    expect(deveGravar({ ...aqui, em: 0 }, longe, 1 * MIN)).toBe(false);
    expect(deveGravar({ ...aqui, em: 0 }, perto, 5 * MIN)).toBe(false);
    expect(deveGravar({ ...aqui, em: 0 }, longe, 2 * MIN)).toBe(true);
  });

  it("parado, renova de 15 em 15 minutos", () => {
    expect(deveGravar({ ...aqui, em: 0 }, aqui, 14 * MIN)).toBe(false);
    expect(deveGravar({ ...aqui, em: 0 }, aqui, 15 * MIN)).toBe(true);
  });

  it("mostra há quanto tempo foi", () => {
    const t = Date.parse("2026-12-08T12:00:00Z");
    expect(haQuanto("2026-12-08T12:00:00Z", t + 20_000)).toBe("agora");
    expect(haQuanto("2026-12-08T12:00:00Z", t + 7 * MIN)).toBe("há 7 min");
    expect(haQuanto("2026-12-08T12:00:00Z", t + 130 * MIN)).toBe("há 2 h");
  });

  it("no mapa: recente até 30 min, apagada depois, some após 12 h", () => {
    const t = Date.parse("2026-12-08T12:00:00Z");
    const p = (uid: string, min: number): PosicaoTecnico => ({ uid, nome: uid, ...aqui, quando: new Date(t - min * MIN).toISOString() });
    const r = posicoesNoMapa([p("a", 5), p("b", 90), p("c", 13 * 60)], t);
    expect(r.map((x) => [x.uid, x.recente])).toEqual([["a", true], ["b", false]]);
  });
});
