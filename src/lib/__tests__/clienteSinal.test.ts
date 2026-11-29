import { describe, expect, it } from "vitest";
import type { CaboRede } from "../cabosRede";
import type { CaixaRede } from "../caixasRede";
import { caminhoDoCliente, faixaOnt, sinalDoCliente } from "../clienteSinal";
import type { ClienteRede } from "../clientesRede";
import { calcularSinal } from "../sinalRede";

const el = (codigo: string, nome: string, tipo: CaixaRede["tipo"], extra: Partial<CaixaRede> = {}): CaixaRede =>
  ({ id: codigo, chave: `PT:${codigo}`, codigo, nome, tipo, portas: [], ...extra });
const cabo = (cod: string, caminho: string[], capacidade = 12): CaboRede => ({
  id: cod, chave: cod, nome: `${capacidade} FO [${cod}]`, capacidade, fibras: [],
  caminho: caminho.map((c) => `PT:${c}`), trechos: caminho.slice(1).map(() => ({ pontos: [], metros: 100 })),
});
const CORD = "1 FO [CB-000001]", A = "12 FO [CB-000002]";

function rede() {
  const caixas = [
    el("1", "OLT", "olt", { cordoes: [{ porta: "0/1/1", para: { cabo: CORD, fibra: 1 } }] }),
    el("2", "DIO", "dio", { adaptadores: [{ n: 1, de: { cabo: CORD, fibra: 1 }, para: { cabo: A, fibra: 1 } }] }),
    el("3", "CTO", "cto", { splitters: [{ id: "s1", relacao: "1:8", entrada: { fibra: { cabo: A, fibra: 1 } }, portas: [{ numero: 3, status: "cliente", cliente_id: "c1" }] }] }),
  ];
  return { caixas, cabos: [cabo("CB-000001", ["1", "2"], 1), cabo("CB-000002", ["2", "3"])] };
}

describe("cliente na rede", () => {
  it("ONT = porta − drop − conector; a medida longe da conta dá diferença", () => {
    const { caixas, cabos } = rede();
    const s = calcularSinal(caixas, cabos);
    const c = { id: "c1", nome: "Ana", codigo: "CLI-000001", drop_m: 1000, pot_medida: -30 } as ClienteRede;
    const r = sinalDoCliente(c, caixas, s, () => undefined);
    expect(r.onde?.porta).toBe(3);
    expect(r.porta).toBeDefined();
    expect(r.ont).toBeCloseTo(r.porta! - 0.35 - 0.5, 2);
    expect(r.diferenca).toBeCloseTo(-30 - r.ont!, 1);
    expect(caminhoDoCliente(r.onde, s)?.elementos.at(-1)?.nome).toBe("CTO");
  });
  it("cliente sem porta não tem sinal", () => {
    const { caixas, cabos } = rede();
    const r = sinalDoCliente({ id: "x", nome: "B", codigo: "C" } as ClienteRede, caixas, calcularSinal(caixas, cabos), () => undefined);
    expect(r.onde).toBeNull();
    expect(faixaOnt(r.ont)).toBe("sem");
  });
});
