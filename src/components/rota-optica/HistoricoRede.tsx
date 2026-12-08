"use client";

// Histórico do desenho: quem gravou ou apagou cada caixa e cada cabo, e o que mudou. Só consulta.

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { semCodigo } from "@/lib/cabosRede";
import type { CaixaRede } from "@/lib/caixasRede";
import { comMudancas, listarHistorico, type RegistroHistorico } from "@/lib/historicoRede";
import { IconeCabo, IconeElemento } from "./IconesRede";

const PAGINA = 150;
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function HistoricoRede({ caixas, onAbrirNoUnifilar }: { caixas: CaixaRede[]; onAbrirNoUnifilar: (chave: string) => void }) {
  const [lista, setLista] = useState<RegistroHistorico[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [quem, setQuem] = useState("");
  const [busca, setBusca] = useState("");
  const [temMais, setTemMais] = useState(false);
  const [carregando, setCarregando] = useState(false);

  async function carregar(antesDe?: string) {
    setCarregando(true);
    try {
      const novos = await listarHistorico(PAGINA, antesDe);
      setLista((l) => (antesDe ? [...(l ?? []), ...novos] : novos));
      setTemMais(novos.length === PAGINA);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErro(/permission|insufficient/i.test(m) ? "Sem permissão: a regra da coleção historico_rede ainda não foi publicada no Firebase." : m);
      setLista((l) => l ?? []);
    } finally {
      setCarregando(false);
    }
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void carregar(); }, []);

  const existe = useMemo(() => new Set(caixas.map((c) => c.chave)), [caixas]);
  const pessoas = useMemo(() => [...new Set((lista ?? []).map((r) => r.quem))].sort((a, b) => a.localeCompare(b, "pt-BR")), [lista]);
  // o nome de quem foi apagado vem do último registro em que ele ainda existia
  const nomeDe = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of lista ?? []) if (r.nome && !m.has(`${r.alvo}|${r.doc}`)) m.set(`${r.alvo}|${r.doc}`, r.nome);
    return m;
  }, [lista]);
  const linhas = useMemo(() => comMudancas(lista ?? []), [lista]);
  const q = busca.trim().toLowerCase();
  const visiveis = linhas.filter((r) => (!quem || r.quem === quem) && (!q || (nomeDe.get(`${r.alvo}|${r.doc}`) ?? r.doc).toLowerCase().includes(q)));

  return (
    <div className="space-y-3 p-3 text-sm">
      <p className="text-xs text-gray-500">Cada vez que alguém grava ou apaga uma caixa ou um cabo fica um registro aqui, com o que mudou. Os registros começaram quando este histórico foi criado: o que foi desenhado antes não aparece.</p>
      <div className="flex flex-wrap gap-2">
        <select value={quem} onChange={(e) => setQuem(e.target.value)} className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm">
          <option value="">Todas as pessoas</option>
          {pessoas.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome da caixa ou do cabo" className="min-w-0 flex-1 rounded-lg border border-gray-300 px-2 py-1.5 text-sm" />
      </div>
      {erro && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">{erro}</p>}
      {lista === null && <p className="flex items-center gap-2 py-6 text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</p>}
      {lista?.length === 0 && !erro && <p className="py-6 text-center text-gray-500">Ninguém gravou nada na rede desde que o histórico foi criado.</p>}
      {lista && lista.length > 0 && visiveis.length === 0 && <p className="py-6 text-center text-gray-500">Nada com esse filtro.</p>}

      <ul className="divide-y divide-gray-100">
        {visiveis.map((r) => {
          const nome = nomeDe.get(`${r.alvo}|${r.doc}`) ?? r.doc;
          const abre = r.alvo === "caixa" && !!r.chave && existe.has(r.chave);
          return (
            <li key={r.id} className="flex gap-2.5 py-2">
              <span className="mt-0.5 shrink-0">{r.alvo === "cabo" ? <IconeCabo tamanho={18} /> : <IconeElemento tipo={(r.retrato?.tipo as CaixaRede["tipo"]) ?? "ceo"} tamanho={18} />}</span>
              <div className="min-w-0 flex-1">
                <p className="text-gray-900">
                  <b>{r.quem}</b> {r.acao === "apagou" ? <span className="font-semibold text-red-600">apagou</span> : "gravou"} {r.alvo === "cabo" ? "o cabo" : "a caixa"}{" "}
                  {abre ? <button type="button" onClick={() => onAbrirNoUnifilar(r.chave!)} className="font-semibold text-indigo-700 underline">{nome}</button> : <b>{r.alvo === "cabo" ? semCodigo(nome) : nome}</b>}
                </p>
                <p className="text-xs text-gray-500">{quando(r.quando)}{r.alvo === "cabo" && r.chave ? ` · ${r.chave}` : ""}</p>
                {r.nota && <p className="mt-0.5 text-xs font-medium text-amber-700">{r.nota}</p>}
                {r.acao !== "apagou" && (
                  r.mudou === null
                    ? <p className="mt-0.5 text-xs text-gray-600">Primeiro registro: {Object.entries(r.retrato ?? {}).filter(([k]) => k !== "nome" && k !== "lugar").map(([k, v]) => `${k} ${v}`).join(" · ") || "sem ligações"}</p>
                    : r.mudou.length
                      ? <p className="mt-0.5 text-xs text-gray-700">{r.mudou.join(" · ")}</p>
                      : <p className="mt-0.5 text-xs text-gray-400">Gravou sem mudar as contagens (ex.: trocou uma fibra por outra, ou só o traçado).</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {temMais && (
        <button type="button" disabled={carregando} onClick={() => void carregar(lista?.[lista.length - 1]?.quando)} className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
          {carregando ? "Carregando…" : "Carregar mais antigos"}
        </button>
      )}
    </div>
  );
}
