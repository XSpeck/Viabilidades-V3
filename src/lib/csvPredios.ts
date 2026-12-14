// CSV dos prédios atendidos: o arquivo exportado abre direto no Excel em português (separador ";")
// e volta pelo "Importar CSV" com as mesmas colunas.
import type { PredioAtendido } from "@/types";

export type PredioCSVItem = Omit<PredioAtendido, "id" | "data_estruturacao">;

/** Separador do arquivo: o que mais aparece na primeira linha, fora das aspas ("," ou ";") */
function separadorDe(text: string): "," | ";" {
  let inQ = false, v = 0, pv = 0;
  for (const c of text) {
    if (c === '"') inQ = !inQ;
    else if (!inQ) {
      if (c === "\n") break;
      if (c === ",") v++;
      else if (c === ";") pv++;
    }
  }
  return pv > v ? ";" : ",";
}

export function parseCSV(text: string): string[][] {
  const sep = separadorDe(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === sep) { row.push(field.trim()); field = ""; }
      else if (c === "\n" || (c === "\r" && text[i + 1] === "\n")) {
        if (c === "\r") i++;
        row.push(field.trim());
        if (row.some((v) => v)) rows.push(row);
        row = []; field = "";
      } else field += c;
    }
  }
  if (field || row.length) { row.push(field.trim()); if (row.some((v) => v)) rows.push(row); }
  return rows;
}

/** Colunas: (data), condomínio, tecnologia, giga, localização, observação. A 1ª e o que vier depois não são lidos. */
export function csvToPredios(rows: string[][], autor: string): PredioCSVItem[] {
  return rows.slice(1) // pula cabeçalho
    .filter((r) => r.length >= 2 && r[1])
    .map((r) => ({
      condominio:      r[1]?.trim() ?? "",
      tecnologia:      r[2]?.trim() ?? "",
      giga:            r[3]?.trim().toLowerCase() === "sim",
      localizacao:     r[4]?.trim() ?? "",
      observacao:      r[5]?.trim() ?? "",
      estruturado_por: autor,
      viabilizacao_id: "manual",
    }));
}

const COLUNAS = ["Data", "Condomínio", "Tecnologia", "Giga", "Localização", "Observação", "Registrado por"];

function dataBR(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR");
}

/** Lista em CSV, em ordem alfabética. Giga sai como na tela: FTTA sempre é giga. */
export function prediosParaCSV(lista: PredioAtendido[]): string {
  const campo = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const linhas = [...lista]
    .sort((a, b) => (a.condominio ?? "").localeCompare(b.condominio ?? "", "pt-BR", { numeric: true }))
    .map((p) => [
      dataBR(p.data_estruturacao), p.condominio ?? "", p.tecnologia ?? "", p.tecnologia === "FTTA" || p.giga ? "Sim" : "Não",
      p.localizacao ?? "", p.observacao ?? "", p.estruturado_por ?? "",
    ]);
  return [COLUNAS, ...linhas].map((l) => l.map(campo).join(";")).join("\r\n");
}
