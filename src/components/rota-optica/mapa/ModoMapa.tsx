"use client";

import { Activity, Eye, Pencil } from "lucide-react";

export type ModoDoMapa = "ver" | "editar" | "analise";
const MODOS = [
  ["ver", "Ver", Eye, "Nada se arrasta nem se grava sem querer", "bg-slate-800"],
  ["editar", "Editar", Pencil, "Desenhar, mover e mudar a rede", "bg-amber-500"],
  ["analise", "Análise", Activity, "PON, potência, ocupação e alertas da rede", "bg-indigo-600"],
] as const;

/** Ver | Editar | Análise: o mesmo seletor nos dois mapas da aba Mapa da rede */
export default function ModoMapa({ atual, onMudar }: { atual: ModoDoMapa; onMudar: (m: ModoDoMapa) => void }) {
  return (
    <div className="flex items-center rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-slate-200" role="radiogroup" aria-label="Modo do mapa">
      {MODOS.map(([k, rotulo, Icone, dica, cor]) => (
        <button key={k} type="button" role="radio" aria-checked={atual === k} title={dica} onClick={() => onMudar(k)}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-all ${atual === k ? `${cor} text-white` : "text-slate-600 hover:bg-slate-100"}`}>
          <Icone className="h-3.5 w-3.5" /> {rotulo}
        </button>
      ))}
    </div>
  );
}
