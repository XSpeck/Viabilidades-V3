import { describe, expect, it } from "vitest";
import { aguardandoConferencia, motivoNaoPodeSinalizar } from "../demandaPronta";
import { diasAtraso, ordenarDemandas } from "../../components/analise-rede/constantes";

const d = { status: "agendada", tecnicos: ["Eduardo"] };
describe("pronto do técnico", () => {
  it("só quem está na demanda (ou o ADM) sinaliza", () => {
    expect(motivoNaoPodeSinalizar(d, { nome: "Eduardo", cargo: "tecnico" })).toBeNull();
    expect(motivoNaoPodeSinalizar(d, { nome: "Outro", cargo: "tecnico" })?.status).toBe(403);
    expect(motivoNaoPodeSinalizar(d, { nome: "Leo", cargo: "adm" })).toBeNull();
    expect(motivoNaoPodeSinalizar(d, { nome: "Eduardo", cargo: "tecnico", ativo: false })?.status).toBe(403);
    expect(motivoNaoPodeSinalizar({ status: "aberta", tecnico: "Eduardo" }, { nome: "Eduardo" })).toBeNull();
  });
  it("demanda já concluída não aceita", () => {
    expect(motivoNaoPodeSinalizar({ ...d, status: "concluida" }, { nome: "Eduardo" })?.status).toBe(409);
  });
  it("espera conferência até a central concluir", () => {
    expect(aguardandoConferencia({ ...d, pronto_em: "2026-12-18" })).toBe(true);
    expect(aguardandoConferencia({ ...d, status: "concluida", pronto_em: "2026-12-18" })).toBe(false);
    expect(aguardandoConferencia(d)).toBe(false);
  });
  it("pronta não conta atraso e vem primeiro na lista da central", () => {
    const base = { prioridade: "media", data_criacao: "2026-12-01", status: "agendada", data_agendamento: "2026-12-10" };
    const pronta = { ...base, pronto_em: "2026-12-12" };
    expect(diasAtraso(pronta, "2026-12-18")).toBe(0);
    expect(ordenarDemandas([base, pronta], "2026-12-18")[0]).toBe(pronta);
  });
});
