import { describe, expect, it } from "vitest";
import { resumoPons } from "../textoCompleto";

describe("resumoPons", () => {
  it("junta as PONs de uma OLT em faixa", () => {
    const l = [0, 1, 2, 3, 10].map((n) => `OLT2_DC · PON 0/7/${n}`);
    expect(resumoPons(l)).toBe("OLT2_DC · 5 PONs (0/7/0 a 0/7/10)");
  });
  it("até 2 PONs ficam por extenso, e cada OLT separada", () => {
    expect(resumoPons(["OLT1 · PON 0/1/2", "OLT2 · PON 0/3/4", "OLT1 · PON 0/1/1"])).toBe("OLT1 · PON 0/1/1, 0/1/2 · OLT2 · PON 0/3/4");
  });
});
