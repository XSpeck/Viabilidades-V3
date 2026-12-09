"use client";

import { useState } from "react";
import { COR_NIVEL, COR_OCUPACAO, ROTULO_NIVEL, ROTULO_OCUPACAO, type FaixaOcupacao, type NivelPotencia } from "@/lib/analiseRede";

export type TemaMapa = "tipo" | "pon" | "potencia" | "ocupacao";
export const TEMAS: { k: TemaMapa; rotulo: string }[] = [
  { k: "tipo", rotulo: "Tipo de caixa" },
  { k: "pon", rotulo: "Porta PON" },
  { k: "potencia", rotulo: "Potência" },
  { k: "ocupacao", rotulo: "Ocupação" },
];

const Item = ({ cor, texto, linha, tracejado }: { cor: string; texto: string; linha?: boolean; tracejado?: boolean }) => (
  <li className="flex items-center gap-1.5">
    {linha ? (
      <svg width="20" height="8" aria-hidden><line x1="1" y1="4" x2="19" y2="4" stroke={cor} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={tracejado ? "4 3" : undefined} /></svg>
    ) : (
      <span className="inline-block h-3 w-3 rounded-full border-[3px] bg-white" style={{ borderColor: cor }} />
    )}
    <span>{texto}</span>
  </li>
);

/** Legenda do tema escolhido (canto do mapa) */
type PonLegenda = { chave: string; rotulo: string; cor: string };

/** Porta PON: poucas, lista simples; muitas, grade compacta por OLT com rolagem. Tocar numa PON mostra só ela */
function LegendaPons({ pons, ponSel, onPon }: { pons: PonLegenda[]; ponSel?: string; onPon?: (chave: string) => void }) {
  const porta = (p: PonLegenda) => p.rotulo.replace(/^.*· /, "").replace(/^PON\s*/i, "");
  const sel = ponSel ? pons.find((p) => p.chave === ponSel) : undefined;
  if (sel) return (
    <>
      <Item cor={sel.cor} texto={sel.rotulo} />
      {onPon && <li><button type="button" onClick={() => onPon("")} className="font-semibold text-indigo-700 hover:underline">× ver todas as {pons.length} PONs</button></li>}
    </>
  );
  if (pons.length <= 8) return (
    <>
      {pons.map((p) => (
        <li key={p.chave}>
          <button type="button" onClick={() => onPon?.(p.chave)} className="flex items-center gap-1.5 hover:underline" title="Mostrar só esta PON">
            <span className="inline-block h-3 w-3 rounded-full border-[3px] bg-white" style={{ borderColor: p.cor }} />{p.rotulo.replace(/^.*· /, "")}
          </button>
        </li>
      ))}
    </>
  );
  const olts = [...new Set(pons.map((p) => p.rotulo.split(" · ")[0]))];
  return (
    <li>
      <p className="text-slate-500">{pons.length} PONs · toque numa para ver só ela</p>
      <div className="mt-0.5 max-h-36 space-y-1 overflow-y-auto overscroll-contain pr-1">
        {olts.map((o) => {
          const daOlt = pons.filter((p) => p.rotulo.split(" · ")[0] === o).sort((a, b) => porta(a).localeCompare(porta(b), "pt-BR", { numeric: true }));
          return (
            <div key={o}>
              {olts.length > 1 && <p className="text-[9.5px] font-bold text-slate-500">{o}</p>}
              <div className="grid grid-cols-3 gap-x-1.5 gap-y-0.5">
                {daOlt.map((p) => (
                  <button key={p.chave} type="button" onClick={() => onPon?.(p.chave)} title={`Mostrar só a ${p.rotulo}`}
                    className="flex items-center gap-1 rounded px-0.5 text-left tabular-nums hover:bg-slate-100">
                    <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border-[2.5px] bg-white" style={{ borderColor: p.cor }} />{porta(p)}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </li>
  );
}

export default function LegendaMapa({ tema, pons, alertas, ponSel, onPon }: { tema: TemaMapa; pons: PonLegenda[]; alertas: boolean; ponSel?: string; onPon?: (chave: string) => void }) {
  // no celular começa recolhida (a rede costuma ficar embaixo dela); o mapa só roda no navegador (sem SSR)
  const [aberta, setAberta] = useState(() => typeof window === "undefined" || window.innerWidth >= 640);
  const titulo = TEMAS.find((t) => t.k === tema)?.rotulo;
  if (!aberta) return (
    <button type="button" onClick={() => setAberta(true)} title="Mostrar a legenda"
      className="pointer-events-auto rounded-full border border-slate-200 bg-white/95 px-2.5 py-1 text-[10.5px] font-semibold text-slate-700 shadow-lg backdrop-blur hover:bg-white">
      ▸ Legenda · {titulo}
    </button>
  );
  return (
    <div className="pointer-events-auto max-w-[220px] rounded-xl border border-slate-200 bg-white/95 px-2.5 py-2 text-[10.5px] text-slate-700 shadow-lg backdrop-blur">
      <div className="mb-1 flex items-center gap-2">
        <p className="min-w-0 flex-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">{titulo}</p>
        <button type="button" onClick={() => setAberta(false)} title="Recolher a legenda" className="-mr-1 rounded px-1 text-[11px] font-bold leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700">−</button>
      </div>
      <ul className="space-y-0.5">
        {tema === "tipo" && (
          <>
            <li className="text-slate-500">Ícone pelo tipo de caixa</li>
            <Item cor="#2563eb" texto="cabo" linha />
            <Item cor="#94a3b8" texto="cordão (OLT → DIO)" linha />
          </>
        )}
        {tema === "pon" && (
          <>
            <LegendaPons pons={pons} ponSel={ponSel} onPon={onPon} />
            {!ponSel && <Item cor="#64748b" texto="caixa de várias PONs" />}
            {!ponSel && <Item cor="#64748b" texto="cabo de várias PONs" linha tracejado />}
          </>
        )}
        {tema === "potencia" && (
          <>
            {(["otima", "boa", "limite", "abaixo", "sem"] as NivelPotencia[]).map((n) => <Item key={n} cor={COR_NIVEL[n]} texto={ROTULO_NIVEL[n]} />)}
            <li className="text-slate-500">pior ponta das CTOs e CDOIs</li>
          </>
        )}
        {tema === "ocupacao" && (
          <>
            {(["baixa", "media", "alta", "cheia", "sem"] as FaixaOcupacao[]).map((f) => <Item key={f} cor={COR_OCUPACAO[f]} texto={ROTULO_OCUPACAO[f]} />)}
            <li className="text-slate-500">caixas: portas · cabos: fibras (mais grosso = maior)</li>
          </>
        )}
      </ul>
      {alertas && (
        <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 border-t border-slate-100 pt-1 text-[10px]">
          <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full bg-red-600" /> crítico</span>
          <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full bg-orange-500" /> atenção</span>
          <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full bg-sky-600" /> cadastro</span>
        </div>
      )}
    </div>
  );
}
