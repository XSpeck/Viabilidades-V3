"use client";

// =====================
// Mapa da rede livre: onde as coisas estão e por onde o cabo passa.
// Coloca elemento (OLT, DIO, CEO, CT, HUB, CTO, CDOI), desenha cabo de caixa em caixa (passando pelas do meio),
// põe caixa em cima de um cabo, arrasta, apaga. O que liga em quê é no Unifilar; o sinal aparece sozinho.
// =====================
import IrParaCoordenada from "@/components/mapa/IrParaCoordenada";
import EtiquetasCabos, { textoEtiquetaCabo } from "@/components/mapa/EtiquetasCabos";
import { interpretarLocalizacao } from "@/lib/localizacao";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, Tooltip, useMap, useMapEvents, ZoomControl } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { Activity, ArrowLeftRight, AlertTriangle, Cable, Crosshair, Download, Eye, Filter, Gauge, Hand, Home, Loader2, MapPin, Maximize2, Minimize2, MousePointer2, Network, Pencil, Scissors, Search, Tags, Trash2, Undo2, Users, X, Zap } from "lucide-react";
import { caminhoDoCliente, COR_FAIXA, DIFERENCA_ALERTA, faixaOnt, ondeEstaCliente, sinalDoCliente, TEXTO_FAIXA, type SinalCliente } from "@/lib/clienteSinal";
import ZoomComCtrl from "./ZoomComCtrl";
import { CamadaBase, SeletorCamada, useCamada } from "./CamadasMapa";
import { iconeSvg } from "./IconesRede";
import { chaveCabo, comCodigo, excluirCabo, rotuloCabo, proximoCodigoCabo, salvarCabo, type CaboRede, type TrechoCaboRede } from "@/lib/cabosRede";
import { excluirCaixa, idCaixa, portasFinais, salvarCaixa, type AdaptadorDio, type CaixaRede, type SituacaoRede } from "@/lib/caixasRede";
import { posicionarCliente, type ClienteRede } from "@/lib/clientesRede";
import { excluirPredio } from "@/lib/prediosRede";
import { gerarKmlRede, nomeArquivoKml } from "@/lib/exportarKml";
import { COR_CAPACIDADE, corCapacidade } from "@/lib/corCabo";
import type { ItemCatalogo } from "@/lib/catalogoRede";
import { confirmar } from "@/lib/dialogo";
import { caboComCaixaMovida, caboInvertido, cabosPertoDaCaixa, caixaComCaboInvertido, caixaSemCabo, cortarTrechoNaCaixa, metrosDoTrecho, proximoCodigoElemento, tirarCaixaDoCabo, TIPOS_TROCAVEIS, trocarTipoCaixa } from "@/lib/redeLivre";
import { corFibra, distanciaMetros, formatDbm, formatMetros, TIPO_ELEMENTO_LABEL, type TipoElementoRota } from "@/lib/rotaOptica";
import { calcularSinal, tracadoDoTrecho, type SinalRede } from "@/lib/sinalRede";
import { CSS_MODO_ANIMACAO, SeletorAnimacao, useModoAnimacao } from "./ModoAnimacao";
import { dbmCurto, nomeCurto, resumoPons } from "@/lib/textoCompleto";
import { COR_NIVEL, COR_OCUPACAO, faixaOcupacao, nivelPotencia } from "@/lib/analiseRede";

type Pt = { lat: number; lon: number };
const TIPOS: TipoElementoRota[] = ["olt", "dio", "ceo", "ct", "hub", "cto", "cdoi", "predio"];
/** O que se desenha direto no mapa: o DIO entra pela Estação (OLT + DIO) e a CDOI pelo Prédio */
const PALETA: TipoElementoRota[] = ["olt", "ceo", "ct", "hub", "cto", "predio"];
/** Grupo do filtro: o DIO vai com a Estação e a CDOI com o Prédio */
const grupoFiltro = (t?: TipoElementoRota) => (t === "dio" ? "olt" : t === "cdoi" ? "predio" : t ?? "");
const rotuloPaleta = (t: TipoElementoRota) => (t === "olt" ? "Estação" : t === "cdoi" ? "CDOI" : t === "predio" ? "Prédio" : t.toUpperCase());
type Ferramenta = "navegar" | "cabo" | "romper" | TipoElementoRota;
/** Portas de atendimento de uma caixa: usadas (cliente ou ramal), clientes e total */
type Ocupacao = { u: number; cli: number; t: number };

interface Props {
  caixas: CaixaRede[];
  cabos: CaboRede[];
  catalogo: ItemCatalogo[];
  sinal: SinalRede;
  usuario: string;
  onCaixa: (c: CaixaRede) => void;
  onCaixaFora: (chave: string) => void;
  onCabo: (c: CaboRede) => void;
  onCaboFora: (chave: string) => void;
  onAbrirNoUnifilar?: (chave: string) => void;
  /** Prédio: blocos, andares e as CDOIs de cada andar */
  onAbrirPredio?: (chave: string) => void;
  /** Clientes do cadastro (nome de quem está em cada porta) */
  clientes?: ClienteRede[];
  /** Cliente que mudou (posição da casa, drop) */
  onClientes?: (c: ClienteRede[]) => void;
  /** Pedido de outra tela para mostrar um cliente; n muda a cada pedido */
  clienteFoco?: { id: string; n: number } | null;
  /** Caixa ou cabo para mostrar (vindo do Unifilar): fica escolhido, com zoom nele */
  foco?: { k: "el" | "cabo"; chave: string; n: number } | null;
}

/** Casa do cliente: cor pela potência na ONT, aviso quando a medida foge da conta, vermelho quando cai */
function iconeCasa(cor: string, sel: boolean, alerta: boolean, caiu: boolean) {
  const t = sel ? 30 : 22;
  const c = caiu ? "#dc2626" : cor;
  return L.divIcon({
    className: "", iconSize: [t, t], iconAnchor: [t / 2, t / 2],
    html: `<div style="position:relative;width:${t}px;height:${t}px">${caiu || sel ? `<span class="fh-pulso" style="position:absolute;inset:-3px;border-radius:9999px;border:2px solid ${c}"></span>` : ""}<div style="width:${t}px;height:${t}px;border-radius:9999px;background:${c};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center"><svg width="${t * 0.6}" height="${t * 0.6}" viewBox="0 0 24 24" fill="#fff"><path d="M12 3 2 11h3v9h5v-6h4v6h5v-9h3z"/></svg></div>${alerta ? `<span style="position:absolute;right:-5px;top:-5px;width:12px;height:12px;border-radius:9999px;background:#f59e0b;border:1.5px solid #fff;color:#fff;font:900 9px/10px system-ui;text-align:center">!</span>` : ""}</div>`,
  });
}

/** Localizador: a mira em cima do que foi achado */
const iconeMira = L.divIcon({
  className: "", iconSize: [64, 64], iconAnchor: [32, 32],
  html: `<div class="fh-mira" style="position:relative;width:64px;height:64px;pointer-events:none"><span style="position:absolute;inset:0;border-radius:9999px;border:3px solid #6366f1;box-shadow:0 0 0 3px rgba(255,255,255,.85),0 0 18px #6366f1"></span><span style="position:absolute;left:50%;top:-10px;bottom:-10px;width:2px;margin-left:-1px;background:linear-gradient(#6366f1 0 14px,transparent 14px calc(100% - 14px),#6366f1 calc(100% - 14px))"></span><span style="position:absolute;top:50%;left:-10px;right:-10px;height:2px;margin-top:-1px;background:linear-gradient(90deg,#6366f1 0 14px,transparent 14px calc(100% - 14px),#6366f1 calc(100% - 14px))"></span></div>`,
});
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Tela cheia: o mapa se ajusta ao tamanho novo e a roda do mouse passa a dar zoom direto */
function AjustarTela({ cheia }: { cheia: boolean }) {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 60);
    if (cheia) map.scrollWheelZoom.enable(); else map.scrollWheelZoom.disable();
    return () => clearTimeout(t);
  }, [map, cheia]);
  return null;
}

function IrPara({ p, n, area }: { p: Pt | null; n: number; area?: Pt[] }) {
  const map = useMap();
  useEffect(() => {
    // cabo: enquadra o traçado inteiro; caixa ou cliente: chega perto do ponto
    if (area && area.length >= 2) map.flyToBounds(L.latLngBounds(area.map((q) => [q.lat, q.lon] as [number, number])), { padding: [60, 60], maxZoom: 19, duration: 0.6 });
    else if (p) map.flyTo([p.lat, p.lon], Math.max(map.getZoom(), 18), { duration: 0.6 });
  }, [map, p, n, area]);
  return null;
}

/** Cor do cabo pela quantidade de fibras (botão "Fibras" do mapa). Capacidade fora da lista usa a menor de baixo. */
export { COR_CAPACIDADE, corCapacidade };

/** Ícone do elemento: com sinal, um pulso na cor da potência (sem o número: a caixa tem várias fibras); sem sinal, apagado */
function icone(tipo: TipoElementoRota, ativo: boolean, aceso: boolean, pot?: number, nome?: string,
  extra: { falha?: boolean; ocup?: Ocupacao | null; porOcupacao?: boolean; dios?: number; projeto?: boolean } = {}) {
  const tam = ativo ? 40 : 32;
  const corOcup = extra.ocup ? COR_OCUPACAO[faixaOcupacao(extra.ocup.u, extra.ocup.t)] : "#94a3b8";
  const cor = extra.falha ? "#dc2626" : extra.porOcupacao ? corOcup : aceso ? COR_NIVEL[nivelPotencia(pot)] : "#94a3b8";
  if (extra.falha) aceso = true;
  const barra = extra.ocup
    ? `<span style="position:absolute;left:50%;top:${tam + 1}px;transform:translateX(-50%);display:flex;align-items:center;gap:3px;white-space:nowrap;padding:1px 4px;border-radius:6px;background:rgba(255,255,255,.92);box-shadow:0 1px 2px rgba(0,0,0,.3);font:700 8.5px/11px system-ui,sans-serif;color:#0f172a"><span style="display:inline-block;width:22px;height:5px;border-radius:3px;background:#e2e8f0;overflow:hidden"><span style="display:block;height:100%;width:${Math.round((extra.ocup.u / Math.max(1, extra.ocup.t)) * 100)}%;background:${corOcup}"></span></span>${extra.ocup.u}/${extra.ocup.t}</span>`
    : "";
  const alerta = !extra.falha && aceso && pot !== undefined && nivelPotencia(pot) === "abaixo"
    ? `<span title="Abaixo de −27 dBm" style="position:absolute;left:-6px;top:-6px;width:15px;height:15px;border-radius:9999px;background:#dc2626;color:#fff;border:2px solid #fff;font:900 9px/11px system-ui,sans-serif;text-align:center">!</span>`
    : "";
  const estacao = extra.dios
    ? `<span title="Estação: OLT + ${extra.dios} DIO" style="position:absolute;right:-14px;bottom:-6px;padding:0 4px;border-radius:6px;background:#1e293b;color:#e2e8f0;border:1.5px solid #fff;font:800 8.5px/12px system-ui,sans-serif;white-space:nowrap">+${extra.dios} DIO</span>`
    : "";
  const rotulo = nome
    ? `<span style="position:absolute;left:50%;top:${tam + (extra.ocup ? 15 : 2)}px;transform:translateX(-50%);white-space:nowrap;padding:1px 6px;border-radius:6px;background:rgba(15,23,42,.82);color:#f8fafc;font:600 10px/14px system-ui,sans-serif">${nome.replace(/</g, "&lt;")}</span>`
    : "";
  // projeto (ainda não implantado): anel tracejado âmbar e um "P"
  const projeto = extra.projeto
    ? `<span style="position:absolute;inset:-5px;border-radius:9999px;border:2px dashed #f59e0b"></span><span title="Projeto (não implantado)" style="position:absolute;right:-7px;top:-7px;width:15px;height:15px;border-radius:9999px;background:#f59e0b;color:#fff;border:2px solid #fff;font:900 8.5px/11px system-ui,sans-serif;text-align:center">P</span>`
    : "";
  const pulso = aceso ? `<span class="fh-pulso" style="position:absolute;inset:-6px;border-radius:9999px;border:3px solid ${cor}"></span>` : "";
  const brilho = ativo ? "filter:drop-shadow(0 0 8px #facc15) drop-shadow(0 0 2px #facc15);" : aceso ? "filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));" : "filter:grayscale(1) drop-shadow(0 1px 1px rgba(0,0,0,.25));opacity:.6;";
  return L.divIcon({
    className: "",
    iconSize: [tam, tam],
    iconAnchor: [tam / 2, tam / 2],
    html: `<div style="position:relative;width:${tam}px;height:${tam}px">${pulso}<div style="position:relative;width:${tam}px;height:${tam}px;${extra.falha ? "filter:drop-shadow(0 0 6px #dc2626);" : brilho}transition:transform .15s${extra.projeto ? ";opacity:.75" : ""}">${iconeSvg(tipo, tam)}</div>${projeto}${alerta}${barra}${estacao}${rotulo}</div>`,
  });
}

/** Implantada (já na rua) ou projeto (ainda no papel) */
function SeletorSituacao({ valor, disabled, onTrocar }: { valor?: SituacaoRede; disabled: boolean; onTrocar: (v: SituacaoRede) => void }) {
  const atual = valor ?? "implantada";
  return (
    <div className="flex items-center gap-1" title={disabled ? "Mude em Editar" : "Rede já na rua ou ainda de projeto"}>
      {(["implantada", "projeto"] as const).map((k) => (
        <button key={k} type="button" disabled={disabled} onClick={() => onTrocar(k)}
          className={`flex-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${atual === k ? (k === "projeto" ? "border-amber-500 bg-amber-500 text-white" : "border-emerald-600 bg-emerald-600 text-white") : "border-slate-200 text-slate-600 enabled:hover:bg-slate-100"} disabled:cursor-default ${disabled && atual !== k ? "opacity-50" : ""}`}>
          {k === "implantada" ? "Implantada" : "Projeto"}
        </button>
      ))}
    </div>
  );
}

/** Animações do mapa (luz correndo no cabo, pulso das caixas acesas, painel entrando) */
const ESTILO_ANIMACAO = `
@keyframes fh-fluxo { to { stroke-dashoffset: -30; } }
.fh-fluxo { stroke-dasharray: 3 12; animation: fh-fluxo 1.2s linear infinite; }
@keyframes fh-pulso { 0% { transform: scale(.7); opacity: .75; } 100% { transform: scale(1.7); opacity: 0; } }
.fh-pulso { animation: fh-pulso 2s ease-out infinite; }
@keyframes fh-entra { from { opacity: 0; transform: translateY(8px) scale(.98); } to { opacity: 1; transform: none; } }
.fh-entra { animation: fh-entra .2s ease-out; }
@keyframes fh-mira { 0% { transform: scale(1.6); opacity: 0; } 30% { transform: scale(1); opacity: 1; } 70% { transform: scale(1); opacity: 1; } 100% { transform: scale(.9); opacity: .85; } }
.fh-mira { animation: fh-mira 1.4s ease-out; }
@media (prefers-reduced-motion: reduce) { .fh-fluxo, .fh-pulso, .fh-mira { animation: none; } }
`;
/** Curva do cabo (arrasta) e o "+" para inserir uma curva no meio de um segmento */
const iconeCurva = L.divIcon({ className: "", iconSize: [14, 14], iconAnchor: [7, 7], html: `<div style="width:14px;height:14px;border-radius:9999px;background:#fff;border:3px solid #4f46e5;box-shadow:0 1px 3px rgba(0,0,0,.4);cursor:grab"></div>` });
const iconeMais = L.divIcon({ className: "", iconSize: [14, 14], iconAnchor: [7, 7], html: `<div style="width:14px;height:14px;border-radius:9999px;background:rgba(79,70,229,.85);color:#fff;font:800 11px/13px system-ui,sans-serif;text-align:center;box-shadow:0 1px 2px rgba(0,0,0,.35);cursor:copy">+</div>` });
/** Onde o cabo rompeu */
const iconeRompeu = L.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, 15], html: `<div style="position:relative;width:30px;height:30px"><span class="fh-pulso" style="position:absolute;inset:-4px;border-radius:9999px;border:3px solid #dc2626"></span><div style="width:30px;height:30px;border-radius:9999px;background:#dc2626;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;color:#fff;font:900 16px/16px system-ui">⚡</div></div>` });
const iconePonto = L.divIcon({ className: "", iconSize: [10, 10], iconAnchor: [5, 5], html: `<div style="width:10px;height:10px;border-radius:9999px;background:#fff;border:2px solid #f97316"></div>` });

/** Guarda o mapa do Leaflet numa ref (para medir em pixels fora dos componentes do mapa) */
function GuardarMapa({ onMapa }: { onMapa: (m: L.Map | null) => void }) {
  const map = useMap();
  useEffect(() => { onMapa(map); return () => onMapa(null); }, [map, onMapa]);
  return null;
}
/** Distância em pixels do ponto ao segmento a-b */
function distSeg(p: L.Point, a: L.Point, b: L.Point): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const k = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + k * dx), p.y - (a.y + k * dy));
}

function Cliques({ onClicar }: { onClicar: (p: Pt) => void }) {
  useMapEvents({ click: (e) => onClicar({ lat: e.latlng.lat, lon: e.latlng.lng }) });
  return null;
}
function Enquadrar({ pts }: { pts: [number, number][] }) {
  const map = useMap();
  const feito = useRef(false);
  useEffect(() => {
    if (feito.current || !pts.length) return;
    feito.current = true;
    if (pts.length === 1) map.setView(pts[0], 17);
    else map.fitBounds(L.latLngBounds(pts), { padding: [40, 40] });
  }, [map, pts]);
  return null;
}

export default function EditorRede({ caixas, cabos, catalogo, sinal, usuario, onCaixa, onCaixaFora, onCabo, onCaboFora, onAbrirNoUnifilar, onAbrirPredio, clientes = [], onClientes, clienteFoco, foco }: Props) {
  const [camada, setCamada] = useCamada();
  const [ferr, setFerr] = useState<Ferramenta>("navegar");
  /** Modo edição: só nele dá para arrastar, desenhar e gravar (no modo ver, nada se mexe sem querer) */
  const [editando, setEditando] = useState(false);
  const [sel, setSel] = useState<{ k: "el" | "cabo"; chave: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  /** Elemento novo esperando nome (e, se em cima de um cabo, qual trecho ele parte) */
  /** Mapa em tela cheia (melhor para desenhar); Esc sai */
  const [cheia, setCheia] = useState(false);
  useEffect(() => {
    if (!cheia) return;
    const t = (e: KeyboardEvent) => { if (e.key === "Escape") setCheia(false); };
    window.addEventListener("keydown", t);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", t); document.body.style.overflow = ""; };
  }, [cheia]);
  const [novo, setNovo] = useState<{ tipo: TipoElementoRota; p: Pt; nome: string; codigo: string; equip: string; equipDio?: string; noCabo?: { chave: string; t: number } } | null>(null);
  /** Cabo sendo desenhado: caixas por onde passa, as curvas de cada trecho e as do trecho atual */
  const [desenho, setDesenho] = useState<{ caminho: string[]; trechos: Pt[][]; atual: Pt[] } | null>(null);
  const [tipoCabo, setTipoCabo] = useState("");
  /** Desenhando cabo e clicou numa estação: escolher de qual DIO o cabo sai (ou em qual chega) */
  const [escolhaDio, setEscolhaDio] = useState<string | null>(null);
  /** Mostrar o nome de cada elemento embaixo do ícone */
  const [nomes, setNomes] = useState(false);
  /** Código de cada cabo escrito em cima do traçado (preferência guardada neste aparelho) */
  const [codigosCabo, setCodigosCabo] = useState(() => typeof window === "undefined" || window.localStorage.getItem("fh_mapa_codigos_cabo") !== "nao");
  useEffect(() => { try { window.localStorage.setItem("fh_mapa_codigos_cabo", codigosCabo ? "sim" : "nao"); } catch { /* sem guardar */ } }, [codigosCabo]);
  const mapaRef = useRef<L.Map | null>(null);
  const guardarMapa = useCallback((m: L.Map | null) => { mapaRef.current = m; }, []);
  /** Cabos desenhados um em cima do outro no ponto clicado: a lista para escolher */
  const [escolhaCabo, setEscolhaCabo] = useState<{ x: number; y: number; p: Pt; lista: { c: CaboRede; t: number }[] } | null>(null);
  /** Cor do cabo: pela quantidade de fibras (padrão) ou pelo nível do sinal */
  const [corPorFibras, setCorPorFibras] = useState(() => typeof window === "undefined" || window.localStorage.getItem("fh_mapa_cor_cabo") !== "sinal");
  useEffect(() => { try { window.localStorage.setItem("fh_mapa_cor_cabo", corPorFibras ? "fibras" : "sinal"); } catch { /* sem guardar */ } }, [corPorFibras]);
  /** Mostrar a rede implantada e a de projeto */
  const [verSituacao, setVerSituacao] = useState({ implantada: true, projeto: true });
  const situacaoVisivel = (x?: { situacao?: string }) => (x?.situacao === "projeto" ? verSituacao.projeto : verSituacao.implantada);
  const [modoAnim] = useModoAnimacao();
  /** Simulador: o trecho de cabo que rompeu (e onde) */
  const [rompido, setRompido] = useState<{ chave: string; nome: string; t: number; p: Pt } | null>(null);
  /** Pintar os elementos pela potência ou pela ocupação das portas */
  const [porOcupacao, setPorOcupacao] = useState(false);
  /** Camada dos clientes (casa + drop) */
  const [verClientes, setVerClientes] = useState(true);
  /** Busca/localizador e filtros (tipos escondidos, só uma PON) */
  const [busca, setBusca] = useState("");
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [mira, setMira] = useState<{ p: Pt; n: number } | null>(null);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [tiposOcultos, setTiposOcultos] = useState<Set<string>>(new Set());
  const [filtroPon, setFiltroPon] = useState("");
  /** Cliente escolhido no mapa e o que espera o clique para pôr a casa */
  const [cliSel, setCliSel] = useState<string | null>(null);
  const [posicionando, setPosicionando] = useState<string | null>(null);
  const [voo, setVoo] = useState<{ p: Pt | null; n: number; area?: Pt[] }>({ p: null, n: 0 });
  // pedido de outra tela (cadastro de clientes): mostra o cliente; sem casa no mapa, espera o clique
  const [focoVisto, setFocoVisto] = useState<number | null>(null);
  if (clienteFoco && clienteFoco.n !== focoVisto) {
    setFocoVisto(clienteFoco.n);
    const c = clientes.find((x) => x.id === clienteFoco.id);
    setCliSel(clienteFoco.id);
    setFerr("navegar");
    setSel(null);
    if (c?.lat !== undefined && c.lon !== undefined) { setPosicionando(null); setVoo((v) => ({ p: { lat: c.lat!, lon: c.lon! }, n: v.n + 1 })); }
    else setPosicionando(clienteFoco.id);
  }

  const elementosTodos = useMemo(() => caixas.filter((c) => c.tipo && c.lat !== undefined && c.lon !== undefined && !c.predio_id), [caixas]);
  const elDe = useMemo(() => new Map(caixas.map((c) => [c.chave, c])), [caixas]);
  /** Tipos de cabo para desenhar: os de rede e o Flat (drop de 1 fibra); o cordão óptico fica de fora (é da estação) */
  const tiposCabo = useMemo(() => catalogo.filter((i) => i.categoria === "cabo" && ((i.capacidade ?? 0) > 1 || i.construcao === "Flat")), [catalogo]);
  const desenhados = useMemo(() => cabos.filter((c) => c.caminho && c.caminho.length >= 2), [cabos]);
  /** Estação: cada DIO ligado por cordão a uma OLT (ou a até 40 m dela) fica junto dela no mapa. DIO → OLT */
  const estacaoDe = useMemo(() => {
    const m = new Map<string, string>();
    const olts = caixas.filter((c) => c.tipo === "olt");
    for (const o of olts) {
      for (const c of cabos) {
        if (c.caminho?.length === 2 && c.caminho[0] === o.chave && (c.capacidade ?? 0) <= 1 && elDe.get(c.caminho[1])?.tipo === "dio") m.set(c.caminho[1], o.chave);
      }
    }
    for (const d of caixas.filter((c) => c.tipo === "dio" && !m.has(c.chave) && c.lat !== undefined && c.lon !== undefined)) {
      const o = olts.find((x) => x.lat !== undefined && x.lon !== undefined && distanciaMetros({ lat: x.lat, lon: x.lon }, { lat: d.lat!, lon: d.lon! }) < 40);
      if (o) m.set(d.chave, o.chave);
    }
    return m;
  }, [caixas, cabos, elDe]);
  /** Para desenhar: o DIO da estação fica no lugar da OLT (os cabos saem dali) */
  const elDeDesenho = useMemo(() => {
    const m = new Map(elDe);
    for (const [d, o] of estacaoDe) { const x = elDe.get(d), oo = elDe.get(o); if (x && oo) m.set(d, { ...x, lat: oo.lat, lon: oo.lon }); }
    return m;
  }, [elDe, estacaoDe]);
  const diosDa = (olt: string) => caixas.filter((c) => estacaoDe.get(c.chave) === olt);
  const elementos = useMemo(() => elementosTodos.filter((c) => !estacaoDe.has(c.chave)), [elementosTodos, estacaoDe]);
  const pts = useMemo<[number, number][]>(() => elementos.map((e) => [e.lat!, e.lon!]), [elementos]);
  const elSel = sel?.k === "el" ? elDe.get(sel.chave) : undefined;
  const [passarDe, setPassarDe] = useState<string | null>(null);
  const opSinal = useMemo(() => ({
    txDe: (o: CaixaRede) => catalogo.find((c) => c.id === o.equipamento_id)?.potencia_tx,
    perdaModelo: (id?: string) => (id ? catalogo.find((c) => c.id === id)?.perda_db : undefined),
  }), [catalogo]);
  /** O sinal com o trecho rompido cortado: o que apaga é o que estava aceso e não está mais */
  const sinalRompido = useMemo(
    () => (rompido ? calcularSinal(caixas, cabos, { ...opSinal, cortes: new Set([`${chaveCabo(rompido.nome)}|${rompido.t}`]) }) : null),
    [rompido, caixas, cabos, opSinal],
  );
  const apagadas = useMemo(
    () => (sinalRompido ? caixas.filter((c) => sinal.caixas.has(c.chave) && !sinalRompido.caixas.has(c.chave)) : []),
    [sinalRompido, sinal, caixas],
  );
  const trechosApagados = useMemo(() => {
    const out = new Set<string>();
    if (sinalRompido) for (const k of sinal.trechos.keys()) if (!sinalRompido.trechos.has(k)) { const [cb, , t] = k.split("|"); out.add(`${cb}|${t}`); }
    return out;
  }, [sinalRompido, sinal]);
  /** Ocupação das portas de atendimento (CTO, CDOI, HUB com splitter) */
  const ocupDe = (c?: CaixaRede): Ocupacao | null => {
    const f = c?.splitters?.length ? portasFinais(c.splitters) : [];
    if (!f.length) return null;
    return { u: f.filter((x) => x.porta.status !== "livre").length, cli: f.filter((x) => x.porta.status === "cliente").length, t: f.length };
  };
  const nomeCliente = (id?: string) => (id ? clientes.find((x) => x.id === id)?.nome : undefined);
  const sinalCli = useMemo(() => {
    const m = new Map<string, SinalCliente>();
    for (const c of clientes) m.set(c.id, sinalDoCliente(c, caixas, sinal, opSinal.perdaModelo));
    return m;
  }, [clientes, caixas, sinal, opSinal]);
  /** Clientes que ficam sem sinal no rompimento simulado */
  const clientesCaidos = useMemo(() => {
    const k = new Set(apagadas.map((x) => x.chave));
    return clientes.filter((c) => { const o = sinalCli.get(c.id)?.onde; return !!o && k.has(o.caixa.chave); });
  }, [apagadas, clientes, sinalCli]);
  /** Onde a CTO do cliente fica no mapa (CDOI de prédio: o prédio) */
  const posCaixa = (c: CaixaRede): Pt | null => {
    const x = elDeDesenho.get(c.chave) ?? c;
    if (x.lat !== undefined && x.lon !== undefined) return { lat: x.lat, lon: x.lon };
    const pr = x.predio_id ? elDe.get(x.predio_id) : undefined;
    return pr?.lat !== undefined && pr.lon !== undefined ? { lat: pr.lat, lon: pr.lon } : null;
  };
  const cliAtual = cliSel ? clientes.find((c) => c.id === cliSel) : undefined;
  /** O caminho da luz até o cliente escolhido (destacado no mapa) */
  const caminhoSel = useMemo(() => {
    const o = cliSel ? sinalCli.get(cliSel)?.onde : null;
    return o ? caminhoDoCliente(o, sinal) : null;
  }, [cliSel, sinalCli, sinal]);

  async function porCasa(id: string, p: Pt) {
    const c = clientes.find((x) => x.id === id);
    if (!c) return;
    const o = ondeEstaCliente(id, caixas);
    const pc = o ? posCaixa(o.caixa) : null;
    // drop: se ainda não tem, a distância da CTO até a casa com 20% de folga (o cabo não vai reto)
    const drop = c.drop_m === undefined && pc ? Math.round(distanciaMetros(pc, p) * 1.2) : undefined;
    setGravando(true);
    try {
      await posicionarCliente(id, p.lat, p.lon, drop, usuario);
      onClientes?.(clientes.map((x) => (x.id === id ? { ...x, lat: p.lat, lon: p.lon, ...(drop !== undefined ? { drop_m: drop } : {}) } : x)));
      setPosicionando(null);
      setCliSel(id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gravar a posição do cliente.");
    } finally { setGravando(false); }
  }
  const caboSel = sel?.k === "cabo" ? cabos.find((c) => c.chave === sel.chave) : undefined;

  /** Fibras acesas num trecho do cabo */
  const acesas = (c: CaboRede, t: number) => {
    const out: number[] = [];
    for (let f = 1; f <= (c.capacidade ?? 12); f++) if (sinal.trechos.has(`${chaveCabo(c.nome)}|${f}|${t}`)) out.push(f);
    return out;
  };

  function trocarModo(ed: boolean) {
    setEditando(ed);
    if (!ed) {
      if (ferr !== "romper") setFerr("navegar");
      setNovo(null);
      setDesenho(null);
      setPosicionando(null);
      setPassarDe(null);
    }
  }

  function escolher(f: Ferramenta) {
    setFerr(f);
    if (f !== "romper") setRompido(null);
    setNovo(null);
    setDesenho(f === "cabo" ? { caminho: [], trechos: [], atual: [] } : null);
    setErro(null);
  }

  function novoElemento(tipo: TipoElementoRota, p: Pt, noCabo?: { chave: string; t: number }) {
    if (tipo === "olt" && noCabo) { setErro("A OLT não fica no meio de um cabo de rede: coloque-a fora do cabo e ligue pelo DIO."); return; }
    const n = caixas.filter((c) => c.tipo === tipo).length + 1;
    setNovo({ tipo, p, nome: `${tipo === "cdoi" ? "CDOI" : tipo === "predio" ? "Ed." : tipo.toUpperCase()} ${n}`, codigo: proximoCodigoElemento(caixas.map((c) => c.codigo)), equip: "",
      ...(tipo === "olt" ? { equipDio: catalogo.find((i) => i.categoria === "dio")?.id ?? "" } : {}), noCabo });
  }

  function clicarMapa(p: Pt) {
    setErro(null);
    setMira(null);
    setBuscaAberta(false);
    setFiltrosAbertos(false);
    if (posicionando) { void porCasa(posicionando, p); return; }
    if (ferr === "cabo") {
      if (!desenho?.caminho.length) { setErro("Comece o cabo clicando numa caixa."); return; }
      setDesenho({ ...desenho, atual: [...desenho.atual, p] });
      return;
    }
    if (ferr === "romper") return;
    if (ferr !== "navegar") { novoElemento(ferr, p); return; }
    setSel(null);
    setCliSel(null);
  }

  /** O cabo em desenho passa a ir até esta caixa (a primeira é de onde ele sai) */
  function acrescentar(chave: string) {
    if (!desenho) return;
    if (desenho.caminho.at(-1) === chave) return;
    if (desenho.caminho.includes(chave)) { setErro("O cabo já passa por essa caixa."); return; }
    setEscolhaDio(null);
    if (!desenho.caminho.length) {
      setDesenho({ caminho: [chave], trechos: [], atual: [] });
      // saindo de um DIO: o cabo já vem do tamanho dele (portas do DIO = fibras do cabo)
      const d = elDe.get(chave);
      const portas = d?.tipo === "dio" ? catalogo.find((i) => i.id === d.equipamento_id)?.portas : undefined;
      const igual = portas ? tiposCabo.find((t) => t.capacidade === portas) : undefined;
      if (igual) setTipoCabo(igual.id);
      return;
    }
    setDesenho({ caminho: [...desenho.caminho, chave], trechos: [...desenho.trechos, desenho.atual], atual: [] });
  }

  function clicarElemento(e: CaixaRede) {
    setErro(null);
    if (ferr === "cabo" && desenho) {
      // estação: o cabo sai (ou chega) por um dos DIOs dela
      if (e.tipo === "olt") {
        if (diosDa(e.chave).length) setEscolhaDio(e.chave);
        else setErro('O cabo de rede sai do DIO, não da OLT (na OLT só entra o cordão de cada PON). Crie o DIO da estação no painel da OLT ("+ Novo DIO na estação") e passe o cabo por ele.');
        return;
      }
      acrescentar(e.chave);
      return;
    }
    setSel({ k: "el", chave: e.chave });
    setCliSel(null);
  }

  /** Clique num cabo: se há outros cabos passando no mesmo ponto (desenhados um em cima do outro), pergunta qual */
  function clicarNoCabo(c: CaboRede, t: number, p: Pt) {
    const map = mapaRef.current;
    if (map) {
      const q = map.latLngToContainerPoint([p.lat, p.lon]);
      const perto: { c: CaboRede; t: number }[] = [];
      for (const x of linhasCabo) {
        if (perto.some((y) => y.c.chave === x.c.chave)) continue;
        const pts = x.linha.map((ll) => map.latLngToContainerPoint(ll));
        if (pts.some((a, i) => i > 0 && distSeg(q, pts[i - 1], a) <= 10)) perto.push({ c: x.c, t: x.t });
      }
      if (!perto.some((y) => y.c.chave === c.chave)) perto.unshift({ c, t });
      if (perto.length > 1) {
        const tam = map.getSize();
        setEscolhaCabo({ x: Math.max(8, Math.min(q.x + 10, tam.x - 296)), y: Math.max(8, Math.min(q.y + 10, tam.y - 40 - perto.length * 30)), p, lista: perto });
        return;
      }
    }
    clicarCabo(c, t, p);
  }

  function clicarCabo(c: CaboRede, t: number, p: Pt) {
    setEscolhaCabo(null);
    setErro(null);
    if (ferr === "romper") { setRompido({ chave: c.chave, nome: c.nome, t, p }); return; }
    if (TIPOS.includes(ferr as TipoElementoRota)) { novoElemento(ferr as TipoElementoRota, p, { chave: c.chave, t }); return; }
    if (ferr === "navegar") setSel({ k: "cabo", chave: c.chave });
  }

  async function gravarNovo() {
    if (!novo || !novo.nome.trim()) return;
    if (caixas.some((c) => c.codigo === novo.codigo.trim())) { setErro(`Já existe um elemento com o código ${novo.codigo}.`); return; }
    setGravando(true);
    try {
      const codigo = novo.codigo.trim();
      const cx = await salvarCaixa({
        chave: `PT:${codigo.toUpperCase()}`, nome: novo.nome.trim(), tipo: novo.tipo, codigo, lat: novo.p.lat, lon: novo.p.lon,
        ...(novo.equip ? { equipamento_id: novo.equip } : {}), portas: [], situacao: "projeto", atualizado_por: usuario,
      });
      onCaixa(cx);
      // Estação: a OLT já nasce com o DIO 01 ao lado (o cabo de rede sai dele)
      if (novo.tipo === "olt") {
        const cod = proximoCodigoElemento([...caixas.map((c) => c.codigo), codigo]);
        onCaixa(await salvarCaixa({
          chave: `PT:${cod}`, nome: "DIO 01", tipo: "dio", codigo: cod, lat: novo.p.lat, lon: novo.p.lon,
          ...(novo.equipDio ? { equipamento_id: novo.equipDio } : {}), portas: [], situacao: "projeto", atualizado_por: usuario,
        }));
      }
      if (novo.noCabo) {
        const c = cabos.find((x) => x.chave === novo.noCabo!.chave);
        if (c) {
          const m = new Map(elDe); m.set(cx.chave, cx);
          onCabo(await salvarCabo({ ...cortarTrechoNaCaixa(c, novo.noCabo.t, { ...cx, lat: novo.p.lat, lon: novo.p.lon }, m), atualizado_por: usuario }));
        }
      }
      setNovo(null);
      setSel({ k: "el", chave: cx.chave });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gravar.");
    } finally {
      setGravando(false);
    }
  }

  async function concluirCabo() {
    if (!desenho || desenho.caminho.length < 2) return;
    const tipo = tiposCabo.find((t) => t.id === tipoCabo);
    if (!tipo) { setErro("Escolha o tipo de cabo."); return; }
    if (desenho.caminho.some((k) => elDe.get(k)?.tipo === "olt")) { setErro('O cabo de rede sai do DIO, não da OLT (na OLT só entra o cordão de cada PON). Crie o DIO da estação no painel da OLT ("+ Novo DIO na estação") e passe o cabo por ele.'); return; }
    setGravando(true);
    try {
      const a = elDe.get(desenho.caminho[0])!, b = elDe.get(desenho.caminho.at(-1)!)!;
      const codigo = proximoCodigoCabo(cabos.map((c) => c.nome));
      const nome = comCodigo(`${String(tipo.capacidade).padStart(2, "0")} FO · ${nomeCurto(a.nome, 30)} → ${nomeCurto(b.nome, 30)}`, codigo);
      const pos = (k: string) => { const e = elDeDesenho.get(k); return e?.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : undefined; };
      const trechos = desenho.trechos.map((pontos, t) => ({ pontos, metros: metrosDoTrecho(pos(desenho.caminho[t]), pontos, pos(desenho.caminho[t + 1])) }));
      const c = await salvarCabo({ chave: codigo, nome, capacidade: tipo.capacidade, tipo_id: tipo.id, fibras: [], caminho: desenho.caminho, trechos, situacao: "projeto", atualizado_por: usuario });
      onCabo(c);
      // DIO na ponta e sem outro cabo de saída: o cabo sai fundido nos adaptadores (adaptador N → fibra N)
      for (const k of [desenho.caminho[0], desenho.caminho.at(-1)!]) {
        const d = elDe.get(k);
        if (d?.tipo === "dio") await fundirNoDio(d, c);
      }
      setDesenho({ caminho: [], trechos: [], atual: [] });
      setSel({ k: "cabo", chave: c.chave });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gravar o cabo.");
    } finally {
      setGravando(false);
    }
  }

  /** DIO na ponta do cabo e sem outro cabo de saída: o cabo sai fundido nos adaptadores (adaptador N → fibra N) */
  async function fundirNoDio(d: CaixaRede, c: CaboRede): Promise<CaixaRede> {
    const outro = cabos.some((x) => x.chave !== c.chave && x.caminho?.includes(d.chave) && (x.capacidade ?? 0) > 1);
    if (outro) return d;
    const portas = catalogo.find((i) => i.id === d.equipamento_id)?.portas ?? c.capacidade ?? 0;
    const n = Math.min(portas, c.capacidade ?? 0);
    const atuais = new Map((d.adaptadores ?? []).map((a) => [a.n, a]));
    const adaptadores: AdaptadorDio[] = Array.from({ length: n }, (_, i) => ({ ...(atuais.get(i + 1) ?? { n: i + 1 }), n: i + 1, para: { cabo: c.nome, fibra: i + 1 } }));
    for (const a of d.adaptadores ?? []) if (a.n > n) adaptadores.push(a);
    const salvo = await salvarCaixa({ ...d, adaptadores, atualizado_por: usuario });
    onCaixa(salvo);
    return salvo;
  }

  /** Cabo de rede que ficou ligado direto na OLT: passa para o DIO da estação (cria um, se não houver) */
  async function passarCaboParaDio(c: CaboRede, olt: CaixaRede, dioChave: string | "novo") {
    setGravando(true);
    setErro(null);
    try {
      let d = dioChave === "novo" ? undefined : elDe.get(dioChave);
      if (!d) {
        const codigo = proximoCodigoElemento(caixas.map((x) => x.codigo));
        const equip = catalogo.find((i) => i.categoria === "dio" && i.portas === c.capacidade) ?? catalogo.find((i) => i.categoria === "dio");
        d = await salvarCaixa({
          chave: `PT:${codigo}`, nome: `DIO ${String(diosDa(olt.chave).length + 1).padStart(2, "0")}`, tipo: "dio", codigo,
          lat: olt.lat, lon: olt.lon, ...(equip ? { equipamento_id: equip.id } : {}), portas: [], atualizado_por: usuario,
        });
        onCaixa(d);
      }
      if (c.caminho?.includes(d.chave)) { setErro(`O ${c.nome} já passa pelo ${d.nome}.`); return; }
      const nome = c.nome.includes(olt.nome) ? c.nome.replace(olt.nome, d.nome) : c.nome;
      const novo = await salvarCabo({ ...c, nome, caminho: c.caminho!.map((k) => (k === olt.chave ? d!.chave : k)), atualizado_por: usuario });
      onCabo(novo);
      let dio = await fundirNoDio(d, novo);
      // PON que estava ligada direto numa fibra desse cabo: ganha o cordão OLT → DIO e entra no adaptador da mesma fibra
      const doCabo = (x: { cabo: string }) => chaveCabo(x.cabo) === chaveCabo(c.nome);
      const cordoes = [...(olt.cordoes ?? [])];
      let nomes = cabos.map((x) => x.nome);
      for (let i = 0; i < cordoes.length; i++) {
        const cd = cordoes[i];
        if (!doCabo(cd.para)) continue;
        const f = cd.para.fibra;
        const codigo = proximoCodigoCabo(nomes);
        const nomeCord = comCodigo(`Cordão ${cd.porta} ${nomeCurto(olt.nome, 20)} → ${nomeCurto(dio.nome, 20)}`, codigo);
        nomes = [...nomes, nomeCord];
        onCabo(await salvarCabo({ chave: codigo, nome: nomeCord, capacidade: 1, fibras: [], caminho: [olt.chave, dio.chave], trechos: [{ pontos: [], metros: 3, mesmo_poste: true }], atualizado_por: usuario }));
        cordoes[i] = { ...cd, para: { cabo: nomeCord, fibra: 1 } };
        const ads = (dio.adaptadores ?? []).filter((a) => a.n !== f);
        const atual = (dio.adaptadores ?? []).find((a) => a.n === f);
        dio = await salvarCaixa({ ...dio, adaptadores: [...ads, { ...(atual ?? {}), n: f, de: { cabo: nomeCord, fibra: 1 }, para: { cabo: novo.nome, fibra: f } }], atualizado_por: usuario });
        onCaixa(dio);
      }
      // a OLT não guarda emenda desse cabo
      const emendas = (olt.emendas ?? []).filter((m) => !doCabo(m.de) && !doCabo(m.para));
      if (emendas.length !== (olt.emendas ?? []).length || cordoes.some((x, i) => x !== (olt.cordoes ?? [])[i])) {
        onCaixa(await salvarCaixa({ ...olt, emendas, cordoes, atualizado_por: usuario }));
      }
      setSel({ k: "el", chave: olt.chave });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível passar o cabo para o DIO.");
    } finally {
      setGravando(false);
    }
  }

  /** Uma caixa que já existe passa a ficar no meio de um cabo que corre perto dela (o cabo entra e sai; a caixa não se mexe) */
  async function passarCabo(c: CaboRede, t: number, e: CaixaRede) {
    if (e.lat === undefined || e.lon === undefined) return;
    if (!(await confirmar(`Passar o cabo ${rotuloCabo(c.nome, 34)} pela ${e.nome}? O trecho se divide em dois, a caixa fica onde está e todas as fibras passam direto (o que ligar nela, é no Unifilar).`, { ok: "Passar por aqui" }))) return;
    setGravando(true);
    try {
      const m = new Map(elDeDesenho); m.set(e.chave, e);
      onCabo(await salvarCabo({ ...cortarTrechoNaCaixa(c, t, { ...e, lat: e.lat, lon: e.lon }, m), atualizado_por: usuario }));
      setPassarDe(null);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível passar o cabo pela caixa.");
    } finally {
      setGravando(false);
    }
  }

  /** O cabo passa a correr no sentido contrário; nas caixas do meio, o lado das fibras dele troca junto */
  async function inverterCabo(c: CaboRede) {
    const cam = c.caminho ?? [];
    if (cam.length < 2) return;
    if (cam.some((k) => k.includes("~"))) { setErro("Este cabo tem ponta solta de rascunho: termine o rascunho antes de inverter."); return; }
    const chave = chaveCabo(c.nome);
    const meio = cam.slice(1, -1).flatMap((k) => { const x = elDe.get(k); const n = x && caixaComCaboInvertido(x, chave); return n ? [n] : []; });
    const ini = elDe.get(cam[cam.length - 1])?.nome ?? "?", fim = elDe.get(cam[0])?.nome ?? "?";
    const aviso = meio.length ? ` As ligações dele em ${meio.length} caixa(s) do meio acompanham.` : "";
    if (!(await confirmar(`Inverter o sentido do cabo ${rotuloCabo(c.nome, 34)}? Ele passa a sair da ${ini} e chegar na ${fim}. Fibras, metros e traçado continuam iguais.${aviso}`, { ok: "Inverter" }))) return;
    setGravando(true);
    try {
      for (const x of meio) onCaixa(await salvarCaixa({ ...x, atualizado_por: usuario }));
      onCabo(await salvarCabo({ ...caboInvertido(c), atualizado_por: usuario }));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível inverter o cabo.");
    } finally {
      setGravando(false);
    }
  }

  /** O cabo só passa perto da caixa (não entra nela): sai do caminho e as ligações dele nela saem junto */
  async function desgrudar(c: CaboRede, chave: string) {
    const x = elDe.get(chave);
    if (!x) return;
    const limpa = caixaSemCabo(x, chaveCabo(c.nome));
    const aviso = limpa ? ` As ligações desse cabo dentro da ${x.nome} (emendas, splitter, pernas) saem também.` : "";
    if (!(await confirmar(`Desgrudar o cabo da ${x.nome}? O cabo continua no mesmo traçado, só deixa de entrar na caixa.${aviso}`, { ok: "Desgrudar", perigo: !!limpa }))) return;
    const novo = tirarCaixaDoCabo(c, chave, elDeDesenho);
    if (!novo) return;
    setGravando(true);
    try {
      onCabo(await salvarCabo({ ...novo, atualizado_por: usuario }));
      if (limpa) onCaixa(await salvarCaixa({ ...limpa, atualizado_por: usuario }));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível desgrudar o cabo.");
    } finally {
      setGravando(false);
    }
  }

  async function moverElemento(e: CaixaRede, p: Pt) {
    try {
      const cx = await salvarCaixa({ ...e, lat: p.lat, lon: p.lon, atualizado_por: usuario });
      onCaixa(cx);
      const m = new Map(elDe); m.set(cx.chave, cx);
      if (e.tipo === "olt") for (const d of diosDa(e.chave)) { const dd = await salvarCaixa({ ...d, lat: p.lat, lon: p.lon, atualizado_por: usuario }); onCaixa(dd); m.set(dd.chave, dd); }
      for (const c of desenhados) {
        const n = caboComCaixaMovida(c, cx.chave, m);
        if (n) onCabo(await salvarCabo({ ...n, atualizado_por: usuario }));
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível mover.");
    }
  }

  async function apagarElemento(e: CaixaRede) {
    // o que só existe por causa dele vai junto (senão fica lixo no banco): no prédio, as CDOIs, os cabos internos e
    // os blocos/andares; na estação, o cordão OLT ↔ DIO (e as pontas dele na outra caixa)
    const cdois = e.tipo === "predio" ? caixas.filter((c) => c.predio_id === e.chave) : [];
    const doPredio = new Set([e.chave, ...cdois.map((c) => c.chave)]);
    const internos = e.tipo === "predio" ? cabos.filter((c) => c.caminho?.[0] === e.chave && c.caminho.every((k) => doPredio.has(k))) : [];
    const daEstacao = (k?: string) => { const t = k ? elDe.get(k)?.tipo : undefined; return t === "olt" || t === "dio"; };
    const cordoes = cabos.filter((c) => (c.capacidade ?? 0) <= 1 && c.caminho?.length === 2 && c.caminho.includes(e.chave) && daEstacao(c.caminho[0]) && daEstacao(c.caminho[1]));
    const junto = new Set([...internos, ...cordoes].map((c) => c.chave));
    const usado = cabos.filter((c) => c.caminho?.includes(e.chave) && !junto.has(c.chave));
    if (usado.length) { setErro(`Antes, apague ou mude os cabos que passam por ela: ${usado.map((c) => rotuloCabo(c.nome, 24)).join(", ")}.`); return; }
    const extra = [
      cdois.length ? `${cdois.length} CDOI(s) com os clientes delas` : "",
      internos.length ? `${internos.length} cabo(s) interno(s)` : "",
      e.tipo === "predio" ? "os blocos e andares" : "",
      cordoes.length ? `${cordoes.length} cordão(ões) da estação` : "",
    ].filter(Boolean);
    if (!(await confirmar(`Apagar ${e.nome}? Splitters, emendas e clientes dela somem junto${extra.length ? `, e também: ${extra.join(", ")}` : ""}. Não dá para desfazer.`, { ok: "Apagar", perigo: true }))) return;
    setGravando(true);
    try {
      for (const c of cordoes) {
        const outra = elDe.get(c.caminho!.find((k) => k !== e.chave)!);
        const limpa = outra ? caixaSemCabo(outra, chaveCabo(c.nome)) : null;
        if (limpa) onCaixa(await salvarCaixa({ ...limpa, atualizado_por: usuario }));
      }
      for (const c of [...internos, ...cordoes]) { await excluirCabo(c.id); onCaboFora(c.chave); }
      for (const c of cdois) { await excluirCaixa(idCaixa(c.chave)); onCaixaFora(c.chave); }
      if (e.tipo === "predio") await excluirPredio(idCaixa(e.chave)).catch(() => { /* prédio sem blocos gravados */ });
      await excluirCaixa(idCaixa(e.chave));
      onCaixaFora(e.chave);
      setSel(null);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível apagar.");
    } finally {
      setGravando(false);
    }
  }

  async function apagarCabo(c: CaboRede) {
    if (!(await confirmar(`Apagar o cabo ${rotuloCabo(c.nome, 34)}? O que estiver ligado nele, nas caixas por onde passa, é desligado.`, { ok: "Apagar", perigo: true }))) return;
    setGravando(true);
    try {
      for (const k of c.caminho ?? []) {
        const cx = elDe.get(k);
        const limpo = cx ? caixaSemCabo(cx, chaveCabo(c.nome)) : null;
        if (limpo) onCaixa(await salvarCaixa({ ...limpo, atualizado_por: usuario }));
      }
      await excluirCabo(c.id);
      onCaboFora(c.chave);
      setSel(null);
    } finally {
      setGravando(false);
    }
  }

  /** Curvas do trecho t mudaram (arrastou, inseriu ou apagou): grava e refaz os metros */
  async function salvarTracado(c: CaboRede, t: number, pontos: Pt[]) {
    const pos = (k: string) => { const e = elDe.get(k); return e?.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : undefined; };
    const base: TrechoCaboRede[] = c.trechos ?? c.caminho!.slice(1).map(() => ({ pontos: [] }));
    const trechos = base.map((tr, k) => (k === t ? { ...tr, pontos, metros: tr.mesmo_poste ? tr.metros : metrosDoTrecho(pos(c.caminho![t]), pontos, pos(c.caminho![t + 1])) } : tr));
    try {
      onCabo(await salvarCabo({ ...c, trechos, atualizado_por: usuario }));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gravar o traçado.");
    }
  }

  async function renomear(e: CaixaRede, nome: string) {
    if (!nome.trim() || nome.trim() === e.nome) return;
    onCaixa(await salvarCaixa({ ...e, nome: nome.trim(), atualizado_por: usuario }));
  }

  /** A CEO vira CTO, a HUB vira CEO…: mesmo código, lugar, cabos e emendas; o Unifilar não precisa ser refeito */
  async function trocarTipo(e: CaixaRede, para: (typeof TIPOS_TROCAVEIS)[number]) {
    if (para === e.tipo) return;
    const { caixa, perde } = trocarTipoCaixa(e, para);
    const sai: string[] = [];
    if (perde.splitters.length) sai.push(`o${perde.splitters.length > 1 ? "s" : ""} splitter${perde.splitters.length > 1 ? "s" : ""} ${perde.splitters.join(" + ")}`);
    if (perde.clientes) sai.push(`${perde.clientes} cliente${perde.clientes > 1 ? "s" : ""} nas portas (ficam sem porta)`);
    if (perde.ramais) sai.push(`${perde.ramais} ${perde.ramais > 1 ? "ramais" : "ramal"} das pernas (refaça como fusão no Unifilar)`);
    if (perde.atendimento) sai.push(`${perde.atendimento} cliente${perde.atendimento > 1 ? "s" : ""} do atendimento direto da CT`);
    const novoNome = caixa.nome !== e.nome ? ` O nome passa a ser ${caixa.nome}.` : "";
    const texto = sai.length
      ? `Trocar ${e.nome} para ${TIPO_ELEMENTO_LABEL[para]}? Código, lugar, cabos e emendas continuam.${novoNome} ${TIPO_ELEMENTO_LABEL[para]} não tem ${perde.atendimento && !perde.splitters.length ? "atendimento direto" : "splitter"}, então sai: ${sai.join("; ")}.`
      : `Trocar ${e.nome} para ${TIPO_ELEMENTO_LABEL[para]}? Código, lugar, cabos, emendas e splitters continuam.${novoNome}`;
    if (!(await confirmar(texto, { ok: "Trocar", perigo: sai.length > 0 }))) return;
    try {
      onCaixa(await salvarCaixa({ ...caixa, atualizado_por: usuario }));
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível trocar o tipo.");
    }
  }

  /** Implantada ou projeto: vai para o banco na hora (como o nome) */
  async function trocarSituacao(alvo: { k: "el"; c: CaixaRede } | { k: "cabo"; c: CaboRede }, v: SituacaoRede) {
    if ((alvo.c.situacao ?? "implantada") === v) return;
    setGravando(true);
    try {
      if (alvo.k === "el") onCaixa(await salvarCaixa({ ...alvo.c, situacao: v, atualizado_por: usuario }));
      else onCabo(await salvarCabo({ ...alvo.c, situacao: v, atualizado_por: usuario }));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gravar a situação.");
    } finally {
      setGravando(false);
    }
  }

  async function trocarTipoCabo(c: CaboRede, id: string) {
    const t = tiposCabo.find((x) => x.id === id);
    if (!t?.capacidade) return;
    const usada = Math.max(0, ...(c.caminho ?? []).slice(1).flatMap((_, k) => acesas(c, k)));
    if (usada > t.capacidade) { setErro(`A fibra ${usada} está em uso: o cabo não pode ter menos de ${usada} fibras.`); return; }
    const nome = c.nome.replace(/^\d+\s*FO/, `${String(t.capacidade).padStart(2, "0")} FO`);
    onCabo(await salvarCabo({ ...c, nome, capacidade: t.capacidade, tipo_id: t.id, atualizado_por: usuario }));
  }

  // ---------- desenho ----------
  const linhasCabo = desenhados.flatMap((c) =>
    c.caminho!.slice(1).map((_, t) => {
      const linha = tracadoDoTrecho(c, t, elDeDesenho).map((p) => [p.lat, p.lon] as [number, number]);
      const fs = acesas(c, t);
      // a luz anda do começo para o fim do cabo, a não ser que ela entre na caixa de antes por este trecho
      const k = chaveCabo(c.nome);
      const volta = fs.some((f) => sinal.entradas.has(`${c.caminho![t]}#f:${k}|${f}|seg`));
      return { c, t, linha: volta ? [...linha].reverse() : linha, fs };
    }),
  ).filter((x) => x.linha.length >= 2 && (caboSel?.chave === x.c.chave || situacaoVisivel(x.c)) && !x.c.caminho!.some((k) => elDe.get(k)?.predio_id)
    && !(estacaoDe.get(x.c.caminho![x.t + 1]) === x.c.caminho![x.t] || estacaoDe.get(x.c.caminho![x.t]) === x.c.caminho![x.t + 1]));
  const desenhoLinha: [number, number][] = desenho?.caminho.length
    ? [
        ...desenho.caminho.flatMap((k, i) => {
          const e = elDe.get(k);
          return [...(i > 0 ? desenho.trechos[i - 1].map((p) => [p.lat, p.lon] as [number, number]) : []), ...(e ? [[e.lat!, e.lon!] as [number, number]] : [])];
        }),
        ...desenho.atual.map((p) => [p.lat, p.lon] as [number, number]),
      ]
    : [];

  const pons = (chave: string) => [...(sinal.caixas.get(chave) ?? [])];
  /** PONs resumidas; na própria OLT sem repetir o nome dela ("40 PONs (…)" em vez de "OLT2_DC · 40 PONs (…)") */
  const ponsSemOlt = (e: CaixaRede) => {
    const r = resumoPons(pons(e.chave));
    return e.tipo === "olt" && r.startsWith(`${e.nome} · `) ? r.slice(e.nome.length + 3) : r;
  };
  /** dBm que chega em cada elemento (o melhor, se chega por mais de um caminho) */
  const potDe = new Map<string, number>();
  for (const r of sinal.rotas) r.elementos.forEach((e, k) => {
    const v = k === 0 ? e.potencia_saida : e.potencia_entrada;
    const ch = e.codigo ? `PT:${e.codigo.toUpperCase()}` : "";
    if (ch && v !== undefined && (potDe.get(ch) ?? -99) < v) potDe.set(ch, v);
  });
  /** Baixa a rede (ou só a PON do filtro) em KML */
  function baixarKml() {
    const texto = gerarKmlRede({ caixas, cabos, sinal, pon: filtroPon || undefined });
    const url = URL.createObjectURL(new Blob([texto], { type: "application/vnd.google-earth.kml+xml" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = nomeArquivoKml(filtroPon || undefined);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  /** PONs da rede (para o filtro) */
  const ponsTodas = [...new Set([...sinal.caixas.values()].flatMap((s) => [...s]))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  type Achado = { k: "el" | "cliente" | "cabo" | "coord"; id: string; nome: string; sub: string; tipo?: string; p: Pt | null };
  const resultados: Achado[] = (() => {
    const t = norm(busca.trim());
    if (t.length < 2) return [];
    const out: Achado[] = [];
    // coordenada (decimal, graus/min/seg, Plus Code ou link): primeiro da lista, vai direto ao ponto
    const loc = /\d/.test(t) ? interpretarLocalizacao(busca) : null;
    if (loc) out.push({ k: "coord", id: `${loc.lat},${loc.lon}`, nome: `${loc.lat.toFixed(6)}, ${loc.lon.toFixed(6)}`, sub: "Ir para esta coordenada", p: { lat: loc.lat, lon: loc.lon } });
    for (const c of caixas) {
      if (!c.tipo || !norm(`${c.nome} ${c.codigo ?? ""}`).includes(t)) continue;
      const pr = c.predio_id ? elDe.get(c.predio_id) : undefined;
      out.push({ k: "el", id: c.chave, nome: c.nome, tipo: c.tipo, p: posCaixa(c),
        sub: `${TIPO_ELEMENTO_LABEL[c.tipo]}${c.codigo ? ` · ${c.codigo}` : ""}${pr ? ` · no ${pr.nome}` : ""}${estacaoDe.has(c.chave) ? ` · estação ${elDe.get(estacaoDe.get(c.chave)!)?.nome ?? ""}` : ""}${pons(c.chave).length ? ` · ${resumoPons(pons(c.chave))}` : " · sem sinal"}` });
    }
    for (const c of clientes) {
      if (!norm(`${c.nome} ${c.codigo} ${c.documento ?? ""} ${c.ont_serial ?? ""} ${c.endereco ?? ""}`).includes(t)) continue;
      const o = sinalCli.get(c.id)?.onde;
      out.push({ k: "cliente", id: c.id, nome: c.nome, p: c.lat !== undefined && c.lon !== undefined ? { lat: c.lat, lon: c.lon } : o ? posCaixa(o.caixa) : null,
        sub: `${c.codigo}${o ? ` · ${o.caixa.nome} porta ${o.porta}` : " · sem ligação"}${c.lat === undefined ? " · casa fora do mapa" : ""}` });
    }
    for (const c of desenhados) {
      if (!norm(c.nome).includes(t)) continue;
      const linha = tracadoDoTrecho(c, 0, elDeDesenho);
      const meio = linha[Math.floor(linha.length / 2)];
      out.push({ k: "cabo", id: c.chave, nome: rotuloCabo(c.nome, 30), p: meio ?? null,
        sub: `${c.caminho!.map((k) => elDe.get(k)?.nome ?? "?").join(" → ")}` });
    }
    return out.slice(0, 12);
  })();
  /** Localizador: voa até o achado, põe a mira e já escolhe ele */
  function localizar(r: Achado) {
    setBuscaAberta(false);
    setFerr("navegar");
    if (r.p) {
      const p = r.p;
      setVoo((v) => ({ p, n: v.n + 1 }));
      setMira((m) => ({ p, n: (m?.n ?? 0) + 1 }));
    }
    // o filtro não pode esconder o que foi procurado
    if (r.k === "el") {
      const c = elDe.get(r.id);
      const alvo = c?.predio_id ?? estacaoDe.get(r.id) ?? r.id;
      const tAlvo = grupoFiltro(elDe.get(alvo)?.tipo) || undefined;
      if (tAlvo && tiposOcultos.has(tAlvo)) setTiposOcultos((s) => { const x = new Set(s); x.delete(tAlvo); return x; });
      if (filtroPon && !pons(alvo).includes(filtroPon)) setFiltroPon("");
      setCliSel(null);
      setSel({ k: "el", chave: alvo });
    } else if (r.k === "cliente") {
      setSel(null);
      setVerClientes(true);
      setCliSel(r.id);
      if (filtroPon && sinalCli.get(r.id)?.pon !== filtroPon) setFiltroPon("");
    } else if (r.k === "cabo") {
      setCliSel(null);
      setSel({ k: "cabo", chave: r.id });
    }
  }
  // pedido do Unifilar: a caixa ou o cabo ficam escolhidos, com zoom (o cabo enquadrado inteiro)
  const [focoMapaVisto, setFocoMapaVisto] = useState<number | null>(null);
  if (foco && foco.n !== focoMapaVisto) {
    setFocoMapaVisto(foco.n);
    if (foco.k === "el") {
      const c = elDe.get(foco.chave);
      const alvo = c ? elDe.get(c.predio_id ?? estacaoDe.get(c.chave) ?? c.chave) ?? c : undefined;
      if (alvo) localizar({ k: "el", id: foco.chave, nome: alvo.nome, sub: "", p: posCaixa(alvo) });
    } else {
      const c = desenhados.find((x) => x.chave === foco.chave || chaveCabo(x.nome) === foco.chave);
      if (c) {
        const area = c.caminho!.slice(1).flatMap((_, t) => tracadoDoTrecho(c, t, elDeDesenho));
        localizar({ k: "cabo", id: c.chave, nome: c.nome, sub: "", p: null });
        setVoo((v) => ({ p: area[Math.floor(area.length / 2)] ?? null, area, n: v.n + 1 }));
      }
    }
  }
  const botao = (f: Ferramenta, rotulo: string, ic: React.ReactNode) => (
    <button key={f} type="button" onClick={() => escolher(f)} title={rotulo}
      className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all duration-150 ${ferr === f ? "bg-gradient-to-b from-indigo-500 to-indigo-700 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400" : "text-slate-700 hover:-translate-y-px hover:bg-white hover:shadow"}`}>
      {ic} {rotulo}
    </button>
  );

  return (
    <div data-anim={modoAnim} className={cheia ? "fixed inset-0 z-[1000] isolate overflow-hidden bg-white" : "relative isolate h-[min(76vh,720px)] overflow-hidden rounded-xl border border-gray-200"}>
      <style>{CSS_MODO_ANIMACAO}</style>
      <MapContainer center={pts[0] ?? [-28.68, -49.37]} zoom={15} scrollWheelZoom={false} doubleClickZoom={false} zoomControl={false}
        className={`h-full w-full z-0 [&_.leaflet-interactive]:outline-none ${ferr !== "navegar" ? "cursor-crosshair [&_.leaflet-grab]:cursor-crosshair" : ""}`}>
        <CamadaBase camada={camada} />
        {!cheia && <ZoomComCtrl />}
        <IrParaCoordenada botao={false} />
        <AjustarTela cheia={cheia} />
        <ZoomControl position="bottomright" />
        <Cliques onClicar={(p) => { setEscolhaCabo(null); clicarMapa(p); }} />
        <GuardarMapa onMapa={guardarMapa} />
        <Enquadrar pts={pts} />
        {linhasCabo.map(({ c, t, linha, fs }) => {
          const ativo = caboSel?.chave === c.chave;
          const caiu = trechosApagados.has(`${chaveCabo(c.nome)}|${t}`);
          const aceso = fs.length > 0 && !caiu;
          // cabo com luz numa cor só: a do nível da potência (a mesma da legenda), pela pior fibra acesa no trecho.
          // As cores de cada fibra ficam no Unifilar; no mapa, listras de várias cores viravam um arco-íris.
          const pots = fs.map((f) => sinal.trechos.get(`${chaveCabo(c.nome)}|${f}|${t}`)?.pot).filter((v): v is number => v !== undefined);
          const piorPot = pots.length ? Math.min(...pots) : undefined;
          const projeto = c.situacao === "projeto";
          const cor = caiu ? "#dc2626" : corPorFibras ? corCapacidade(c.capacidade) : aceso ? COR_NIVEL[nivelPotencia(piorPot)] : "#94a3b8";
          const grosso = Math.min(3, (c.capacidade ?? 12) / 24);
          // tracejado: projeto sempre pontilhado; no modo "Sinal", o cabo sem luz também tracejado (como antes)
          const traco = projeto ? "1 9" : caiu ? "10 6" : aceso || corPorFibras ? undefined : "7 7";
          if (filtroPon && !ativo && !fs.some((f) => sinal.trechos.get(`${chaveCabo(c.nome)}|${f}|${t}`)?.rotulo === filtroPon)) {
            return <Polyline key={`${c.chave}|${t}`} positions={linha} pathOptions={{ color: "#94a3b8", weight: 2, opacity: 0.35, dashArray: "3 6" }}
              eventHandlers={{ click: (ev) => { L.DomEvent.stopPropagation(ev); clicarNoCabo(c, t, { lat: ev.latlng.lat, lon: ev.latlng.lng }); } }} />;
          }
          return (
            <Fragment key={`${c.chave}|${t}`}>
              {(aceso || ativo) && <Polyline positions={linha} interactive={false} pathOptions={{ color: ativo ? "#facc15" : cor, weight: 14 + grosso * 2, opacity: ativo ? 0.45 : 0.18, lineCap: "round", lineJoin: "round" }} />}
              <Polyline positions={linha} interactive={false} pathOptions={{ color: "#0f172a", weight: (aceso ? 7 : 5) + grosso, opacity: aceso ? 0.55 : 0.25, lineCap: "round", lineJoin: "round" }} />
              <Polyline positions={linha}
                pathOptions={{ color: ativo ? "#facc15" : cor, weight: (aceso || caiu ? 4.5 : 3) + grosso + (projeto ? 1 : 0), opacity: aceso || caiu || corPorFibras ? 1 : 0.9, dashArray: traco, lineCap: "round", lineJoin: "round" }}
                eventHandlers={{ click: (ev) => { L.DomEvent.stopPropagation(ev); clicarNoCabo(c, t, { lat: ev.latlng.lat, lon: ev.latlng.lng }); } }}>
                <Tooltip sticky>
                  <b>{rotuloCabo(c.nome, 30)}</b>{projeto ? " · PROJETO" : ""}
                  <br />
                  {aceso ? `${fs.length} fibra${fs.length > 1 ? "s" : ""} com sinal · ${pots.length > 1 && Math.max(...pots) !== piorPot ? `${formatDbm(piorPot)} a ${formatDbm(Math.max(...pots))}` : formatDbm(piorPot)}` : "sem sinal"}
                  {c.trechos?.[t]?.metros ? ` · ${formatMetros(c.trechos[t].metros!)}` : ""}
                </Tooltip>
              </Polyline>
              {aceso && <Polyline positions={linha} interactive={false} className="fh-fluxo" pathOptions={{ color: "#ffffff", weight: 2.5, opacity: 0.95, lineCap: "round" }} />}
            </Fragment>
          );
        })}
        {codigosCabo && (
          <EtiquetasCabos soNaTela empilhar={false} zoomMin={16} margem={{ cima: 150, baixo: 30 }}
            // o cabo escolhido primeiro (a etiqueta dele nunca fica de fora); os apagados pelo filtro de PON não levam etiqueta
            itens={[...linhasCabo].sort((a, b) => Number(caboSel?.chave === b.c.chave) - Number(caboSel?.chave === a.c.chave))
              .filter(({ c, t, fs }) => !filtroPon || caboSel?.chave === c.chave || fs.some((f) => sinal.trechos.get(`${chaveCabo(c.nome)}|${f}|${t}`)?.rotulo === filtroPon))
              .map(({ c, linha }) => ({ pontos: linha, txt: textoEtiquetaCabo(c.nome), cor: caboSel?.chave === c.chave ? "#facc15" : corCapacidade(c.capacidade) }))}
            obstaculos={elementos.filter((e) => e.lat !== undefined && e.lon !== undefined && !tiposOcultos.has(grupoFiltro(e.tipo)) && situacaoVisivel(e)).map((e) => ({ ll: [e.lat!, e.lon!] as [number, number], w: 34, h: 34 }))} />
        )}
        {desenhoLinha.length >= 1 && <Polyline positions={desenhoLinha} className="fh-fluxo" pathOptions={{ color: "#f97316", weight: 4 }} interactive={false} />}
        {desenho?.atual.map((p, k) => <Marker key={`d${k}`} position={[p.lat, p.lon]} icon={iconePonto} interactive={false} />)}
        {rompido && <Marker position={[rompido.p.lat, rompido.p.lon]} icon={iconeRompeu} interactive={false} zIndexOffset={3000} />}
        {editando && ferr === "navegar" && caboSel?.caminho && caboSel.caminho.slice(1).map((_, t) => {
          if (caboSel.caminho!.some((k) => elDe.get(k)?.predio_id)) return null;
          const pts0 = caboSel.trechos?.[t]?.pontos ?? [];
          const linha = tracadoDoTrecho(caboSel, t, elDeDesenho);
          return (
            <Fragment key={`ed${t}`}>
              {pts0.map((q, i) => (
                <Marker key={`v${t}|${i}|${q.lat}|${q.lon}`} position={[q.lat, q.lon]} icon={iconeCurva} draggable zIndexOffset={2000}
                  eventHandlers={{
                    dragend: (ev) => { const ll = (ev.target as L.Marker).getLatLng(); void salvarTracado(caboSel, t, pts0.map((x, k) => (k === i ? { lat: ll.lat, lon: ll.lng } : x))); },
                    contextmenu: (ev) => { L.DomEvent.stopPropagation(ev); void salvarTracado(caboSel, t, pts0.filter((_, k) => k !== i)); },
                  }}>
                  <Tooltip direction="top" offset={[0, -8]}>Arraste para mover · clique direito apaga</Tooltip>
                </Marker>
              ))}
              {linha.slice(1).map((b, i) => {
                const a = linha[i];
                return (
                  <Marker key={`m${t}|${i}`} position={[(a.lat + b.lat) / 2, (a.lon + b.lon) / 2]} icon={iconeMais} zIndexOffset={1900}
                    eventHandlers={{ click: (ev) => { L.DomEvent.stopPropagation(ev); const n = [...pts0]; n.splice(i, 0, { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 }); void salvarTracado(caboSel, t, n); } }}>
                    <Tooltip direction="top" offset={[0, -8]}>Inserir uma curva aqui</Tooltip>
                  </Marker>
                );
              })}
            </Fragment>
          );
        })}
        {caminhoSel?.trechos.map((t, i) => t.pontos.length >= 2 && (
          <Fragment key={`cam${i}`}>
            <Polyline positions={t.pontos.map((q) => [q.lat, q.lon] as [number, number])} interactive={false} pathOptions={{ color: "#facc15", weight: 16, opacity: 0.45, lineCap: "round", lineJoin: "round" }} />
            <Polyline positions={t.pontos.map((q) => [q.lat, q.lon] as [number, number])} interactive={false} className="fh-fluxo" pathOptions={{ color: "#a16207", weight: 3, opacity: 0.95, lineCap: "round" }} />
          </Fragment>
        ))}
        {verClientes && clientes.map((c) => {
          if (c.lat === undefined || c.lon === undefined) return null;
          const sc = sinalCli.get(c.id);
          if (filtroPon && sc?.pon !== filtroPon && cliSel !== c.id) return null;
          const pc = sc?.onde ? posCaixa(sc.onde.caixa) : null;
          const caiu = clientesCaidos.some((x) => x.id === c.id);
          const f = faixaOnt(c.pot_medida ?? sc?.ont);
          const cor = COR_FAIXA[f];
          const alerta = sc?.diferenca !== undefined && Math.abs(sc.diferenca) > DIFERENCA_ALERTA;
          const ativo = cliSel === c.id;
          return (
            <Fragment key={`cli${c.id}`}>
              {pc && <Polyline positions={[[pc.lat, pc.lon], [c.lat, c.lon]]} interactive={false} className={sc?.ont !== undefined && !caiu ? "fh-fluxo" : undefined}
                pathOptions={{ color: caiu ? "#dc2626" : cor, weight: ativo ? 3.5 : 2, opacity: 0.9, dashArray: sc?.ont !== undefined && !caiu ? undefined : "4 5" }} />}
              <Marker position={[c.lat, c.lon]} icon={iconeCasa(cor, ativo, alerta, caiu)} zIndexOffset={ativo ? 2500 : 500}
                draggable={editando && ativo && ferr === "navegar"}
                eventHandlers={{
                  click: (ev) => { L.DomEvent.stopPropagation(ev); if (ferr === "navegar") { setCliSel(c.id); setSel(null); } },
                  dragend: (ev) => { const ll = (ev.target as L.Marker).getLatLng(); void porCasa(c.id, { lat: ll.lat, lon: ll.lng }); },
                }}>
                <Tooltip direction="top" offset={[0, -10]}>
                  <b>{c.nome}</b> · {c.codigo}<br />
                  {caiu ? "cai no rompimento" : sc?.onde ? `${sc.onde.caixa.nome} · porta ${sc.onde.porta} · ONT ${sc.ont !== undefined ? `${dbmCurto(sc.ont)} dBm` : "sem sinal"}` : "sem ligação na rede"}
                  {c.pot_medida !== undefined ? <><br />medida {dbmCurto(c.pot_medida)} dBm{alerta ? ` (difere ${sc!.diferenca} dB)` : ""}</> : null}
                </Tooltip>
              </Marker>
            </Fragment>
          );
        })}
        <IrPara p={voo.p} n={voo.n} area={voo.area} />
        {mira && <Marker position={[mira.p.lat, mira.p.lon]} icon={iconeMira} interactive={false} zIndexOffset={4000} key={`mira${mira.n}`} />}
        {elementos.filter((e) => sel?.chave === e.chave || (!tiposOcultos.has(grupoFiltro(e.tipo)) && situacaoVisivel(e) && (!filtroPon || pons(e.chave).includes(filtroPon)))).map((e) => (
          <Marker key={e.chave} position={[e.lat!, e.lon!]} icon={icone(e.tipo!, sel?.chave === e.chave, pons(e.chave).length > 0 && !apagadas.some((x) => x.chave === e.chave), potDe.get(e.chave), nomes || sel?.chave === e.chave ? nomeCurto(e.nome, 22) : undefined,
              { falha: apagadas.some((x) => x.chave === e.chave), ocup: e.tipo === "cto" || e.tipo === "cdoi" || porOcupacao ? ocupDe(e) : null, porOcupacao, dios: e.tipo === "olt" ? diosDa(e.chave).length : 0, projeto: e.situacao === "projeto" })}
            draggable={editando && ferr === "navegar" && sel?.chave === e.chave}
            eventHandlers={{
              click: (ev) => { L.DomEvent.stopPropagation(ev); clicarElemento(e); },
              dragend: (ev) => { const ll = (ev.target as L.Marker).getLatLng(); void moverElemento(e, { lat: ll.lat, lon: ll.lng }); },
            }}>
            <Tooltip direction="top" offset={[0, -14]}>
              <b>{nomeCurto(e.nome, 32)}</b> · {e.tipo === "olt" && diosDa(e.chave).length ? `OLT + ${diosDa(e.chave).length} DIO` : TIPO_ELEMENTO_LABEL[e.tipo!]}{e.situacao === "projeto" ? " · projeto" : ""}
              <br />
              {pons(e.chave).length ? `${ponsSemOlt(e)} · ${formatDbm(potDe.get(e.chave))}` : "sem sinal"}
              {ferr === "cabo" ? <><br />clique para o cabo passar aqui</> : null}
            </Tooltip>
          </Marker>
        ))}
      </MapContainer>

      <style>{ESTILO_ANIMACAO}</style>
      {escolhaCabo && (
        <div className="fh-entra absolute z-[700] w-72 rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-2xl"
          style={{ left: escolhaCabo.x, top: escolhaCabo.y }}>
          <div className="flex items-center justify-between px-2 py-1 font-bold text-slate-500">
            <span>{escolhaCabo.lista.length} cabos passam aqui: qual?</span>
            <button type="button" onClick={() => setEscolhaCabo(null)} aria-label="Fechar"><X className="h-3.5 w-3.5" /></button>
          </div>
          {escolhaCabo.lista.map(({ c, t }) => (
            <button key={c.chave} type="button" onClick={() => clicarCabo(c, t, escolhaCabo.p)}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-indigo-50">
              <span className="inline-block h-1.5 w-5 shrink-0 rounded-full" style={{ background: corPorFibras ? corCapacidade(c.capacidade) : "#64748b" }} />
              <span className="min-w-0 flex-1 truncate font-semibold text-slate-800" title={c.nome}>{rotuloCabo(c.nome, 26)}</span>
              {c.situacao === "projeto" && <span className="shrink-0 rounded bg-amber-500 px-1 text-[9px] font-black text-white">P</span>}
            </button>
          ))}
        </div>
      )}
      {/* ferramentas */}
      <div className="pointer-events-none absolute left-2 right-2 top-2 z-[500] flex flex-wrap items-start gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-2xl border border-white/60 bg-slate-100/80 p-1 shadow-xl shadow-slate-900/10 ring-1 ring-slate-900/5 backdrop-blur-md">
          <div className="flex items-center rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-slate-200" title="Ver: nada se arrasta nem se grava sem querer. Editar: desenhar, mover e mudar a rede.">
            <button type="button" onClick={() => trocarModo(false)}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-all ${!editando ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
              <Eye className="h-3.5 w-3.5" /> Ver
            </button>
            <button type="button" onClick={() => trocarModo(true)}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-all ${editando ? "bg-amber-500 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
              <Pencil className="h-3.5 w-3.5" /> Editar
            </button>
          </div>
          <span className="mx-1 h-5 w-px bg-slate-300" />
          {botao("navegar", "Navegar", <MousePointer2 className="h-3.5 w-3.5" />)}
          {editando && botao("cabo", "Cabo", <Cable className="h-3.5 w-3.5" />)}
          {botao("romper", "Rompimento", <Scissors className="h-3.5 w-3.5" />)}
          {editando && <>
            <span className="mx-1 h-5 w-px bg-slate-300" />
            {PALETA.map((t) => botao(t, rotuloPaleta(t), <span className="inline-block h-4 w-4" dangerouslySetInnerHTML={{ __html: iconeSvg(t, 16) }} />))}
          </>}
          <span className="mx-1 h-5 w-px bg-slate-300" />
          <button type="button" onClick={() => setNomes((v) => !v)} title="Nomes no mapa"
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all ${nomes ? "bg-slate-800 text-white" : "text-slate-700 hover:bg-white hover:shadow"}`}>
            <Tags className="h-3.5 w-3.5" /> Nomes
          </button>
          <button type="button" onClick={() => setCodigosCabo((v) => !v)} title={codigosCabo ? "Esconder o código escrito em cima dos cabos" : "Escrever o código em cima dos cabos (aparece de perto, a partir do zoom 16)"}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all ${codigosCabo ? "bg-slate-800 text-white" : "text-slate-700 hover:bg-white hover:shadow"}`}>
            <Cable className="h-3.5 w-3.5" /> Códigos
          </button>
          <button type="button" onClick={() => setPorOcupacao((v) => !v)} title="Pintar pela ocupação das portas"
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all ${porOcupacao ? "bg-slate-800 text-white" : "text-slate-700 hover:bg-white hover:shadow"}`}>
            <Gauge className="h-3.5 w-3.5" /> Ocupação
          </button>
          <button type="button" onClick={() => setCorPorFibras((v) => !v)} title={corPorFibras ? "Cabos pintados pela quantidade de fibras (clique para pintar pelo sinal)" : "Cabos pintados pelo sinal (clique para pintar pela quantidade de fibras)"}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all ${corPorFibras ? "bg-slate-800 text-white" : "text-slate-700 hover:bg-white hover:shadow"}`}>
            <Cable className="h-3.5 w-3.5" /> Fibras
          </button>
          <button type="button" onClick={() => setVerClientes((v) => !v)} title="Casas dos clientes e o drop até a CTO"
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all ${verClientes ? "bg-slate-800 text-white" : "text-slate-700 hover:bg-white hover:shadow"}`}>
            <Home className="h-3.5 w-3.5" /> Clientes
          </button>
          <button type="button" onClick={() => setCheia((v) => !v)} title={cheia ? "Sair da tela cheia (Esc)" : "Tela cheia: mais espaço para desenhar (a roda do mouse dá zoom)"}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all ${cheia ? "bg-slate-800 text-white" : "text-slate-700 hover:bg-white hover:shadow"}`}>
            {cheia ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />} {cheia ? "Sair" : "Tela cheia"}
          </button>
        </div>
        <div className="pointer-events-auto relative flex items-start gap-1.5">
          <div className="relative">
            <div className="flex items-center gap-1.5 rounded-2xl border border-white/60 bg-white/90 px-2.5 py-1.5 shadow-xl shadow-slate-900/10 ring-1 ring-slate-900/5 backdrop-blur-md">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input value={busca} onChange={(e) => { setBusca(e.target.value); setBuscaAberta(true); }} onFocus={() => setBuscaAberta(true)}
                onKeyDown={(e) => { if (e.key === "Enter" && resultados[0]) localizar(resultados[0]); if (e.key === "Escape") setBuscaAberta(false); }}
                placeholder="Caixa, cliente, cabo ou coordenada…" className="w-56 bg-transparent text-xs outline-none placeholder:text-slate-400" />
              {busca && <button type="button" onClick={() => { setBusca(""); setMira(null); }} title="Limpar"><X className="h-3.5 w-3.5 text-slate-400" /></button>}
            </div>
            {buscaAberta && busca.trim().length >= 2 && (
              <ul className="fh-entra absolute left-0 top-full z-[600] mt-1 max-h-72 w-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-2xl">
                {resultados.length === 0 && <li className="px-2 py-2 text-slate-500">Nada encontrado.</li>}
                {resultados.map((r) => (
                  <li key={`${r.k}|${r.id}`}>
                    <button type="button" onClick={() => localizar(r)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-indigo-50">
                      {r.k === "coord" ? <MapPin className="h-4 w-4 shrink-0 text-red-600" /> : r.k === "cliente" ? <Home className="h-4 w-4 shrink-0 text-sky-600" /> : r.k === "cabo" ? <Cable className="h-4 w-4 shrink-0 text-slate-500" /> : <span className="inline-block h-4 w-4 shrink-0" dangerouslySetInnerHTML={{ __html: iconeSvg((r.tipo ?? "outro") as TipoElementoRota, 16) }} />}
                      <span className="min-w-0 flex-1"><b className="block truncate text-slate-800">{r.nome}</b><span className="block truncate text-[10px] text-slate-500">{r.sub}</span></span>
                      {r.p ? <Crosshair className="h-3.5 w-3.5 shrink-0 text-indigo-500" /> : <span className="shrink-0 text-[10px] text-slate-400">sem lugar</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="relative">
            <button type="button" onClick={() => setFiltrosAbertos((v) => !v)} title="Filtrar o que aparece no mapa"
              className={`flex items-center gap-1.5 rounded-2xl px-2.5 py-1.5 text-xs font-semibold shadow-xl ring-1 ring-slate-900/5 backdrop-blur-md ${(tiposOcultos.size || filtroPon || !verSituacao.implantada || !verSituacao.projeto) ? "bg-indigo-600 text-white" : "border border-white/60 bg-white/90 text-slate-700"}`}>
              <Filter className="h-3.5 w-3.5" /> Filtros{(tiposOcultos.size || filtroPon || !verSituacao.implantada || !verSituacao.projeto) ? ` (${tiposOcultos.size + (filtroPon ? 1 : 0) + (!verSituacao.implantada || !verSituacao.projeto ? 1 : 0)})` : ""}
            </button>
            {filtrosAbertos && (
              <div className="fh-entra absolute right-0 top-full z-[600] mt-1 w-64 space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs shadow-2xl">
                <p className="font-bold text-slate-500">Mostrar no mapa</p>
                <div className="grid grid-cols-2 gap-1">
                  {PALETA.map((t) => {
                    const n = elementos.filter((e) => grupoFiltro(e.tipo) === t).length;
                    const on = !tiposOcultos.has(t);
                    return (
                      <label key={t} className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-1.5 py-1 ${on ? "bg-slate-100" : "opacity-50"}`}>
                        <input type="checkbox" checked={on} onChange={() => setTiposOcultos((s) => { const x = new Set(s); if (x.has(t)) x.delete(t); else x.add(t); return x; })} />
                        <span className="inline-block h-4 w-4" dangerouslySetInnerHTML={{ __html: iconeSvg(t, 16) }} />
                        <span className="flex-1">{rotuloPaleta(t)}</span>
                        <span className="text-[10px] text-slate-400">{n}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(["implantada", "projeto"] as const).map((k) => (
                    <label key={k} className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-1.5 py-1 ${verSituacao[k] ? "bg-slate-100" : "opacity-50"}`}>
                      <input type="checkbox" checked={verSituacao[k]} onChange={() => setVerSituacao((v) => ({ ...v, [k]: !v[k] }))} />
                      <span className="flex-1">{k === "implantada" ? "Implantada" : "Projeto"}</span>
                      <span className="text-[10px] text-slate-400">{elementos.filter((e) => (e.situacao === "projeto") === (k === "projeto")).length + cabos.filter((c) => (c.situacao === "projeto") === (k === "projeto")).length}</span>
                    </label>
                  ))}
                </div>
                <label className="block space-y-0.5">
                  <span className="font-bold text-slate-500">Só a PON</span>
                  <select value={filtroPon} onChange={(e) => setFiltroPon(e.target.value)} className="w-full rounded-lg border px-1.5 py-1">
                    <option value="">Todas as PONs</option>
                    {ponsTodas.map((pp) => <option key={pp} value={pp}>{pp}</option>)}
                  </select>
                </label>
                <p className="text-[10px] text-slate-400">Com uma PON escolhida, os cabos que não levam a luz dela ficam apagados e os elementos e clientes dela são os únicos no mapa.</p>
                {(tiposOcultos.size > 0 || filtroPon) && <button type="button" onClick={() => { setTiposOcultos(new Set()); setFiltroPon(""); }} className="font-semibold text-indigo-700 hover:underline">Limpar filtros</button>}
                <div className="space-y-1 border-t border-slate-100 pt-2">
                  <button type="button" onClick={baixarKml} title="Elementos e cabos em KML (Google Earth, My Maps, outros sistemas de mapa). Clientes não entram."
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-2 py-1.5 font-semibold text-white hover:bg-slate-700">
                    <Download className="h-3.5 w-3.5" /> Baixar KML · {filtroPon ? `só a ${filtroPon.replace(/^.*· /, "")}` : "rede toda"}
                  </button>
                  <p className="text-[10px] text-slate-400">Pastas por tipo de elemento e os cabos pelo traçado, com PON, potência e portas. Clientes não entram.</p>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="pointer-events-auto ml-auto flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <SeletorAnimacao />
            <SeletorCamada valor={camada} onMudar={setCamada} />
          </div>
          <div className="flex flex-wrap justify-end gap-1.5 text-[11px] font-semibold">
            {(() => {
              const fracos = elementos.filter((e) => pons(e.chave).length && nivelPotencia(potDe.get(e.chave)) === "abaixo");
              return fracos.length > 0 && <span className="flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-1 text-white shadow" title={fracos.map((e) => `${e.nome}: ${formatDbm(potDe.get(e.chave))}`).join("\n")}><AlertTriangle className="h-3 w-3" /> {fracos.length} abaixo de −27 dBm</span>;
            })()}
            {sinal.conflitos.length > 0 && <span className="flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-1 text-white shadow" title={sinal.conflitos.map((c) => c.texto).join("\n")}><AlertTriangle className="h-3 w-3" /> {sinal.conflitos.length} conflito{sinal.conflitos.length > 1 ? "s" : ""}</span>}
          </div>
        </div>
      </div>

      {/* painel */}
      <div key={`${ferr}|${sel?.chave ?? ""}|${novo ? "n" : ""}`} className="fh-entra absolute bottom-3 left-3 z-[500] w-[min(370px,calc(100%-24px))] max-h-[calc(100%-7.5rem)] overflow-y-auto overscroll-contain space-y-2 rounded-2xl border border-white/70 bg-white/90 p-3.5 text-xs text-slate-700 shadow-2xl shadow-slate-900/20 ring-1 ring-slate-900/5 backdrop-blur-md">
        {erro && <p className="rounded-lg bg-red-50 px-2 py-1 text-red-700">{erro}</p>}
        {ferr !== "navegar" && ferr !== "cabo" && ferr !== "romper" && !novo && <p>Clique no mapa para colocar a {TIPO_ELEMENTO_LABEL[ferr]}, ou em cima de um cabo para ele passar por ela.</p>}
        {ferr === "romper" && (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 font-bold text-red-700"><Zap className="h-4 w-4" /> Simular rompimento</p>
            {!rompido ? <p className="text-slate-600">Clique no cabo, no ponto onde rompeu. O que fica sem sinal acende em vermelho.</p> : (() => {
              const c = cabos.find((x) => x.chave === rompido.chave);
              const de = elDe.get(c?.caminho?.[rompido.t] ?? ""), ate = elDe.get(c?.caminho?.[rompido.t + 1] ?? "");
              const pontas = apagadas.filter((x) => x.tipo === "cto" || x.tipo === "cdoi");
              const cli = apagadas.reduce((a, x) => a + (ocupDe(x)?.cli ?? 0), 0);
              return (
                <>
                  <p className="text-slate-600"><b>{nomeCurto(rompido.nome, 40)}</b>, entre {de?.nome ?? "?"} e {ate?.nome ?? "?"}</p>
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="rounded-xl bg-red-50 p-1.5"><p className="text-lg font-black text-red-700">{apagadas.length}</p><p className="text-[10px] text-red-800">elementos sem sinal</p></div>
                    <div className="rounded-xl bg-red-50 p-1.5"><p className="text-lg font-black text-red-700">{pontas.length}</p><p className="text-[10px] text-red-800">CTO / CDOI</p></div>
                    <div className="rounded-xl bg-red-50 p-1.5"><p className="text-lg font-black text-red-700">{cli}</p><p className="text-[10px] text-red-800">clientes</p></div>
                  </div>
                  {apagadas.length > 0 ? (
                    <ul className="max-h-28 space-y-0.5 overflow-y-auto">
                      {apagadas.map((x) => <li key={x.chave} className="flex items-center gap-1.5"><span className="inline-block h-4 w-4" dangerouslySetInnerHTML={{ __html: iconeSvg(x.tipo ?? "outro", 16) }} />{x.nome}{ocupDe(x)?.cli ? <span className="text-slate-500"> · {ocupDe(x)!.cli} cliente{ocupDe(x)!.cli > 1 ? "s" : ""}</span> : null}</li>)}
                    </ul>
                  ) : <p className="text-emerald-700">Nada apaga: esse trecho não leva sinal.</p>}
                  {clientesCaidos.length > 0 && (
                    <div className="space-y-0.5">
                      <p className="flex items-center gap-1 font-semibold text-red-800"><Users className="h-3.5 w-3.5" /> Clientes sem sinal ({clientesCaidos.length})</p>
                      <ul className="max-h-32 space-y-0.5 overflow-y-auto rounded-lg bg-red-50/60 p-1.5">
                        {[...clientesCaidos].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((c) => {
                          const o = sinalCli.get(c.id)?.onde;
                          return <li key={c.id} className="flex items-center gap-1.5"><span className="font-mono text-[10px] text-slate-500">{c.codigo}</span><b className="min-w-0 flex-1 truncate">{c.nome}</b><span className="shrink-0 text-[10px] text-slate-500">{o ? `${nomeCurto(o.caixa.nome, 14)} · p${o.porta}` : ""}</span></li>;
                        })}
                      </ul>
                    </div>
                  )}
                  <button type="button" onClick={() => setRompido(null)} className="rounded-lg border px-2 py-1.5">Limpar</button>
                </>
              );
            })()}
          </div>
        )}

        {novo && (
          <div className="space-y-1.5">
            <p className="font-semibold">{novo.tipo === "olt" ? "Nova Estação (OLT + DIO 01)" : `Nova ${TIPO_ELEMENTO_LABEL[novo.tipo]}`}{novo.noCabo ? " (em cima do cabo)" : ""}</p>
            <input className="w-full rounded border px-2 py-1" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} placeholder="Nome" autoFocus />
            <p className="text-[11px] text-amber-700">Nasce como <b>Projeto</b>; depois de instalado, marque &quot;Implantada&quot;.</p>
            <input className="w-full rounded border px-2 py-1" value={novo.codigo} onChange={(e) => setNovo({ ...novo, codigo: e.target.value })} placeholder="Código" />
            {(novo.tipo === "olt" || novo.tipo === "dio") && (
              <select className="w-full rounded border px-2 py-1" value={novo.equip} onChange={(e) => setNovo({ ...novo, equip: e.target.value })}>
                <option value="">Equipamento do cadastro…</option>
                {catalogo.filter((i) => i.categoria === novo.tipo).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
              </select>
            )}
            {novo.tipo === "olt" && (
              <label className="block space-y-0.5">
                <span className="text-[11px] text-slate-500">DIO 01 da estação (outros: no painel da estação)</span>
                <select className="w-full rounded border px-2 py-1" value={novo.equipDio ?? ""} onChange={(e) => setNovo({ ...novo, equipDio: e.target.value })}>
                  <option value="">Tipo de DIO do cadastro…</option>
                  {catalogo.filter((i) => i.categoria === "dio").map((i) => <option key={i.id} value={i.id}>{i.nome}{i.portas ? ` · ${i.portas} portas` : ""}</option>)}
                </select>
              </label>
            )}
            <div className="flex gap-1.5">
              <button type="button" disabled={gravando} onClick={() => void gravarNovo()} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white disabled:opacity-60">{gravando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Gravar"}</button>
              <button type="button" onClick={() => setNovo(null)} className="rounded-lg border px-3 py-1.5">Cancelar</button>
            </div>
          </div>
        )}

        {ferr === "cabo" && escolhaDio && (
          <div className="space-y-1.5 rounded-xl border border-indigo-200 bg-indigo-50 p-2">
            <p className="font-semibold text-indigo-900">{desenho?.caminho.length ? "Chega" : "Sai"} por qual DIO da {elDe.get(escolhaDio)?.nome}?</p>
            <div className="flex flex-wrap gap-1.5">
              {diosDa(escolhaDio).map((d) => {
                const eq = catalogo.find((i) => i.id === d.equipamento_id);
                const temSaida = cabos.some((x) => x.caminho?.includes(d.chave) && (x.capacidade ?? 0) > 1);
                return (
                  <button key={d.chave} type="button" onClick={() => acrescentar(d.chave)}
                    className="rounded-lg bg-white px-2 py-1 font-semibold text-slate-700 shadow-sm ring-1 ring-indigo-200 hover:bg-indigo-600 hover:text-white">
                    {d.nome}{eq?.portas ? ` · ${eq.portas}p` : ""}{temSaida ? " · já tem cabo" : ""}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => setEscolhaDio(null)} className="text-[11px] text-slate-500 hover:underline">cancelar</button>
          </div>
        )}
        {ferr === "cabo" && desenho && (
          <div className="space-y-1.5">
            <p className="font-semibold">Desenhar cabo</p>
            <p>
              {!desenho.caminho.length ? "Clique na caixa de onde o cabo sai." : <>Saindo de <b>{elDe.get(desenho.caminho[0])?.nome}</b>{desenho.caminho.length > 1 ? <> · passa por {desenho.caminho.slice(1).map((k) => elDe.get(k)?.nome).join(" → ")}</> : null}. Clique no mapa para as curvas e na próxima caixa.</>}
            </p>
            {desenho.caminho.length >= 2 && (
              <select className="w-full rounded border px-2 py-1" value={tipoCabo} onChange={(e) => setTipoCabo(e.target.value)}>
                <option value="">Tipo de cabo…</option>
                {tiposCabo.map((t) => <option key={t.id} value={t.id}>{t.nome} · {t.capacidade}F</option>)}
              </select>
            )}
            <div className="flex flex-wrap gap-1.5">
              <button type="button" disabled={desenho.caminho.length < 2 || !!desenho.atual.length || gravando} onClick={() => void concluirCabo()} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50" title={desenho.atual.length ? "Termine numa caixa" : undefined}>Gravar cabo</button>
              <button type="button" disabled={!desenho.atual.length && desenho.caminho.length < 1} onClick={() => setDesenho(desenho.atual.length ? { ...desenho, atual: desenho.atual.slice(0, -1) } : desenho.caminho.length > 1 ? { caminho: desenho.caminho.slice(0, -1), trechos: desenho.trechos.slice(0, -1), atual: desenho.trechos.at(-1) ?? [] } : { caminho: [], trechos: [], atual: [] })} className="flex items-center gap-1 rounded-lg border px-2 py-1.5"><Undo2 className="h-3.5 w-3.5" /> Desfazer</button>
              <button type="button" onClick={() => escolher("navegar")} className="rounded-lg border px-2 py-1.5">Cancelar</button>
            </div>
          </div>
        )}

        {posicionando && (
          <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-2 font-semibold text-indigo-900">
            <MapPin className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">Clique no mapa onde fica a casa de <b>{nomeCliente(posicionando) ?? "o cliente"}</b>.</span>
            {gravando ? <Loader2 className="h-4 w-4 animate-spin" /> : <button type="button" onClick={() => setPosicionando(null)} className="text-[11px] font-normal text-slate-500 hover:underline">cancelar</button>}
          </div>
        )}
        {ferr === "navegar" && cliAtual && !posicionando && (() => {
          const sc = sinalCli.get(cliAtual.id);
          const alerta = sc?.diferenca !== undefined && Math.abs(sc.diferenca) > DIFERENCA_ALERTA;
          const caiu = clientesCaidos.some((x) => x.id === cliAtual.id);
          return (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full text-white" style={{ background: COR_FAIXA[faixaOnt(cliAtual.pot_medida ?? sc?.ont)] }}><Home className="h-3.5 w-3.5" /></span>
                <div className="min-w-0 flex-1"><p className="truncate font-bold">{cliAtual.nome}</p><p className="text-[10px] text-slate-500"><span className="font-mono">{cliAtual.codigo}</span>{cliAtual.endereco ? ` · ${cliAtual.endereco}` : ""}</p></div>
                <button type="button" onClick={() => setCliSel(null)}><X className="h-4 w-4" /></button>
              </div>
              {(cliAtual.ont_modelo || cliAtual.ont_serial) && <p className="text-[11px] text-slate-600">ONT {cliAtual.ont_modelo}{cliAtual.ont_serial ? <> · <span className="font-mono">{cliAtual.ont_serial}</span></> : null}</p>}
              {sc?.onde ? (
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded-xl bg-slate-100 p-1.5"><p className="text-sm font-black tabular-nums">{sc.porta !== undefined ? dbmCurto(sc.porta) : "—"}</p><p className="text-[10px] text-slate-500">porta {sc.onde.porta}</p></div>
                  <div className="rounded-xl p-1.5 text-white" style={{ background: COR_FAIXA[faixaOnt(sc.ont)] }}><p className="text-sm font-black tabular-nums">{sc.ont !== undefined ? dbmCurto(sc.ont) : "—"}</p><p className="text-[10px]">ONT calculada · {TEXTO_FAIXA[faixaOnt(sc.ont)]}</p></div>
                  <div className="rounded-xl bg-slate-100 p-1.5"><p className="text-sm font-black tabular-nums" style={{ color: cliAtual.pot_medida !== undefined ? COR_FAIXA[faixaOnt(cliAtual.pot_medida)] : undefined }}>{cliAtual.pot_medida !== undefined ? dbmCurto(cliAtual.pot_medida) : "—"}</p><p className="text-[10px] text-slate-500">medida{cliAtual.pot_data ? ` ${cliAtual.pot_data.split("-").reverse().slice(0, 2).join("/")}` : ""}</p></div>
                </div>
              ) : <p className="rounded-xl bg-slate-100 px-2.5 py-2 text-slate-500">Sem ligação: ligue o cliente numa porta no Unifilar → Clientes nas portas.</p>}
              {alerta && <p className="flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 font-semibold text-amber-800"><AlertTriangle className="h-3.5 w-3.5" /> Medida difere {sc!.diferenca! > 0 ? "+" : ""}{sc!.diferenca} dB da conta.</p>}
              {caiu && <p className="flex items-center gap-1 rounded-lg bg-red-50 px-2 py-1 font-semibold text-red-700"><Zap className="h-3.5 w-3.5" /> Fica sem sinal no rompimento simulado.</p>}
              {caminhoSel && (
                <p className="text-[11px] text-slate-600"><b>Caminho:</b> {caminhoSel.elementos.map((e, i) => `${e.nome}${i === 0 && e.porta ? ` (PON ${e.porta})` : ""}`).join(" → ")} → porta {sc?.onde?.porta} → ONT · drop {cliAtual.drop_m ?? 0} m</p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {editando && <button type="button" onClick={() => setPosicionando(cliAtual.id)} className="flex items-center gap-1 rounded-lg border px-2 py-1.5"><MapPin className="h-3.5 w-3.5" /> {cliAtual.lat !== undefined ? "Mudar a casa" : "Pôr a casa no mapa"}</button>}
                {sc?.onde && onAbrirNoUnifilar && <button type="button" onClick={() => onAbrirNoUnifilar(sc.onde!.caixa.chave)} className="rounded-lg border px-2 py-1.5">Abrir {nomeCurto(sc.onde.caixa.nome, 16)} no Unifilar</button>}
              </div>
            </div>
          );
        })()}
        {ferr === "navegar" && !sel && !cliAtual && !posicionando && (
          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-slate-600"><Hand className="h-3.5 w-3.5" /> Clique num elemento ou cabo para ver e mudar.</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
              {corPorFibras ? <>
                {COR_CAPACIDADE.filter(([n]) => cabos.some((c) => c.capacidade !== undefined && corCapacidade(c.capacidade) === corCapacidade(n))).map(([n, h]) => (
                  <span key={n} className="flex items-center gap-1"><span className="inline-block h-1.5 w-5 rounded-full" style={{ background: h }} />{n} FO</span>
                ))}
                <span className="flex items-center gap-1"><span className="inline-block h-1.5 w-5 rounded-full bg-slate-400" /> sem tamanho</span>
                <span className="flex items-center gap-1"><span className="inline-block h-1.5 w-5 rounded-full bg-slate-500 [background-image:repeating-linear-gradient(90deg,#fff_0_3px,transparent_3px_7px)]" /> com sinal (a luz corre por dentro)</span>
              </> : <>
              <span className="flex items-center gap-1"><span className="inline-block h-1.5 w-5 rounded-full bg-emerald-600" /> com sinal (a luz corre no sentido dela)</span>
              <span className="flex items-center gap-1"><span className="inline-block h-0 w-5 border-t-2 border-dashed border-slate-400" /> sem sinal</span>
              {(["otima", "boa", "limite", "abaixo"] as const).map((n) => <span key={n} className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: COR_NIVEL[n] }} />{n === "otima" ? "ótima" : n === "boa" ? "boa" : n === "limite" ? "no limite" : "abaixo"}</span>)}
              </>}
              <span className="flex items-center gap-1"><span className="inline-block h-0 w-5 border-t-[3px] border-dotted border-amber-500" /> projeto (não implantado)</span>
            </div>
          </div>
        )}

        {ferr === "navegar" && elSel && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="inline-block h-5 w-5" dangerouslySetInnerHTML={{ __html: iconeSvg(elSel.tipo ?? "outro", 20) }} />
              <input key={elSel.chave + elSel.nome} readOnly={!editando} defaultValue={elSel.nome} onBlur={(e) => { if (editando) void renomear(elSel, e.target.value); }} className="min-w-0 flex-1 rounded border px-2 py-1 font-semibold" />
              <button type="button" onClick={() => setSel(null)}><X className="h-4 w-4" /></button>
            </div>
            {(TIPOS_TROCAVEIS as readonly string[]).includes(elSel.tipo ?? "") ? (
              <p className="flex flex-wrap items-center gap-1 text-slate-500">
                <select title="Trocar o tipo (a CEO vira CTO, a HUB vira CEO…): código, cabos e emendas continuam" value={elSel.tipo} disabled={gravando || !editando}
                  onChange={(ev) => void trocarTipo(elSel, ev.target.value as (typeof TIPOS_TROCAVEIS)[number])} className="rounded border px-1 py-0.5 font-semibold text-slate-700">
                  {TIPOS_TROCAVEIS.map((t) => <option key={t} value={t}>{TIPO_ELEMENTO_LABEL[t]}</option>)}
                </select>
                · código {elSel.codigo}{editando ? " · arraste o ícone para mover" : ""}
              </p>
            ) : <p className="text-slate-500">{TIPO_ELEMENTO_LABEL[elSel.tipo ?? "outro"]} · código {elSel.codigo}{editando ? " · arraste o ícone para mover" : ""}</p>}
            <SeletorSituacao valor={elSel.situacao} disabled={gravando || !editando} onTrocar={(v) => void trocarSituacao({ k: "el", c: elSel }, v)} />
            {pons(elSel.chave).length ? (
              <div className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-white shadow-inner" style={{ background: `linear-gradient(135deg, ${COR_NIVEL[nivelPotencia(potDe.get(elSel.chave))]}, #0f172a)` }}>
                <Activity className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate font-semibold" title={pons(elSel.chave).join(", ")}>{ponsSemOlt(elSel)}</span>
                <span className="text-sm font-bold tabular-nums">{formatDbm(potDe.get(elSel.chave))}</span>
              </div>
            ) : <p className="rounded-xl bg-slate-100 px-2.5 py-2 text-slate-500">Sem sinal: ligue uma fibra até aqui no Unifilar.</p>}
            {(() => {
              const o = ocupDe(elSel);
              if (!o) return null;
              const f = portasFinais(elSel.splitters!);
              return (
                <div className="space-y-1.5 rounded-xl border border-slate-200 p-2">
                  <div className="flex items-center gap-2">
                    <Users className="h-3.5 w-3.5 text-slate-500" />
                    <span className="font-semibold">Portas {o.u}/{o.t}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full" style={{ width: `${(o.u / o.t) * 100}%`, background: COR_OCUPACAO[faixaOcupacao(o.u, o.t)] }} /></span>
                    <span className="text-slate-500">{o.cli} cliente{o.cli !== 1 ? "s" : ""}</span>
                  </div>
                  <div className="grid grid-cols-8 gap-1">
                    {f.map(({ spl, porta }) => (
                      <span key={`${spl.id}|${porta.numero}`} title={porta.status === "cliente" ? nomeCliente(porta.cliente_id) ?? porta.descricao ?? "cliente" : porta.status === "ramal" ? `ramal ${porta.descricao ?? ""}` : "livre"}
                        className={`flex h-6 items-center justify-center rounded-md text-[10px] font-bold ${porta.status === "cliente" ? "bg-sky-600 text-white" : porta.status === "ramal" ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-500 ring-1 ring-slate-200"}`}>{porta.numero}</span>
                    ))}
                  </div>
                  {f.some((x) => x.porta.status === "cliente") && (
                    <ul className="space-y-0.5 text-[11px]">
                      {f.filter((x) => x.porta.status === "cliente").map(({ spl, porta }) => {
                        const c = porta.cliente_id ? clientes.find((x) => x.id === porta.cliente_id) : undefined;
                        const sc = c ? sinalCli.get(c.id) : undefined;
                        return (
                          <li key={`${spl.id}|${porta.numero}`} className="flex items-center gap-1.5">
                            <b>{porta.numero}</b> · <span className="min-w-0 flex-1 truncate">{c?.nome ?? porta.descricao ?? "cliente"}</span>
                            {sc?.ont !== undefined && <span className="rounded-full px-1.5 text-[10px] font-bold text-white" style={{ background: COR_FAIXA[faixaOnt(c?.pot_medida ?? sc.ont)] }}>{dbmCurto(c?.pot_medida ?? sc.ont)}</span>}
                            {c && <button type="button" title={c.lat !== undefined ? "Ver a casa no mapa" : "Pôr a casa no mapa"} onClick={() => { setSel(null); setCliSel(c.id); if (c.lat !== undefined && c.lon !== undefined) setVoo((v) => ({ p: { lat: c.lat!, lon: c.lon! }, n: v.n + 1 })); else setPosicionando(c.id); }} className="text-indigo-700"><MapPin className="h-3.5 w-3.5" /></button>}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {onAbrirNoUnifilar && <button type="button" onClick={() => onAbrirNoUnifilar(elSel.chave)} className="text-[11px] font-semibold text-indigo-700 hover:underline">Ligar ou mudar cliente: Unifilar → Clientes nas portas</button>}
                </div>
              );
            })()}
            {(elSel.tipo === "olt" || elSel.tipo === "dio") && (
              <label className="flex items-center gap-1.5">
                <span className="text-slate-500">Equipamento</span>
                <select disabled={!editando} value={elSel.equipamento_id ?? ""} onChange={(ev) => void salvarCaixa({ ...elSel, equipamento_id: ev.target.value, atualizado_por: usuario }).then(onCaixa)} className="min-w-0 flex-1 rounded border px-1.5 py-1">
                  <option value="">Escolha…</option>
                  {catalogo.filter((i) => i.categoria === elSel.tipo).map((i) => <option key={i.id} value={i.id}>{i.nome}{i.categoria === "dio" && i.portas ? ` · ${i.portas} portas` : ""}{i.categoria === "olt" && i.potencia_tx !== undefined ? ` · ${formatDbm(i.potencia_tx)}` : ""}</option>)}
                </select>
              </label>
            )}
            {editando && elSel.tipo === "dio" && !estacaoDe.get(elSel.chave) && (() => {
              // DIO solto: a OLT mais perto (até 500 m) e o botão para pôr o DIO na estação dela
              const olts = caixas.filter((c) => c.tipo === "olt" && c.lat !== undefined && c.lon !== undefined);
              const perto = olts.map((o) => ({ o, d: distanciaMetros({ lat: o.lat!, lon: o.lon! }, { lat: elSel.lat ?? 0, lon: elSel.lon ?? 0 }) }))
                .filter((x) => x.d < 500).sort((x, y) => x.d - y.d)[0];
              return perto ? (
                <button type="button" onClick={() => void moverElemento(elSel, { lat: perto.o.lat!, lon: perto.o.lon! })} className="rounded-lg bg-slate-800 px-2 py-1.5 font-semibold text-white">
                  Pôr na estação da {perto.o.nome} ({Math.round(perto.d)} m)
                </button>
              ) : null;
            })()}
            {elSel.tipo === "dio" && estacaoDe.get(elSel.chave) && (
              <button type="button" onClick={() => setSel({ k: "el", chave: estacaoDe.get(elSel.chave)! })} className="text-[11px] font-semibold text-indigo-700 hover:underline">← Voltar para a estação ({elDe.get(estacaoDe.get(elSel.chave)!)?.nome})</button>
            )}
            {editando && elSel.tipo === "olt" && (() => {
              const errados = cabos.filter((c) => (c.capacidade ?? 0) > 1 && c.caminho?.includes(elSel.chave));
              if (!errados.length) return null;
              const ds = diosDa(elSel.chave);
              return (
                <div className="space-y-1.5 rounded-xl border border-amber-300 bg-amber-50 p-2 text-amber-900">
                  <p className="flex items-center gap-1 font-semibold"><AlertTriangle className="h-3.5 w-3.5" /> Cabo de rede ligado direto na OLT</p>
                  <p className="text-[11px]">O cabo de rede sai do DIO; na OLT só entra o cordão de cada PON. Passe {errados.length > 1 ? "cada cabo" : "o cabo"} para um DIO da estação: o traçado fica igual e as fibras saem fundidas 1:1 nos adaptadores.</p>
                  {errados.map((c) => (
                    <div key={c.chave} className="flex flex-wrap items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate font-mono text-[11px]" title={c.nome}>{rotuloCabo(c.nome, 26)}</span>
                      {ds.map((d) => <button key={d.chave} type="button" disabled={gravando} onClick={() => void passarCaboParaDio(c, elSel, d.chave)} className="rounded-lg bg-amber-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-60">Passar para o {d.nome}</button>)}
                      <button type="button" disabled={gravando} onClick={() => void passarCaboParaDio(c, elSel, "novo")} className="rounded-lg border border-amber-500 bg-white px-2 py-1 text-[11px] font-semibold text-amber-800 disabled:opacity-60">{ds.length ? "Novo DIO" : "Criar DIO e passar"}</button>
                    </div>
                  ))}
                </div>
              );
            })()}
            {elSel.tipo === "olt" && <PonsDaOlt key={elSel.chave} editando={editando} olt={elSel} dios={diosDa(elSel.chave)} caixas={caixas} cabos={cabos} catalogo={catalogo} usuario={usuario} onCaixa={onCaixa} onCabo={onCabo} onCaboFora={onCaboFora} onErro={setErro}
              onAbrirDio={(k) => setSel({ k: "el", chave: k })} />}
            {editando && elSel.tipo !== "olt" && elSel.tipo !== "dio" && elSel.tipo !== "predio" && elSel.lat !== undefined && elSel.lon !== undefined && (() => {
              const aberto = passarDe === elSel.chave;
              const perto = aberto ? cabosPertoDaCaixa({ ...elSel, lat: elSel.lat, lon: elSel.lon }, desenhados, elDeDesenho) : [];
              return (
                <div className="rounded-xl border border-slate-200 p-2">
                  <button type="button" onClick={() => setPassarDe(aberto ? null : elSel.chave)} className="flex w-full items-center justify-between text-left font-semibold text-slate-700">
                    <span>Passar cabo por aqui</span><span className="text-slate-400">{aberto ? "−" : "+"}</span>
                  </button>
                  {aberto && (perto.length ? (
                    <div className="mt-1.5 space-y-1">
                      <p className="text-[11px] text-slate-500">Cabos que passam a até 40 m e não entram nela. O cabo passa a entrar e sair da caixa; as fibras seguem direto.</p>
                      {perto.map((x) => (
                        <div key={x.cabo.chave} className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1">
                          <span className="min-w-0 flex-1 truncate" title={x.cabo.nome}>{nomeCurto(x.cabo.nome, 34)}</span>
                          <span className="shrink-0 text-[11px] tabular-nums text-slate-500">{x.metros} m</span>
                          <button type="button" disabled={gravando} onClick={() => void passarCabo(x.cabo, x.t, elSel)}
                            className="shrink-0 rounded-md bg-sky-700 px-2 py-0.5 text-[11px] font-semibold text-white disabled:opacity-50">Passar</button>
                        </div>
                      ))}
                    </div>
                  ) : <p className="mt-1.5 text-[11px] text-slate-500">Nenhum cabo passa a até 40 m desta caixa sem entrar nela. Arraste a caixa para perto do cabo e abra de novo.</p>)}
                </div>
              );
            })()}
            <div className="flex flex-wrap gap-1.5">
              {elSel.tipo === "predio" && onAbrirPredio && <button type="button" onClick={() => onAbrirPredio(elSel.chave)} className="flex items-center gap-1 rounded-lg bg-sky-700 px-2 py-1.5 font-semibold text-white">Abrir prédio</button>}
              {onAbrirNoUnifilar && <button type="button" onClick={() => onAbrirNoUnifilar(elSel.chave)} className="flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1.5 font-semibold text-white"><Network className="h-3.5 w-3.5" /> Abrir no Unifilar</button>}
              {editando && <button type="button" onClick={() => void apagarElemento(elSel)} className="flex items-center gap-1 rounded-lg border border-red-300 px-2 py-1.5 text-red-700"><Trash2 className="h-3.5 w-3.5" /> Apagar</button>}
            </div>
          </div>
        )}

        {ferr === "navegar" && caboSel && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Cable className="h-4 w-4" />
              <b className="min-w-0 flex-1 truncate" title={caboSel.nome}>{rotuloCabo(caboSel.nome, 40)}</b>
              <button type="button" onClick={() => setSel(null)}><X className="h-4 w-4" /></button>
            </div>
            <select disabled={!editando} className="w-full rounded border px-2 py-1" value={caboSel.tipo_id ?? ""} onChange={(e) => void trocarTipoCabo(caboSel, e.target.value)}>
              <option value="">Tipo de cabo…</option>
              {tiposCabo.map((t) => <option key={t.id} value={t.id}>{t.nome} · {t.capacidade}F</option>)}
            </select>
            <SeletorSituacao valor={caboSel.situacao} disabled={gravando || !editando} onTrocar={(v) => void trocarSituacao({ k: "cabo", c: caboSel }, v)} />
            <ul className="space-y-0.5">
              {caboSel.caminho!.slice(1).map((k, t) => {
                const fs = acesas(caboSel, t);
                return (
                  <li key={t} className="flex items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate">{nomeCurto(elDe.get(caboSel.caminho![t])?.nome ?? "?", 16)} → {nomeCurto(elDe.get(k)?.nome ?? "?", 16)}</span>
                    <span className="text-slate-500">{formatMetros(caboSel.trechos?.[t]?.metros ?? 0)}</span>
                    {fs.slice(0, 6).map((f) => <span key={f} className="inline-block h-2.5 w-2.5 rounded-full border border-black/20" style={{ background: corFibra(f, caboSel.nome).hex }} title={`F${f} · ${formatDbm(sinal.trechos.get(`${chaveCabo(caboSel.nome)}|${f}|${t}`)?.pot)}`} />)}
                  </li>
                );
              })}
            </ul>
            {caboSel.fibras.some((x) => x.status === "rompida" || x.status === "reservada" || x.descricao) && (
              <div className="space-y-0.5 rounded-lg bg-slate-50 p-1.5">
                {[...caboSel.fibras].sort((a, b) => a.numero - b.numero).filter((x) => x.status === "rompida" || x.status === "reservada" || x.descricao).map((x) => (
                  <p key={x.numero} className="flex items-center gap-1.5 text-[11px]">
                    <span className="inline-block h-2.5 w-2.5 rounded-full border border-black/20" style={{ background: corFibra(x.numero, caboSel.nome).hex }} />
                    <b>F{String(x.numero).padStart(2, "0")}</b>
                    {x.status === "rompida" && <span className="rounded bg-red-600 px-1 text-[9px] font-black text-white">DEFEITO</span>}
                    {x.status === "reservada" && <span className="rounded bg-amber-500 px-1 text-[9px] font-black text-white">RESERVA</span>}
                    {x.descricao && <span className="min-w-0 flex-1 truncate text-slate-600" title={x.descricao}>{x.descricao}</span>}
                  </p>
                ))}
              </div>
            )}
            {caboSel.caminho!.length > 2 && (
              <div className="space-y-1 rounded-lg border border-slate-200 p-1.5">
                <p className="text-[11px] font-semibold text-slate-500">Passa por dentro de</p>
                {caboSel.caminho!.slice(1, -1).map((k) => {
                  const x = elDe.get(k);
                  return (
                    <div key={k} className="flex items-center gap-1.5">
                      <span className="inline-block h-4 w-4 shrink-0" dangerouslySetInnerHTML={{ __html: iconeSvg((x?.tipo ?? "outro") as TipoElementoRota, 16) }} />
                      <span className="min-w-0 flex-1 truncate">{x?.nome ?? k}</span>
                      {editando && <button type="button" disabled={gravando} onClick={() => void desgrudar(caboSel, k)} title="O cabo só passa perto: tira a caixa do caminho dele"
                        className="rounded-md border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50">Desgrudar</button>}
                    </div>
                  );
                })}
              </div>
            )}
            {editando ? <p className="text-[11px] text-slate-500">Traçado: arraste os pontos brancos, clique no “+” para inserir uma curva e use o clique direito num ponto para apagar. Os metros se refazem sozinhos.</p> : <p className="text-[11px] text-slate-500">Para mudar o traçado, o tipo ou apagar, ligue o modo <b>Editar</b> no alto do mapa.</p>}
            {editando && <button type="button" disabled={gravando} onClick={() => void inverterCabo(caboSel)} title="Troca o começo e o fim do cabo (o nome e a ordem das caixas)"
              className="flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"><ArrowLeftRight className="h-3.5 w-3.5" /> Inverter sentido</button>}
            {editando && <button type="button" disabled={gravando} onClick={() => void apagarCabo(caboSel)} className="flex items-center gap-1 rounded-lg border border-red-300 px-2 py-1.5 text-red-700"><Trash2 className="h-3.5 w-3.5" /> Apagar cabo</button>}
          </div>
        )}
      </div>
    </div>
  );
}

/** OLT: as portas PON e o cordão de cada uma até um adaptador de um DIO da estação (pode ser mais de um DIO) */
function PonsDaOlt({ editando, olt, dios: diosEstacao, caixas, cabos, catalogo, usuario, onCaixa, onCabo, onCaboFora, onErro, onAbrirDio }: {
  editando: boolean; olt: CaixaRede; dios: CaixaRede[]; caixas: CaixaRede[]; cabos: CaboRede[]; catalogo: ItemCatalogo[]; usuario: string;
  onCaixa: (c: CaixaRede) => void; onCabo: (c: CaboRede) => void; onCaboFora: (chave: string) => void; onErro: (e: string | null) => void;
  onAbrirDio: (chave: string) => void;
}) {
  const dios = diosEstacao.length ? diosEstacao : caixas.filter((c) => c.tipo === "dio");
  /** O cordão chega mesmo neste DIO? (adaptador com cordão de outro DIO não conta) */
  const chegaNo = (cabo: string, dio: string) => !!cabos.find((x) => chaveCabo(x.nome) === chaveCabo(cabo))?.caminho?.includes(dio);
  /** DIO e adaptador de cada PON (pelo cordão) */
  const ligacaoDa = (cabo: string) => {
    for (const d of dios) {
      const a = d.adaptadores?.find((x) => x.de && chaveCabo(x.de.cabo) === chaveCabo(cabo) && chegaNo(x.de.cabo, d.chave));
      if (a) return { dio: d, n: a.n };
    }
    return null;
  };
  const pons = olt.cordoes ?? [];
  // sugestões: a porta seguinte à última, o DIO da última PON e o primeiro adaptador livre dele
  const ultima = pons.at(-1);
  const proxPorta = (() => {
    const m = ultima?.porta.match(/^(\d+)\/(\d+)\/(\d+)$/);
    return m ? `${m[1]}/${m[2]}/${+m[3] + 1}` : "0/1/1";
  })();
  const dioPadrao = (ultima && ligacaoDa(ultima.para.cabo)?.dio.chave) || dios[0]?.chave || "";
  const livre = (chave: string) => {
    const d = caixas.find((c) => c.chave === chave);
    const usados = new Set((d?.adaptadores ?? []).filter((a) => a.de && chegaNo(a.de.cabo, chave)).map((a) => a.n));
    let n = 1;
    while (usados.has(n)) n++;
    return n;
  };
  const [porta, setPorta] = useState(proxPorta);
  const [dio, setDio] = useState(dioPadrao);
  const [n, setN] = useState(String(livre(dioPadrao)));
  const [gravando, setGravando] = useState(false);
  const [filtro, setFiltro] = useState("");
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  /** PONs agrupadas pelo DIO, em ordem de porta (0/1/2 antes de 0/1/10) */
  const ordemPorta = (p: string) => p.split("/").map((x) => x.padStart(4, "0")).join("/");
  const grupos = (() => {
    const f = filtro.trim();
    const m = new Map<string, { chave: string; nome: string; itens: { c: (typeof pons)[number]; n?: number }[] }>();
    for (const c of pons) {
      if (f && !c.porta.includes(f)) continue;
      const lig = ligacaoDa(c.para.cabo);
      const chave = lig?.dio.chave ?? "-";
      if (!m.has(chave)) m.set(chave, { chave, nome: lig?.dio.nome ?? "Sem DIO", itens: [] });
      m.get(chave)!.itens.push({ c, n: lig?.n });
    }
    const lista = [...m.values()];
    for (const g of lista) g.itens.sort((a, b) => ordemPorta(a.c.porta).localeCompare(ordemPorta(b.c.porta)));
    return lista.sort((a, b) => (a.chave === "-" ? 1 : b.chave === "-" ? -1 : a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })));
  })();
  /** com poucas PONs ou procurando, tudo aberto; senão cada DIO começa fechado */
  const abertoGrupo = (g: { chave: string }) => abertos[g.chave] ?? (!!filtro.trim() || pons.length <= 8);

  async function adicionar() {
    onErro(null);
    const d = caixas.find((c) => c.chave === dio);
    const num = parseInt(n, 10);
    if (!/^\d+\/\d+\/\d+$/.test(porta.trim())) { onErro("Porta PON no formato 0/1/1."); return; }
    if (!d || !num) { onErro("Escolha o DIO e o adaptador."); return; }
    if (pons.some((c) => c.porta === porta.trim())) { onErro(`A PON ${porta} já tem cordão.`); return; }
    if (d.adaptadores?.some((a) => a.n === num && a.de && chegaNo(a.de.cabo, d.chave))) { onErro(`O adaptador ${num} do ${d.nome} já está em uso.`); return; }
    setGravando(true);
    try {
      const codigo = proximoCodigoCabo(cabos.map((c) => c.nome));
      const nome = comCodigo(`Cordão ${porta.trim()} ${nomeCurto(olt.nome, 20)} → ${nomeCurto(d.nome, 20)}`, codigo);
      const cordao = await salvarCabo({ chave: codigo, nome, capacidade: 1, fibras: [], caminho: [olt.chave, d.chave], trechos: [{ pontos: [], metros: 3, mesmo_poste: true }], atualizado_por: usuario });
      onCabo(cordao);
      onCaixa(await salvarCaixa({ ...olt, cordoes: [...pons, { porta: porta.trim(), para: { cabo: nome, fibra: 1 } }], atualizado_por: usuario }));
      // o adaptador N entrega a fibra N do cabo que sai do DIO (quando só há um)
      const saem = cabos.filter((c) => c.caminho?.includes(d.chave) && (c.capacidade ?? 0) > 1);
      const para = saem.length === 1 ? { cabo: saem[0].nome, fibra: num } : undefined;
      const outros = (d.adaptadores ?? []).filter((a) => a.n !== num && (!a.de || chegaNo(a.de.cabo, d.chave)));
      onCaixa(await salvarCaixa({ ...d, adaptadores: [...outros, { n: num, de: { cabo: nome, fibra: 1 }, ...(para ? { para } : {}) }], atualizado_por: usuario }));
      // a próxima já sai sugerida
      const m = porta.trim().match(/^(\d+)\/(\d+)\/(\d+)$/);
      if (m) setPorta(`${m[1]}/${m[2]}/${+m[3] + 1}`);
      setN(String(num + 1));
    } catch (e) {
      onErro(e instanceof Error ? e.message : "Não foi possível ligar a PON.");
    } finally {
      setGravando(false);
    }
  }

  /** Desliga a PON: some o cordão, sai da OLT e libera o adaptador do DIO */
  async function desligarPon(p: string, cabo: string) {
    if (!(await confirmar(`Desligar a PON ${p}? O cordão dela some e o adaptador do DIO fica livre.`, { ok: "Desligar", perigo: true }))) return;
    setGravando(true);
    try {
      const lig = ligacaoDa(cabo);
      if (lig) onCaixa(await salvarCaixa({ ...lig.dio, adaptadores: (lig.dio.adaptadores ?? []).filter((a) => a.n !== lig.n), atualizado_por: usuario }));
      onCaixa(await salvarCaixa({ ...olt, cordoes: pons.filter((c) => c.porta !== p), atualizado_por: usuario }));
      const cb = cabos.find((x) => chaveCabo(x.nome) === chaveCabo(cabo));
      if (cb) { await excluirCabo(cb.id); onCaboFora(cb.chave); }
    } catch (e) {
      onErro(e instanceof Error ? e.message : "Não foi possível desligar a PON.");
    } finally {
      setGravando(false);
    }
  }

  /** DIO novo na mesma estação, ao lado da OLT */
  async function novoDio() {
    setGravando(true);
    try {
      const codigo = proximoCodigoElemento(caixas.map((c) => c.codigo));
      const k = dios.length;
      const equip = catalogo.find((i) => i.categoria === "dio");
      const d = await salvarCaixa({
        chave: `PT:${codigo}`, nome: `DIO ${String(k + 1).padStart(2, "0")}`, tipo: "dio", codigo,
        lat: olt.lat, lon: olt.lon,
        ...(equip ? { equipamento_id: equip.id } : {}), portas: [], atualizado_por: usuario,
      });
      onCaixa(d);
      setDio(d.chave);
      setN("1");
    } catch (e) {
      onErro(e instanceof Error ? e.message : "Não foi possível criar o DIO.");
    } finally {
      setGravando(false);
    }
  }

  return (
    <div className="space-y-1.5 rounded-xl border border-slate-200 p-2">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate font-semibold">Portas PON da {olt.nome}</p>
        <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">{pons.length} ligada{pons.length !== 1 ? "s" : ""}</span>
      </div>
      {pons.length > 8 && (
        <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Procurar PON (ex.: 0/3)" className="w-full rounded border px-2 py-1" />
      )}
      {grupos.map((g) => (
        <div key={g.chave} className="rounded-lg bg-slate-50">
          <button type="button" onClick={() => setAbertos((a) => ({ ...a, [g.chave]: !abertoGrupo(g) }))} className="flex w-full items-center gap-1.5 px-2 py-1 text-left">
            <span className="text-slate-400">{abertoGrupo(g) ? "▾" : "▸"}</span>
            <span className="min-w-0 flex-1 truncate font-semibold">{g.nome}</span>
            <span className="shrink-0 text-[10px] text-slate-500">{g.itens.length} PON{g.itens.length !== 1 ? "s" : ""}</span>
          </button>
          {abertoGrupo(g) && <ul className="space-y-0.5 px-1 pb-1">
            {g.itens.map(({ c, n }) => (
              <li key={c.porta} className="flex items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-white">
                <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                <b className="tabular-nums">{c.porta}</b>
                <span className="min-w-0 flex-1 truncate text-slate-600">{n ? `→ adaptador ${n}` : "→ sem DIO"}</span>
                {editando && <button type="button" disabled={gravando} onClick={() => void desligarPon(c.porta, c.para.cabo)} title={`Desligar a PON ${c.porta}`} className="rounded p-0.5 text-red-600 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" /></button>}
              </li>
            ))}
          </ul>}
        </div>
      ))}
      {filtro && !grupos.length && <p className="text-slate-500">Nenhuma PON com &ldquo;{filtro}&rdquo;.</p>}
      {editando && <div className="flex flex-wrap items-center gap-1">
        <input value={porta} onChange={(e) => setPorta(e.target.value)} className="w-16 rounded border px-1.5 py-1" title="Porta PON (chassi/placa/porta)" />
        <span>→</span>
        <select value={dio} onChange={(e) => { setDio(e.target.value); setN(String(livre(e.target.value))); }} className="min-w-0 flex-1 rounded border px-1.5 py-1" title="DIO da estação">
          <option value="">DIO…</option>
          {dios.map((d) => <option key={d.chave} value={d.chave}>{d.nome}</option>)}
        </select>
        <input value={n} onChange={(e) => setN(e.target.value)} className="w-12 rounded border px-1.5 py-1" title="Adaptador do DIO" inputMode="numeric" />
        <button type="button" disabled={gravando} onClick={() => void adicionar()} className="rounded-lg bg-indigo-600 px-2 py-1 font-semibold text-white disabled:opacity-60">Ligar PON</button>
      </div>}
      <div className="space-y-1 border-t border-slate-200 pt-1.5">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 font-semibold">DIOs da estação</p>
          <span className="shrink-0 text-[10px] text-slate-500">{dios.length} DIO{dios.length !== 1 ? "s" : ""}</span>
        </div>
        {[...dios].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true })).map((d) => {
          const eq = catalogo.find((i) => i.id === d.equipamento_id);
          const usados = (d.adaptadores ?? []).filter((a) => a.de && chegaNo(a.de.cabo, d.chave)).length;
          const total = eq?.portas ?? 0;
          return (
            <div key={d.chave} className="space-y-1 rounded-lg bg-slate-50 p-1.5">
              <div className="flex items-center gap-1.5">
                <input key={d.nome} readOnly={!editando} defaultValue={d.nome} onBlur={(e) => { if (!editando) return; const v = e.target.value.trim(); if (v && v !== d.nome) void salvarCaixa({ ...d, nome: v, atualizado_por: usuario }).then(onCaixa); }}
                  className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 font-semibold hover:border-slate-300 focus:border-slate-300 focus:bg-white" title="Nome do DIO (toque para renomear)" />
                <button type="button" onClick={() => onAbrirDio(d.chave)} title="Ver este DIO no Unifilar" className="flex shrink-0 items-center gap-1 rounded-md bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"><Network className="h-3.5 w-3.5" />Ver</button>
              </div>
              <div className="flex items-center gap-1.5">
                <select disabled={!editando} value={d.equipamento_id ?? ""} onChange={(e) => void salvarCaixa({ ...d, equipamento_id: e.target.value, atualizado_por: usuario }).then(onCaixa)} className="w-28 shrink-0 rounded border bg-white px-1 py-0.5 text-[11px]" title="Tipo de DIO do cadastro">
                  <option value="">Tipo…</option>
                  {catalogo.filter((i) => i.categoria === "dio").map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                </select>
                <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-200" title={`${usados} adaptador(es) em uso`}>
                  {total > 0 && <span className="block h-full rounded-full" style={{ width: `${Math.min(100, (usados / total) * 100)}%`, background: COR_OCUPACAO[faixaOcupacao(usados, total)] }} />}
                </span>
                <span className="shrink-0 text-[10px] tabular-nums text-slate-600">{usados}/{total || "?"}</span>
              </div>
            </div>
          );
        })}
        {editando && <button type="button" disabled={gravando} onClick={() => void novoDio()} className="text-[11px] font-semibold text-indigo-700 hover:underline">+ Novo DIO na estação</button>}
      </div>
    </div>
  );
}
