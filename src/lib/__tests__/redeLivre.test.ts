import { describe, expect, it } from "vitest";
import type { CaboRede } from "../cabosRede";
import type { CaixaRede } from "../caixasRede";
import { tirarCaixaDoCabo } from "../redeLivre";

const cx = (k: string, lat: number, lon: number): CaixaRede => ({ id: k, chave: `PT:${k}`, nome: k, tipo: "cto", codigo: k, lat, lon, portas: [] });
const elDe = new Map([cx("A", 0, 0), cx("B", 0, 0.001), cx("C", 0, 0.002)].map((c) => [c.chave, c]));
const cabo: CaboRede = {
  id: "CB-000001", chave: "CB-000001", nome: "12 FO [CB-000001]", capacidade: 12, fibras: [],
  caminho: ["PT:A", "PT:B", "PT:C"], trechos: [{ pontos: [{ lat: 0.0001, lon: 0.0005 }], metros: 111 }, { pontos: [], metros: 111 }],
};

describe("tirar a caixa do meio do cabo", () => {
  it("junta os trechos, a caixa vira curva e os metros se refazem", () => {
    const r = tirarCaixaDoCabo(cabo, "PT:B", elDe)!;
    expect(r.caminho).toEqual(["PT:A", "PT:C"]);
    expect(r.trechos).toHaveLength(1);
    expect(r.trechos![0].pontos).toEqual([{ lat: 0.0001, lon: 0.0005 }, { lat: 0, lon: 0.001 }]);
    expect(r.trechos![0].metros).toBeGreaterThan(220);
  });
  it("ponta do cabo não sai", () => {
    expect(tirarCaixaDoCabo(cabo, "PT:A", elDe)).toBeNull();
    expect(tirarCaixaDoCabo(cabo, "PT:C", elDe)).toBeNull();
  });
});
