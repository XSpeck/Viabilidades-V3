"use client";

// Enviar ao técnico (Unifilar): o ADM escolhe caixas abertas no desenho e manda o recorte para um ou mais técnicos.
// O técnico vê no celular (tela Campo), só para olhar: mapa, caixas e o unifilar delas.

import { useEffect, useState } from "react";
import { HardHat, Loader2, RefreshCw, Send, Trash2, X } from "lucide-react";
import type { CaboRede } from "@/lib/cabosRede";
import type { CaixaRede } from "@/lib/caixasRede";
import { confirmar } from "@/lib/dialogo";
import { excluirRotaTecnico, listarRotasTecnico, recorteDaRede, salvarRotaTecnico, type RotaTecnico } from "@/lib/rotasTecnico";
import { listTecnicos } from "@/lib/users";
import type { AppUser } from "@/types";
import { IconeElemento } from "./IconesRede";

interface Props {
  /** Caixas da rede abertas no Unifilar: são as que podem ir na rota */
  abertasDaRede: CaixaRede[];
  /** A rede inteira, para montar o recorte na hora do envio */
  caixas: CaixaRede[];
  cabos: CaboRede[];
  usuario: string;
  onFechar: () => void;
}

const campo = "rounded-lg border border-slate-700 bg-[#1b1d21] px-2 py-1.5 text-slate-200 outline-none focus:border-teal-500";
const quando = (iso?: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

function mensagemDe(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return /permission|insufficient/i.test(m) ? "Sem permissão: a regra da coleção rotas_tecnico ainda não foi publicada no Firebase." : m;
}

export default function PainelRotasTecnico({ abertasDaRede, caixas, cabos, usuario, onFechar }: Props) {
  const [rotas, setRotas] = useState<RotaTecnico[] | null>(null);
  const [tecnicos, setTecnicos] = useState<AppUser[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [obs, setObs] = useState("");
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [para, setPara] = useState<Set<string>>(new Set());

  useEffect(() => {
    let vivo = true;
    listarRotasTecnico().then((r) => { if (vivo) setRotas(r); }).catch((e) => { if (vivo) { setRotas([]); setErro(mensagemDe(e)); } });
    listTecnicos().then((t) => { if (vivo) setTecnicos(t); }).catch(() => {});
    return () => { vivo = false; };
  }, []);

  const escolhidas = abertasDaRede.filter((c) => !fora.has(c.chave));
  const alterna = (s: Set<string>, k: string) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; };

  async function rodar(f: () => Promise<void>) {
    setOcupado(true); setErro(null);
    try { await f(); } catch (e) { setErro(mensagemDe(e)); } finally { setOcupado(false); }
  }

  async function enviar() {
    if (!escolhidas.length) { setErro("Abra no Unifilar as caixas que o técnico precisa ver."); return; }
    if (!para.size) { setErro("Escolha pelo menos um técnico."); return; }
    const quem = tecnicos.filter((t) => para.has(t.uid));
    await rodar(async () => {
      const nova = await salvarRotaTecnico({
        titulo: titulo.trim() || escolhidas.map((c) => c.nome).join(" · "), obs: obs.trim() || undefined,
        tecnicos: quem.map((t) => t.uid), tecnicos_nomes: quem.map((t) => t.nome),
        ...recorteDaRede(escolhidas.map((c) => c.chave), caixas, cabos), criado_por: usuario,
      });
      setRotas((r) => [nova, ...(r ?? [])]);
      setTitulo(""); setObs("");
    });
  }

  /** Reenvia com o desenho de agora (as mesmas caixas, como estão na rede neste momento) */
  async function atualizar(r: RotaTecnico) {
    await rodar(async () => {
      const nova = await salvarRotaTecnico({ ...r, ...recorteDaRede(r.caixas.map((c) => c.chave), caixas, cabos) });
      setRotas((l) => (l ?? []).map((x) => (x.id === r.id ? nova : x)));
    });
  }

  async function apagar(r: RotaTecnico) {
    if (!(await confirmar(`Tirar a rota "${r.titulo}" do técnico? Ela some da tela dele; a rede não muda.`, { ok: "Tirar", perigo: true }))) return;
    await rodar(async () => { await excluirRotaTecnico(r.id); setRotas((l) => (l ?? []).filter((x) => x.id !== r.id)); });
  }

  return (
    <div className="absolute left-3 top-full z-30 mt-1 max-h-[70vh] w-[430px] max-w-[calc(100%-1.5rem)] space-y-3 overflow-y-auto rounded-xl border border-slate-700 bg-[#14161a] p-3 text-[11px] text-slate-300 shadow-2xl">
      <div className="flex items-start gap-2">
        <HardHat className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
        <p className="min-w-0 flex-1 text-slate-400"><b className="text-teal-300">Enviar ao técnico.</b> Ele vê no celular o mapa, as caixas e o unifilar delas, só para olhar. É uma cópia de agora: se a rede mudar, use &quot;Atualizar&quot;.</p>
        <button type="button" onClick={onFechar} className="text-slate-500 hover:text-slate-200"><X className="h-4 w-4" /></button>
      </div>
      {erro && <p className="rounded-lg border border-red-900 bg-red-950/60 px-2 py-1.5 text-red-300">{erro}</p>}

      {/* Nova rota */}
      <div className="space-y-2 rounded-lg border border-slate-800 p-2">
        <p className="font-bold text-slate-200">Nova rota com as caixas abertas</p>
        {abertasDaRede.length === 0 ? (
          <p className="text-slate-500">Abra no Unifilar as caixas que o técnico precisa ver (pela busca &quot;Abrir caixa…&quot;) e volte aqui.</p>
        ) : (
          <>
            <div className="space-y-0.5">
              {abertasDaRede.map((c) => (
                <label key={c.chave} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 hover:bg-slate-800/60">
                  <input type="checkbox" checked={!fora.has(c.chave)} onChange={() => setFora((s) => alterna(s, c.chave))} />
                  <IconeElemento tipo={c.tipo ?? "ceo"} tamanho={16} />
                  <span className="truncate text-slate-200">{c.nome}</span>
                </label>
              ))}
            </div>
            <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Título (ex.: Lançar cabo da HUB 3 até a CTO nova)" className={`${campo} w-full`} />
            <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} placeholder="Recado para o técnico (opcional)" className={`${campo} w-full resize-none`} />
            <div>
              <p className="mb-1 text-slate-500">Para quem</p>
              <div className="flex flex-wrap gap-1">
                {tecnicos.length === 0 && <span className="text-slate-500">Nenhum técnico ativo no cadastro de usuários.</span>}
                {tecnicos.map((t) => (
                  <button key={t.uid} type="button" onClick={() => setPara((s) => alterna(s, t.uid))}
                    className={`rounded-full border px-2 py-0.5 font-semibold ${para.has(t.uid) ? "border-teal-500 bg-teal-500 text-slate-900" : "border-slate-700 text-slate-300 hover:bg-slate-800"}`}>
                    {t.nome}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex justify-end">
              <button type="button" disabled={ocupado} onClick={() => void enviar()} className="flex items-center gap-1 rounded-lg bg-teal-500 px-2.5 py-1.5 font-bold text-slate-900 disabled:opacity-50">
                {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Enviar {escolhidas.length} caixa{escolhidas.length === 1 ? "" : "s"}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Enviadas */}
      <div className="space-y-1">
        <p className="font-bold uppercase tracking-wide text-slate-500">Enviadas{rotas ? ` (${rotas.length})` : ""}</p>
        {rotas === null && <p className="flex items-center gap-1 text-slate-500"><Loader2 className="h-3 w-3 animate-spin" /> Carregando…</p>}
        {rotas?.length === 0 && <p className="text-slate-500">Nenhuma rota enviada.</p>}
        {rotas?.map((r) => (
          <div key={r.id} className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#1b1d21] px-2 py-1.5">
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-slate-100">{r.titulo}</p>
              <p className="truncate text-slate-500">{r.caixas.length} caixa{r.caixas.length === 1 ? "" : "s"} · {r.tecnicos_nomes.join(", ") || "sem técnico"} · {quando(r.atualizado_em)}</p>
            </div>
            <button type="button" disabled={ocupado} onClick={() => void atualizar(r)} title="Reenviar com o desenho de agora" className="flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-50">
              <RefreshCw className="h-3 w-3" /> Atualizar
            </button>
            <button type="button" disabled={ocupado} onClick={() => void apagar(r)} title="Tirar a rota do técnico" className="text-slate-500 hover:text-red-400 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
