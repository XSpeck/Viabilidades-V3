import { describe, expect, it } from "vitest";
import type { CaboRede } from "../cabosRede";
import type { CaixaRede } from "../caixasRede";
import { aplicado, aplicarRascunho, casarCabos, codigoCaboRascunho, comCaboNovo, devolvido, ehCaboRascunho, paraRevisao, ehChaveRascunho, idDoRascunho, rascunhoDaCaixa, rascunhoEmBranco, redeDosRascunhos, semCabo } from "../rascunhosRede";
import { calcularSinal } from "../sinalRede";
import { cadastroDe, ligarRede, mapaDaCaixa, montarUnifilarRede } from "../unifilarRede";

/** sorteio fixo: 0,1 → 0,2 → … */
const sorte = () => { let n = 0; return () => (n = (n + 0.1) % 1); };

describe("rascunho em branco", () => {
  const r = rascunhoEmBranco({ nome: "HUB da esquina", tipo: "hub", cabos: [{ nome: "12 FO entrada", capacidade: 12, lado: "chega" }, { nome: "", capacidade: 6, lado: "sai" }] }, [], "Ana", "abc", sorte());

  it("cria a caixa e os cabos soltos com códigos de rascunho", () => {
    expect(r.caixa).toMatchObject({ chave: "RASC:abc", tipo: "hub", nome: "HUB da esquina" });
    expect(r.cabos.map((c) => c.nome)).toEqual(["12 FO entrada [CB-910000]", "Cabo 2 [CB-920000]"]);
    expect(r.cabos.every((c) => ehCaboRascunho(c.nome))).toBe(true);
    expect(ehCaboRascunho("12 FO [CB-000123]")).toBe(false);
    expect(ehChaveRascunho(r.caixa.chave)).toBe(true);
    expect(idDoRascunho(r.cabos[0].caminho![0])).toBe("abc");
  });

  it("o Unifilar desenha: um cabo chega, o outro sai, e dá para ligar o splitter", () => {
    const { caixas, cabos } = redeDosRascunhos([r]);
    const s = calcularSinal(caixas, cabos);
    const m = mapaDaCaixa("RASC:abc", cabos, s);
    const cad = { ...cadastroDe(caixas[0]), splitters: [{ id: "s1", relacao: "1:8", entrada: {}, portas: [] }] };
    const mod = montarUnifilarRede(m, cad, s, () => undefined);
    expect(mod.cabos.map((c) => `${c.lado}:${c.chave}`).sort()).toEqual(["chega:CB-910000", "sai:CB-920000"]);
    const a = ligarRede(cad, { k: "fibra", lado: "chega", cabo: cabos[0].nome, fibra: 3 }, { k: "entrada", spl: "s1" }, m);
    expect(a).toMatchObject({ splitters: [{ entrada: { fibra: { cabo: cabos[0].nome, fibra: 3 } } }] });
    const b = ligarRede(a as typeof cad, { k: "porta", spl: "s1", porta: 2 }, { k: "fibra", lado: "sai", cabo: cabos[1].nome, fibra: 1 }, m);
    expect(typeof b).toBe("object");
  });

  it("não se mistura com a rede: nenhuma luz chega nem sai do rascunho", () => {
    const olt: CaixaRede = { id: "1", chave: "PT:1", nome: "OLT", tipo: "olt", portas: [], cordoes: [{ porta: "0/1/1", para: { cabo: "CORD [CB-000001]", fibra: 1 } }] };
    const rede = redeDosRascunhos([r]);
    const s = calcularSinal([olt, ...rede.caixas], rede.cabos);
    expect(s.caixas.has("RASC:abc")).toBe(false);
    expect(s.conflitos).toEqual([]);
  });

  it("mais um cabo e tirar um cabo (desliga o que estava nele)", () => {
    const r2 = comCaboNovo(r, { nome: "Flat", capacidade: 1, lado: "sai" }, [r], sorte());
    expect(r2.cabos).toHaveLength(3);
    expect(new Set(r2.cabos.map((c) => c.chave)).size).toBe(3);
    const ligado = { ...r2, caixa: { ...r2.caixa, emendas: [{ de: { cabo: r2.cabos[0].nome, fibra: 1 }, para: { cabo: r2.cabos[1].nome, fibra: 1 } }] } };
    const r3 = semCabo(ligado, r2.cabos[1].chave);
    expect(r3.cabos).toHaveLength(2);
    expect(r3.caixa.emendas).toEqual([]);
  });

  it("código sorteado pula os que já existem", () => {
    const s = sorte();
    expect(codigoCaboRascunho(["CB-910000"], s)).toBe("CB-920000");
  });
});

describe("rascunho a partir de uma caixa da rede", () => {
  const A = "12 FO · DIO → CEO [CB-000001]", B = "12 FO · CEO → CTO [CB-000002]", P = "24 FO · tronco [CB-000003]";
  const ceo: CaixaRede = {
    id: "2", chave: "PT:2", nome: "CEO 7", tipo: "hub", portas: [],
    emendas: [{ de: { cabo: A, fibra: 2 }, para: { cabo: B, fibra: 2 }, slot: 1 }, { de: { cabo: P, fibra: 5, lado_cabo: "ant" }, para: { cabo: B, fibra: 9 } }],
    regras_emenda: [{ de: A, para: B }],
    splitters: [{ id: "s1", relacao: "1:8", entrada: { fibra: { cabo: A, fibra: 1 } }, portas: [
      { numero: 1, status: "ramal", saida: { cabo: B, fibra: 1 } }, { numero: 2, status: "cliente", cliente_id: "x", descricao: "João" },
    ] }],
    layout_unifilar: { box: { dx: 5, dy: 6 } },
  };
  const cabos: CaboRede[] = [
    { id: "a", chave: "CB-000001", nome: A, capacidade: 12, fibras: [], caminho: ["PT:1", "PT:2"] },
    { id: "b", chave: "CB-000002", nome: B, capacidade: 12, fibras: [{ numero: 9, status: "reservada" }], caminho: ["PT:2", "PT:3"] },
    { id: "p", chave: "CB-000003", nome: P, capacidade: 24, fibras: [], caminho: ["PT:0", "PT:2", "PT:9"] },
    { id: "z", chave: "CB-000004", nome: "fora [CB-000004]", capacidade: 12, fibras: [], caminho: ["PT:8", "PT:9"] },
  ];
  const r = rascunhoDaCaixa(ceo, cabos, [], "Ana", "xyz", sorte());

  it("copia os cabos que tocam a caixa com outro código e o mesmo nome", () => {
    expect(r.cabos.map((c) => c.nome)).toEqual(["12 FO · DIO → CEO [CB-910000]", "12 FO · CEO → CTO [CB-920000]", "24 FO · tronco [CB-930000]"]);
    expect(r.cabos.map((c) => c.caminho!.indexOf("RASC:xyz"))).toEqual([1, 0, 1]);
    expect(r.cabos[2].caminho).toHaveLength(3);
    expect(r.cabos[1].fibras).toEqual([{ numero: 9, status: "reservada" }]);
    expect(r.origem).toEqual({ chave: "PT:2", nome: "CEO 7" });
  });

  it("as ligações passam a apontar para os cabos do rascunho; cliente não vem", () => {
    const [a, b, p] = r.cabos.map((c) => c.nome);
    expect(r.caixa.emendas).toEqual([{ de: { cabo: a, fibra: 2 }, para: { cabo: b, fibra: 2 }, slot: 1 }, { de: { cabo: p, fibra: 5, lado_cabo: "ant" }, para: { cabo: b, fibra: 9 } }]);
    expect(r.caixa.regras_emenda).toEqual([{ de: a, para: b }]);
    expect(r.caixa.splitters![0].entrada).toEqual({ fibra: { cabo: a, fibra: 1 } });
    expect(r.caixa.splitters![0].portas).toEqual([{ numero: 1, status: "ramal", descricao: undefined, saida: { cabo: b, fibra: 1 } }]);
    expect(JSON.stringify(r)).not.toContain("CB-00000");
    expect(r.caixa.layout_unifilar).toEqual({ box: { dx: 5, dy: 6 } });
  });

  it("o desenho do rascunho mostra as mesmas ligações da caixa", () => {
    const rede = redeDosRascunhos([r]);
    const s = calcularSinal(rede.caixas, rede.cabos);
    const mod = montarUnifilarRede(mapaDaCaixa("RASC:xyz", rede.cabos, s), cadastroDe(rede.caixas[0]), s, () => undefined);
    expect(mod.ligacoes.filter((l) => l.tipo === "fusao").length).toBeGreaterThanOrEqual(2);
    expect(mod.ligacoes.some((l) => l.tipo === "entrada")).toBe(true);
    expect(mod.ligacoes.some((l) => l.tipo === "perna")).toBe(true);
  });
});

describe("revisão e aplicação do rascunho na rede", () => {
  const real: CaixaRede = {
    id: "PT_9", chave: "PT:9", nome: "CTO 9", tipo: "cto", portas: [],
    splitters: [{ id: "s1", relacao: "1:8", entrada: {}, portas: [{ numero: 2, status: "cliente", descricao: "João", cliente_id: "c1" }] }],
    cordoes: [],
  };
  const cabosRede: CaboRede[] = [
    { id: "CB-000001", chave: "CB-000001", nome: "12 FO entrada [CB-000001]", capacidade: 12, fibras: [], caminho: ["PT:1", "PT:9"] },
    { id: "CB-000002", chave: "CB-000002", nome: "Ramal rua B [CB-000002]", capacidade: 6, fibras: [], caminho: ["PT:9", "PT:10"] },
    { id: "CB-000003", chave: "CB-000003", nome: "Outro lugar [CB-000003]", capacidade: 6, fibras: [], caminho: ["PT:3", "PT:4"] },
  ];
  const base = rascunhoEmBranco({ nome: "CTO 9 nova", tipo: "cto", cabos: [{ nome: "12 FO entrada", capacidade: 12, lado: "chega" }, { nome: "sai pra rua", capacidade: 6, lado: "sai" }] }, [], "Ana", "abc", sorte());
  const [entra, sai] = base.cabos;
  const r = {
    ...base,
    caixa: {
      ...base.caixa,
      emendas: [{ de: { cabo: entra.nome, fibra: 5 }, para: { cabo: sai.nome, fibra: 1 } }],
      splitters: [{ id: "s1", relacao: "1:8", entrada: { fibra: { cabo: entra.nome, fibra: 1 } }, portas: [
        { numero: 1, status: "ramal" as const, saida: { cabo: sai.nome, fibra: 2 } },
        { numero: 2, status: "ramal" as const, saida: { cabo: sai.nome, fibra: 3 } },
      ] }],
    },
  };

  it("casa os cabos pelo nome e, se sobrar um só candidato, pelo número de fibras", () => {
    expect(casarCabos(r, "PT:9", cabosRede)).toEqual({ [entra.chave]: "CB-000001", [sai.chave]: "CB-000002" });
    // dois candidatos com as mesmas fibras: não chuta
    const dois = [...cabosRede, { ...cabosRede[1], id: "CB-000004", chave: "CB-000004", nome: "Ramal rua C [CB-000004]" }];
    expect(casarCabos(r, "PT:9", dois)[sai.chave]).toBe("");
  });

  it("aplica as ligações com os cabos de verdade e não tira o cliente da perna", () => {
    const { cadastro, fora } = aplicarRascunho(r, real, casarCabos(r, "PT:9", cabosRede), cabosRede);
    expect(cadastro.emendas).toEqual([{ de: { cabo: cabosRede[0].nome, fibra: 5 }, para: { cabo: cabosRede[1].nome, fibra: 1 } }]);
    expect(cadastro.splitters[0].entrada).toEqual({ fibra: { cabo: cabosRede[0].nome, fibra: 1 } });
    // perna 1 ganha o ramal; a 2 tinha cliente: continua dele, e o ramal do rascunho fica de fora
    expect(cadastro.splitters[0].portas).toEqual([
      { numero: 1, status: "ramal", saida: { cabo: cabosRede[1].nome, fibra: 2 } },
      { numero: 2, status: "cliente", descricao: "João", cliente_id: "c1" },
    ]);
    expect(fora).toBe(1);
  });

  it("cabo sem par: as ligações dele não vão", () => {
    const { cadastro, fora } = aplicarRascunho(r, real, { [entra.chave]: "CB-000001", [sai.chave]: "" }, cabosRede);
    expect(cadastro.emendas).toEqual([]);
    expect(cadastro.splitters[0].portas.map((p) => p.status)).toEqual(["cliente"]);
    expect(fora).toBe(3);
  });

  it("cabo de verdade que passa pela caixa: o lado vem de chega (antes) ou sai (depois)", () => {
    const passa = [{ ...cabosRede[0], caminho: ["PT:1", "PT:9", "PT:20"] }, cabosRede[1]];
    const { cadastro } = aplicarRascunho(r, real, casarCabos(r, "PT:9", passa), passa);
    expect(cadastro.emendas[0].de).toEqual({ cabo: cabosRede[0].nome, fibra: 5, lado_cabo: "ant" });
    expect(cadastro.emendas[0].para).toEqual({ cabo: cabosRede[1].nome, fibra: 1 });
  });

  it("a situação anda: revisão, devolvido com motivo, aplicado", () => {
    const a = paraRevisao(r, "Ana", "2026-12-08T10:00:00Z");
    expect(a.situacao).toBe("revisao");
    const b = devolvido(a, "Leo", " use 1:8 ", "2026-12-08T11:00:00Z");
    expect(b).toMatchObject({ situacao: "devolvido", revisao: { pedido_por: "Ana", devolvido_por: "Leo", motivo: "use 1:8" } });
    expect(aplicado(a, "Leo", { chave: "PT:9", nome: "CTO 9" }, "x").revisao?.aplicado_na?.nome).toBe("CTO 9");
  });
});
