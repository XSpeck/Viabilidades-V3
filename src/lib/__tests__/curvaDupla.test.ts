import { describe, expect, it } from "vitest";
import { partirNoMeio } from "../curvaDupla";

describe("partirNoMeio", () => {
  it("fusão na bandeja: as metades se encontram no meio do slot", () => {
    expect(partirNoMeio("M0 0 C 20 0, 30 50, 50 50 L 90 50 C 110 50, 130 10, 150 10")).toEqual([
      "M0 0 C 20 0, 30 50, 50 50 L 70 50", "M70 50 L 90 50 C 110 50, 130 10, 150 10",
    ]);
  });
  it("fusão solta: as metades seguem a mesma curva e se encontram no meio dela", () => {
    expect(partirNoMeio("M0 0 C 40 0, 40 80, 80 80")).toEqual(["M0 0 C 20 0, 30 20, 40 40", "M40 40 C 50 60, 60 80, 80 80"]);
  });
  it("outro tipo de traço não se parte", () => {
    expect(partirNoMeio("M0 0 L 10 10")).toBeNull();
  });
});
