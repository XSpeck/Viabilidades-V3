"use client";

import { useEffect, useRef, useState } from "react";
import { Boxes, ChevronDown, type LucideIcon } from "lucide-react";

interface Item { rotulo: string; Icone: LucideIcon; abrir: () => void }

/** Menu de cadastros e conferências da Rota Óptica. Fecha ao escolher, clicar fora ou com Esc. */
export default function MenuCadastros({ rotulo, grupos }: { rotulo: string; grupos: Item[][] }) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);

  return (
    <div ref={caixa} className="relative">
      <button type="button" onClick={() => setAberto(!aberto)} aria-expanded={aberto}
        className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
        <Boxes className="h-4 w-4" /> {rotulo} <ChevronDown className={`h-3.5 w-3.5 transition-transform ${aberto ? "rotate-180" : ""}`} />
      </button>
      {aberto && (
        <div className="absolute left-0 z-[60] mt-1 w-56 divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl sm:left-auto sm:right-0">
          {grupos.filter((g) => g.length).map((g) => (
            <div key={g[0].rotulo} className="py-1">
              {g.map(({ rotulo: r, Icone, abrir }) => (
                <button key={r} type="button" onClick={() => { setAberto(false); abrir(); }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-gray-50">
                  <Icone className="h-4 w-4 text-slate-500" /> {r}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
