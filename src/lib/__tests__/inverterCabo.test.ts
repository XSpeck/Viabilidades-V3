import { describe, expect, it } from "vitest";
import type { CaboRede } from "../cabosRede";
import type { CaixaRede } from "../caixasRede";
import { caboInvertido, caixaComCaboInvertido, nomeInvertido } from "../redeLivre";

describe("inverter cabo", () => {
  it("troca as pontas do nome e guarda o código", () => {
    expect(nomeInvertido("12 FO · Frente Villaterra → Frente Fiorelli [CB-000026]")).toBe("12 FO · Frente Fiorelli → Frente Villaterra [CB-000026]");
    expect(nomeInvertido("A → B")).toBe("B → A");
    expect(nomeInvertido("Cabo sem seta [CB-000001]")).toBe("Cabo sem seta [CB-000001]");
  });
  it("vira caminho, trechos e traçado", () => {
    const c: CaboRede = { id: "x", chave: "x", nome: "12 FO · A → C [CB-000001]", fibras: [], caminho: ["A", "B", "C"],
      trechos: [{ pontos: [{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }], metros: 10 }, { pontos: [], metros: 20 }] };
    const n = caboInvertido(c);
    expect(n.caminho).toEqual(["C", "B", "A"]);
    expect(n.trechos?.map((t) => t.metros)).toEqual([20, 10]);
    expect(n.trechos?.[1].pontos).toEqual([{ lat: 2, lon: 2 }, { lat: 1, lon: 1 }]);
    expect(caboInvertido(n)).toEqual(c);
  });
  it("troca o lado das fibras do cabo na caixa do meio e não mexe nas outras", () => {
    const cx: CaixaRede = { id: "b", chave: "B", nome: "B", portas: [],
      emendas: [{ de: { cabo: "12 FO · A → C [CB-000001]", fibra: 1 }, para: { cabo: "x [CB-000009]", fibra: 1 } }],
      splitters: [{ id: "s1", relacao: "1:8", entrada: { fibra: { cabo: "[CB-000001]", fibra: 2, lado_cabo: "seg" } }, portas: [] }] };
    const n = caixaComCaboInvertido(cx, "CB-000001")!;
    expect(n.emendas![0].de.lado_cabo).toBe("seg");
    expect(n.emendas![0].para.lado_cabo).toBeUndefined();
    expect(n.splitters![0].entrada.fibra!.lado_cabo).toBe("ant");
    expect(caixaComCaboInvertido(cx, "CB-000777")).toBeNull();
  });
});
