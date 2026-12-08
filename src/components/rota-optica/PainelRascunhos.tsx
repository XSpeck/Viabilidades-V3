"use client";

// Rascunhos de caixa (Unifilar): caixa provisória para desenhar rápido, fora da rede em produção.
// Aqui se cria (em branco ou copiando uma caixa da rede), abre, acerta os cabos e apaga.

import { useState } from "react";
import { Check, Copy, FilePlus2, Loader2, PencilRuler, Plus, Send, Trash2, Undo2, X } from "lucide-react";
import { CAPACIDADES_CADASTRO, semCodigo, type CaboRede } from "@/lib/cabosRede";
import type { CaixaRede } from "@/lib/caixasRede";
import { confirmar } from "@/lib/dialogo";
import { casarCabos, comCaboNovo, devolvido, ehCaboRascunho, excluirRascunho, paraRevisao, rascunhoDaCaixa, rascunhoEmBranco, salvarRascunho, semCabo, SITUACAO_LABEL, type CaboNovo, type RascunhoRede, type SituacaoRascunho, type TipoRascunho } from "@/lib/rascunhosRede";
import { TIPOS_TROCAVEIS } from "@/lib/redeLivre";
import { TIPO_ELEMENTO_LABEL } from "@/lib/rotaOptica";
import { IconeElemento } from "./IconesRede";

interface Props {
  rascunhos: RascunhoRede[];
  /** Caixas da rede abertas no Unifilar: dá para começar o rascunho copiando uma delas */
  abertasDaRede: CaixaRede[];
  cabosDaRede: CaboRede[];
  usuario: string;
  /** Chaves abertas no desenho e as que têm mudança ainda não salva */
  abertas: string[];
  sujas: string[];
  onAbrir: (chave: string) => void;
  onFecharCaixa: (chave: string) => void;
  onRascunho: (r: RascunhoRede) => void;
  onRascunhoFora: (id: string) => void;
  onFechar: () => void;
  /** Quem desenha a rede: devolve e aplica rascunhos */
  podeAprovar: boolean;
  /** Põe as ligações do rascunho na caixa de verdade (como mudança ainda não salva). Devolve o motivo se não deu */
  onAplicar: (r: RascunhoRede, alvo: CaixaRede, casamento: Record<string, string>) => string | null;
}

const COR_SITUACAO: Record<SituacaoRascunho, string> = {
  rascunho: "bg-slate-700 text-slate-300", revisao: "bg-amber-500 text-slate-900", devolvido: "bg-red-900/70 text-red-200", aplicado: "bg-emerald-800 text-emerald-100",
};

const campo = "rounded border border-slate-700 bg-[#1b1d21] px-1.5 py-1 text-slate-200 outline-none focus:border-indigo-500";
const CABO_VAZIO: CaboNovo = { nome: "", capacidade: 12, lado: "chega" };
const quando = (iso?: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

/** Linha para digitar um cabo solto: nome, fibras e se chega ou sai */
function LinhaCabo({ c, onMuda, onTira }: { c: CaboNovo; onMuda: (c: CaboNovo) => void; onTira?: () => void }) {
  return (
    <div className="flex items-center gap-1">
      <select value={c.lado} onChange={(e) => onMuda({ ...c, lado: e.target.value as CaboNovo["lado"] })} className={`${campo} w-[74px]`} title="O cabo chega na caixa (vem da OLT) ou sai dela">
        <option value="chega">◀ chega</option>
        <option value="sai">sai ▶</option>
      </select>
      <input value={c.nome} onChange={(e) => onMuda({ ...c, nome: e.target.value })} placeholder="Nome do cabo (ex.: 12 FO vem da HUB 3)" className={`${campo} min-w-0 flex-1`} />
      <select value={c.capacidade} onChange={(e) => onMuda({ ...c, capacidade: +e.target.value })} className={`${campo} w-[62px]`} title="Fibras do cabo">
        {CAPACIDADES_CADASTRO.map((n) => <option key={n} value={n}>{n} FO</option>)}
      </select>
      {onTira && <button type="button" onClick={onTira} title="Tirar este cabo" className="text-slate-500 hover:text-red-400"><X className="h-3.5 w-3.5" /></button>}
    </div>
  );
}

export default function PainelRascunhos({ rascunhos, abertasDaRede, cabosDaRede, usuario, abertas, sujas, onAbrir, onFecharCaixa, onRascunho, onRascunhoFora, onFechar, podeAprovar, onAplicar }: Props) {
  /** Rascunho com "devolver" ou "aplicar" aberto */
  const [acao, setAcao] = useState<{ id: string; tipo: "devolver" | "aplicar" } | null>(null);
  const [motivo, setMotivo] = useState("");
  const [alvo, setAlvo] = useState("");
  const [casamento, setCasamento] = useState<Record<string, string>>({});
  const escolherAlvo = (rasc: RascunhoRede, chave: string) => { setAlvo(chave); setCasamento(chave ? casarCabos(rasc, chave, cabosDaRede) : {}); };
  function abrirAplicar(rasc: RascunhoRede) {
    setAcao({ id: rasc.id, tipo: "aplicar" });
    const sugerida = abertasDaRede.find((c) => c.chave === rasc.origem?.chave) ?? (abertasDaRede.length === 1 ? abertasDaRede[0] : undefined);
    escolherAlvo(rasc, sugerida?.chave ?? "");
  }
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TipoRascunho>("cto");
  const [cabos, setCabos] = useState<CaboNovo[]>([{ ...CABO_VAZIO }, { ...CABO_VAZIO, lado: "sai" }]);
  const [copiar, setCopiar] = useState("");
  /** Rascunho com os cabos à mostra, e o cabo novo sendo digitado nele */
  const [detalhe, setDetalhe] = useState<string | null>(null);
  const [caboNovo, setCaboNovo] = useState<CaboNovo>({ ...CABO_VAZIO });

  /** Grava e avisa a tela; erro de permissão vira um recado que dá para entender */
  async function rodar(f: () => Promise<void>) {
    setOcupado(true);
    setErro(null);
    try { await f(); }
    catch (e) {
      const m = e instanceof Error ? e.message : "";
      setErro(/permission|insufficient/i.test(m) ? "O banco recusou: a regra da coleção rascunhos_rede ainda não foi publicada no Firebase." : m || "Não foi possível gravar o rascunho.");
    } finally { setOcupado(false); }
  }
  const gravar = async (r: RascunhoRede) => { const g = await salvarRascunho({ ...r, atualizado_por: usuario }); onRascunho(g); return g; };

  const criar = () => rodar(async () => {
    const r = await gravar(rascunhoEmBranco({ nome, tipo, cabos }, rascunhos, usuario));
    setNome(""); setCabos([{ ...CABO_VAZIO }, { ...CABO_VAZIO, lado: "sai" }]);
    onAbrir(r.caixa.chave);
  });
  const criarCopia = () => rodar(async () => {
    const cx = abertasDaRede.find((c) => c.chave === copiar);
    if (!cx) return;
    const r = await gravar(rascunhoDaCaixa(cx, cabosDaRede, rascunhos, usuario));
    setCopiar("");
    onAbrir(r.caixa.chave);
  });
  async function apagar(r: RascunhoRede) {
    if (!(await confirmar(`Apagar o rascunho "${r.nome}"? O desenho dele some; a rede em produção não muda.`, { ok: "Apagar", perigo: true }))) return;
    await rodar(async () => { await excluirRascunho(r.id); onFecharCaixa(r.caixa.chave); onRascunhoFora(r.id); });
  }
  async function tirarCabo(r: RascunhoRede, c: CaboRede) {
    if (!(await confirmar(`Tirar o cabo "${semCodigo(c.nome)}" do rascunho? O que estiver ligado nele é desligado.`, { ok: "Tirar", perigo: true }))) return;
    await rodar(async () => { await gravar(semCabo(r, c.chave)); });
  }

  return (
    <div className="absolute left-3 top-full z-30 mt-1 max-h-[70vh] w-[430px] max-w-[calc(100%-1.5rem)] space-y-3 overflow-y-auto rounded-xl border border-slate-700 bg-[#14161a] p-3 text-[11px] text-slate-300 shadow-2xl">
      <div className="flex items-start gap-2">
        <PencilRuler className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <p className="min-w-0 flex-1 text-slate-400"><b className="text-amber-300">Rascunhos de caixa.</b> Desenho provisório, fora da rede: não aparece no mapa, não leva sinal e não muda nada em produção. Quando estiver pronto, envie para revisão: quem desenha a rede devolve ou aplica numa caixa de verdade.</p>
        <button type="button" onClick={onFechar} className="text-slate-500 hover:text-slate-200"><X className="h-4 w-4" /></button>
      </div>
      {erro && <p className="rounded-lg border border-red-900 bg-red-950/60 px-2 py-1.5 text-red-300">{erro}</p>}

      {/* Salvos */}
      <div className="space-y-1">
        <p className="font-bold uppercase tracking-wide text-slate-500">Salvos ({rascunhos.length})</p>
        {rascunhos.length === 0 && <p className="text-slate-500">Nenhum rascunho ainda.</p>}
        {rascunhos.map((r) => {
          const aberto = abertas.includes(r.caixa.chave);
          const suja = sujas.includes(r.caixa.chave);
          const sit: SituacaoRascunho = r.situacao ?? "rascunho";
          const alvoCx = abertasDaRede.find((c) => c.chave === alvo);
          const candidatos = alvoCx ? cabosDaRede.filter((c) => c.caminho?.includes(alvoCx.chave) && !ehCaboRascunho(c.nome)) : [];
          return (
            <div key={r.id} className="rounded-lg border border-slate-800 bg-[#1b1d21] p-2">
              <div className="flex items-center gap-2">
                <IconeElemento tipo={r.caixa.tipo ?? "ceo"} tamanho={18} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-semibold text-slate-100"><span className="truncate">{r.nome}</span>{sit !== "rascunho" && <span className={`shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold ${COR_SITUACAO[sit]}`}>{SITUACAO_LABEL[sit]}</span>}</p>
                  <p className="truncate text-[10px] text-slate-500">{r.cabos.length} cabo{r.cabos.length !== 1 ? "s" : ""}{r.origem ? ` · cópia de ${r.origem.nome}` : ""} · {r.atualizado_por || r.criado_por || "?"} {quando(r.atualizado_em)}</p>
                </div>
                <button type="button" onClick={() => setDetalhe(detalhe === r.id ? null : r.id)} className="rounded-md border border-slate-700 px-1.5 py-1 text-slate-300 hover:text-white">Cabos</button>
                <button type="button" onClick={() => (aberto ? onFecharCaixa(r.caixa.chave) : onAbrir(r.caixa.chave))} className={`rounded-md px-2 py-1 font-semibold ${aberto ? "border border-slate-700 text-slate-300" : "bg-amber-500 text-slate-900"}`}>{aberto ? "Fechar" : "Abrir"}</button>
                <button type="button" disabled={ocupado} onClick={() => void apagar(r)} title="Apagar o rascunho" className="text-slate-500 hover:text-red-400"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
              {/* Revisão: quem tem leitura envia; quem desenha devolve ou aplica */}
              {sit === "devolvido" && r.revisao?.motivo && <p className="mt-1.5 rounded border border-red-900/60 bg-red-950/40 px-1.5 py-1 text-red-200"><b>{r.revisao.devolvido_por}</b> devolveu: {r.revisao.motivo}</p>}
              {sit === "aplicado" && <p className="mt-1.5 text-emerald-300">Aplicado em <b>{r.revisao?.aplicado_na?.nome ?? "?"}</b> por {r.revisao?.aplicado_por ?? "?"} {quando(r.revisao?.aplicado_em)}. Pode apagar.</p>}
              {sit !== "aplicado" && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {sit !== "revisao" && (
                    <button type="button" disabled={ocupado || suja} title={suja ? "Salve o rascunho antes de enviar" : "Avisa quem desenha a rede que este rascunho está pronto"}
                      onClick={() => void rodar(async () => { await gravar(paraRevisao(r, usuario)); })}
                      className="flex items-center gap-1 rounded-md border border-amber-600/70 px-2 py-1 font-semibold text-amber-300 hover:bg-amber-500/10 disabled:opacity-50"><Send className="h-3 w-3" /> Enviar para revisão</button>
                  )}
                  {sit === "revisao" && <span className="text-slate-500">Enviado por {r.revisao?.pedido_por ?? "?"} {quando(r.revisao?.pedido_em)}</span>}
                  {podeAprovar && sit === "revisao" && (
                    <button type="button" disabled={ocupado} onClick={() => { setAcao(acao?.id === r.id && acao.tipo === "devolver" ? null : { id: r.id, tipo: "devolver" }); setMotivo(""); }}
                      className="flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 font-semibold text-slate-200 hover:bg-slate-800"><Undo2 className="h-3 w-3" /> Devolver</button>
                  )}
                  {podeAprovar && (
                    <button type="button" disabled={ocupado || suja} title={suja ? "Salve ou descarte as mudanças do rascunho antes" : "Passa as ligações deste rascunho para uma caixa da rede"}
                      onClick={() => (acao?.id === r.id && acao.tipo === "aplicar" ? setAcao(null) : abrirAplicar(r))}
                      className="flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 font-bold text-white hover:bg-emerald-500 disabled:opacity-50"><Check className="h-3 w-3" /> Aplicar numa caixa</button>
                  )}
                </div>
              )}
              {acao?.id === r.id && acao.tipo === "devolver" && (
                <div className="mt-1.5 space-y-1.5 border-t border-slate-800 pt-1.5">
                  <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} placeholder="O que precisa corrigir (ex.: a entrada do splitter é a fibra 1 do cabo da HUB)" className={`${campo} w-full resize-none`} />
                  <button type="button" disabled={ocupado || !motivo.trim()} onClick={() => void rodar(async () => { await gravar(devolvido(r, usuario, motivo)); setAcao(null); })}
                    className="rounded-md bg-red-700 px-2 py-1 font-bold text-white disabled:opacity-50">Devolver para {r.criado_por || "o autor"}</button>
                </div>
              )}
              {acao?.id === r.id && acao.tipo === "aplicar" && (
                <div className="mt-1.5 space-y-1.5 border-t border-slate-800 pt-1.5">
                  {abertasDaRede.length === 0 ? (
                    <p className="text-slate-400">Abra no Unifilar a caixa de verdade que vai receber este desenho (busca &quot;Abrir caixa…&quot;). Se a caixa é nova, coloque-a no Mapa da rede e lance os cabos primeiro.</p>
                  ) : (
                    <>
                      <select value={alvo} onChange={(e) => escolherAlvo(r, e.target.value)} className={`${campo} w-full`}>
                        <option value="">Em qual caixa aplicar…</option>
                        {abertasDaRede.map((c) => <option key={c.chave} value={c.chave}>{c.nome}</option>)}
                      </select>
                      {alvoCx && (
                        <>
                          <p className="text-slate-500">Cada cabo do rascunho é qual cabo de verdade desta caixa?</p>
                          {r.cabos.map((c) => (
                            <div key={c.chave} className="flex items-center gap-1.5">
                              <span className="min-w-0 flex-1 truncate" title={semCodigo(c.nome)}>{semCodigo(c.nome)} <span className="text-slate-500">{c.capacidade ?? 12} FO</span></span>
                              <span className="text-slate-600">→</span>
                              <select value={casamento[c.chave] ?? ""} onChange={(e) => setCasamento((m) => ({ ...m, [c.chave]: e.target.value }))} className={`${campo} w-[46%] ${casamento[c.chave] ? "" : "border-amber-600"}`}>
                                <option value="">não ligar</option>
                                {candidatos.map((x) => <option key={x.chave} value={x.chave} disabled={Object.entries(casamento).some(([k, v]) => v === x.chave && k !== c.chave)}>{semCodigo(x.nome)} · {x.capacidade ?? "?"} FO</option>)}
                              </select>
                            </div>
                          ))}
                          {candidatos.length === 0 && <p className="text-amber-300">Esta caixa ainda não tem cabo na rede: lance os cabos no Mapa da rede antes.</p>}
                          <p className="text-slate-500">As ligações entram na caixa como mudança ainda não salva: confira o desenho e clique em Salvar no topo. Clientes já ligados nas pernas continuam.</p>
                          <button type="button" disabled={ocupado || !Object.values(casamento).some(Boolean)}
                            onClick={() => { const falha = onAplicar(r, alvoCx, casamento); if (falha) setErro(falha); else setAcao(null); }}
                            className="flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 font-bold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5" /> Aplicar em {alvoCx.nome}</button>
                        </>
                      )}
                    </>
                  )}
                </div>
              )}
              {detalhe === r.id && (
                <div className="mt-2 space-y-1 border-t border-slate-800 pt-2">
                  <input key={r.id + r.nome} defaultValue={r.nome} disabled={ocupado}
                    onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== r.nome) void rodar(async () => { await gravar({ ...r, nome: n, caixa: { ...r.caixa, nome: n } }); }); }}
                    className={`${campo} w-full font-semibold`} title="Nome do rascunho" />
                  {r.cabos.map((c) => (
                    <div key={c.chave} className="flex items-center gap-1.5">
                      <span className={`w-12 shrink-0 text-[10px] font-bold ${c.caminho?.[0] === r.caixa.chave ? "text-sky-300" : c.caminho?.length === 3 ? "text-slate-400" : "text-emerald-300"}`}>{c.caminho?.[0] === r.caixa.chave ? "sai ▶" : c.caminho?.length === 3 ? "passa" : "◀ chega"}</span>
                      <span className="min-w-0 flex-1 truncate">{semCodigo(c.nome)}</span>
                      <span className="text-slate-500">{c.capacidade ?? 12} FO</span>
                      <button type="button" disabled={ocupado || suja} onClick={() => void tirarCabo(r, c)} title={suja ? "Salve ou descarte as mudanças da caixa antes de tirar um cabo" : "Tirar este cabo do rascunho"} className="text-slate-500 hover:text-red-400 disabled:opacity-30"><X className="h-3.5 w-3.5" /></button>
                    </div>
                  ))}
                  <LinhaCabo c={caboNovo} onMuda={setCaboNovo} />
                  <button type="button" disabled={ocupado} onClick={() => void rodar(async () => { await gravar(comCaboNovo(r, caboNovo, rascunhos)); setCaboNovo({ ...CABO_VAZIO }); })}
                    className="flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 font-semibold text-slate-200 hover:bg-slate-800"><Plus className="h-3.5 w-3.5" /> Pôr este cabo</button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Novo em branco */}
      <div className="space-y-1.5 rounded-lg border border-slate-800 p-2">
        <p className="flex items-center gap-1.5 font-bold text-slate-200"><FilePlus2 className="h-3.5 w-3.5 text-amber-400" /> Novo rascunho em branco</p>
        <div className="flex gap-1">
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome (ex.: CTO nova Rua A, com o Jonas)" className={`${campo} min-w-0 flex-1`} />
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoRascunho)} className={campo}>
            {TIPOS_TROCAVEIS.map((t) => <option key={t} value={t}>{TIPO_ELEMENTO_LABEL[t]}</option>)}
          </select>
        </div>
        {cabos.map((c, i) => <LinhaCabo key={i} c={c} onMuda={(n) => setCabos((l) => l.map((x, k) => (k === i ? n : x)))} onTira={cabos.length > 1 ? () => setCabos((l) => l.filter((_, k) => k !== i)) : undefined} />)}
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setCabos((l) => [...l, { ...CABO_VAZIO, lado: "sai" }])} className="flex items-center gap-1 text-slate-400 hover:text-slate-100"><Plus className="h-3.5 w-3.5" /> cabo</button>
          <button type="button" disabled={ocupado} onClick={() => void criar()} className="ml-auto flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1 font-semibold text-slate-900 disabled:opacity-60">
            {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FilePlus2 className="h-3.5 w-3.5" />} Criar e abrir
          </button>
        </div>
        <p className="text-[10px] text-slate-500">Splitter, fusões e pernas se fazem no desenho, em “Editar conexões”, como numa caixa da rede.</p>
      </div>

      {/* Copiar de uma caixa aberta */}
      <div className="space-y-1.5 rounded-lg border border-slate-800 p-2">
        <p className="flex items-center gap-1.5 font-bold text-slate-200"><Copy className="h-3.5 w-3.5 text-amber-400" /> Rascunho a partir de uma caixa aberta</p>
        {abertasDaRede.length === 0 ? <p className="text-slate-500">Abra no Unifilar a caixa da rede que você quer copiar.</p> : (
          <div className="flex gap-1">
            <select value={copiar} onChange={(e) => setCopiar(e.target.value)} className={`${campo} min-w-0 flex-1`}>
              <option value="">Escolha a caixa…</option>
              {abertasDaRede.map((c) => <option key={c.chave} value={c.chave}>{c.nome}</option>)}
            </select>
            <button type="button" disabled={ocupado || !copiar} onClick={() => void criarCopia()} className="rounded-md bg-amber-500 px-2.5 py-1 font-semibold text-slate-900 disabled:opacity-50">Copiar e abrir</button>
          </div>
        )}
        <p className="text-[10px] text-slate-500">Vêm os cabos, splitters, fusões e a arrumação. Clientes das portas não vêm.</p>
      </div>
    </div>
  );
}
