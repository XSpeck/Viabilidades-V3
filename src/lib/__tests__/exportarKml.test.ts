import { describe, expect, it } from "vitest";
import type { CaboRede } from "../cabosRede";
import type { CaixaRede } from "../caixasRede";
import { calcularSinal } from "../sinalRede";
import { gerarKmlRede, nomeArquivoKml, xml } from "../exportarKml";

// OLT ─cordão─ DIO ═CB2═ HUB ═CB3═ CTO A (passa) ═ CTO B ; e uma CTO solta sem sinal
const el = (cod: string, nome: string, tipo: CaixaRede["tipo"], lat: number, extra: Partial<CaixaRede> = {}): CaixaRede =>
  ({ id: cod, chave: `PT:${cod}`, codigo: cod, nome, tipo, lat, lon: -49, portas: [], ...extra });
const CORD = "Cordão [CB-000001]", CB2 = "12 FO DIO → HUB [CB-000002]", CB3 = "12 FO HUB → CTO B [CB-000003]";

function rede() {
  const caixas: CaixaRede[] = [
    el("1", "OLT", "olt", -28.0, { cordoes: [{ porta: "0/1/1", para: { cabo: CORD, fibra: 1 } }] }),
    el("2", "DIO", "dio", -28.0, { adaptadores: [{ n: 1, de: { cabo: CORD, fibra: 1 }, para: { cabo: CB2, fibra: 1 } }] }),
    el("3", "HUB <Centro> & Cia", "hub", -28.01, { splitters: [{ id: "s1", relacao: "1:8", entrada: { fibra: { cabo: CB2, fibra: 1 } }, portas: [{ numero: 1, status: "ramal", saida: { cabo: CB3, fibra: 3 } }] }] }),
    el("4", "CTO A", "cto", -28.02),
    el("5", "CTO B", "cto", -28.03, { splitters: [{ id: "s1", relacao: "1:8", entrada: { fibra: { cabo: CB3, fibra: 3 } }, portas: [] }] }),
    el("6", "CTO solta", "cto", -28.05),
  ];
  const cabo = (cod: string, nome: string, caminho: string[], cap: number): CaboRede => ({
    id: cod, chave: cod, nome, capacidade: cap, fibras: [], caminho: caminho.map((c) => `PT:${c}`),
    trechos: caminho.slice(1).map(() => ({ pontos: [{ lat: -28.015, lon: -49.001 }], metros: 100 })),
  });
  const cabos = [cabo("CB-000001", CORD, ["1", "2"], 1), cabo("CB-000002", CB2, ["2", "3"], 12), cabo("CB-000003", CB3, ["3", "4", "5"], 12)];
  return { caixas, cabos, sinal: calcularSinal(caixas, cabos) };
}

describe("exportar KML", () => {
  it("pastas por tipo, cabos como linhas e o cordão da estação de fora", () => {
    const k = gerarKmlRede(rede());
    expect(k).toContain("<name>Estações (OLT e DIO) (2)</name>");
    expect(k).toContain("<name>CTO (3)</name>");
    expect(k).toContain("<name>Cabos (2)</name>");
    expect(k).not.toContain("Cordão");
    // o CB3 passa pela CTO A: a linha tem o ponto dela no meio
    const linha = k.split("<Placemark>").find((p) => p.includes("HUB → CTO B"))!;
    expect(linha).toContain("-49.000000,-28.020000,0");
    expect(linha).toContain("200 m");
  });

  it("escapa os caracteres do XML", () => {
    const k = gerarKmlRede(rede());
    expect(k).toContain("HUB &lt;Centro&gt; &amp; Cia");
    expect(xml(`a"b'`)).toBe("a&quot;b&apos;");
  });

  it("só a PON: tira o que ela não acende", () => {
    const r = rede();
    const pon = [...r.sinal.caixas.get("PT:5")!][0];
    const k = gerarKmlRede({ ...r, pon });
    expect(k).toContain("CTO B");
    expect(k).not.toContain("CTO solta");
    expect(nomeArquivoKml(pon, new Date("2026-12-01T12:00:00Z"))).toBe("fibrahub-PON-0-1-1-2026-12-01.kml");
    expect(nomeArquivoKml(undefined, new Date("2026-12-01T12:00:00Z"))).toBe("fibrahub-rede-2026-12-01.kml");
  });
});
