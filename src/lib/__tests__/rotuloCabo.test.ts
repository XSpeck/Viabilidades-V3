import { describe, expect, it } from "vitest";
import { rotuloCabo } from "../cabosRede";

describe("rotuloCabo", () => {
  it("põe o código na frente e corta o resto", () => {
    expect(rotuloCabo("72 FO ASO · DIO 05 → HUB Frente Fiorelli [CB-000123]", 14)).toBe("CB-000123 · 72 FO ASO · DI…");
  });
  it("sem código, só o nome", () => {
    expect(rotuloCabo("12 FO · A → B")).toBe("12 FO · A → B");
  });
});
