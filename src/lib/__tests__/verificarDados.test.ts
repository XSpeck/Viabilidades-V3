import { describe, expect, it } from "vitest";
import type { CaboRede } from "../cabosRede";
import type { CaixaRede } from "../caixasRede";
import { verificarDados } from "../verificarDados";

const el = (cod: string, tipo: CaixaRede["tipo"], extra: Partial<CaixaRede> = {}): CaixaRede =>
  ({ id: cod, chave: `PT:${cod}`, codigo: cod, nome: `${tipo} ${cod}`, tipo, lat: -28, lon: -49, portas: [], ...extra });
const cabo = (cod: string, caminho: string[], cap = 12): CaboRede =>
  ({ id: cod, chave: cod, nome: `${cap} FO [${cod}]`, capacidade: cap, fibras: [], caminho: caminho.map((c) => `PT:${c}`), trechos: caminho.slice(1).map(() => ({ pontos: [] })) });

describe("verificar dados da rede", () => {
  it("rede certinha: nada a apontar", () => {
    const caixas = [el("1", "hub", { splitters: [{ id: "s1", relacao: "1:8", entrada: { fibra: { cabo: "[CB-000001]", fibra: 1 } }, portas: [] }] }), el("2", "cto")];
    expect(verificarDados({ caixas, cabos: [cabo("CB-000001", ["1", "2"])], clientes: [], predios: [] })).toEqual([]);
  });

  it("acha cabo para caixa apagada, ligação de cabo que não passa e cliente sumido", () => {
    const caixas = [
      el("1", "hub", { emendas: [{ de: { cabo: "[CB-000009]", fibra: 1 }, para: { cabo: "[CB-000001]", fibra: 2 } }] }),
      el("3", "cto", { splitters: [{ id: "s1", relacao: "1:8", entrada: { fibra: { cabo: "[CB-000001]", fibra: 1 } }, portas: [{ numero: 1, status: "cliente", cliente_id: "x" }] }] }),
      { id: "v", chave: "N:velho", nome: "Velho", portas: [] } as CaixaRede,
    ];
    const g = verificarDados({ caixas, cabos: [cabo("CB-000001", ["1", "2"])], clientes: [], predios: [] }).map((a) => a.grupo);
    expect(g).toContain("cabo_quebrado");
    expect(g).toContain("ligacao_orfa");
    expect(g).toContain("cliente_sumido");
    expect(g).toContain("caixa_solta");
  });

  it("prédio sem elemento no mapa e CDOI de prédio apagado", () => {
    const caixas = [el("5", "cdoi", { predio_id: "PT:99", lat: undefined, lon: undefined })];
    const g = verificarDados({ caixas, cabos: [], clientes: [], predios: [{ id: "PT_99", nome: "Ed. X", blocos: [], pontos: [], chaves: [] }] }).map((a) => a.grupo);
    expect(g).toEqual(expect.arrayContaining(["cdoi_sem_predio", "predio_orfao"]));
  });
});
