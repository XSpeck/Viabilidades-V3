import { describe, expect, it } from "vitest";
import type { CaboRede } from "../cabosRede";
import type { CaixaRede } from "../caixasRede";
import { cabosPertoDaCaixa, cortarTrechoNaCaixa, nomeComTipo, tirarCaixaDoCabo, trocarTipoCaixa } from "../redeLivre";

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

describe("trocar o tipo da caixa", () => {
  it("troca o prefixo do nome só quando ele é o do tipo", () => {
    expect(nomeComTipo("CEO 3", "cto")).toBe("CTO 3");
    expect(nomeComTipo("CTO-12 Rua A", "hub")).toBe("HUB-12 Rua A");
    expect(nomeComTipo("ct 2", "ceo")).toBe("CEO 2");
    expect(nomeComTipo("HUB", "ceo")).toBe("CEO");
    expect(nomeComTipo("Esquina da padaria", "cto")).toBe("Esquina da padaria");
    expect(nomeComTipo("CTOX", "ceo")).toBe("CTOX");
  });

  it("CEO vira CTO sem perder código, lugar nem emendas", () => {
    const c: CaixaRede = { ...cx("A", 1, 2), tipo: "ceo", nome: "CEO 1", emendas: [{ de: { cabo: "CB-1", fibra: 1 }, para: { cabo: "CB-2", fibra: 1 } }] };
    const r = trocarTipoCaixa(c, "cto");
    expect(r.caixa).toMatchObject({ chave: "PT:A", codigo: "A", lat: 1, lon: 2, tipo: "cto", nome: "CTO 1", emendas: c.emendas });
    expect(r.perde).toEqual({ splitters: [], clientes: 0, ramais: 0, atendimento: 0 });
  });

  it("HUB vira CEO: os splitters saem e conta clientes e ramais", () => {
    const c: CaixaRede = {
      ...cx("B", 0, 0), tipo: "hub", nome: "HUB 2",
      splitters: [{ id: "s1", relacao: "1:8", entrada: { fibra: { cabo: "CB-1", fibra: 3 } }, portas: [
        { numero: 1, status: "ramal", saida: { cabo: "CB-2", fibra: 1 } }, { numero: 2, status: "cliente", cliente_id: "x" }, { numero: 3, status: "livre" },
      ] }],
    };
    const r = trocarTipoCaixa(c, "ceo");
    expect(r.caixa.splitters).toEqual([]);
    expect(r.caixa.nome).toBe("CEO 2");
    expect(r.perde).toEqual({ splitters: ["1:8"], clientes: 1, ramais: 1, atendimento: 0 });
  });

  it("HUB vira CTO e fica com os splitters", () => {
    const c: CaixaRede = { ...cx("C", 0, 0), tipo: "hub", splitters: [{ id: "s1", relacao: "1:8", entrada: {}, portas: [] }] };
    expect(trocarTipoCaixa(c, "cto").caixa.splitters).toHaveLength(1);
  });

  it("CT vira CEO: o atendimento direto sai", () => {
    const c: CaixaRede = { ...cx("D", 0, 0), tipo: "ct", nome: "CT 1", atendimento: [{ numero: 4, status: "cliente", cliente_id: "y" }] };
    const r = trocarTipoCaixa(c, "ceo");
    expect(r.caixa.atendimento).toEqual([]);
    expect(r.perde.atendimento).toBe(1);
  });
});

describe("passar o cabo por uma caixa que já existe", () => {
  const reto: CaboRede = { ...cabo, chave: "CB-000002", nome: "12 FO [CB-000002]", caminho: ["PT:A", "PT:C"], trechos: [{ pontos: [], metros: 222 }] };
  it("acha o cabo que passa perto e ignora o que já entra nela ou passa longe", () => {
    const perto = { ...cx("N", 0.0001, 0.0015), chave: "PT:N" } as CaixaRede & { lat: number; lon: number };
    const longe = { ...cx("L", 0.01, 0.0015), chave: "PT:L" } as CaixaRede & { lat: number; lon: number };
    const r = cabosPertoDaCaixa(perto, [reto, cabo], elDe);
    expect(r.map((x) => x.cabo.chave)).toEqual(["CB-000002", "CB-000001"]);
    expect(r[0].t).toBe(0);
    expect(r[0].metros).toBeLessThan(15);
    expect(cabosPertoDaCaixa({ ...elDe.get("PT:B")!, lat: 0, lon: 0.001 }, [cabo], elDe)).toEqual([]);
    expect(cabosPertoDaCaixa(longe, [reto], elDe)).toEqual([]);
  });
  it("o cabo entra e sai da caixa, sem mexer nela", () => {
    const n = { ...cx("N", 0.0001, 0.0015), chave: "PT:N" } as CaixaRede & { lat: number; lon: number };
    const m = new Map(elDe); m.set(n.chave, n);
    const r = cortarTrechoNaCaixa(reto, 0, n, m);
    expect(r.caminho).toEqual(["PT:A", "PT:N", "PT:C"]);
    expect(r.trechos).toHaveLength(2);
    expect(r.trechos![0].metros! + r.trechos![1].metros!).toBeGreaterThanOrEqual(222);
  });
});
