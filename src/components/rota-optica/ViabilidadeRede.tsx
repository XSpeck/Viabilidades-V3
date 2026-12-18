"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Circle, CircleMarker, MapContainer, Marker, Polyline, Tooltip, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { Cable, Loader2, Search } from "lucide-react";
import { rotuloCabo, type CaboRede } from "@/lib/cabosRede";
import type { CaixaRede } from "@/lib/caixasRede";
import type { ItemCatalogo } from "@/lib/catalogoRede";
import { distanciasAPe, getWalkingRoute } from "@/lib/ctos";
import { interpretarLocalizacao } from "@/lib/localizacao";
import { formatDbm } from "@/lib/rotaOptica";
import { tracadoDoTrecho, type SinalRede } from "@/lib/sinalRede";
import { avaliar, caixasPerto, CONFIG_PADRAO, ordenarAvaliadas, RAIO_PREDIO_M, recortarNoRaio, type Avaliacao, type CaixaPerto, type ConfigViabilidade, type Veredito } from "@/lib/viabilidadeRede";
import { CamadaBase, SeletorCamada, useCamada } from "./CamadasMapa";
import ZoomComCtrl from "./ZoomComCtrl";

/** Quantas CTOs entram na conta da rota a pé (o serviço aceita 16 pontos, um é o cliente) */
const CANDIDATAS = 15;
const MOSTRA = 5;
const CHAVE_CABOS = "rota_optica_viabilidade_cabos";
const COR_REDE = { implantada: "#2563eb", projeto: "#d97706" } as const;
/** A rota a pé e o pino do cliente: cor que não é de cabo (azul, laranja) nem de resultado (verde, âmbar, vermelho) */
const COR_ROTA = "#db2777";
const CHAVE_CONF = "rota_optica_viabilidade_conf";

const COR: Record<Veredito, string> = { atende: "#16a34a", ressalva: "#d97706", conferir: "#64748b", nao: "#dc2626" };
const ROTULO: Record<Veredito, string> = { atende: "Atende", ressalva: "Atende, mas confira", conferir: "Falta cadastro", nao: "Não atende" };
const SELO: Record<Veredito, string> = { atende: "bg-green-100 text-green-800", ressalva: "bg-amber-100 text-amber-800", conferir: "bg-slate-200 text-slate-800", nao: "bg-red-100 text-red-800" };

type Ponto = { lat: number; lon: number };
interface Linha { c: CaixaPerto; av: Avaliacao }

const iconeCliente = L.divIcon({
  className: "", iconSize: [28, 40], iconAnchor: [14, 38],
  html: `<svg width="28" height="40" viewBox="0 0 28 40" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))"><path d="M14 1C7 1 1.5 6.4 1.5 13.3 1.5 22.5 14 39 14 39s12.5-16.5 12.5-25.7C26.5 6.4 21 1 14 1z" fill="${COR_ROTA}" stroke="#fff" stroke-width="2"/><circle cx="14" cy="13.5" r="4.6" fill="#fff"/></svg>`,
});
const iconeCaixa = (n: number, v: Veredito, ativo: boolean) => {
  const t = ativo ? 34 : 26;
  return L.divIcon({
    className: "", iconSize: [t, t], iconAnchor: [t / 2, t / 2],
    html: `<div style="width:${t}px;height:${t}px;border-radius:50%;background:${COR[v]};border:${ativo ? 3 : 2}px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);color:#fff;font:700 ${ativo ? 15 : 12}px system-ui;display:flex;align-items:center;justify-content:center">${n}</div>`,
  });
};

function CliqueNoMapa({ onPonto }: { onPonto: (p: Ponto) => void }) {
  useMapEvents({ click: (e) => onPonto({ lat: e.latlng.lat, lon: e.latlng.lng }) });
  return null;
}

/** Enquadra os pontos quando a consulta muda (chave), não a cada desenho da tela */
function Enquadrar({ pontos, chave }: { pontos: [number, number][]; chave: string }) {
  const map = useMap();
  useEffect(() => {
    // sem animação: um pedido no meio da animação do anterior seria ignorado pelo Leaflet
    if (pontos.length) map.fitBounds(L.latLngBounds(pontos), { padding: [40, 40], maxZoom: 18, animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, chave]);
  return null;
}

function lerConf(): ConfigViabilidade {
  try {
    const v = JSON.parse(window.localStorage.getItem(CHAVE_CONF) ?? "{}");
    const ok = (n: unknown, padrao: number) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : padrao);
    return { folga_m: ok(v.folga_m, CONFIG_PADRAO.folga_m), drop_max_m: ok(v.drop_max_m, CONFIG_PADRAO.drop_max_m) };
  } catch { return CONFIG_PADRAO; }
}

const dia = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : null);

interface Props {
  caixas: CaixaRede[];
  cabos: CaboRede[];
  sinal: SinalRede;
  catalogo: ItemCatalogo[];
  onAbrirNoUnifilar: (chave: string) => void;
}

/**
 * Viabilidade para a equipe de redes, pela rede desenhada: um ponto → as caixas mais perto a pé, com porta
 * livre e sinal previsto. Só consulta: não grava nada e não mexe na viabilidade do comercial.
 */
export default function ViabilidadeRede({ caixas, cabos, sinal, catalogo, onAbrirNoUnifilar }: Props) {
  const [camada, setCamada] = useCamada();
  const [conf, setConfEstado] = useState<ConfigViabilidade>(lerConf);
  /** Por onde a fibra passa (preferência guardada neste aparelho) */
  const [verCabos, setVerCabosEstado] = useState(() => { try { return window.localStorage.getItem(CHAVE_CABOS) !== "nao"; } catch { return true; } });
  const setVerCabos = (v: boolean) => {
    setVerCabosEstado(v);
    try { window.localStorage.setItem(CHAVE_CABOS, v ? "sim" : "nao"); } catch { /* sem guardar */ }
  };
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [todas, setTodas] = useState(false);
  /** A consulta: o ponto e a distância a pé até cada candidata (null = sem rota) */
  const [consulta, setConsulta] = useState<{ ponto: Ponto; n: number; ruas: Map<string, number | null> } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [rota, setRota] = useState<{ id: string; pts: [number, number][]; reta: boolean } | null>(null);
  const pedido = useRef(0);

  const perdaModelo = useMemo(() => {
    const m = new Map(catalogo.map((i) => [i.id, i.perda_db]));
    return (id?: string) => (id ? m.get(id) : undefined);
  }, [catalogo]);

  const setConf = (c: ConfigViabilidade) => {
    setConfEstado(c);
    try { window.localStorage.setItem(CHAVE_CONF, JSON.stringify(c)); } catch { /* sem guardar */ }
  };

  const linhas = useMemo<Linha[]>(() => {
    if (!consulta) return [];
    return ordenarAvaliadas(
      caixasPerto(consulta.ponto, caixas, sinal, perdaModelo)
        .filter((c) => consulta.ruas.has(c.chave))
        .map((c) => {
          if (c.tipo === "cdoi") return { c, av: avaliar(c, 0, conf) };
          const rua = consulta.ruas.get(c.chave) ?? null;
          // rota absurda (mais de 5× a reta) é erro do mapa de ruas: fica a linha reta, com aviso
          const estimada = rua === null || rua > Math.max(c.reta_m, 20) * 5;
          return { c, av: avaliar(c, estimada ? c.reta_m : Math.max(rua, c.reta_m), conf, estimada) };
        }),
    );
  }, [consulta, caixas, sinal, perdaModelo, conf]);
  const visiveis = todas ? linhas : linhas.slice(0, MOSTRA);
  const ativa = linhas.find((l) => l.c.chave === sel) ?? linhas[0];
  const melhor = linhas[0];
  const maisPerto = linhas.length ? Math.min(...linhas.map((l) => l.av.drop_m)) : 0;
  const resumo = !melhor ? ""
    : maisPerto > conf.drop_max_m ? `Nenhuma caixa ao alcance: a mais perto pede ${maisPerto} m de drop.`
    : melhor.av.veredito === "nao" ? "Nenhuma caixa perto serve. Veja o motivo em cada uma."
    : melhor.av.veredito === "conferir" ? "Há caixa perto, mas falta desenhar no Diagrama para saber da vaga e do sinal."
    : `${melhor.c.nome} · drop de ${melhor.av.drop_m} m`;

  async function consultar(ponto: Ponto) {
    const n = ++pedido.current;
    setErro(false); setBuscando(true); setTodas(false); setSel(null); setRota(null); setConsulta(null);
    const perto = caixasPerto(ponto, caixas, sinal, perdaModelo);
    const ctos = perto.filter((c) => c.tipo === "cto").slice(0, CANDIDATAS);
    const dist = await distanciasAPe(ponto.lat, ponto.lon, ctos);
    if (n !== pedido.current) return;
    const ruas = new Map<string, number | null>(ctos.map((c, i) => [c.chave, dist?.[i] ?? null]));
    for (const c of perto) if (c.tipo === "cdoi" && c.reta_m <= RAIO_PREDIO_M) ruas.set(c.chave, 0);
    setConsulta({ ponto, n, ruas });
    setBuscando(false);
  }

  function procurar() {
    const r = interpretarLocalizacao(texto);
    if (!r) { setErro(true); return; }
    void consultar({ lat: r.lat, lon: r.lon });
  }

  // o desenho do caminho só da caixa escolhida (um pedido por vez ao serviço de rotas)
  const alvo = consulta && ativa && ativa.c.tipo === "cto" ? ativa.c : null;
  const idRota = alvo && consulta ? `${consulta.n}|${alvo.chave}` : null;
  useEffect(() => {
    if (!idRota || !alvo || !consulta) return;
    let vivo = true;
    void getWalkingRoute(consulta.ponto.lat, consulta.ponto.lon, alvo.lat, alvo.lon, alvo.reta_m).then((r) => {
      if (vivo) setRota({ id: idRota, pts: r.geometry, reta: r.isStraightLine });
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idRota]);

  /** Os cabos em volta do local, até o drop máximo; o de dentro do prédio não tem lugar na rua e fica de fora */
  const tracados = useMemo(() => {
    if (!consulta || !verCabos) return [];
    const elDe = new Map(caixas.map((c) => [c.chave, c]));
    return cabos.flatMap((c) => (c.caminho ?? []).slice(1).flatMap((_, t) => {
      return recortarNoRaio(tracadoDoTrecho(c, t, elDe), consulta.ponto, conf.drop_max_m)
        .map((l, k) => ({ id: `${c.chave}|${t}|${k}`, nome: rotuloCabo(c.nome, 40), projeto: c.situacao === "projeto", pts: l.map((p) => [p.lat, p.lon] as [number, number]) }));
    })).sort((a, b) => Number(a.projeto) - Number(b.projeto)); // o projeto por cima do implantado na mesma rua
  }, [cabos, caixas, consulta, verCabos, conf.drop_max_m]);

  const base = useMemo(
    () => caixas.filter((c) => (c.tipo === "cto" || c.tipo === "cdoi") && c.lat !== undefined && c.lon !== undefined).map((c) => [c.lat!, c.lon!] as [number, number]),
    [caixas],
  );
  const enquadra: [number, number][] = consulta
    ? [[consulta.ponto.lat, consulta.ponto.lon], ...visiveis.map((l) => [l.c.lat, l.c.lon] as [number, number])]
    : base;

  const numero = (rot: string, campo: keyof ConfigViabilidade) => (
    <label className="flex items-center gap-1 text-xs text-slate-600">
      {rot}
      <input type="number" min={0} step={10} value={conf[campo]}
        onChange={(e) => setConf({ ...conf, [campo]: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
        className="w-16 rounded-md border border-slate-300 px-1.5 py-1 text-right tabular-nums" /> m
    </label>
  );

  return (
    <div className="space-y-2">
      <form onSubmit={(e) => { e.preventDefault(); procurar(); }} className="flex flex-wrap items-center gap-2">
        <input value={texto} onChange={(e) => { setTexto(e.target.value); setErro(false); }} aria-label="Local do cliente"
          placeholder="Coordenada, Plus Code ou link do Maps"
          className={`min-w-0 flex-1 basis-64 rounded-lg border px-3 py-2 text-sm outline-none focus:border-indigo-400 ${erro ? "border-red-400" : "border-slate-300"}`} />
        <button type="submit" disabled={buscando} className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
          {buscando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Consultar
        </button>
        {numero("Folga do drop", "folga_m")}
        {numero("Drop máximo", "drop_max_m")}
      </form>
      <p className={`text-xs ${erro ? "text-red-600" : "text-slate-500"}`}>
        {erro ? "Não entendi o local. Ex.: -28.6951, -49.3737 ou um Plus Code." : "Ou clique no mapa, na casa do cliente. É só consulta: nada é gravado e nenhuma porta fica reservada."}
      </p>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="relative">
          <MapContainer center={base[0] ?? [-28.6775, -49.3696]} zoom={14} maxZoom={20} scrollWheelZoom={false} className="z-0 h-[520px] w-full rounded-xl">
            <CamadaBase camada={camada} />
            <ZoomComCtrl />
            <CliqueNoMapa onPonto={(p) => { setTexto(`${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`); void consultar(p); }} />
            <Enquadrar pontos={enquadra} chave={consulta ? `c${consulta.n}` : "inicio"} />
            {verCabos && consulta && <Circle center={[consulta.ponto.lat, consulta.ponto.lon]} radius={conf.drop_max_m} pathOptions={{ color: "#475569", weight: 1.5, opacity: 0.7, dashArray: "4 6", fillOpacity: 0.04 }} interactive={false} />}
            {tracados.map((t) => (
              <Polyline key={`${t.id}|${t.projeto}`} positions={t.pts} pathOptions={{ color: t.projeto ? COR_REDE.projeto : COR_REDE.implantada, weight: 4, opacity: 0.85, dashArray: t.projeto ? "2 8" : undefined }}>
                <Tooltip sticky>{t.nome} · {t.projeto ? "projeto" : "implantado"}</Tooltip>
              </Polyline>
            ))}
            {base.map((p, i) => <CircleMarker key={i} center={p} radius={4} pathOptions={{ color: "#fff", weight: 1, fillColor: "#334155", fillOpacity: 0.8 }} interactive={false} />)}
            {rota && rota.id === idRota && (
              <Fragment key={rota.id}>
                <Polyline positions={rota.pts} pathOptions={{ color: "#fff", weight: 9, opacity: 0.9 }} interactive={false} />
                <Polyline positions={rota.pts} pathOptions={{ color: COR_ROTA, weight: 5, opacity: 1, dashArray: rota.reta ? "6 8" : undefined }} interactive={false} />
              </Fragment>
            )}
            {visiveis.map((l, i) => (
              <Marker key={l.c.chave} position={[l.c.lat, l.c.lon]} icon={iconeCaixa(i + 1, l.av.veredito, l === ativa)} zIndexOffset={l === ativa ? 1000 : 0}
                eventHandlers={{ click: () => setSel(l.c.chave) }}>
                <Tooltip direction="top" offset={[0, -14]}>{l.c.nome}</Tooltip>
              </Marker>
            ))}
            {consulta && <Marker position={[consulta.ponto.lat, consulta.ponto.lon]} icon={iconeCliente} zIndexOffset={2000} interactive={false} />}
          </MapContainer>
          <div className="absolute right-2 top-2 z-[500] flex flex-col items-end gap-1.5">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setVerCabos(!verCabos)} aria-pressed={verCabos} title="Por onde a fibra passa em volta do local, até o drop máximo"
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold shadow ${verCabos ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300 bg-white/95 text-slate-700 hover:bg-slate-100"}`}>
                <Cable className="h-3.5 w-3.5" /> Cabos
              </button>
              <SeletorCamada valor={camada} onMudar={setCamada} />
            </div>
            {verCabos && consulta && !tracados.length && <p className="rounded-lg bg-white/95 px-2 py-1 text-[11px] font-medium text-slate-700 shadow">Nenhum cabo a até {conf.drop_max_m} m</p>}
            {verCabos && tracados.length > 0 && (
              <div className="flex gap-3 rounded-lg bg-white/95 px-2 py-1 text-[11px] font-medium text-slate-700 shadow">
                <span className="flex items-center gap-1"><span className="w-5 border-t-4" style={{ borderColor: COR_ROTA }} /> Rota a pé</span>
                <span className="flex items-center gap-1"><span className="w-5 border-t-4" style={{ borderColor: COR_REDE.implantada }} /> Implantado</span>
                <span className="flex items-center gap-1"><span className="w-5 border-t-4 border-dotted" style={{ borderColor: COR_REDE.projeto }} /> Projeto</span>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2" aria-live="polite">
          {buscando && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Medindo a distância a pé…</p>}
          {!buscando && !consulta && <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">Informe o local para ver as caixas mais perto, com vaga e sinal previsto.</p>}
          {consulta && !melhor && <p className="rounded-xl border border-slate-200 p-4 text-sm text-slate-600">Nenhuma CTO com lugar no mapa.</p>}
          {consulta && melhor && (
            <div className={`rounded-xl p-3 ${SELO[melhor.av.veredito]}`}>
              <p className="text-lg font-bold">{ROTULO[melhor.av.veredito]}</p>
              <p className="text-sm">{resumo}</p>
            </div>
          )}
          {visiveis.map((l, i) => (
            <div key={l.c.chave} className={`rounded-xl border bg-white p-2.5 text-xs ${l === ativa ? "border-indigo-400 ring-1 ring-indigo-300" : "border-slate-200"}`}>
              <button type="button" onClick={() => setSel(l.c.chave)} className="block w-full text-left">
                <span className="flex items-center gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: COR[l.av.veredito] }}>{i + 1}</span>
                  <b className="min-w-0 flex-1 truncate text-sm text-slate-800" title={l.c.nome}>{l.c.nome}</b>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 font-semibold ${SELO[l.av.veredito]}`}>{ROTULO[l.av.veredito]}</span>
                </span>
                {l.c.predio && <span className="mt-0.5 block text-slate-500">Prédio {l.c.predio}</span>}
                <span className="mt-1.5 grid grid-cols-3 gap-1 text-slate-500">
                  <span>Drop<b className="block text-sm text-slate-800">{l.av.drop_m} m</b></span>
                  <span>Portas livres<b className="block text-sm text-slate-800">{l.c.total ? `${l.c.livres} de ${l.c.total}` : "—"}</b></span>
                  <span>Sinal previsto<b className="block text-sm text-slate-800">{l.av.ont !== undefined ? formatDbm(l.av.ont) : "—"}</b></span>
                </span>
                {l.av.motivos.length > 0 && <span className="mt-1 block font-medium text-slate-700">{l.av.motivos.join(" · ")}</span>}
              </button>
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="min-w-0 truncate">{[l.c.pon, dia(l.c.atualizado_em) && `caixa alterada em ${dia(l.c.atualizado_em)}`].filter(Boolean).join(" · ")}</span>
                <button type="button" onClick={() => onAbrirNoUnifilar(l.c.chave)} className="shrink-0 font-semibold text-indigo-700 hover:underline">Abrir no Diagrama</button>
              </div>
            </div>
          ))}
          {linhas.length > MOSTRA && (
            <button type="button" onClick={() => setTodas(!todas)} className="text-xs font-semibold text-indigo-700 hover:underline">
              {todas ? "Mostrar menos" : `Ver mais ${linhas.length - MOSTRA}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
