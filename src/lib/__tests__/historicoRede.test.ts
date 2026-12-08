import { describe, expect, it } from "vitest";
import { comMudancas, diferencas, retratoCabo, retratoCaixa, type RegistroHistorico } from "../historicoRede";

describe("historicoRede", () => {
  it("retrato da caixa conta o que tem dentro e some com o que é zero", () => {
    const r = retratoCaixa({
      nome: "CTO 1", tipo: "cto", lat: -28.1, lon: -49.2, portas: [],
      splitters: [{ id: "s1", relacao: "1:8", entrada: { fibra: { cabo: "A", fibra: 1 } }, portas: [{ numero: 1, status: "ramal", saida: { cabo: "B", fibra: 1 } }] }],
      emendas: [{ de: { cabo: "A", fibra: 2 }, para: { cabo: "B", fibra: 2 } }],
    });
    expect(r).toMatchObject({ nome: "CTO 1", tipo: "cto", splitters: "1:8", "splitters com entrada": 1, fusões: 1, "pernas com ramal": 1 });
    expect(r).not.toHaveProperty("cordões PON");
  });

  it("retrato do cabo", () => {
    expect(retratoCabo({ nome: "12 FO", capacidade: 12, caminho: ["a", "b"], trechos: [{ pontos: [{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }], metros: 120 }], fibras: [] }))
      .toEqual({ nome: "12 FO", fibras: 12, "caixas no caminho": 2, "pontos do traçado": 2, "metros informados": 120 });
  });

  it("diferenças em frases curtas, tratando o que não tinha como zero", () => {
    expect(diferencas({ nome: "A", fusões: 3 }, { nome: "A", fusões: 5, splitters: "1:8" })).toEqual(["fusões: 3 → 5", "splitters: — → 1:8"]);
    expect(diferencas({ fusões: 2, lugar: "1, 1" }, { lugar: "2, 2" })).toEqual(["fusões: 2 → 0", "mudou de lugar no mapa"]);
    expect(diferencas({ fusões: 2 }, { fusões: 2 })).toEqual([]);
  });

  it("cada registro é comparado com o anterior do mesmo elemento", () => {
    const reg = (id: string, doc: string, quando: string, fus: number, acao: "gravou" | "apagou" = "gravou"): RegistroHistorico =>
      ({ id, doc, quando, quem: "Ana", alvo: "caixa", acao, retrato: { fusões: fus } });
    const l = comMudancas([reg("4", "X", "4", 9, "apagou"), reg("3", "X", "3", 5), reg("2", "Y", "2", 1), reg("1", "X", "1", 3)]);
    expect(l.map((x) => x.mudou)).toEqual([[], ["fusões: 3 → 5"], null, null]);
  });
});
