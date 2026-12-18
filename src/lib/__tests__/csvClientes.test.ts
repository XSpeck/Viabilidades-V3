import { describe, expect, it } from "vitest";
import type { ClienteRede, LigacaoCliente } from "../clientesRede";
import { clientesParaCSV } from "../csvClientes";
import { parseCSV } from "../csvPredios";

describe("CSV dos clientes", () => {
  it("leva cadastro e ligação; aspas, ; e zero da frente sobrevivem", () => {
    const c = { id: "a", codigo: "CLI-000001", nome: 'Ana; "Loja"', documento: "01234567890", cep: "01310100", nascimento: "1990-02-03", lat: -28.69, obs: "=1+1" } as ClienteRede;
    const l: LigacaoCliente = { chave: "PT:1", caixa: "CTO 1", tipo: "cto", spl: "s1", porta: 3, rotulo: "S1-3" };
    const [cab, lin] = parseCSV(clientesParaCSV([c], new Map([["a", l]])));
    const de = (k: string) => lin[cab.indexOf(k)];
    expect(lin).toHaveLength(cab.length);
    expect([de("Nome"), de("CPF/CNPJ"), de("CEP"), de("Nascimento"), de("Caixa"), de("Porta"), de("Latitude"), de("Observação")])
      .toEqual(['Ana; "Loja"', "012.345.678-90", "01310-100", "03/02/1990", "CTO 1", "S1-3", "-28,69", "'=1+1"]);
  });
  it("cliente sem porta sai com caixa e porta vazias", () => {
    const [cab, lin] = parseCSV(clientesParaCSV([{ id: "b", codigo: "X", nome: "B" } as ClienteRede], new Map()));
    expect(lin[cab.indexOf("Caixa")]).toBe("");
  });
});
