"use client";

import { useState } from "react";
import { Route as RouteIcon } from "lucide-react";
import {
  COR_NIVEL, COR_OCUPACAO, faixaOcupacao, nivelPotencia, ROTULO_NIVEL,
  type Alerta, type CaboAnalise, type CaixaAnalise, type Gravidade, type Indicadores, type NivelPotencia,
} from "@/lib/analiseRede";
import { formatMetros, TIPO_ELEMENTO_LABEL, corFibra, type RotaOptica } from "@/lib/rotaOptica";
import { chaveCabo, semCodigo } from "@/lib/cabosRede";
import { chaveElemento } from "@/lib/arvorePon";
import { IconeElemento, IconeCabo } from "../IconesRede";
import { dbmCurto, nomeCurto } from "@/lib/textoCompleto";

export type AbaPainel = "indicadores" | "alertas" | "reservas" | "detalhe";
/** Fibra marcada como reserva: o cabo, a fibra e as caixas por onde o cabo passa */
export interface ReservaMapa { cabo: string; fibra: number; descricao?: string; caixas: string[]; nomes: string[]; /** OLTs cujo sinal passa pelo cabo */ olts: string[] }
/** Onde um alerta aponta (para centralizar o mapa e abrir o detalhe) */
export interface AlvoMapa { tipo: "caixa" | "cabo" | "rota"; chave: string; lat?: number; lon?: number; nome: string }
export interface AlertaMapa extends Alerta { alvo: AlvoMapa }

const COR_GRAV: Record<Gravidade, string> = { critico: "bg-red-600", atencao: "bg-orange-500", cadastro: "bg-sky-600" };
const ROT_GRAV: Record<Gravidade, string> = { critico: "Crítico", atencao: "Atenção", cadastro: "Cadastro" };
const dbm = (v?: number) => dbmCurto(v, true);
const curto = (s: string, n = 30) => nomeCurto(s, n);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

interface Props {
  aba: AbaPainel;
  onAba: (a: AbaPainel) => void;
  ind: Indicadores;
  alertas: AlertaMapa[];
  detalhe: { caixa?: CaixaAnalise; cabo?: CaboAnalise } | null;
  pons: { chave: string; rotulo: string; cor: string }[];
  soVisivel: boolean;
  onSoVisivel: (v: boolean) => void;
  onIrPara: (alvo: AlvoMapa) => void;
  onAbrirRota: (id: string) => void;
  /** Abre a caixa na aba Unifilar (o que tem dentro dela) */
  onAbrirNoUnifilar?: (chave: string | string[]) => void;
  /** Uma PON escolhida: dBm que sai da OLT nela */
  potPon?: number;
  /** Fibras marcadas como reserva */
  reservas?: ReservaMapa[];
}

/** Painel do lado do mapa: indicadores da seleção, alertas e detalhe do que foi clicado */
export default function PainelMapa({ aba, onAba, ind, alertas, detalhe, pons, soVisivel, onSoVisivel, onIrPara, onAbrirRota, onAbrirNoUnifilar, potPon, reservas = [] }: Props) {
  const totalAlertas = alertas.length;
  return (
    <div className="flex h-full min-h-0 flex-col bg-white text-[12px] text-slate-700">
      <div className="flex border-b border-slate-200 bg-slate-50 text-xs font-medium" role="tablist">
        {([["indicadores", "Indicadores"], ["alertas", `Alertas${totalAlertas ? ` (${totalAlertas})` : ""}`], ["reservas", `Reservas${reservas.length ? ` (${reservas.length})` : ""}`], ["detalhe", "Detalhe"]] as const).map(([k, r]) => (
          <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => onAba(k)}
            className={`flex-1 border-b-2 -mb-px px-2 py-2 ${aba === k ? "border-indigo-600 bg-white text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {r}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {aba === "indicadores" && <Indicadores_ ind={ind} soVisivel={soVisivel} onSoVisivel={onSoVisivel} potPon={potPon} />}
        {aba === "alertas" && <Alertas_ alertas={alertas} onIrPara={onIrPara} />}
        {aba === "reservas" && <Reservas_ reservas={reservas} onAbrirNoUnifilar={onAbrirNoUnifilar} />}
        {aba === "detalhe" && <Detalhe_ detalhe={detalhe} pons={pons} onAbrirRota={onAbrirRota} onAbrirNoUnifilar={onAbrirNoUnifilar} />}
      </div>
    </div>
  );
}

function Cartao({ rotulo, valor, sub, cor }: { rotulo: string; valor: string; sub?: string; cor?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-2 py-1.5">
      <p className="text-[10px] text-slate-500">{rotulo}</p>
      <p className="truncate text-base font-bold tabular-nums" style={{ color: cor ?? "#0f172a" }}>{valor}</p>
      {sub && <p className="truncate text-[10px] text-slate-400">{sub}</p>}
    </div>
  );
}

function Barra({ partes }: { partes: { valor: number; cor: string; titulo: string }[] }) {
  const total = partes.reduce((s, p) => s + p.valor, 0);
  if (!total) return <div className="h-2 rounded-full bg-slate-100" />;
  return (
    <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
      {partes.filter((p) => p.valor).map((p) => <div key={p.titulo} title={`${p.titulo}: ${p.valor}`} style={{ width: `${(p.valor / total) * 100}%`, background: p.cor }} />)}
    </div>
  );
}

function Indicadores_({ ind, soVisivel, onSoVisivel, potPon }: { ind: Indicadores; soVisivel: boolean; onSoVisivel: (v: boolean) => void; potPon?: number }) {
  const ocup = ind.portas.clientes + ind.portas.ramais;
  const fOc = faixaOcupacao(ocup, ind.portas.total);
  const niveis = (["otima", "boa", "limite", "abaixo", "sem"] as NivelPotencia[]);
  return (
    <div className="space-y-3">
      <label className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1.5 text-[11px]">
        <input type="checkbox" checked={soVisivel} onChange={(e) => onSoVisivel(e.target.checked)} />
        Só o que está na área visível do mapa
      </label>
      <div className="grid grid-cols-3 gap-1.5">
        <Cartao rotulo="Cabo" valor={`${ind.km.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} km`} sub="no caminho das PONs" />
        <Cartao rotulo="Rotas" valor={String(ind.rotas)} sub={`${ind.pons} PON${ind.pons !== 1 ? "s" : ""}`} />
        <Cartao rotulo="Alertas" valor={String(ind.alertas.critico + ind.alertas.atencao + ind.alertas.cadastro)} sub={`${ind.alertas.critico} crítico${ind.alertas.critico !== 1 ? "s" : ""}`} cor={ind.alertas.critico ? "#dc2626" : undefined} />
      </div>

      <section>
        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Portas de atendimento</p>
        <div className="grid grid-cols-3 gap-1.5">
          <Cartao rotulo="Ocupação" valor={ind.portas.total ? `${pct(ocup, ind.portas.total)}%` : "—"} sub={`${ocup} de ${ind.portas.total}`} cor={ind.portas.total ? COR_OCUPACAO[fOc] : undefined} />
          <Cartao rotulo="Clientes" valor={String(ind.portas.clientes)} sub={`${ind.portas.ramais} ${ind.portas.ramais !== 1 ? "ramais" : "ramal"}`} />
          <Cartao rotulo="Livres" valor={String(ind.portas.livres)} sub="portas" />
        </div>
        <div className="mt-1.5">
          <Barra partes={[{ valor: ind.portas.clientes, cor: "#0284c7", titulo: "clientes" }, { valor: ind.portas.ramais, cor: "#f59e0b", titulo: "ramais" }, { valor: ind.portas.livres, cor: "#e2e8f0", titulo: "livres" }]} />
        </div>
      </section>

      <section>
        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Potência nas pontas</p>
        <div className={`grid gap-1.5 ${potPon !== undefined ? "grid-cols-3" : "grid-cols-2"}`}>
          {potPon !== undefined && <Cartao rotulo="Sai da OLT" valor={dbm(potPon)} sub="porta PON" />}
          <Cartao rotulo="Pior ponta" valor={dbm(ind.pior)} sub={ROTULO_NIVEL[nivelPotencia(ind.pior)]} cor={COR_NIVEL[nivelPotencia(ind.pior)]} />
          <Cartao rotulo="Cabos quase cheios" valor={String(ind.cabosCheios)} sub="≥ 85% das fibras" cor={ind.cabosCheios ? "#f97316" : undefined} />
        </div>
        <div className="mt-1.5 space-y-1">
          <Barra partes={niveis.map((n) => ({ valor: ind.niveis[n], cor: COR_NIVEL[n], titulo: ROTULO_NIVEL[n] }))} />
          <ul className="grid grid-cols-2 gap-x-2 text-[10.5px]">
            {niveis.map((n) => (
              <li key={n} className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full" style={{ background: COR_NIVEL[n] }} />{ROTULO_NIVEL[n]}<b className="ml-auto tabular-nums">{ind.niveis[n]}</b></li>
            ))}
          </ul>
        </div>
      </section>

      <section>
        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Caixas por tipo <span className="font-normal normal-case tracking-normal">· só as que estão no caminho de alguma PON</span></p>
        <ul className="space-y-0.5">
          {ind.caixasPorTipo.map(([t, n]) => (
            <li key={t} className="flex items-center gap-1.5"><IconeElemento tipo={t} tamanho={16} />{TIPO_ELEMENTO_LABEL[t]}<b className="ml-auto tabular-nums">{n}</b></li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Alertas_({ alertas, onIrPara }: { alertas: AlertaMapa[]; onIrPara: (a: AlvoMapa) => void }) {
  if (!alertas.length) return <p className="py-6 text-center text-slate-400">Nenhum alerta na seleção. 👍</p>;
  return (
    <div className="space-y-3">
      {(["critico", "atencao", "cadastro"] as Gravidade[]).map((g) => {
        const l = alertas.filter((a) => a.gravidade === g);
        if (!l.length) return null;
        return (
          <section key={g}>
            <p className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <i className={`inline-block h-2 w-2 rounded-full ${COR_GRAV[g]}`} /> {ROT_GRAV[g]} ({l.length})
            </p>
            <ul className="space-y-1">
              {l.map((a, i) => (
                <li key={i}>
                  <button type="button" onClick={() => onIrPara(a.alvo)} disabled={a.alvo.lat === undefined && a.alvo.tipo !== "rota"}
                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-left hover:border-indigo-300 hover:bg-indigo-50/50 disabled:cursor-default disabled:hover:bg-white">
                    <p className="truncate text-[11px] font-semibold text-slate-800">{curto(a.alvo.nome, 40)}</p>
                    <p className="text-[10.5px] text-slate-600">{a.texto}</p>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function ListaRotas({ rotas, onAbrirRota }: { rotas: RotaOptica[]; onAbrirRota: (id: string) => void }) {
  const [todas, setTodas] = useState(false);
  const principais = rotas.filter((r) => !r.pai);
  const subs = rotas.filter((r) => r.pai);
  const [muitas, setMuitas] = useState(false);
  const base = todas ? [...principais, ...subs] : principais.length ? principais : subs;
  // caixa de muitas PONs (um DIO, por exemplo): mostra 5 e um "ver todas"
  const lista = muitas || base.length <= 6 ? base : base.slice(0, 5);
  return (
    <section>
      <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Rotas que passam aqui ({rotas.length})</p>
      <ul className="space-y-1">
        {lista.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onAbrirRota(r.id)} className="flex w-full items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-left text-[11px] text-indigo-700 hover:bg-indigo-100">
              {r.pai ? <span className="w-3.5 text-center text-indigo-300">└</span> : <RouteIcon className="h-3.5 w-3.5 shrink-0" />}
              <span className="truncate">{r.nome}</span>
            </button>
          </li>
        ))}
      </ul>
      {base.length > 6 && (
        <button type="button" onClick={() => setMuitas((v) => !v)} className="mt-1 text-[10px] font-semibold text-indigo-700 hover:underline">
          {muitas ? "mostrar menos" : `+ ${base.length - 5} rotas · ver todas`}
        </button>
      )}
      {principais.length > 0 && subs.length > 0 && (
        <button type="button" onClick={() => setTodas((v) => !v)} className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-indigo-700" aria-expanded={todas}>
          <span className={`inline-block transition-transform ${todas ? "rotate-90" : ""}`}>▸</span>
          {todas ? "esconder sub-rotas" : `${subs.length} sub-rota${subs.length !== 1 ? "s" : ""}`}
        </button>
      )}
    </section>
  );
}

function Detalhe_({ detalhe, pons, onAbrirRota, onAbrirNoUnifilar }: { detalhe: Props["detalhe"]; pons: Props["pons"]; onAbrirRota: (id: string) => void; onAbrirNoUnifilar?: (chave: string | string[]) => void }) {
  if (!detalhe?.caixa && !detalhe?.cabo) return <p className="py-6 text-center text-slate-400">Clique numa caixa ou num cabo do mapa.</p>;
  const corPon = (k: string) => pons.find((p) => p.chave === k);
  const chipsPon = (ks: string[]) => (
    <div className="flex flex-wrap gap-1">
      {[...ks].sort((x, y) => (corPon(x)?.rotulo ?? x).localeCompare(corPon(y)?.rotulo ?? y, "pt-BR", { numeric: true })).map((k) => { const p = corPon(k); return <span key={k} className="rounded-full px-1.5 py-px text-[10px] font-semibold text-white" style={{ background: p?.cor ?? "#64748b" }}>{p?.rotulo.replace(/^.*· /, "") ?? k}</span>; })}
    </div>
  );
  const alertasDe = (l: Alerta[]) => l.length > 0 && (
    <ul className="space-y-1">
      {l.map((a, i) => <li key={i} className="flex items-start gap-1.5 rounded-md bg-slate-50 px-2 py-1 text-[11px]"><i className={`mt-1 inline-block h-2 w-2 shrink-0 rounded-full ${COR_GRAV[a.gravidade]}`} />{a.texto}</li>)}
    </ul>
  );
  if (detalhe.caixa) {
    const c = detalhe.caixa;
    const oc = c.ocupacao;
    const usadas = oc ? oc.clientes + oc.ramais : 0;
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <IconeElemento tipo={c.tipo} tamanho={30} />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-800" title={c.nome}>{c.nome}</p>
            <p className="text-[11px] text-slate-500">{TIPO_ELEMENTO_LABEL[c.tipo]}{c.cdois ? ` · ${c.cdois} CDOIs` : ""} · {formatMetros(c.metrosOlt)} da OLT</p>
          </div>
        </div>
        {onAbrirNoUnifilar && (
          <button type="button" onClick={() => onAbrirNoUnifilar(c.chave)} className="w-full rounded-lg bg-orange-500 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-orange-600">
            Abrir no Unifilar
          </button>
        )}
        {chipsPon(c.pons)}
        {c.tipo === "dio" || c.tipo === "olt" ? (
          <div className="grid grid-cols-2 gap-1.5">
            {/* DIO e OLT não têm portas de cliente nem ponta: o que importa é o que entra e o que segue */}
            {c.tipo === "olt" ? <Cartao rotulo="PONs" valor={String(c.pons.length)} sub="com rota nesta OLT" /> : (
              <>
                <Cartao rotulo="Adaptadores" valor={String(c.dio?.usados ?? 0)} sub="com cordão da OLT" />
                <Cartao rotulo="Pigtails fundidos" valor={String(c.dio?.fundidos ?? 0)} sub={c.dio?.parados ? `${c.dio.parados} sem fusão: o sinal para` : "o sinal segue para a rua"} cor={c.dio?.parados ? "#dc2626" : undefined} />
              </>
            )}
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-1.5">
          <Cartao rotulo="Ocupação" valor={oc?.total ? `${usadas}/${oc.total}` : "—"} sub={oc?.total ? `${pct(usadas, oc.total)}% · ${oc.livres} livres` : "sem cadastro de portas"} cor={oc?.total ? COR_OCUPACAO[faixaOcupacao(usadas, oc.total)] : undefined} />
          <Cartao rotulo="Pior ponta" valor={dbm(c.potPonta)} sub={ROTULO_NIVEL[nivelPotencia(c.potPonta)]} cor={COR_NIVEL[nivelPotencia(c.potPonta)]} />
        </div>
        )}
        {alertasDe(c.alertas)}
        <ListaRotas rotas={c.rotas} onAbrirRota={onAbrirRota} />
      </div>
    );
  }
  const b = detalhe.cabo!;
  const fOc = faixaOcupacao(b.fibras.length, b.capacidade);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <IconeCabo tamanho={28} />
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-800" title={b.nome}>{semCodigo(b.nome)}</p>
          <p className="text-[11px] text-slate-500">{b.capacidade} fibras · {formatMetros(b.metros)} neste trecho</p>
        </div>
      </div>
      {onAbrirNoUnifilar && (() => {
        // as duas caixas que este trecho do cabo liga (a chave do trecho é "cabo|caixa|caixa")
        const [kCabo, ...par] = b.chave.split("|");
        const pontas: string[] = [];
        for (const r of b.rotas) {
          const i = r.elementos.findIndex((e, k) => k > 0 && !!e.cabo_entrada && chaveCabo(e.cabo_entrada) === kCabo
            && par.includes(chaveElemento(e)) && par.includes(chaveElemento(r.elementos[k - 1])));
          if (i > 0) { pontas.push(chaveElemento(r.elementos[i - 1]), chaveElemento(r.elementos[i])); break; }
        }
        return pontas.length ? (
          <button type="button" onClick={() => onAbrirNoUnifilar(pontas)} className="w-full rounded-lg bg-orange-500 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-orange-600">
            Abrir no Unifilar (as duas pontas do cabo)
          </button>
        ) : null;
      })()}
      {chipsPon(b.pons)}
      <div>
        <div className="mb-1 flex items-center text-[11px]"><span>Fibras em uso</span><b className="ml-auto" style={{ color: COR_OCUPACAO[fOc] }}>{b.fibras.length} de {b.capacidade}</b></div>
        <div className="flex flex-wrap gap-0.5">
          {Array.from({ length: b.capacidade }, (_, i) => i + 1).map((f) => {
            const usa = b.fibras.includes(f);
            const c = corFibra(f, b.nome);
            return <span key={f} title={`${c.rotulo} ${c.nome.toLowerCase()}${usa ? " · em uso" : " · livre"}`} className="inline-block h-3 w-3 rounded-sm ring-1 ring-black/20" style={{ background: usa ? c.hex : "#f1f5f9" }} />;
          })}
        </div>
      </div>
      {alertasDe(b.alertas)}
      <ListaRotas rotas={b.rotas} onAbrirRota={onAbrirRota} />
      <p className="text-[10px] text-slate-400">Tipo, capacidade e troca de fibra: no mapa da rota (Editar → botão Cabo).</p>
    </div>
  );
}

/** Fibras marcadas como reserva no Unifilar: onde estão e um clique leva ao Unifilar para continuar o projeto */
function Reservas_({ reservas, onAbrirNoUnifilar }: { reservas: ReservaMapa[]; onAbrirNoUnifilar?: (chave: string | string[]) => void }) {
  const [busca, setBusca] = useState("");
  const [olt, setOlt] = useState("");
  const olts = [...new Set(reservas.flatMap((r) => r.olts))].sort();
  const semOlt = reservas.some((r) => !r.olts.length);
  const q = busca.trim().toLowerCase();
  const lista = reservas
    .filter((r) => !olt || (olt === "-" ? !r.olts.length : r.olts.includes(olt)))
    .filter((r) => !q || [r.cabo, r.descricao ?? "", ...r.nomes, ...r.olts, `f${String(r.fibra).padStart(2, "0")}`].join(" ").toLowerCase().includes(q));
  if (!reservas.length) {
    return <p className="text-slate-500">Nenhuma fibra marcada como reserva. No Unifilar, clique numa fibra e use <b>◆ Reserva</b> para guardá-la para um projeto.</p>;
  }
  return (
    <div className="space-y-2">
      <select value={olt} onChange={(e) => setOlt(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2 py-1.5" aria-label="OLT">
        <option value="">Todas as OLTs</option>
        {olts.map((o) => <option key={o} value={o}>{o}</option>)}
        {semOlt && <option value="-">Cabo sem sinal (sem OLT)</option>}
      </select>
      <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cabo, caixa, fibra ou observação…" className="w-full rounded-lg border border-slate-200 px-2 py-1.5" />
      <p className="text-[11px] text-slate-500">{lista.length} de {reservas.length} fibra(s) reservada(s). Clique para abrir no Unifilar as caixas das pontas do cabo.</p>
      <ul className="space-y-1.5">
        {lista.map((r) => {
          const cf = corFibra(r.fibra, r.cabo);
          const pontas = r.caixas.length ? [r.caixas[0], r.caixas[r.caixas.length - 1]] : [];
          return (
            <li key={`${chaveCabo(r.cabo)}|${r.fibra}`}>
              <button type="button" disabled={!onAbrirNoUnifilar || !pontas.length} onClick={() => onAbrirNoUnifilar?.([...new Set(pontas)])}
                className="flex w-full items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-2 text-left hover:border-amber-400 hover:bg-amber-50 disabled:opacity-60">
                <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full ring-1 ring-slate-400" style={{ background: cf.hex }} title={cf.nome} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <b className="text-slate-800">F{String(r.fibra).padStart(2, "0")}</b>
                    <span className="rounded bg-amber-500 px-1 text-[9px] font-black text-white">RESERVA</span>
                    <span className="truncate text-slate-600">{curto(semCodigo(r.cabo), 34)}</span>
                  </span>
                  <span className="block truncate text-[11px] text-slate-500">{r.nomes.length ? r.nomes.join(" → ") : "cabo sem caixas"}</span>
                  <span className="block truncate text-[10px] font-semibold text-slate-500">{r.olts.length ? r.olts.join(", ") : "cabo sem sinal"}</span>
                  {r.descricao && <span className="block truncate text-[11px] italic text-slate-600">{r.descricao}</span>}
                </span>
                <span className="shrink-0 self-center text-[11px] font-semibold text-indigo-700">Unifilar →</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
