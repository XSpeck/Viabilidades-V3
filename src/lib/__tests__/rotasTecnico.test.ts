import { describe, expect, it } from "vitest";
import { fibrasMarcadas, mapaDaRota, recorteDaRede, ordemPelosCabos } from "../rotasTecnico";
import type { CaboRede } from "../cabosRede";
import type { CaixaRede } from "../caixasRede";

const cx = (n: string, lat?: number): CaixaRede => ({ id: `PT:${n}`, chave: `PT:${n}`, nome: `Caixa ${n}`, tipo: "ceo", portas: [], lat, lon: lat });
const cb = (n: string, caminho: string[]): CaboRede => ({
  id: n, chave: n, nome: `Cabo [${n}]`, fibras: [], caminho: caminho.map((k) => `PT:${k}`),
  trechos: caminho.slice(1).map(() => ({ pontos: [{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }] })),
});

describe("rotasTecnico", () => {
  const caixas = [cx("1", 1), cx("2", 2), cx("3"), cx("4", 4)];
  const cabos = [cb("CB-000001", ["1", "2"]), cb("CB-000002", ["2", "3", "4"]), cb("CB-000003", ["4", "9"])];

  it("o recorte leva as caixas escolhidas e todo cabo que toca nelas", () => {
    const r = recorteDaRede(["PT:1", "PT:2"], caixas, cabos);
    expect(r.caixas.map((c) => c.chave)).toEqual(["PT:1", "PT:2"]);
    expect(r.cabos.map((c) => c.chave)).toEqual(["CB-000001", "CB-000002"]);
  });

  it("no mapa, caixa sem lugar fica de fora e o trecho que sai da rota vem marcado", () => {
    const m = mapaDaRota(recorteDaRede(["PT:1", "PT:2", "PT:3"], caixas, cabos));
    expect(m.pontos.map((p) => p.chave)).toEqual(["PT:1", "PT:2"]);
    // 1-2 e 2-3 são entre caixas da rota; 3-4 sai dela
    expect(m.linhas.map((l) => l.entre)).toEqual([true, true, false]);
  });

  it("trecho inteiro fora da rota não entra no mapa", () => {
    const m = mapaDaRota(recorteDaRede(["PT:2"], caixas, cabos));
    // cabo 2: trecho 2-3 toca a rota (entra, tracejado); trecho 3-4 não toca
    expect(m.linhas.length).toBe(2);
    expect(m.linhas.every((l) => !l.entre)).toBe(true);
  });
});

describe("mapaDaRota: cabo reto", () => {
  it("cabo sem curva no meio vira linha de uma caixa à outra", () => {
    const reto: CaboRede = { id: "r", chave: "r", nome: "Reto", fibras: [], caminho: ["PT:1", "PT:2"], trechos: [{ pontos: [] }] };
    const m = mapaDaRota({ caixas: [cx("1", 1), cx("2", 2)], cabos: [reto] });
    expect(m.linhas).toMatchObject([{ nome: "Reto", entre: true, pontos: [{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }] }]);
  });
});

describe("ordemPelosCabos", () => {
  const cx = (...ks: string[]) => ks.map((chave) => ({ chave }));
  it("põe as caixas na ordem do cabo, não na ordem da lista", () => {
    expect(ordemPelosCabos(cx("CEO", "CTO", "HUB"), [{ caminho: ["CEO", "HUB", "CTO"] }])).toEqual(["CEO", "HUB", "CTO"]);
  });
  it("ignora caixas de fora da rota e mantém as soltas no fim", () => {
    expect(ordemPelosCabos(cx("B", "SOLTA", "A"), [{ caminho: ["X", "A", "Y", "B"] }])).toEqual(["A", "B", "SOLTA"]);
  });
  it("segue derivações e não trava em laço", () => {
    expect(ordemPelosCabos(cx("C", "B", "A"), [{ caminho: ["A", "B"] }, { caminho: ["B", "C"] }])).toEqual(["A", "B", "C"]);
    expect(ordemPelosCabos(cx("A", "B"), [{ caminho: ["A", "B"] }, { caminho: ["B", "A"] }]).sort()).toEqual(["A", "B"]);
  });
});

describe("recorteDaRede: caixa vizinha", () => {
  it("guarda o lugar da caixa de fora onde o cabo chega, e o trecho vai até ela", () => {
    const cx2 = (n: string, lat: number): CaixaRede => ({ id: n, chave: `PT:${n}`, nome: `Caixa ${n}`, portas: [], lat, lon: 0 });
    const cabo: CaboRede = { id: "c", chave: "c", nome: "12 FO · 1 → 3 [CB-000001]", capacidade: 12, fibras: [], caminho: ["PT:1", "PT:2", "PT:3"], trechos: [{ pontos: [] }, { pontos: [] }] };
    const r = recorteDaRede(["PT:2"], [cx2("1", 1), cx2("2", 2), cx2("3", 3)], [cabo]);
    expect(r.vizinhas.map((v) => v.chave).sort()).toEqual(["PT:1", "PT:3"]);
    const m = mapaDaRota(r);
    expect(m.linhas.map((l) => l.pontos.length)).toEqual([2, 2]);
    expect(m.linhas[0].capacidade).toBe(12);
  });
});

describe("portas das fibras na rota", () => {
  // OLT 0/1/3 → cordão → CEO → CTO; a rota leva só a CEO e a CTO
  const C1 = "12 FO [CB-000001]", C2 = "12 FO [CB-000002]";
  const el = (k: string, extra: object) => ({ id: k, chave: `PT:${k}`, nome: k, portas: [], ...extra }) as CaixaRede;
  const cabo = (chave: string, nome: string, a: string, b: string): CaboRede => ({ id: chave, chave, nome, capacidade: 12, fibras: [], caminho: [`PT:${a}`, `PT:${b}`], trechos: [{ pontos: [] }] });
  const caixas = [
    el("OLT", { tipo: "olt", cordoes: [{ porta: "0/1/3", para: { cabo: C1, fibra: 2 } }] }),
    el("CEO", { tipo: "ceo", emendas: [{ de: { cabo: C1, fibra: 2 }, para: { cabo: C2, fibra: 5 } }] }),
    el("CTO", { tipo: "cto" }),
  ];
  const cabos = [cabo("CB-000001", C1, "OLT", "CEO"), cabo("CB-000002", C2, "CEO", "CTO")];

  it("leva a porta da OLT de cada fibra das caixas da rota, mesmo sem a OLT no recorte", () => {
    const r = recorteDaRede(["PT:CEO", "PT:CTO"], caixas, cabos);
    expect(r.portas).toHaveLength(1);
    expect(r.portas[0].rotulo).toContain("PON 0/1/3");
    expect([...r.portas[0].pontos].sort()).toEqual(["PT:CEO#f:CB-000001|2|ant", "PT:CEO#f:CB-000002|5|seg", "PT:CTO#f:CB-000002|5|ant"]);
  });

  it("não leva as fibras de caixas fora da rota", () => {
    expect(recorteDaRede(["PT:CTO"], caixas, cabos).portas.flatMap((p) => p.pontos)).toEqual(["PT:CTO#f:CB-000002|5|ant"]);
  });
});

describe("fibrasMarcadas", () => {
  it("lista só o que tem observação, defeito ou reserva, na ordem da fibra", () => {
    expect(fibrasMarcadas([{ nome: "A", fibras: [
      { numero: 7, status: "livre", descricao: " emenda refeita " }, { numero: 2, status: "rompida" }, { numero: 3, status: "livre" }, { numero: 4, status: "livre", descricao: "  " },
    ] }])).toEqual([{ cabo: "A", fibra: 2, status: "rompida" }, { cabo: "A", fibra: 7, status: "livre", obs: "emenda refeita" }]);
  });
});
