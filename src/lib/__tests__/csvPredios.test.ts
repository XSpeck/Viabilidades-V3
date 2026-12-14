import { describe, expect, it } from "vitest";
import { csvToPredios, parseCSV, prediosParaCSV } from "../csvPredios";
import type { PredioAtendido } from "@/types";

const p = (x: Partial<PredioAtendido>): PredioAtendido => ({
  id: "1", condominio: "A", tecnologia: "UTP", localizacao: "", estruturado_por: "Fulano", viabilizacao_id: "manual", ...x,
});

describe("CSV dos prédios atendidos", () => {
  it("o que exporta volta igual na importação", () => {
    const csv = prediosParaCSV([
      p({ condominio: 'Ed. "Sol"; Bloco 2', localizacao: "-28.677,-49.369", observacao: "linha 1\nlinha 2", giga: true }),
      p({ condominio: "Aurora", tecnologia: "FTTA" }),
    ]);
    const volta = csvToPredios(parseCSV(csv), "eu");
    expect(volta.map((x) => x.condominio)).toEqual(["Aurora", 'Ed. "Sol"; Bloco 2']);
    expect(volta[1]).toMatchObject({ tecnologia: "UTP", giga: true, localizacao: "-28.677,-49.369", observacao: "linha 1\nlinha 2" });
    expect(volta[0].giga).toBe(true);
  });
  it("sem data nem observação não quebra", () => {
    expect(prediosParaCSV([p({})]).split("\r\n")[1]).toBe('"";"A";"UTP";"Não";"";"";"Fulano"');
  });
  it("continua lendo o CSV antigo, com vírgula", () => {
    expect(csvToPredios(parseCSV('data,cond,tec,giga,loc,obs\n1,Sol,UTP,sim,"-28,1",x;y'), "eu")[0])
      .toMatchObject({ condominio: "Sol", giga: true, localizacao: "-28,1", observacao: "x;y" });
  });
});
