import { describe, expect, it } from "vitest";
import { ehMaster, podeDesenhar, podeMexerNaConta, podeVerRede } from "../access";
import type { AppUser } from "../../types";

const u = (x: Partial<AppUser>) => ({ uid: "1", nome: "x", login: "x", nivel: 1, ...x }) as AppUser;
const master = u({ cargo: "adm", adm_master: true });
const gerente = u({ cargo: "adm", papel_rede: "leitura" });

describe("permissão na Rota Óptica", () => {
  it("ADM Master edita a rede; o ADM normal em Ver só enxerga", () => {
    expect(podeDesenhar(master)).toBe(true);
    expect(podeVerRede(gerente)).toBe(true);
    expect(podeDesenhar(gerente)).toBe(false);
    expect(podeDesenhar(u({ cargo: "adm", papel_rede: "desenho" }))).toBe(true);
  });
  it("outros cargos: só com a permissão", () => {
    expect(podeVerRede(u({ cargo: "auditor" }))).toBe(false);
    expect(podeDesenhar(u({ cargo: "auditor", papel_rede: "leitura" }))).toBe(false);
    expect(podeDesenhar(u({ cargo: "auditor", papel_rede: "desenho" }))).toBe(true);
    expect(podeDesenhar(null)).toBe(false);
  });
});

describe("ADM Master e contas de ADM", () => {
  it("o campo sozinho, sem o cargo ADM, não faz um Master", () => {
    expect(ehMaster(master)).toBe(true);
    expect(ehMaster(u({ cargo: "auditor", adm_master: true }))).toBe(false);
  });
  it("conta de ADM só o Master mexe; as outras, qualquer ADM", () => {
    expect(podeMexerNaConta(master, gerente)).toBe(true);
    expect(podeMexerNaConta(gerente, master)).toBe(false);
    expect(podeMexerNaConta(gerente, u({ cargo: "adm" }))).toBe(false);
    expect(podeMexerNaConta(gerente, u({ cargo: "tecnico" }))).toBe(true);
    expect(podeMexerNaConta(u({ cargo: "auditor" }), u({ cargo: "usuario" }))).toBe(false);
  });
});
