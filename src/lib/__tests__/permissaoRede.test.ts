import { describe, expect, it } from "vitest";
import { podeDesenhar, podeVerRede } from "../access";
import type { AppUser } from "../../types";

const u = (x: Partial<AppUser>) => ({ uid: "1", nome: "x", login: "x", nivel: 1, ...x }) as AppUser;

describe("permissão na Rota Óptica", () => {
  it("ADM sem nada marcado continua editando", () => {
    expect(podeDesenhar(u({ cargo: "adm" }))).toBe(true);
  });
  it("ADM marcado como Ver enxerga a rede e não edita", () => {
    const a = u({ cargo: "adm", papel_rede: "leitura" });
    expect(podeVerRede(a)).toBe(true);
    expect(podeDesenhar(a)).toBe(false);
  });
  it("outros cargos: só com a permissão", () => {
    expect(podeVerRede(u({ cargo: "auditor" }))).toBe(false);
    expect(podeDesenhar(u({ cargo: "auditor", papel_rede: "leitura" }))).toBe(false);
    expect(podeDesenhar(u({ cargo: "auditor", papel_rede: "desenho" }))).toBe(true);
    expect(podeDesenhar(null)).toBe(false);
  });
});
