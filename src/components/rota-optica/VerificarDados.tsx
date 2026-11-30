"use client";

// =====================
// Verificar dados (só leitura): mostra o que ficou sem dono no banco da rede, por grupo.
// =====================
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Loader2, Network, RefreshCw } from "lucide-react";
import type { CaboRede } from "@/lib/cabosRede";
import type { CaixaRede } from "@/lib/caixasRede";
import type { ClienteRede } from "@/lib/clientesRede";
import { listarPredios, type PredioRede } from "@/lib/prediosRede";
import { TITULO_GRUPO, verificarDados, type GrupoAchado } from "@/lib/verificarDados";

interface Props {
  caixas: CaixaRede[];
  cabos: CaboRede[];
  clientes: ClienteRede[];
  onAbrirNoUnifilar?: (chave: string) => void;
}

export default function VerificarDados({ caixas, cabos, clientes, onAbrirNoUnifilar }: Props) {
  const [predios, setPredios] = useState<PredioRede[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [vez, setVez] = useState(0);

  useEffect(() => {
    let vivo = true;
    listarPredios(true)
      .then((p) => { if (vivo) { setPredios(p); setErro(null); } })
      .catch((e) => { if (vivo) setErro(e instanceof Error ? e.message : "Não foi possível ler os prédios."); });
    return () => { vivo = false; };
  }, [vez]);

  const achados = useMemo(() => (predios ? verificarDados({ caixas, cabos, clientes, predios }) : []), [caixas, cabos, clientes, predios]);
  const grupos = useMemo(() => {
    const m = new Map<GrupoAchado, typeof achados>();
    for (const a of achados) m.set(a.grupo, [...(m.get(a.grupo) ?? []), a]);
    return [...m.entries()];
  }, [achados]);

  return (
    <div className="space-y-3 p-3 text-xs text-slate-700">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-slate-500">
          Confere {caixas.length} caixa(s), {cabos.length} cabo(s), {clientes.length} cliente(s) e {predios?.length ?? "…"} prédio(s). Só lê: nada é apagado.
        </p>
        <button type="button" onClick={() => { setPredios(null); setVez((v) => v + 1); }} className="flex items-center gap-1 rounded-lg border px-2 py-1 font-semibold text-slate-600 hover:bg-slate-50">
          <RefreshCw className="h-3.5 w-3.5" /> Conferir de novo
        </button>
      </div>
      {erro && <p className="rounded-lg bg-red-50 px-2 py-1 text-red-700">{erro}</p>}
      {!predios && !erro ? (
        <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
      ) : !achados.length ? (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-800"><CheckCircle2 className="h-5 w-5" /> Tudo certo: nenhum resto sem dono no banco.</p>
      ) : (
        grupos.map(([g, l]) => (
          <div key={g} className="rounded-xl border border-amber-200 bg-amber-50/50 p-2">
            <p className="mb-1 font-bold text-amber-900">{TITULO_GRUPO[g]} · {l.length}</p>
            <ul className="space-y-0.5">
              {l.map((a, k) => (
                <li key={k} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate" title={a.texto}>{a.texto}</span>
                  {a.caixa && onAbrirNoUnifilar && (
                    <button type="button" onClick={() => onAbrirNoUnifilar(a.caixa!)} title="Abrir no Unifilar" className="shrink-0 rounded p-1 text-slate-600 hover:bg-white"><Network className="h-3.5 w-3.5" /></button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </div>
  );
}
