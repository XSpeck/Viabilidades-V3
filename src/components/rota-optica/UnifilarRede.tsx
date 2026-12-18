"use client";
import { confirmar } from "@/lib/dialogo";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, PencilRuler, Maximize2, Minimize2, MousePointerClick, Route as RouteIcon, Save, Search, Trash2, Undo2, X, ZoomIn, ZoomOut, HardHat, Tag } from "lucide-react";
import { corFibra, perdaSplitter, TIPO_ELEMENTO_LABEL, type TipoElementoRota } from "@/lib/rotaOptica";
import { chaveElemento, portaPonDaRota } from "@/lib/arvorePon";
import { chaveCabo, codigoDoCabo, rotuloCabo, semCodigo } from "@/lib/cabosRede";
import { idCaixa, portasPara, registroCaixa, salvarCaixa, salvarLayoutUnifilar, type CaixaRede, type LayoutUnifilar, type SplitterCaixa } from "@/lib/caixasRede";
import { salvarCabo, type CaboRede, type FibraCabo } from "@/lib/cabosRede";
import { calcularSinal, idPontoRede, type SinalRede } from "@/lib/sinalRede";
import type { PortaDaRota } from "@/lib/rotasTecnico";
import { aplicado, aplicarRascunho, ehCaboRascunho, ehChaveRascunho, idDoRascunho, redeDosRascunhos, salvarRascunho, type RascunhoRede } from "@/lib/rascunhosRede";
import PainelRascunhos from "./PainelRascunhos";
import PainelRotasTecnico from "./PainelRotasTecnico";
import { cadastroDe, desligarRede, ligarRede, mapaDaCaixa, montarUnifilarRede, moverCordao, tipoEntreRede, type CadastroRede } from "@/lib/unifilarRede";
import { RELACOES_SPLITTER, type ItemCatalogo } from "@/lib/catalogoRede";
import {
  caminhoNaCaixa, idPonto, rotasDaFibra,
  type CaboUni, type ModeloUnifilar, type PontoUni,
} from "@/lib/unifilar";
import { IconeElemento, iconeSvg } from "./IconesRede";
import { cortar, dbmCurto, nomeCurto } from "@/lib/textoCompleto";
import { CALCULO_PADRAO } from "@/lib/rotaOptica";
import { potenciaPortasFinais } from "@/lib/potenciaCaixa";
import { partirNoMeio } from "@/lib/curvaDupla";
import { COR_NIVEL, nivelPotencia } from "@/lib/analiseRede";
import { ligacoesDosClientes, type ClienteRede } from "@/lib/clientesRede";
import type { PontaFibra, PortaCaixa, StatusPorta } from "@/lib/caixasRede";
import BuscaCliente from "./BuscaCliente";
import { COR_FAIXA, DIFERENCA_ALERTA, faixaOnt, sinalDoCliente, TEXTO_FAIXA, type SinalCliente } from "@/lib/clienteSinal";
import { CSS_MODO_ANIMACAO, SeletorAnimacao, useModoAnimacao } from "./ModoAnimacao";

/**
 * Diagrama da rede (estilo GeoGrid): uma janela escura onde as caixas vão abrindo em sequência.
 * Começa por uma caixa; clicando numa fibra de um cabo, a caixa do outro lado do cabo abre ao lado,
 * e o caminho da fibra acende em laranja por todas as caixas abertas.
 */
interface Props {
  /** Rede livre: os cabos com o caminho deles (o sinal é calculado aqui, com o que está sendo editado) */
  cabos: CaboRede[];
  caixas: CaixaRede[];
  catalogo: ItemCatalogo[];
  usuario: string;
  onCaixaSalva: (c: CaixaRede) => void;
  /** Cabo gravado daqui (o cordão de uma PON que passou para outro DIO) */
  onCaboSalvo?: (c: CaboRede) => void;
  /** Clientes do cadastro (modo Clientes nas portas) */
  clientes?: ClienteRede[];
  /** Prédio: a fibra de cada CDOI se edita na janela do prédio */
  onEditarPredio?: (chave: string) => void;
  /** Caixa que já abre (vindo da Árvore, do Mapa da rede ou do editor da rota) */
  inicial?: string | string[];
  /** Volta ao Mapa da rede com a caixa ou o cabo escolhido e zoom nele */
  onVerNoMapa?: (k: "el" | "cabo", chave: string) => void;
  /** Rascunhos de caixa (desenho provisório, fora da rede): entram no desenho, gravam na coleção deles */
  rascunhos?: RascunhoRede[];
  onRascunho?: (r: RascunhoRede) => void;
  onRascunhoFora?: (id: string) => void;
  /** Tela do técnico: só olhar e traçar. Nada grava, nada fica guardado no navegador, e some o que é de edição */
  somenteVer?: boolean;
  /** Tela do técnico: a porta da OLT de cada fibra, calculada no envio (o recorte não tem a OLT) */
  portasFibras?: PortaDaRota[];
  /** Permissão de leitura: vê a rede inteira, mas só os rascunhos podem ser alterados */
  soRascunhos?: boolean;
}

const SEM_RASCUNHOS: RascunhoRede[] = [];

const ROW = 15, HEAD = 30, HEAD_CABO = 34, BW = 158, TOPO = 40, GAP_CAIXA = 120, LAR = "#f97316";
/** Altura de cada fibra no bloco do cabo */
const RC = 19;
/** Splitter: altura de cada porta e do cabeçalho */
const RP = 19, SH = 30;
/** Bandeja de emendas: altura de cada slot (uma fusão por slot) */
const SLOT = 18;
const curto = nomeCurto;
const COR_TIPO: Partial<Record<TipoElementoRota, string>> = { hub: "#ca8a04", cto: "#059669", cdoi: "#ea580c", ceo: "#2563eb", ct: "#525252", dio: "#475569", predio: "#0284c7" };
const textoSobre = (hex: string) => (["#f4f4f0", "#f2c200", "#ee86b0", "#20bdc9", "#8a949b", "#f08a1c", "#b48ae6"].includes(hex) ? "#0b0d10" : "#fff");

type Pt = { chave: string; p: PontoUni };

/** O que está aberto e sendo feito no Diagrama fica guardado no navegador (some só com Limpar, o "x" ou Salvar/Descartar) */
const CHAVE_ESTADO = "unifilar_estado_v1";
const CHAVE_PORTAS = "campo_portas_fibras";
interface EstadoGuardado {
  abertas: string[];
  boxOff: Record<string, { dx: number; dy: number }>;
  eds: Record<string, CadastroRede>;
  atds: Record<string, PortaCaixa[]>;
  cabosAbertos: string[];
  zoom: number;
  modo: "navegar" | "editar" | "clientes";
  inicioTraco: Pt | null;
  fibraTraco: { cabo: string; fibra: number } | null;
  rotaIdx: number;
  rolagem: { l: number; t: number };
}
function lerEstado(): Partial<EstadoGuardado> {
  try {
    const v = JSON.parse(window.localStorage.getItem(CHAVE_ESTADO) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/** Cores do splitter: HUB laranja, CTO azul, CDOI (e outras) verde */
const TEMA_SPL = {
  hub: { fundo: "#2a1607", borda: "#ea580c", cabeca: "#9a3412", texto: "#ffedd5", suave: "#fdba74", ponto: "#fb923c", porta: "#4a2410" },
  cto: { fundo: "#0b1b33", borda: "#3b82f6", cabeca: "#1e3a8a", texto: "#dbeafe", suave: "#93c5fd", ponto: "#60a5fa", porta: "#172b4d" },
  verde: { fundo: "#0f2a1c", borda: "#22c55e", cabeca: "#14532d", texto: "#dcfce7", suave: "#86efac", ponto: "#4ade80", porta: "#1f3d33" },
} as const;

/** Potência (dBm) de cada fibra que chega em cada caixa, pelo sinal: chave → "CB|fibra" → dBm */
function potenciasQueChegam(sinal: SinalRede): Map<string, Map<string, number>> {
  const m = new Map<string, Map<string, number>>();
  for (const k of sinal.entradas) {
    const pot = sinal.pontos.get(k)?.pot;
    const i = k.indexOf("#");
    const mm = /^f:(.+)\|(\d+)\|(ant|seg)$/.exec(k.slice(i + 1));
    if (pot === undefined || !mm) continue;
    const cx = k.slice(0, i);
    const map = m.get(cx) ?? new Map<string, number>();
    map.set(`${mm[1]}|${mm[2]}`, pot);
    m.set(cx, map);
  }
  return m;
}

/** Meio de uma curva "M a C c1, c2, b" (onde fica o protetor da emenda e a etiqueta de metros) */
function meioCurva(d: string): [number, number] | null {
  const n = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number);
  if (!n || n.length < 8) return null;
  const [ax, ay, c1x, c1y, c2x, c2y, bx, by] = n;
  return [(ax + 3 * c1x + 3 * c2x + bx) / 8, (ay + 3 * c1y + 3 * c2y + by) / 8];
}

/** As caixas com o que está sendo editado aplicado */
function aplicarEdicoes(caixas: CaixaRede[], e: Record<string, CadastroRede>): CaixaRede[] {
  return caixas.map((c) => (e[c.chave] ? { ...c, ...e[c.chave] } : c));
}

export default function UnifilarRede({ cabos: cabosRede, caixas: caixasRede, catalogo, usuario, onCaixaSalva, onCaboSalvo, clientes = [], inicial, onEditarPredio, onVerNoMapa, rascunhos = SEM_RASCUNHOS, onRascunho, onRascunhoFora, somenteVer = false, portasFibras, soRascunhos = false }: Props) {
  /** Leitor mexendo numa caixa da rede: avisa e não deixa */
  const travada = (chave: string) => soRascunhos && !ehChaveRascunho(chave);
  const AVISO_LEITURA = "Sua permissão é de leitura: só rascunhos podem ser alterados. Use Rascunhos → \"a partir de uma caixa aberta\" e envie para revisão.";
  const [salvo] = useState<Partial<EstadoGuardado>>(() => (somenteVer ? {} : lerEstado()));
  // a rede e os rascunhos no mesmo desenho (o rascunho não tem OLT: nenhuma luz entra nem sai dele)
  const { caixas, cabos } = useMemo(() => {
    const r = redeDosRascunhos(rascunhos);
    return { caixas: [...caixasRede, ...r.caixas], cabos: [...cabosRede, ...r.cabos] };
  }, [caixasRede, cabosRede, rascunhos]);
  const rascunhoDe = (chave: string) => { const id = idDoRascunho(chave); return id ? rascunhos.find((r) => r.id === id) : undefined; };
  const [painelRasc, setPainelRasc] = useState(false);
  const [painelTec, setPainelTec] = useState(false);
  /** Caixa da rede que recebeu as ligações de um rascunho e ainda não foi salva: chave → id do rascunho */
  const [aplicando, setAplicando] = useState<Record<string, string>>({});
  const [modoAnim] = useModoAnimacao();
  const cadDe = useMemo(() => new Map(caixas.map((c) => [c.chave, c])), [caixas]);
  /** Todos os elementos da rede (a OLT também), para começar */
  const todasCaixas = useMemo(
    () => caixas.filter((c) => c.tipo).map((c) => ({ chave: c.chave, nome: ehChaveRascunho(c.chave) ? `Rascunho · ${c.nome}` : c.nome, tipo: c.tipo as TipoElementoRota, equip: c.equipamento_id })),
    [caixas],
  );
  const infoDe = useMemo(() => new Map(todasCaixas.map((c) => [c.chave, c])), [todasCaixas]);

  // o que já estava aberto continua; a caixa pedida por outra tela entra junto
  const [abertasTodas, setAbertas] = useState<string[]>(() => {
    const pedidas = Array.isArray(inicial) ? inicial : inicial ? [inicial] : [];
    const antes = (salvo.abertas ?? []).filter((k) => typeof k === "string");
    return [...antes, ...pedidas.filter((k) => !antes.includes(k))];
  });
  // rascunho que ainda não carregou (ou foi apagado por outra pessoa) não se desenha; continua guardado como aberto
  // a OLT vem sempre primeiro (na esquerda), depois os DIOs; o resto fica na ordem em que foi aberto
  const abertas = useMemo(() => {
    const vis = abertasTodas.filter((k) => !ehChaveRascunho(k) || rascunhos.some((r) => r.caixa.chave === k));
    const peso = (k: string) => { const t = infoDe.get(k)?.tipo; return t === "olt" ? 0 : t === "dio" ? 1 : 2; };
    return vis.map((k, i) => ({ k, i })).sort((a, b) => peso(a.k) - peso(b.k) || a.i - b.i).map((x) => x.k);
  }, [abertasTodas, rascunhos, infoDe]);
  const [busca, setBusca] = useState("");
  const [modoEscolhido, setModo] = useState<"navegar" | "editar" | "clientes">(salvo.modo ?? "navegar");
  const modo = somenteVer ? "navegar" : modoEscolhido;
  /** Modo Clientes: a perna escolhida; Editar: o splitter escolhido (para remover) */
  const [pernaSel, setPernaSel] = useState<{ chave: string; spl: string; porta: number } | null>(null);
  const [splSel, setSplSel] = useState<{ chave: string; id: string } | null>(null);
  /** Editar: caixa (HUB, CTO, CDOI) onde se vai colocar um splitter novo */
  const [novoSpl, setNovoSpl] = useState<string | null>(null);
  /** CT: o cliente de cada fibra que chega (atendimento), ainda não gravado */
  const [atds, setAtds] = useState<Record<string, PortaCaixa[]>>(salvo.atds ?? {});
  const [fibraCt, setFibraCt] = useState<{ chave: string; fibra: number } | null>(null);
  const atdDe = (chave: string) => atds[chave] ?? cadDe.get(chave)?.atendimento ?? [];
  /** Arrumação: a posição da caixa na tela (só nesta sessão) e o arrasto em andamento */
  const [boxOff, setBoxOff] = useState<Record<string, { dx: number; dy: number }>>(salvo.boxOff ?? {});
  const [vivo, setVivo] = useState<{ chave: string; id: string; dx: number; dy: number } | null>(null);
  const arrasto = useRef<{ chave: string; id: string; sx: number; sy: number; base: { dx: number; dy: number }; moveu: boolean } | null>(null);
  /** dBm em cada porta de splitter da caixa (HUB: a perna vai fundida no cabo; CTO/CDOI: conector do cliente) */
  const potPortas = (chave: string, spls: SplitterCaixa[]) => {
    const mm = potChega.get(chave);
    if (!mm) return new Map<string, number>();
    const entradas = [...mm].map(([k, pot]) => { const [cabo, f] = k.split("|"); return { cabo, fibra: +f, pot }; });
    const base = potenciaPortasFinais(spls, entradas, (id) => catalogo.find((q) => q.id === id)?.perda_db);
    if (infoDe.get(chave)?.tipo !== "hub") return base;
    return new Map([...base].map(([k, v]) => [k, v + CALCULO_PADRAO.conector_db - CALCULO_PADRAO.emenda_db]));
  };
  const dbm = (v?: number) => dbmCurto(v);

  /** Ir até uma caixa (clique no nome no painel da rota): rola até ela e pisca a borda */
  const irPara = useRef<string | null>(Array.isArray(inicial) ? inicial[0] ?? null : inicial ?? null);
  const [destaque, setDestaque] = useState<string | null>(null);
  useEffect(() => {
    const k = irPara.current;
    if (!k || !area.current) return;
    const el = area.current.querySelector(`[data-caixa="${CSS.escape(k)}"]`);
    if (!el) return;
    irPara.current = null;
    el.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  });
  function irParaCaixa(chave: string) {
    setAbertas((a) => (a.includes(chave) ? a : [...a, chave]));
    irPara.current = chave;
    setDestaque(chave);
    setTimeout(() => setDestaque((d) => (d === chave ? null : d)), 1800);
  }
  const layoutDe = (chave: string): LayoutUnifilar => cadDe.get(chave)?.layout_unifilar ?? {};
  /** Deslocamento de um item ("box" = a caixa inteira) em relação ao lugar automático */
  const off = (chave: string, id: string) =>
    vivo && vivo.chave === chave && vivo.id === id ? vivo : (id === "box" ? boxOff[chave] : layoutDe(chave)[id]) ?? { dx: 0, dy: 0 };
  const [eds, setEds] = useState<Record<string, CadastroRede>>(salvo.eds ?? {});
  const [hist, setHist] = useState<Record<string, CadastroRede>[]>([]);
  /** Opções do cálculo do sinal (TX da OLT e perda dos splitters do cadastro de equipamentos) */
  const opSinal = useMemo(() => ({
    txDe: (o: CaixaRede) => catalogo.find((c) => c.id === o.equipamento_id)?.potencia_tx,
    perdaModelo: (id?: string) => (id ? catalogo.find((c) => c.id === id)?.perda_db : undefined),
  }), [catalogo]);
  const comEdicoes = (e: Record<string, CadastroRede>) => aplicarEdicoes(caixas, e);
  /** O sinal já com as edições pendentes (o desenho mostra como vai ficar) */
  const sinal = useMemo(() => calcularSinal(aplicarEdicoes(caixas, eds), cabos, opSinal), [caixas, cabos, eds, opSinal]);
  const rotas = sinal.rotas;
  /** Potência na porta e na ONT de cada cliente (já com o que está sendo editado) */
  const sinalCli = useMemo(() => {
    const m = new Map<string, SinalCliente>();
    const cx = aplicarEdicoes(caixas, eds);
    for (const c of clientes) m.set(c.id, sinalDoCliente(c, cx, sinal, opSinal.perdaModelo));
    return m;
  }, [clientes, caixas, eds, sinal, opSinal]);
  /** Potência (dBm) de cada fibra que chega em cada caixa, pelo sinal: chave → "CB|fibra" → dBm */
  const potChega = potenciasQueChegam(sinal);
  const [sel, setSel] = useState<Pt | null>(null);
  const [selLig, setSelLig] = useState<{ chave: string; id: string } | null>(null);
  /** Ponto clicado no "Navegar": o caminho laranja é recalculado quando novas caixas abrem */
  const [inicioTraco, setTraco] = useState<Pt | null>(salvo.inicioTraco ?? null);
  /** Fibra traçada: as rotas dela saem das rotas (sempre atualizadas) */
  const [fibraTraco, setFibraTraco] = useState<{ cabo: string; fibra: number } | null>(salvo.fibraTraco ?? null);
  const rotasTraco = useMemo(() => (fibraTraco ? rotasDaFibra(rotas, fibraTraco.cabo, fibraTraco.fibra) : []), [rotas, fibraTraco]);
  const [rotaIdx, setRotaIdx] = useState(salvo.rotaIdx ?? 0);
  const [cabosAbertos, setCabosAbertos] = useState<Set<string>>(() => new Set(salvo.cabosAbertos ?? []));
  /** Cabos mostrando só as fibras com luz (caixa|cabo) */
  const [soLuz, setSoLuz] = useState<Set<string>>(() => new Set());
  /** Cabo comprido com poucas fibras acesas: oferece "mostrar só as com luz" (ou já está assim) */
  /** "Só as com luz" valendo de fato: o cabo tem luz. Escolher um ponto para ligar não abre o cabo (o desenho não pode sair do lugar) */
  const soLuzAtivo = (chave: string, c: CaboUni) => soLuz.has(`${chave}|${c.id}`) && c.sinal.size > 0;
  const temLinkLuz = (chave: string, c: CaboUni, nVis: number) => soLuzAtivo(chave, c) || (c.sinal.size > 0 && c.sinal.size < nVis && nVis > 12);
  /** Fibra escolhida para marcar (defeito, reserva, observação) */
  const [marcaAberta, setMarcaFibra] = useState<{ cabo: string; fibra: number; /** Técnico: as portas da fibra na caixa tocada */ portas?: string[] } | null>(null);
  const marcaFibra = somenteVer ? null : marcaAberta;
  /** Técnico: escrever em cada fibra a porta da OLT de onde vem a luz (a escolha fica no aparelho) */
  const [verPortas, setVerPortas] = useState(() => { try { return somenteVer && window.localStorage.getItem(CHAVE_PORTAS) === "1"; } catch { return false; } });
  function trocarPortas() {
    const n = !verPortas;
    setVerPortas(n);
    try { window.localStorage.setItem(CHAVE_PORTAS, n ? "1" : "0"); } catch { /* sem armazenamento: vale só agora */ }
  }
  const portaDoPonto = useMemo(() => new Map((portasFibras ?? []).flatMap((p) => p.pontos.map((k) => [k, p.rotulo] as const))), [portasFibras]);
  /** Painel da direita escondido para o que está nele agora; outra fibra ou ligação escolhida, ele volta a abrir */
  const [painelOculto, setPainelOculto] = useState<string | null>(null);
  const [obsFibra, setObsFibra] = useState("");
  /** Bandejas de pigtails do DIO abertas ("<caixa>|<grupo>") */
  const [bandejasAbertas, setBandejasAbertas] = useState<Set<string>>(new Set());
  // Só ver (técnico no celular): abre com uma caixa inteira cabendo na largura da tela
  const [zoom, setZoom] = useState(() => (typeof salvo.zoom === "number" ? salvo.zoom : somenteVer && typeof window !== "undefined" ? Math.min(1, Math.max(0.5, +((window.innerWidth - 36) / 600).toFixed(2))) : 1));
  const [cheia, setCheia] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  // guarda o que está sendo feito (atualizar a página, trocar de aba e voltar: continua igual)
  const rolagem = useRef(salvo.rolagem ?? { l: 0, t: 0 });
  // folga em volta do desenho (ver mais abaixo)
  const [folga, setFolga] = useState({ x: 0, y: 0 });
  const folgaRef = useRef(folga);
  useEffect(() => {
    if (somenteVer) return;
    try {
      const estado: EstadoGuardado = {
        abertas: abertasTodas, boxOff, eds, atds, cabosAbertos: [...cabosAbertos], zoom, modo, inicioTraco, fibraTraco, rotaIdx, rolagem: rolagem.current,
      };
      window.localStorage.setItem(CHAVE_ESTADO, JSON.stringify(estado));
    } catch { /* navegador sem espaço ou bloqueado: segue sem guardar */ }
  }, [abertasTodas, boxOff, eds, atds, cabosAbertos, zoom, modo, inicioTraco, fibraTraco, rotaIdx, somenteVer]);
  // volta para onde estava rolado (se não veio pedir uma caixa)
  useEffect(() => {
    if (irPara.current) return;
    const el = area.current;
    const r = salvo.rolagem;
    if (el && r) el.scrollTo({ left: r.l + folgaRef.current.x, top: r.t + folgaRef.current.y });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Folga em volta do desenho (meia tela de cada lado): dá para arrastar até a caixa da ponta ficar no meio.
  // A rolagem guardada conta a partir do desenho, sem a folga.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const medir = () => {
      const f = { x: Math.round(el.clientWidth / 2), y: Math.round(el.clientHeight / 2) };
      setFolga((a) => (a.x === f.x && a.y === f.y ? a : f));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = area.current, a = folgaRef.current;
    folgaRef.current = folga;
    if (el && (a.x !== folga.x || a.y !== folga.y)) el.scrollTo({ left: el.scrollLeft + folga.x - a.x, top: el.scrollTop + folga.y - a.y });
  }, [folga]);
  // A primeira caixa aberta começa no canto do desenho, não no meio da folga vazia
  const temDesenho = abertas.length > 0;
  const tinhaDesenho = useRef(temDesenho);
  useLayoutEffect(() => {
    const el = area.current;
    if (temDesenho && !tinhaDesenho.current && el) el.scrollTo({ left: folga.x, top: folga.y });
    tinhaDesenho.current = temDesenho;
  }, [temDesenho, folga]);
  // Roda do mouse = zoom (no ponto do cursor); para andar pela tela, arrastar
  const rolarPara = useRef<{ l: number; t: number } | null>(null);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const roda = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const fator = Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0015);
      setZoom((z0) => {
        const z1 = +Math.max(0.4, Math.min(2.5, z0 * fator)).toFixed(3);
        if (z1 === z0) return z0;
        // o ponto embaixo do cursor fica parado
        const f = folgaRef.current;
        rolarPara.current = { l: ((el.scrollLeft + mx - f.x) / z0) * z1 + f.x - mx, t: ((el.scrollTop + my - f.y) / z0) * z1 + f.y - my };
        return z1;
      });
    };
    el.addEventListener("wheel", roda, { passive: false });
    return () => el.removeEventListener("wheel", roda);
  }, []);
  useLayoutEffect(() => {
    const el = area.current, p = rolarPara.current;
    if (!el || !p) return;
    rolarPara.current = null;
    el.scrollTo({ left: p.l, top: p.t });
  }, [zoom]);
  const guardaRolagem = useRef<ReturnType<typeof setTimeout> | null>(null);
  function aoRolar(e: React.UIEvent<HTMLDivElement>) {
    rolagem.current = { l: e.currentTarget.scrollLeft - folgaRef.current.x, t: e.currentTarget.scrollTop - folgaRef.current.y };
    if (guardaRolagem.current) clearTimeout(guardaRolagem.current);
    guardaRolagem.current = setTimeout(() => {
      if (somenteVer) return;
      try {
        const v = JSON.parse(window.localStorage.getItem(CHAVE_ESTADO) ?? "{}");
        window.localStorage.setItem(CHAVE_ESTADO, JSON.stringify({ ...v, rolagem: rolagem.current }));
      } catch { /* sem guardar */ }
    }, 300);
  }


  useEffect(() => {
    if (!cheia) return;
    const t = (e: KeyboardEvent) => { if (e.key === "Escape") setCheia(false); };
    window.addEventListener("keydown", t);
    return () => window.removeEventListener("keydown", t);
  }, [cheia]);

  const comSpl = (chave: string) => ["hub", "cto", "cdoi"].includes(infoDe.get(chave)?.tipo ?? "");
  /** Como cada cabo aparece em cada caixa aberta (lado de antes/depois → chega/sai, pelo sinal) */
  const mapas = useMemo(() => new Map(abertas.map((k) => [k, mapaDaCaixa(k, cabos, sinal)])), [abertas, cabos, sinal]);
  /** O cordão (ou cabo) chega mesmo nesta caixa? */
  const passaAqui = (cabo: string, chave: string) => !!cabos.find((x) => chaveCabo(x.nome) === chaveCabo(cabo))?.caminho?.includes(chave);
  /** Cadastro da caixa; no DIO, adaptador com cordão que não chega aqui não conta */
  const cadastroLimpo = (chave: string): CadastroRede => {
    const c = cadastroDe(cadDe.get(chave));
    return { ...c, adaptadores: c.adaptadores.map((a) => (a.de && !passaAqui(a.de.cabo, chave) ? { n: a.n, ...(a.para ? { para: a.para } : {}) } : a)).filter((a) => a.de || a.para) };
  };
  const edDe = (chave: string): CadastroRede => (eds[chave] ? { ...cadastroLimpo(chave), ...eds[chave] } : cadastroLimpo(chave));
  const modelos = useMemo(() => {
    const m = new Map<string, ModeloUnifilar>();
    for (const k of abertas) {
      const e = edDe(k);
      m.set(k, montarUnifilarRede(mapas.get(k)!, { ...e, splitters: comSpl(k) ? e.splitters : [] }, sinal, (c) => cadDe.get(c)?.nome));
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abertas, eds, cadDe, mapas, sinal]);
  /** caixas para gravar: as editadas */
  const sujas = [...new Set([...Object.keys(eds), ...Object.keys(atds)])];
  const pendentes = sujas.length;

  /** Aplica a mudança na caixa, se não criar sinal contra sinal nem laço */
  function mudar(chave: string, n: CadastroRede): boolean {
    if (travada(chave)) { setErro(AVISO_LEITURA); return false; }
    const novo = { ...eds, [chave]: n };
    const teste = calcularSinal(comEdicoes(novo), cabos, opSinal);
    const novos = teste.conflitos.filter((c) => !sinal.conflitos.some((x) => x.tipo === c.tipo && x.onde === c.onde && x.caixa === c.caixa));
    if (novos.length) { setErro(`Não dá para ligar assim: ${novos[0].texto}`); return false; }
    setHist((h) => [...h.slice(-49), eds]);
    setEds(novo);
    return true;
  }

  /** Passa as ligações do rascunho para a caixa de verdade, como mudança a conferir e salvar */
  function aplicarNoDesenho(rasc: RascunhoRede, alvo: CaixaRede, casamento: Record<string, string>): string | null {
    if (soRascunhos) return AVISO_LEITURA;
    if (sujas.includes(alvo.chave)) return `${alvo.nome} tem mudanças ainda não salvas: salve ou descarte antes de aplicar o rascunho.`;
    const { cadastro, fora } = aplicarRascunho(rasc, alvo, casamento, cabosRede);
    const teste = calcularSinal(comEdicoes({ ...eds, [alvo.chave]: cadastro }), cabos, opSinal);
    const novos = teste.conflitos.filter((c) => !sinal.conflitos.some((x) => x.tipo === c.tipo && x.onde === c.onde && x.caixa === c.caixa));
    if (novos.length) return `Não dá para aplicar assim: ${novos[0].texto}`;
    setHist((h) => [...h.slice(-49), eds]);
    setEds({ ...eds, [alvo.chave]: cadastro });
    setAplicando((a) => ({ ...a, [alvo.chave]: rasc.id }));
    setModo("editar");
    setPainelRasc(false);
    setErro(fora ? `${fora} ligação(ões) do rascunho ficaram de fora (cabo sem par ou perna com cliente). Confira ${alvo.nome} antes de salvar.` : null);
    return null;
  }

  // ---------- layout das caixas abertas, lado a lado ----------
  // Cada item tem um lugar automático (sem sobrepor: cada bloco empurra o de baixo) e o deslocamento
  // que o usuário arrastou, gravado na caixa (layout_unifilar). A caixa envolve o que tem dentro.
  /** oculto: cordão OLT → DIO (não vira bloco; a fibra fica em cima da porta PON / do adaptador) */
  type Bloco = { chave: string; c: CaboUni; x: number; y: number; fibras: number[]; h: number; id: string; oculto?: boolean };
  type Painel = { x: number; y: number; w: number; h: number };
  const pos = new Map<string, [number, number]>();
  /** Fibras de cabo: ponto dos dois lados do bloco; a ligação usa o lado mais perto da outra ponta */
  const lados = new Map<string, { l: [number, number]; r: [number, number] }>();
  const blocos: Bloco[] = [];
  /** Pontos de fibra de cordão escondidos (as ligações deles dentro da caixa não se desenham) */
  const ocultos = new Set<string>();
  /** Fibra escondida do cordão → o ponto visível no lugar dela (porta PON na OLT, adaptador no DIO) */
  const ancoras = new Map<string, PontoUni>();
  const caixasDes: { chave: string; x: number; y: number; w: number; h: number; spl: { s: SplitterCaixa; x: number; y: number; h: number; w: number; portas: ReturnType<typeof portasPara>; id: string }[]; pons: string[]; capDio: number; olt?: Painel;
    /** OLT: linha de cada PON (y, DIO e adaptador) e o título de cada grupo de DIO */
    ponLin?: { porta: string; y: number; n?: number }[]; ponGrupos?: { y: number; nome: string; dio?: string; qtd: number }[]; dio?: Painel; arrumada: boolean; bandeja?: Painel; bandejaEnt?: Painel;
    /** DIO: a bandeja de pigtails, o meio de cada grupo de 12 e a linha de cada adaptador (grupo aberto) */
    bandejaDio?: Painel; gruposY?: number[]; linhaY?: Map<number, number>;
    /** CTO/CDOI: a ONT de cada cliente, ao lado da porta (xP/yP: a porta; x/y: o cartão) */
    onts?: { spl: string; porta: number; xP: number; yP: number; x: number; y: number; cliente_id?: string; nome: string }[] }[] = [];
  /** Cartão da ONT do cliente */
  const ONT_W = 168, ONT_H = 32;
  /** Grade do DIO: 12 por linha, cada adaptador numa célula larga (o ponto de ligação fica embaixo dele) */
  const COLS = 12, CEL = 28, CELY = 42;
  /** Slot de cada fusão na bandeja de cada caixa (ligação → slot) */
  const slotsDe = new Map<string, Map<string, number>>();
  let xCur = 20;
  let minX = 0, minY = 0, maxX = 900, maxY = 300;
  for (const chave of abertas) {
    const m = modelos.get(chave)!;
    const ed = edDe(chave);
    const temSpl = comSpl(chave) && ed.splitters.length > 0;
    const tipoCx = infoDe.get(chave)?.tipo;
    const bo = off(chave, "box");
    const X0 = xCur + bo.dx, T = TOPO + bo.dy;
    // DIO: grade de adaptadores no meio (capacidade do DIO no cadastro de equipamentos)
    const adaptUsados = m.ligacoes.flatMap((l) => [l.a, l.b]).filter((q): q is { k: "adaptador"; n: number } => q.k === "adaptador").map((q) => q.n);
    const capDio = tipoCx === "dio" ? Math.max(catalogo.find((q) => q.id === infoDe.get(chave)?.equip)?.portas ?? 0, ...adaptUsados, 12) : 0;
    // cordão OLT → DIO não vira bloco: sem coluna de "chega" no DIO e sem coluna de "sai" na OLT
    const ehCordaoDio = (c: CaboUni) => m.ligacoes.some((l) => l.tipo === "dio" && l.a.k === "fibra" && l.a.lado === "chega" && chaveCabo(l.a.cabo) === c.chave);
    const semColE = tipoCx === "dio" && !m.cabos.some((c) => c.lado === "chega" && !ehCordaoDio(c));
    const semColD = tipoCx === "olt" && m.cabos.every((c) => c.lado !== "sai" || m.ligacoes.some((l) => l.tipo === "cordao" && l.b.k === "fibra" && chaveCabo(l.b.cabo) === c.chave));
    const comOnt = temSpl && (tipoCx === "cto" || tipoCx === "cdoi") && ed.splitters.some((sp) => sp.portas.some((pt) => pt.status === "cliente"));
    const fusCto = temSpl && m.ligacoes.some((l) => l.tipo === "fusao" || l.tipo === "perna");
    // sem fusão na CTO, a bandeja some (fora do modo editar) e a coluna das ONTs fica no lugar dela
    const semBandeja = temSpl && (tipoCx === "cto" || tipoCx === "cdoi") && !fusCto && modo !== "editar";
    const MID0 = temSpl ? 470 + (comOnt ? (semBandeja ? 30 : ONT_W + 40) : 0) : tipoCx === "dio" ? COLS * CEL + 60 + 180 : 130;
    // tamanho da caixa ajustado pela alça do canto: a largura a mais afasta os cabos que saem; a altura dá espaço embaixo
    const tam = off(chave, "tam");
    const MID = Math.max(Math.round(MID0 * 0.6), MID0 + tam.dx);
    const xE = X0 + 12, xD = X0 + 12 + BW + MID - (semColE ? BW + 20 : 0);
    const ocup = new Set(m.ligacoes.flatMap((l) => [idPonto(l.a), idPonto(l.b)]));
    const itens: Painel[] = [];
    const vis = (c: CaboUni) => {
      const todas = Array.from({ length: c.capacidade }, (_, i) => i + 1);
      if (soLuzAtivo(chave, c)) return todas.filter((f) => c.sinal.has(f));
      if (cabosAbertos.has(`${chave}|${c.id}`)) return todas;
      const usadas = new Set<number>([...c.sinal.keys()]);
      todas.forEach((f) => { if (ocup.has(idPonto({ k: "fibra", lado: c.lado, cabo: c.nome, fibra: f }))) usadas.add(f); });
      const tubos = new Set([...usadas].map((f) => corFibra(f, c.nome).tubo ?? 1));
      const v = todas.filter((f) => tubos.has(corFibra(f, c.nome).tubo ?? 1));
      return v.length ? v : todas.slice(0, Math.min(12, todas.length));
    };
    /** Cordão OLT → DIO: a fibra dele é a própria porta PON (na OLT) ou o adaptador (no DIO) */
    const pontaDoCordao = (c: CaboUni, f: number): { q: [number, number]; p: PontoUni } | undefined => {
      const fid = idPonto({ k: "fibra", lado: c.lado, cabo: c.nome, fibra: f });
      if (tipoCx === "olt" && c.lado === "sai") {
        const l = m.ligacoes.find((x) => x.tipo === "cordao" && idPonto(x.b) === fid);
        const q = l ? pos.get(`${chave}#${idPonto(l.a)}`) : undefined;
        return l && q ? { q, p: l.a } : undefined;
      }
      if (tipoCx === "dio" && c.lado === "chega") {
        const l = m.ligacoes.find((x) => x.tipo === "dio" && idPonto(x.a) === fid && x.b.k === "adaptador");
        const q = l ? pos.get(`${chave}#${idPonto(l.b)}`) : undefined;
        return l && q ? { q: [q[0], q[1] + 16], p: l.b } : undefined;
      }
      return undefined;
    };
    const empilhar = (lista: CaboUni[], x: number) => {
      let y = T + 44;
      for (const c of lista) {
        const doCordao = Array.from({ length: c.capacidade }, (_, i) => i + 1).filter((f) => pontaDoCordao(c, f));
        if (doCordao.length) {
          doCordao.forEach((f) => {
            const kk = `${chave}#${idPonto({ k: "fibra", lado: c.lado, cabo: c.nome, fibra: f })}`;
            const a = pontaDoCordao(c, f)!;
            pos.set(kk, a.q);
            ocultos.add(kk);
            ancoras.set(kk, a.p);
          });
          blocos.push({ chave, c, x, y, fibras: doCordao, h: 0, id: `c:${c.lado}:${c.chave}`, oculto: true });
          continue;
        }
        const fibras = vis(c);
        const h = HEAD_CABO + fibras.length * RC + (!soLuzAtivo(chave, c) && (fibras.length < c.capacidade || cabosAbertos.has(`${chave}|${c.id}`)) ? RC : 0) + (temLinkLuz(chave, c, fibras.length) ? RC : 0) + 8;
        const id = `c:${c.lado}:${c.chave}`;
        const o = off(chave, id);
        const bx = x + o.dx, by = y + o.dy;
        blocos.push({ chave, c, x: bx, y: by, fibras, h, id });
        itens.push({ x: bx, y: by, w: BW, h });
        fibras.forEach((f, k) => {
          const kk = `${chave}#${idPonto({ k: "fibra", lado: c.lado, cabo: c.nome, fibra: f })}`;
          const yy = by + HEAD_CABO + k * RC + RC / 2;
          pos.set(kk, [c.lado === "chega" ? bx + BW : bx, yy]);
          lados.set(kk, { l: [bx, yy], r: [bx + BW, yy] });
        });
        y += h + 16;
      }
    };
    // OLT: a coluna da esquerda é a própria OLT, com as portas PON usadas
    // cada PON com o DIO e o adaptador aonde o cordão dela chega; agrupadas por DIO, em ordem de porta
    const ponInfo = m.ligacoes.filter((l) => l.tipo === "cordao").map((l) => {
      const porta = (l.a as { k: "pon"; porta: string }).porta;
      const cab = l.b.k === "fibra" ? l.b.cabo : "";
      const dio = m.cabos.find((c) => c.chave === chaveCabo(cab))?.outraChave;
      const dd = dio ? infoDe.get(dio) : undefined;
      const n = (dio ? cadDe.get(dio) : undefined)?.adaptadores?.find((a) => a.de && chaveCabo(a.de.cabo) === chaveCabo(cab))?.n;
      return { porta, dio: dd ? dio : undefined, nomeDio: dd?.nome ?? "Sem DIO", n };
    }).sort((a, b) => (!a.dio !== !b.dio ? (a.dio ? -1 : 1) : a.nomeDio.localeCompare(b.nomeDio, "pt-BR", { numeric: true })) || a.porta.localeCompare(b.porta, "pt-BR", { numeric: true }));
    const pons = ponInfo.map((x) => x.porta);
    let olt: Painel | undefined;
    let ponLin: { porta: string; y: number; n?: number }[] | undefined;
    let ponGrupos: { y: number; nome: string; dio?: string; qtd: number }[] | undefined;
    if (tipoCx === "olt") {
      const o = off(chave, "olt");
      const GH = 16;
      const qtdGrupos = new Set(ponInfo.map((x) => x.dio ?? "-")).size;
      olt = { x: xE + o.dx, y: T + 44 + o.dy, w: BW, h: HEAD + pons.length * (ROW + 4) + qtdGrupos * GH + 4 };
      ponLin = []; ponGrupos = [];
      let yy = olt.y + HEAD, atual: string | null = null;
      for (const x of ponInfo) {
        const g = x.dio ?? "-";
        if (g !== atual) {
          atual = g;
          ponGrupos.push({ y: yy, nome: x.nomeDio, dio: x.dio, qtd: ponInfo.filter((z) => (z.dio ?? "-") === g).length });
          yy += GH;
        }
        const yc = yy + ROW / 2;
        ponLin.push({ porta: x.porta, y: yc, n: x.n });
        pos.set(`${chave}#${idPonto({ k: "pon", porta: x.porta })}`, [olt.x + BW, yc]);
        yy += ROW + 4;
      }
      itens.push(olt);
    }
    let dio: Painel | undefined;
    if (tipoCx === "dio") {
      const o = off(chave, "dio");
      dio = { x: xE + (semColE ? 0 : BW + 20) + o.dx, y: T + 50 + o.dy, w: COLS * CEL + 20, h: Math.ceil(capDio / COLS) * CELY + 26 };
      for (let n = 1; n <= capDio; n++) {
        const k = n - 1;
        pos.set(`${chave}#${idPonto({ k: "adaptador", n })}`, [dio.x + 10 + (k % COLS) * CEL + CEL / 2, dio.y + 24 + Math.floor(k / COLS) * CELY + 9]);
      }
      itens.push({ ...dio, h: dio.h + 10 });
    }
    if (tipoCx !== "olt") empilhar(m.cabos.filter((c) => c.lado === "chega"), xE);
    empilhar(m.cabos.filter((c) => c.lado === "sai"), xD);
    // splitters: no meio, cada um perto da fibra que o alimenta (sem passar por cima do de cima)
    const spl: (typeof caixasDes)[number]["spl"] = [];
    if (temSpl) {
      const SW = 136, xS = xE + BW + 12 + 100 + 22;
      let yMin = T + 44;
      const yEntrada = (sp: SplitterCaixa) =>
        sp.entrada.fibra ? pos.get(`${chave}#${idPonto({ k: "fibra", lado: "chega", ...sp.entrada.fibra })}`)?.[1] ?? 9999 : 9999;
      const ord = [...ed.splitters].sort((a, b) => yEntrada(a) - yEntrada(b));
      for (const sp of ord) {
        const portas = portasPara(sp.relacao, sp.portas);
        const h = SH + portas.length * RP + 8;
        const alvo = yEntrada(sp) < 9999 ? yEntrada(sp) - h / 2 : yMin;
        const yAuto = Math.max(yMin, alvo);
        const id = `s:${sp.id}`;
        const o = off(chave, id);
        const x = xS + o.dx, y = yAuto + o.dy;
        spl.push({ s: sp, x, y, h, w: SW, portas, id });
        itens.push({ x, y, w: SW, h });
        pos.set(`${chave}#${idPonto({ k: "entrada", spl: sp.id })}`, [x - 6, y + SH + (portas.length * RP) / 2]);
        portas.forEach((pt, k) => pos.set(`${chave}#${idPonto({ k: "porta", spl: sp.id, porta: pt.numero })}`, [x + SW + 6, y + SH + k * RP + RP / 2]));
        yMin = yAuto + h + 18;
      }
    }
    // ONT de cada cliente: em frente à porta, empilhadas sem encavalar
    const onts: NonNullable<(typeof caixasDes)[number]["onts"]> = [];
    if (comOnt) {
      let yLivre = -Infinity;
      for (const sp of spl) {
        sp.portas.forEach((pt) => {
          if (pt.status !== "cliente") return;
          const q = pos.get(`${chave}#${idPonto({ k: "porta", spl: sp.s.id, porta: pt.numero })}`);
          if (!q) return;
          const y = Math.max(q[1] - ONT_H / 2, yLivre);
          yLivre = y + ONT_H + 5;
          const cli = pt.cliente_id ? clientes.find((c) => c.id === pt.cliente_id) : undefined;
          onts.push({ spl: sp.s.id, porta: pt.numero, xP: q[0], yP: q[1], x: sp.x + sp.w + 40, y, cliente_id: pt.cliente_id, nome: cli?.nome ?? pt.descricao ?? "cliente" });
        });
      }
      for (const o of onts) itens.push({ x: o.x, y: o.y, w: ONT_W, h: ONT_H });
    }
    /** Slots de uma bandeja: os gravados primeiro; os outros na ordem da fibra, no primeiro livre */
    const atribuir = (lista: ModeloUnifilar["ligacoes"]) => {
      const sl = new Map<string, number>();
      const tomados = new Set<number>();
      for (const l of lista) if (l.slot !== undefined && !tomados.has(l.slot)) { sl.set(l.id, l.slot); tomados.add(l.slot); }
      const yDe = (l: (typeof lista)[number]) => Math.min(pos.get(`${chave}#${idPonto(l.a)}`)?.[1] ?? 0, pos.get(`${chave}#${idPonto(l.b)}`)?.[1] ?? 0);
      let k = 0;
      for (const l of lista.filter((x) => !sl.has(x.id)).sort((p0, q0) => yDe(p0) - yDe(q0))) { while (tomados.has(k)) k++; sl.set(l.id, k); tomados.add(k); }
      return sl;
    };
    // splitter: a fibra que chega é fundida na entrada dele numa bandeja de entrada (à esquerda)
    let bandejaEnt: Painel | undefined;
    if (temSpl) {
      const ents = m.ligacoes.filter((l) => l.tipo === "entrada");
      const sl = atribuir(ents);
      slotsDe.set(`${chave}|ent`, sl);
      const nSlots = Math.max(ents.length + 2, Math.max(-1, ...sl.values()) + 2, 4);
      const o = off(chave, "bandEnt");
      bandejaEnt = { x: xE + BW + 12 + o.dx, y: T + 40 + o.dy, w: 100, h: 26 + nSlots * SLOT + 6 };
      itens.push(bandejaEnt);
    }
    // DIO: cada adaptador tem um pigtail fundido no cabo que sai; bandejas de 12, abre a que quiser
    let bandejaDio: Painel | undefined;
    const gruposY: number[] = [];
    const linhaY = new Map<number, number>();
    if (tipoCx === "dio" && dio) {
      const o = off(chave, "bandDio");
      const yB = T + 40 + o.dy;
      let yy = yB + 26;
      for (let g = 0; g < Math.ceil(capDio / 12); g++) {
        gruposY.push(yy + 11);
        yy += 24;
        if (bandejasAbertas.has(`${chave}|${g}`)) {
          for (let j = 1; j <= 12 && g * 12 + j <= capDio; j++) { linhaY.set(g * 12 + j, yy + 6.5); yy += 13; }
          yy += 6;
        }
      }
      bandejaDio = { x: dio.x + dio.w + 26 + o.dx, y: yB, w: 140, h: yy - yB + 6 };
      itens.push(bandejaDio);
    }
    // caixa de emenda: a bandeja no meio, entre os cabos que chegam e os que saem; cada fusão num slot
    let bandeja: Painel | undefined;
    if (((!temSpl && (tipoCx === "ceo" || tipoCx === "ct" || tipoCx === "predio" || tipoCx === "hub" || tipoCx === "cto" || tipoCx === "cdoi")) || (temSpl && (tipoCx === "hub" || tipoCx === "cto" || tipoCx === "cdoi"))) && !semBandeja) {
      const fus = m.ligacoes.filter((l) => l.tipo === "fusao" || (temSpl && l.tipo === "perna"));
      const sl = atribuir(fus);
      slotsDe.set(chave, sl);
      const o = off(chave, "band");
      // a bandeja de entrada conta pela altura dela, não por onde foi arrastada (senão esta esticaria junto)
      const yCabos = Math.max(T + 120, ...itens.map((q) => (q === bandejaEnt ? T + 40 : q.y) + q.h + 12));
      const nSlots = Math.max(fus.length + 2, Math.max(-1, ...sl.values()) + 2, Math.floor((yCabos - T - 52 - 26) / SLOT));
      const xB = temSpl ? xE + BW + 12 + 100 + 22 + 136 + 30 + (comOnt ? ONT_W + 40 : 0) : xE + BW + 10;
      bandeja = { x: xB + o.dx, y: T + 40 + o.dy, w: Math.max(40, xD - xB - 12), h: 26 + nSlots * SLOT + 6 };
      itens.push(bandeja);
    }
    // a caixa envolve tudo o que tem dentro (cresce se um item foi arrastado para fora)
    const wAuto = semColD ? 24 + BW + 40 : 24 + BW * 2 + MID - (semColE ? BW + 20 : 0);
    const x0 = Math.min(X0, ...itens.map((q) => q.x - 12));
    const y0 = Math.min(T, ...itens.map((q) => q.y - 44));
    const lay = layoutDe(chave);
    const arrumada = Object.keys(lay).length > 0 || !!boxOff[chave];
    // à direita, a caixa termina no último item: sem cabo saindo (ou com ele puxado para a esquerda), não sobra vão.
    // O mínimo é o que o nome e os botões do topo ocupam, sem passar da largura de desenho (wAuto)
    const wTopo = 36 + Math.max(200, Math.min(40, (infoDe.get(chave)?.nome ?? chave).length) * 6.2) + (temSpl || comSpl(chave) || tipoCx === "predio" ? (arrumada ? 212 : 130) : arrumada ? 110 : 30);
    // sem nada que acompanhe a alça (cabos que saem ou bandeja), a largura a mais entra aqui
    const folga = !bandeja && (semColD || !m.cabos.some((c) => c.lado === "sai")) ? Math.max(0, tam.dx) : 0;
    const x1 = Math.max(X0 + Math.min(wAuto, wTopo), ...itens.map((q) => q.x + q.w + 12)) + folga;
    const y1 = Math.max(T + 120, ...itens.map((q) => q.y + q.h + 12)) + Math.max(0, tam.dy);
    caixasDes.push({ chave, x: x0, y: y0, w: x1 - x0, h: y1 - y0, spl, pons, capDio, olt, ponLin, ponGrupos, dio, arrumada, bandeja, bandejaEnt, bandejaDio, gruposY, linhaY, onts });
    minX = Math.min(minX, x0 - 20); minY = Math.min(minY, y0 - 20);
    maxX = Math.max(maxX, x1 + 20); maxY = Math.max(maxY, y1 + 20);
    // a próxima caixa começa depois desta (se um item foi arrastado para a direita, ela abre espaço)
    xCur = x1 - bo.dx + GAP_CAIXA;
  }
  const W = maxX - minX, H = maxY - minY;

  /** Centro de um ponto (a fibra fica no meio do bloco do cabo) */
  const centro = (k: string): [number, number] | undefined => {
    const l = lados.get(k);
    return l ? [(l.l[0] + l.r[0]) / 2, l.l[1]] : pos.get(k);
  };
  /** Onde a ligação encosta: na fibra, o lado do bloco mais perto da outra ponta; e para que lado ela sai */
  const encaixe = (k: string, alvoX: number): { p: [number, number]; dir: number } | undefined => {
    const l = lados.get(k);
    if (l) return Math.abs(l.l[0] - alvoX) <= Math.abs(l.r[0] - alvoX) ? { p: l.l, dir: -1 } : { p: l.r, dir: 1 };
    const p0 = pos.get(k);
    if (!p0) return undefined;
    const id = k.slice(k.indexOf("#") + 1);
    const dir = id.startsWith("e:") ? -1 : id.startsWith("p:") || id.startsWith("o:") ? 1 : alvoX < p0[0] ? -1 : 1;
    return { p: p0, dir };
  };
  /** Fusão na bandeja: da fibra até o slot, reta pelo slot e do slot até a outra fibra */
  const curvaSlot = (ka: string, kb: string, xl: number, xr: number, ys: number): string | null => {
    const ca = centro(ka), cb = centro(kb);
    if (!ca || !cb) return null;
    const [ke, kd] = ca[0] <= cb[0] ? [ka, kb] : [kb, ka];
    const a = encaixe(ke, xl), b = encaixe(kd, xr);
    if (!a || !b) return null;
    const ta = Math.max(20, Math.abs(xl - a.p[0]) / 2), tb = Math.max(20, Math.abs(b.p[0] - xr) / 2);
    return `M${a.p[0]} ${a.p[1]} C ${a.p[0] + a.dir * ta} ${a.p[1]}, ${xl - ta} ${ys}, ${xl} ${ys} L ${xr} ${ys} C ${xr + tb} ${ys}, ${b.p[0] + b.dir * tb} ${b.p[1]}, ${b.p[0]} ${b.p[1]}`;
  };
  /** Cabo entre duas caixas: sai sempre pela direita da fibra que sai e entra pela esquerda da que chega
   *  (não troca de lado quando a caixa é arrastada para baixo ou para trás; a curva vira um "S") */
  const curvaEntre = (ka: string, kb: string): string | null => {
    const lado = (k: string, d: 1 | -1) => { const l = lados.get(k); return l ? { p: d > 0 ? l.r : l.l, dir: d } : encaixe(k, d > 0 ? Infinity : -Infinity); };
    const a = lado(ka, 1), b = lado(kb, -1);
    if (!a || !b) return null;
    const dx = b.p[0] - a.p[0], dy = Math.abs(b.p[1] - a.p[1]);
    const t = dx > 60 ? Math.max(30, dx / 2) : Math.max(60, Math.abs(dx) / 2 + 40, dy / 3);
    return `M${a.p[0]} ${a.p[1]} C ${a.p[0] + t} ${a.p[1]}, ${b.p[0] - t} ${b.p[1]}, ${b.p[0]} ${b.p[1]}`;
  };
  /** Cordão OLT → DIO: chega pela beirada esquerda da grade e corre no vão embaixo da fileira do adaptador,
   *  em vez de cruzar os outros adaptadores na diagonal */
  const rotaCordao = (ka: string, kb: string, dioChave: string): string | null => {
    const dio = caixasDes.find((c) => c.chave === dioChave)?.dio;
    const a = pos.get(ka), b = pos.get(kb);
    if (!dio || !a || !b) return null;
    const gx = dio.x + 5;
    if (a[0] > gx - 40) return null;
    const ad = ancoras.get(kb);
    const col = ad?.k === "adaptador" ? (ad.n - 1) % COLS : 0;
    const yb = b[1] + (col - (COLS - 1) / 2) * 0.6;
    const t = Math.max(30, (gx - a[0]) / 2);
    return `M${a[0]} ${a[1]} C ${a[0] + t} ${a[1]}, ${gx - t} ${yb}, ${gx} ${yb} L ${b[0]} ${yb} L ${b[0]} ${b[1]}`;
  };
  /** Curva entre duas pontas, saindo de cada uma para o lado dela */
  const curva = (ka: string, kb: string): string | null => {
    const ca = centro(ka), cb = centro(kb);
    if (!ca || !cb) return null;
    const a = encaixe(ka, cb[0]), b = encaixe(kb, ca[0]);
    if (!a || !b) return null;
    const t = Math.max(30, Math.abs(b.p[0] - a.p[0]) / 2);
    return `M${a.p[0]} ${a.p[1]} C ${a.p[0] + a.dir * t} ${a.p[1]}, ${b.p[0] + b.dir * t} ${b.p[1]}, ${b.p[0]} ${b.p[1]}`;
  };

  // ---------- arrastar caixa e itens ----------
  /** Grava a arrumação da caixa (só o desenho; não mexe em ligações) */
  function gravarLayout(chave: string, layout: LayoutUnifilar) {
    if (somenteVer || travada(chave)) return;
    const cad = cadDe.get(chave);
    // caixa que não existe mais (apagada em outra tela): não cria registro solto só com a arrumação
    if (!cad) return;
    const rasc = rascunhoDe(chave);
    if (rasc) {
      const novo = { ...rasc, caixa: { ...rasc.caixa, layout_unifilar: Object.keys(layout).length ? layout : undefined } };
      onRascunho?.(novo);
      salvarRascunho({ ...novo, atualizado_por: usuario }).catch((e) => setErro(e instanceof Error ? `Arrumação não gravada: ${e.message}` : "Arrumação não gravada."));
      return;
    }
    const nome = infoDe.get(chave)?.nome ?? cad?.nome ?? chave;
    onCaixaSalva({ ...(cad ?? { id: idCaixa(chave), chave, nome, portas: [] }), layout_unifilar: Object.keys(layout).length ? layout : undefined });
    salvarLayoutUnifilar(chave, nome, layout).catch((e) => setErro(e instanceof Error ? `Arrumação não gravada: ${e.message}` : "Arrumação não gravada."));
  }
  function reorganizar(chave: string) {
    setBoxOff((b) => { const n = { ...b }; delete n[chave]; return n; });
    if (Object.keys(layoutDe(chave)).length) gravarLayout(chave, {});
  }
  function cancelarArraste() {
    arrasto.current = null;
    setVivo(null);
    setTimeout(() => { moveu.current = false; }, 0);
  }
  /** Props de um item arrastável (cabeçalho ou fundo dele) */
  const arrastavel = (chave: string, id: string) => somenteVer ? {} : ({
    className: "cursor-move",
    onPointerDown: (e: React.PointerEvent<SVGElement>) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      arrasto.current = { chave, id, sx: e.clientX, sy: e.clientY, base: off(chave, id), moveu: false };
    },
    onPointerMove: (e: React.PointerEvent<SVGElement>) => {
      const a = arrasto.current;
      if (!a) return;
      // o botão já foi solto e o aviso se perdeu: larga o item onde ele estava
      if (!(e.buttons & 1)) { cancelarArraste(); return; }
      const dx = (e.clientX - a.sx) / zoom, dy = (e.clientY - a.sy) / zoom;
      if (!a.moveu && Math.abs(dx) + Math.abs(dy) < 4) return;
      a.moveu = true;
      moveu.current = true;
      setVivo({ chave: a.chave, id: a.id, dx: a.base.dx + dx, dy: a.base.dy + dy });
    },
    onPointerCancel: cancelarArraste,
    onPointerUp: () => {
      const a = arrasto.current;
      arrasto.current = null;
      if (!a?.moveu || !vivo) { setVivo(null); return; }
      const fim = { dx: Math.round(vivo.dx), dy: Math.round(vivo.dy) };
      if (a.id === "box") setBoxOff((b) => ({ ...b, [a.chave]: fim }));
      else gravarLayout(a.chave, { ...layoutDe(a.chave), [a.id]: fim });
      setVivo(null);
      setTimeout(() => { moveu.current = false; }, 0);
    },
  });

  // ---------- ações ----------
  /** Abre a caixa do outro lado do cabo (sai → à direita; chega → à esquerda) */
  function abrirVizinha(chave: string, c: CaboUni) {
    if (!c.outraChave || abertas.includes(c.outraChave) || !infoDe.has(c.outraChave)) return;
    const i = abertas.indexOf(chave);
    const n = [...abertas];
    n.splice(c.lado === "sai" ? i + 1 : i, 0, c.outraChave);
    setAbertas(n);
  }
  /** Caminho laranja: dentro da caixa e atravessando os cabos para as caixas abertas */
  function calcularTraco(inicio: Pt): Set<string> {
    const acesos = new Set<string>();
    const fila: Pt[] = [inicio];
    const vistos = new Set<string>();
    while (fila.length) {
      const { chave, p } = fila.shift()!;
      const k0 = `${chave}#${idPonto(p)}`;
      if (vistos.has(k0)) continue;
      vistos.add(k0);
      const m = modelos.get(chave);
      if (!m) continue;
      const cam = caminhoNaCaixa(m, p);
      cam.forEach((x) => acesos.add(`${chave}#${x}`));
      // fibras acesas que saem/chegam por cabos ligados a outra caixa aberta: segue para lá
      for (const x of cam) {
        const mm = x.match(/^f:(chega|sai):(.+):(\d+)$/);
        if (!mm) continue;
        const cabo = m.cabos.find((c) => c.lado === mm[1] && c.chave === mm[2]);
        if (!cabo?.outraChave || !abertas.includes(cabo.outraChave)) continue;
        fila.push({ chave: cabo.outraChave, p: { k: "fibra", lado: mm[1] === "sai" ? "chega" : "sai", cabo: cabo.nome, fibra: +mm[3] } });
      }
    }
    return acesos;
  }
  const traco = inicioTraco ? calcularTraco(inicioTraco) : null;
  const tracar = (inicio: Pt) => setTraco(inicio);
  /** O cordão que chega num adaptador do DIO (a fibra dele) */
  function cordaoNoAdaptador(chave: string, n: number) {
    const l = modelos.get(chave)?.ligacoes.find((x) => x.tipo === "dio" && x.b.k === "adaptador" && x.b.n === n && x.a.k === "fibra" && x.a.lado === "chega");
    return l && l.a.k === "fibra" ? l.a : undefined;
  }
  /** O cordão que sai de uma porta PON da OLT (a fibra dele) */
  function cordaoDaPon(chave: string, porta: string) {
    const l = modelos.get(chave)?.ligacoes.find((x) => x.tipo === "cordao" && x.a.k === "pon" && x.a.porta === porta && x.b.k === "fibra");
    return l && l.b.k === "fibra" ? l.b : undefined;
  }
  /** Porta PON (na OLT) escolhida + adaptador de um DIO aberto: o cordão dela passa para esse adaptador */
  const ponParaDio = (s0: { chave: string; p: PontoUni } | null, chave: string, p: PontoUni) =>
    !!s0 && s0.p.k === "pon" && p.k === "adaptador" && infoDe.get(chave)?.tipo === "dio" && !!cordaoDaPon(s0.chave, s0.p.porta);
  async function clicarPonto(chave: string, p: PontoUni) {
    setErro(null);
    if (modo === "clientes") {
      if (p.k === "porta") { setPernaSel({ chave, spl: p.spl, porta: p.porta }); setFibraCt(null); }
      else if (p.k === "fibra" && p.lado === "chega" && infoDe.get(chave)?.tipo === "ct") { setFibraCt({ chave, fibra: p.fibra }); setPernaSel(null); }
      else setErro("No modo Clientes, clique numa porta (perna) de splitter ou, na CT, numa fibra que chega.");
      return;
    }
    if (modo === "navegar") {
      // porta PON ou adaptador do DIO: segue pela fibra ligada a eles
      if (p.k === "pon" || p.k === "adaptador") {
        const l = modelos.get(chave)?.ligacoes.find((x) => (x.tipo === "cordao" || x.tipo === "dio") && idPonto(x.a) === idPonto(p) && x.b.k === "fibra");
        if (l && l.b.k === "fibra") {
          const fb = l.b;
          const c = modelos.get(chave)?.cabos.find((x) => x.lado === "sai" && x.chave === chaveCabo(fb.cabo));
          if (c) abrirVizinha(chave, c);
          setFibraTraco({ cabo: fb.cabo, fibra: fb.fibra });
          setRotaIdx(0);
        }
        const de = p.k === "adaptador" ? cordaoNoAdaptador(chave, p.n) : undefined;
        const cc = de && modelos.get(chave)?.cabos.find((x) => x.lado === "chega" && x.chave === chaveCabo(de.cabo));
        if (cc) abrirVizinha(chave, cc);
      }
      if (p.k === "fibra") {
        const c = modelos.get(chave)?.cabos.find((x) => x.lado === p.lado && x.chave === chaveCabo(p.cabo));
        if (c) abrirVizinha(chave, c);
        setFibraTraco({ cabo: p.cabo, fibra: p.fibra });
        setRotaIdx(0);
      }
      tracar({ chave, p });
      return;
    }
    if (!sel) { setSel({ chave, p }); setSelLig(null); return; }
    // ponta da OLT (porta PON) + adaptador no DIO: troca a porta do DIO daquele cordão
    if (ponParaDio(sel, chave, p) && sel.p.k === "pon" && p.k === "adaptador") {
      const cd = cordaoDaPon(sel.chave, sel.p.porta)!;
      moverPortaDio(chave, cd.cabo, p.n);
      setSel(null);
      return;
    }
    if (sel.chave !== chave) {
      setErro(`As ligações são feitas dentro de uma mesma caixa. Agora o ponto escolhido é desta (${cortar(infoDe.get(chave)?.nome ?? "", 30)}): clique no destino com anel verde.`);
      setSel({ chave, p });
      return;
    }
    if (idPonto(sel.p) === idPonto(p)) { setSel(null); return; }
    // DIO: cordão que chega + adaptador = a rota passa a usar aquele adaptador (grava na rota)
    if (sel.p.k === "adaptador" && p.k === "adaptador") {
      const de = cordaoNoAdaptador(chave, sel.p.n);
      if (!de) { setErro(`Nenhum cordão chega no adaptador ${sel.p.n}. Comece pelo adaptador em uso.`); setSel({ chave, p }); return; }
      moverPortaDio(chave, de.cabo, p.n);
      setSel(null);
      return;
    }
    const cordao = sel.p.k === "fibra" && sel.p.lado === "chega" ? sel.p : p.k === "fibra" && p.lado === "chega" ? p : null;
    const adapt = sel.p.k === "adaptador" ? sel.p : p.k === "adaptador" ? p : null;
    if (cordao && adapt) { moverPortaDio(chave, cordao.cabo, adapt.n); setSel(null); return; }
    const t = tipoEntreRede(sel.p, p);
    if (!["fusao", "entrada", "perna", "nivel2"].includes(t)) { setErro(t); return; }
    const m = modelos.get(chave)!;
    const ocup = m.ligacoes.some((l) => l.tipo !== "passa" && l.origem !== "rota" && [idPonto(l.a), idPonto(l.b)].some((x) => x === idPonto(p) || x === idPonto(sel.p)));
    if (ocup && !(await confirmar("Um dos pontos já está ligado. Trocar a ligação?", { ok: "Trocar" }))) return;
    const r = ligarRede(edDe(chave), sel.p, p, mapas.get(chave)!);
    if (typeof r === "string") { setErro(r); return; }
    if (mudar(chave, r)) setSel(null);
  }
  /** Portas da OLT que iluminam a fibra neste lado da caixa: as que a central mandou ou, sem elas, as do desenho */
  function portasDaFibra(chave: string, c: CaboUni, fibra: number): string[] {
    const lado = mapas.get(chave)?.paraPonta({ k: "fibra", lado: c.lado, cabo: c.nome, fibra })?.lado_cabo;
    const enviada = lado && portaDoPonto.get(`${chave}#${idPontoRede({ k: "fibra", cabo: c.nome, fibra, lado })}`);
    return enviada ? [enviada] : c.sinal.get(fibra) ?? [];
  }
  /** Marcação gravada de uma fibra do cabo (defeito = rompida, reserva, observação) */
  const marcaDe = (cabo: string, f: number) => cabos.find((x) => chaveCabo(x.nome) === chaveCabo(cabo))?.fibras.find((x) => x.numero === f);
  /** Grava a marcação da fibra no cadastro do cabo (na hora); defeito tira a luz dela */
  /**
   * Reserva é uma fibra que recebe sinal e não segue adiante (só a caixa que a alimenta liga nela).
   * Devolve o motivo de não poder ser reserva, ou null se pode.
   */
  function fibraEmUso(cabo: string, fibra: number): string | null {
    const k = chaveCabo(cabo);
    if (![...sinal.trechos.keys()].some((x) => x.startsWith(`${k}|${fibra}|`))) return "SEM_SINAL";
    const usa = (p?: PontaFibra) => !!p && chaveCabo(p.cabo) === k && p.fibra === fibra;
    const onde = aplicarEdicoes(caixas, eds).filter((c) => (c.emendas ?? []).some((e) => usa(e.de) || usa(e.para))
      || (c.cordoes ?? []).some((x) => usa(x.para))
      || (c.adaptadores ?? []).some((a) => usa(a.de) || usa(a.para))
      || (c.splitters ?? []).some((s) => usa(s.entrada.fibra) || s.portas.some((pt) => usa(pt.saida))));
    // uma caixa alimenta a fibra; uma segunda caixa ligada nela é por onde ela segue adiante
    if (onde.length > 1) return `segue adiante (ligada na ${onde.map((c) => c.nome).join(" e na ")})`;
    return null;
  }

  async function marcarFibra(cabo: string, fibra: number, muda: Partial<FibraCabo> | null) {
    if (muda?.status === "reservada") {
      const uso = fibraEmUso(cabo, fibra);
      if (uso === "SEM_SINAL") { setErro(`A fibra ${fibra} não recebe sinal de nenhuma OLT: reserva é uma fibra acesa que ainda não segue adiante.`); return; }
      if (uso) { setErro(`A fibra ${fibra} ${uso}: já está em uso, não pode ser reserva.`); return; }
    }
    const cb = cabos.find((x) => chaveCabo(x.nome) === chaveCabo(cabo));
    if (!cb) { setErro("Cabo não encontrado."); return; }
    if (soRascunhos && !ehCaboRascunho(cb.nome)) { setErro(AVISO_LEITURA); return; }
    const outras = cb.fibras.filter((x) => x.numero !== fibra);
    const atual: FibraCabo = cb.fibras.find((x) => x.numero === fibra) ?? { numero: fibra, status: "livre" };
    const nova: FibraCabo | null = muda ? { ...atual, ...muda } : null;
    const fibras = nova && (nova.status !== "livre" || nova.descricao?.trim()) ? [...outras, nova] : outras;
    try {
      const rasc = rascunhos.find((r) => r.cabos.some((x) => x.chave === cb.chave));
      if (rasc) onRascunho?.(await salvarRascunho({ ...rasc, cabos: rasc.cabos.map((x) => (x.chave === cb.chave ? { ...x, fibras } : x)), atualizado_por: usuario }));
      else onCaboSalvo?.(await salvarCabo({ ...cb, fibras, atualizado_por: usuario }));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível marcar a fibra.");
    }
  }

  /** Fusão sendo arrastada na bandeja (só para cima e para baixo) */
  const [arrSlot, setArrSlot] = useState<{ chave: string; id: string; y0: number; dy: number } | null>(null);
  /** Leva a fusão para outro slot da bandeja; se ele estiver ocupado, as duas trocam de lugar */
  function moverFusao(chave: string, idLig: string, alvo: number, entrada = false) {
    const sl = slotsDe.get(entrada ? `${chave}|ent` : chave);
    const atual = sl?.get(idLig);
    const cx = caixasDes.find((c) => c.chave === chave);
    const band = entrada ? cx?.bandejaEnt : cx?.bandeja;
    if (!sl || atual === undefined || !band) return;
    const n = Math.max(1, Math.floor((band.h - 32) / SLOT));
    const novo = Math.max(0, Math.min(n - 1, alvo));
    if (novo === atual) return;
    const outra = [...sl].find(([, v]) => v === novo)?.[0];
    const ed = edDe(chave);
    const mapa = mapas.get(chave);
    if (!mapa) return;
    const idDe = (m: { de: PontaFibra; para: PontaFibra }) => { const a = mapa.paraUni(m.de), b = mapa.paraUni(m.para); return a && b ? `fusao|${idPonto(a)}|${idPonto(b)}` : ""; };
    // todas gravam o slot de agora (a ordem fica firme); a arrastada e a trocada mudam
    const valor = (id: string) => (id === idLig ? novo : id === outra ? atual : sl.get(id));
    if (entrada) {
      const splitters = ed.splitters.map((sp) => {
        const f = sp.entrada.fibra ? mapa.paraUni(sp.entrada.fibra) : null;
        const v = f ? valor(`entrada|${idPonto(f)}|${idPonto({ k: "entrada", spl: sp.id })}`) : undefined;
        return v !== undefined ? { ...sp, slot_entrada: v } : sp;
      });
      mudar(chave, { ...ed, splitters });
      return;
    }
    const emendas = ed.emendas.map((m) => {
      const v = valor(idDe(m));
      return v !== undefined ? { ...m, slot: v } : m;
    });
    const splitters = ed.splitters.map((sp) => ({
      ...sp,
      portas: sp.portas.map((pt) => {
        const b = pt.saida ? mapa.paraUni(pt.saida) : null;
        const v = b ? valor(`perna|${idPonto({ k: "porta", spl: sp.id, porta: pt.numero })}|${idPonto(b)}`) : undefined;
        return v !== undefined ? { ...pt, slot: v } : pt;
      }),
    }));
    mudar(chave, { ...ed, emendas, splitters });
  }

  /** DIO: o cordão passa para o adaptador n (a fibra que sai do DIO acompanha). Só o cadastro do DIO muda. */
  function moverPortaDio(chave: string, cordao: string, n: number) {
    // o cordão vai para outro DIO: muda o cordão de DIO (grava na hora, depois de confirmar)
    if (!passaAqui(cordao, chave)) { void moverCordaoParaDio(chave, cordao, n); return; }
    const ed = edDe(chave);
    const atual = ed.adaptadores.find((a) => a.de && chaveCabo(a.de.cabo) === chaveCabo(cordao));
    const r = atual ? moverCordao(ed, atual.n, n) : ed.adaptadores.some((a) => a.n === n && a.de)
      ? `O adaptador ${n} já tem cordão.`
      : { ...ed, adaptadores: [...ed.adaptadores.filter((a) => a.n !== n), { n, de: { cabo: cordao, fibra: 1 } }] };
    if (typeof r === "string") { setErro(r); return; }
    mudar(chave, r);
  }

  /** A PON passa a sair por outro DIO da estação: o cordão muda de ponta e entra no adaptador escolhido */
  async function moverCordaoParaDio(alvo: string, cordao: string, n: number) {
    if (soRascunhos) { setErro(AVISO_LEITURA); return; }
    const cb = cabos.find((x) => chaveCabo(x.nome) === chaveCabo(cordao));
    const destino = cadDe.get(alvo);
    if (!cb?.caminho || !destino) { setErro("Cordão ou DIO não encontrado."); return; }
    if (edDe(alvo).adaptadores.some((a) => a.n === n && a.de)) { setErro(`O adaptador ${n} do ${destino.nome} já tem cordão.`); return; }
    if (!(await confirmar(`Passar o cordão desta PON para o ${destino.nome}, adaptador ${n}? O adaptador onde ele estava fica livre.`, { ok: "Passar" }))) return;
    setSalvando(true);
    setErro(null);
    try {
      const k = chaveCabo(cordao);
      const nomeNovo = cb.nome.replace(/→ .*?( \[CB-\d{6}\])$/, `→ ${curto(destino.nome, 20)}$1`);
      const novoCb = await salvarCabo({ ...cb, nome: nomeNovo, caminho: [cb.caminho[0], alvo], atualizado_por: usuario });
      onCaboSalvo?.(novoCb);
      // sai dos outros DIOs
      for (const c of caixas.filter((x) => x.tipo === "dio" && x.chave !== alvo && x.adaptadores?.some((a) => a.de && chaveCabo(a.de.cabo) === k))) {
        onCaixaSalva(await salvarCaixa({ ...c, adaptadores: c.adaptadores!.filter((a) => !(a.de && chaveCabo(a.de.cabo) === k)), atualizado_por: usuario }));
      }
      // a OLT continua com a mesma PON, no cordão de nome novo
      const olt = cadDe.get(cb.caminho[0]);
      if (olt?.cordoes) onCaixaSalva(await salvarCaixa({ ...olt, cordoes: olt.cordoes.map((c) => (chaveCabo(c.para.cabo) === k ? { ...c, para: { ...c.para, cabo: nomeNovo } } : c)), atualizado_por: usuario }));
      // entra no DIO escolhido: o adaptador N entrega a fibra N do cabo que sai (quando só há um)
      const saem = cabos.filter((x) => x.caminho?.includes(alvo) && (x.capacidade ?? 0) > 1);
      const para = saem.length === 1 ? { cabo: saem[0].nome, fibra: n } : undefined;
      const resto = (destino.adaptadores ?? []).filter((a) => a.n !== n && !(a.de && chaveCabo(a.de.cabo) === k));
      onCaixaSalva(await salvarCaixa({ ...destino, adaptadores: [...resto, { n, de: { cabo: nomeNovo, fibra: 1 }, ...(para ? { para } : {}) }], atualizado_por: usuario }));
      setEds((x) => { const y = { ...x }; delete y[alvo]; return y; });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível mudar o cordão de DIO.");
    } finally {
      setSalvando(false);
    }
  }

  /** Grava as caixas editadas (só o cadastro delas: o sinal se recalcula sozinho) */
  async function salvar() {
    setSalvando(true);
    setErro(null);
    try {
      for (const k of sujas) {
        const cad = cadDe.get(k);
        const ed = edDe(k);
        const temSpl = comSpl(k);
        const rasc = rascunhoDe(k);
        // splitter sem entrada (desenho pela metade, sem sinal ainda) também salva: a Análise avisa para arrumar
        const dados = {
          ...(cad ?? { chave: k, nome: infoDe.get(k)?.nome ?? k, portas: [] }),
          emendas: ed.emendas, regras_emenda: ed.regras_emenda, cordoes: ed.cordoes, adaptadores: ed.adaptadores,
          splitters: temSpl ? ed.splitters : cad?.splitters,
          splitter: temSpl ? undefined : cad?.splitter, splitter_modelo: temSpl ? undefined : cad?.splitter_modelo,
          portas: temSpl ? [] : cad?.portas ?? [],
          atendimento: atds[k] ?? cad?.atendimento,
          atualizado_por: usuario,
        };
        if (rasc) {
          const cx = registroCaixa({ ...dados, nome: rasc.nome }).caixa;
          onRascunho?.(await salvarRascunho({ ...rasc, caixa: { ...cx, tipo: rasc.caixa.tipo, layout_unifilar: rasc.caixa.layout_unifilar }, atualizado_por: usuario }));
        } else {
          const origem = rascunhos.find((x) => x.id === aplicando[k]);
          onCaixaSalva(await salvarCaixa(dados, origem ? { nota: `Aplicou o rascunho "${origem.nome}", desenhado por ${origem.criado_por || "?"}` } : undefined));
          if (origem) onRascunho?.(await salvarRascunho({ ...aplicado(origem, usuario, { chave: k, nome: dados.nome }), atualizado_por: origem.atualizado_por }));
        }
      }
      setAplicando({});
      setEds({});
      setAtds({});
      setHist([]);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  }

  // ---------- arrastar a área ----------
  const arr = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);
  const moveu = useRef(false);
  /** Fim do arraste da área: solto o botão, dentro ou fora dela, ou gesto cancelado */
  const soltarArea = () => { arr.current = null; setTimeout(() => { moveu.current = false; }, 0); };
  /** Na barra de rolagem quem arrasta é o navegador, e ele nem sempre avisa quando o botão é solto */
  const naBarraDeRolagem = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientX - r.left >= e.currentTarget.clientWidth || e.clientY - r.top >= e.currentTarget.clientHeight;
  };

  const aceso = (id: string) => !!traco?.has(id);
  const ponto = (chave: string, p: PontoUni, x: number, y: number, cor: string, ocup: boolean, lado = "") => {
    const id = `${chave}#${idPonto(p)}`;
    const ativo = sel && sel.chave === chave && idPonto(sel.p) === idPonto(p);
    const dioPar = !!sel && ((sel.p.k === "fibra" && sel.p.lado === "chega" && p.k === "adaptador") || (sel.p.k === "adaptador" && p.k === "fibra" && p.lado === "chega")
      || (sel.p.k === "adaptador" && p.k === "adaptador" && !!cordaoNoAdaptador(chave, sel.p.n)));
    const cand = modo === "editar" && !ativo && (ponParaDio(sel, chave, p) || (sel?.chave === chave && (dioPar || ["fusao", "entrada", "perna", "nivel2"].includes(tipoEntreRede(sel.p, p)))));
    const apagado = modo === "editar" && !!sel && !ativo && !cand;
    return (
      <g key={`pt${id}${lado}`} className="cursor-pointer" opacity={apagado ? 0.3 : 1} onClick={(e) => { e.stopPropagation(); if (!moveu.current) clicarPonto(chave, p); }}>
        <circle cx={x} cy={y} r={9} fill="transparent" />
        {cand && <circle cx={x} cy={y} r={7.5} fill="none" stroke="#4ade80" strokeWidth={1.4} />}
        {ativo && <circle cx={x} cy={y} r={8} fill="#facc15" opacity={0.45} />}
        <circle cx={x} cy={y} r={4.3} fill={aceso(id) ? LAR : ocup ? cor : "#1f2937"} stroke={aceso(id) ? "#fff" : ocup ? "#0b0d10" : cor} strokeWidth={1.3} />
      </g>
    );
  };

  const filtradas = todasCaixas.filter((c) => !busca.trim() || c.nome.toLowerCase().includes(busca.trim().toLowerCase())).slice(0, 40);
  const caminho = rotasTraco[rotaIdx];
  /** Painel da direita: tem o que mostrar, e a "assinatura" do que mostra (para esconder só isto) */
  const temPainel = !!(marcaFibra || caminho || (modo === "editar" && (selLig || splSel || novoSpl)) || (modo === "clientes" && (pernaSel || fibraCt)));
  const chavePainel = JSON.stringify([marcaFibra, fibraTraco, rotaIdx, modo, selLig, splSel, novoSpl, pernaSel, fibraCt]);
  const painelAberto = temPainel && painelOculto !== chavePainel;

  return (
    <div data-anim={modoAnim} className={`rolagem-escura overflow-hidden border border-slate-800 bg-[#16181c] text-slate-200 ${cheia ? "fixed inset-0 z-50 flex flex-col" : "rounded-2xl"}`}>
      <style>{CSS_MODO_ANIMACAO}</style>
      <style>{`@keyframes fh-fluxo { to { stroke-dashoffset: -30; } } .fh-fluxo { stroke-dasharray: 3 12; animation: fh-fluxo 1.2s linear infinite; }
@keyframes fh-led { 0%, 100% { opacity: 1; } 50% { opacity: .35; } } .fh-led { animation: fh-led 1.1s ease-in-out infinite; }
@keyframes fh-anel { 0% { opacity: .9; transform: scale(.8); } 100% { opacity: 0; transform: scale(1.8); } } .fh-anel { transform-box: fill-box; transform-origin: center; animation: fh-anel 1.8s ease-out infinite; }
@media (prefers-reduced-motion: reduce) { .fh-fluxo, .fh-led, .fh-anel { animation: none; } }`}</style>
      {/* Barra */}
      <div className="relative flex flex-wrap items-center gap-2 border-b border-slate-800 bg-[#0f1115] px-3 py-2 text-xs">
        {!somenteVer && <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Abrir caixa…" className="w-56 rounded-lg border border-slate-700 bg-[#1b1d21] py-1.5 pl-7 pr-2 text-xs text-slate-200 outline-none focus:border-indigo-500" />
          {busca.trim() && (
            <ul className="absolute left-0 top-full z-20 mt-1 max-h-72 w-80 overflow-y-auto rounded-xl border border-slate-700 bg-[#1b1d21] py-1 shadow-2xl">
              {filtradas.map((c) => (
                <li key={c.chave}>
                  <button type="button" onClick={() => { setAbertas((a) => (a.includes(c.chave) ? a : [...a, c.chave])); setBusca(""); }} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-slate-800">
                    <IconeElemento tipo={c.tipo} tamanho={18} /> <span className="truncate">{c.nome}</span>
                  </button>
                </li>
              ))}
              {filtradas.length === 0 && <li className="px-2.5 py-2 text-slate-500">Nenhuma caixa.</li>}
            </ul>
          )}
        </div>}
        {onRascunho && (
          <div>
            <button type="button" onClick={() => { setPainelRasc((v) => !v); setPainelTec(false); }} title="Caixas provisórias: desenhar rápido, fora da rede, e copiar depois"
              className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 font-semibold ${painelRasc ? "border-amber-500 bg-amber-500 text-slate-900" : "border-amber-700/60 text-amber-300 hover:bg-amber-500/10"}`}>
              <PencilRuler className="h-3.5 w-3.5" /> Rascunhos{rascunhos.length ? ` (${rascunhos.length})` : ""}
              {!soRascunhos && rascunhos.some((x) => x.situacao === "revisao") && <span className="rounded-full bg-amber-500 px-1.5 text-[9px] font-bold text-slate-900" title="Rascunhos esperando a sua revisão">{rascunhos.filter((x) => x.situacao === "revisao").length} p/ revisar</span>}
            </button>
            {painelRasc && (
              <PainelRascunhos rascunhos={rascunhos} usuario={usuario} abertas={abertas} sujas={sujas} cabosDaRede={cabosRede}
                abertasDaRede={abertas.filter((k) => !ehChaveRascunho(k)).map((k) => cadDe.get(k)).filter((c): c is CaixaRede => !!c && ["ceo", "ct", "hub", "cto"].includes(c.tipo ?? ""))}
                onAbrir={(k) => { irParaCaixa(k); setModo("editar"); setPainelRasc(false); setErro(null); }}
                onFecharCaixa={(k) => setAbertas((a) => a.filter((x) => x !== k))}
                onRascunho={onRascunho} onRascunhoFora={(id) => onRascunhoFora?.(id)} onFechar={() => setPainelRasc(false)} podeAprovar={!soRascunhos} onAplicar={aplicarNoDesenho} />
            )}
          </div>
        )}
        {!somenteVer && !soRascunhos && (
          <div>
            <button type="button" onClick={() => { setPainelTec((v) => !v); setPainelRasc(false); }} title="Mandar as caixas abertas para o técnico ver no celular"
              className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 font-semibold ${painelTec ? "border-teal-500 bg-teal-500 text-slate-900" : "border-teal-700/60 text-teal-300 hover:bg-teal-500/10"}`}>
              <HardHat className="h-3.5 w-3.5" /> Enviar ao técnico
            </button>
            {painelTec && (
              <PainelRotasTecnico usuario={usuario} caixas={caixasRede} cabos={cabosRede} onFechar={() => setPainelTec(false)}
                abertasDaRede={abertas.filter((k) => !ehChaveRascunho(k)).map((k) => cadDe.get(k)).filter((c): c is CaixaRede => !!c)} />
            )}
          </div>
        )}
        {!somenteVer && <div className="inline-flex overflow-hidden rounded-lg border border-slate-700">
          {([["navegar", "Navegar e traçar"], ["editar", soRascunhos ? "Editar rascunho" : "Editar conexões"], ["clientes", "Clientes nas portas"]] as const).filter(([k]) => !(soRascunhos && k === "clientes")).map(([k, r]) => (
            <button key={k} type="button" onClick={() => { setModo(k); setSel(null); setSelLig(null); setPernaSel(null); setSplSel(null); setFibraCt(null); }}
              className={`px-2.5 py-1.5 font-semibold ${modo === k ? (k === "navegar" ? "bg-orange-500 text-white" : k === "clientes" ? "bg-sky-600 text-white" : "bg-indigo-600 text-white") : "bg-[#1b1d21] text-slate-400 hover:text-slate-200"}`}>
              {r}
            </button>
          ))}
        </div>}
        {somenteVer && (
          <button type="button" aria-pressed={verPortas} onClick={trocarPortas}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-bold ${verPortas ? "border-amber-400 bg-amber-400 text-slate-900" : "border-slate-600 text-slate-200"}`}>
            <Tag className="h-4 w-4" /> Portas nas fibras
          </button>
        )}
        {abertas.length > 0 && !somenteVer && <button type="button" onClick={() => { setAbertas([]); setTraco(null); setFibraTraco(null); setBoxOff({}); setCabosAbertos(new Set()); }} className="rounded-lg border border-slate-700 px-2 py-1.5 text-slate-400 hover:text-slate-200">Limpar</button>}
        {pendentes > 0 && (
          <>
            <button type="button" disabled={!hist.length} onClick={() => { const volta = hist[hist.length - 1]; setEds(volta); setHist((h) => h.slice(0, -1)); setAplicando((ap) => Object.fromEntries(Object.entries(ap).filter(([k]) => k in volta))); }} className="flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1.5 text-slate-300 disabled:opacity-40"><Undo2 className="h-3.5 w-3.5" /> Desfazer</button>
            <button type="button" onClick={async () => { if (!(await confirmar(`Descartar as mudanças de ${pendentes} caixa(s) ainda não salvas? Não dá para desfazer.`, { ok: "Descartar", perigo: true }))) return; setEds({}); setHist([]); setAtds({}); setAplicando({}); }} className="rounded-lg border border-slate-700 px-2 py-1.5 text-slate-300">Descartar</button>
            <button type="button" disabled={salvando} onClick={() => void salvar()} className="flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 font-semibold text-white disabled:opacity-60">
              {salvando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Salvar{sujas.length ? ` ${sujas.length} caixa${sujas.length !== 1 ? "s" : ""}` : ""}
            </button>
          </>
        )}
        <span className="ml-auto flex items-center gap-0.5">
          {/* o recorte do técnico não tem a OLT: sem luz, não há o que animar */}
          {!somenteVer && <SeletorAnimacao escuro />}
          <button type="button" onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.15).toFixed(2)))} className="rounded p-1.5 hover:bg-slate-800" aria-label="Diminuir zoom"><ZoomOut className="h-4 w-4" /></button>
          <button type="button" onClick={() => setZoom(1)} title="Zoom: roda do mouse (no ponto do cursor) · clique volta a 100% · arraste a tela para andar" className="w-10 rounded py-1 text-center tabular-nums hover:bg-slate-800">{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.15).toFixed(2)))} className="rounded p-1.5 hover:bg-slate-800" aria-label="Aumentar zoom"><ZoomIn className="h-4 w-4" /></button>
          <button type="button" onClick={() => setCheia((v) => !v)} className="flex items-center gap-1 rounded px-1.5 py-1 hover:bg-slate-800">{cheia ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</button>
        </span>
      </div>
      {erro && <p className="border-b border-red-900 bg-red-950 px-3 py-1.5 text-[11px] text-red-300">{erro}</p>}
      {somenteVer && verPortas && !portaDoPonto.size && !sinal.pontos.size && (
        <p className="border-b border-amber-900 bg-amber-950/70 px-3 py-2 text-xs text-amber-200">
          {portasFibras ? "Nenhuma fibra destas caixas recebe luz da OLT no cadastro." : "Esta rota foi enviada sem as portas. Peça para a central atualizar a rota."}
        </p>
      )}
      {somenteVer && marcaAberta && (() => {
        const cf = corFibra(marcaAberta.fibra, marcaAberta.cabo);
        const mk = marcaDe(marcaAberta.cabo, marcaAberta.fibra);
        return (
          <div role="status" className="flex items-start gap-2 border-b border-slate-800 bg-[#15181d] px-3 py-2 text-sm">
            <span className="mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-xs font-black" style={{ background: cf.hex, color: textoSobre(cf.hex) }}>{`F${String(marcaAberta.fibra).padStart(2, "0")}`}</span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="break-words text-xs text-slate-400">{codigoDoCabo(marcaAberta.cabo) ?? rotuloCabo(marcaAberta.cabo, 40)} · {cf.nome.toLowerCase()}{cf.tubo ? ` · tubo ${cf.tubo}` : ""}</p>
              {marcaAberta.portas?.length ? <p className="font-semibold text-amber-200">{marcaAberta.portas.join(", ")}</p> : null}
              {mk?.status === "rompida" && <p className="font-semibold text-red-300">Com defeito: a luz não passa</p>}
              {mk?.status === "reservada" && <p className="font-semibold text-amber-300">Reserva</p>}
              <p className={`whitespace-pre-wrap break-words ${mk?.descricao ? "text-slate-100" : "text-slate-500"}`}>{mk?.descricao || "Sem observação."}</p>
            </div>
            <button type="button" onClick={() => setMarcaFibra(null)} aria-label="Fechar" className="-mr-1 p-1.5 text-slate-400"><X className="h-4 w-4" /></button>
          </div>
        );
      })()}
      {(() => {
        // portas que ficam abaixo de −27 dBm (já com o que está sendo editado, antes de salvar)
        const fracas: string[] = [];
        for (const k of abertas) {
          const pp = potPortas(k, edDe(k).splitters);
          for (const [id, v] of pp) if (v < -27) fracas.push(`${cortar(infoDe.get(k)?.nome ?? k, 22)} porta ${id.split("|")[1]}: ${dbm(v)} dBm`);
        }
        if (!fracas.length) return null;
        return (
          <p className="border-b border-amber-900 bg-amber-950/70 px-3 py-1.5 text-[11px] text-amber-200" title={fracas.join(" · ")}>
            ⚠ {fracas.length} porta{fracas.length > 1 ? "s" : ""} abaixo de −27 dBm{sujas.length ? " com o que está sendo editado" : ""}: {fracas.slice(0, 3).join(" · ")}{fracas.length > 3 ? " …" : ""}
          </p>
        );
      })()}

      <div className={`flex ${cheia ? "min-h-0 flex-1" : "h-[74vh]"}`}>
        {/* Área */}
        <div
          ref={area}
          onScroll={aoRolar}
          className="min-w-0 flex-1 cursor-grab select-none overflow-auto active:cursor-grabbing"
          onPointerDown={(e) => { if (e.pointerType !== "mouse" || e.button !== 0 || !area.current || naBarraDeRolagem(e)) return; arr.current = { x: e.clientX, y: e.clientY, sl: area.current.scrollLeft, st: area.current.scrollTop }; moveu.current = false; }}
          onPointerMove={(e) => { const a = arr.current; if (!a || !area.current) return; if (!(e.buttons & 1)) { soltarArea(); return; } const dx = e.clientX - a.x, dy = e.clientY - a.y; if (!moveu.current && Math.abs(dx) + Math.abs(dy) > 5) { moveu.current = true; e.currentTarget.setPointerCapture(e.pointerId); } if (moveu.current) { e.currentTarget.scrollLeft = a.sl - dx; e.currentTarget.scrollTop = a.st - dy; } }}
          onPointerUp={soltarArea}
          onPointerCancel={soltarArea}
          onClick={() => { if (!moveu.current) { setSel(null); setSelLig(null); } }}
        >
          {abertas.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-slate-400">
              <MousePointerClick className="h-8 w-8 text-slate-600" />
              <p className="font-semibold text-slate-200">Abra uma caixa para começar</p>
              <p className="max-w-sm text-xs">Busque no campo &quot;Abrir caixa…&quot;. Depois clique nas fibras: a caixa do outro lado do cabo abre ao lado, uma por uma, e o caminho acende em laranja.</p>
            </div>
          ) : (
            <div className="w-max" style={{ padding: `${folga.y}px ${folga.x}px` }}>
            <svg viewBox={`${minX} ${minY} ${W} ${H}`} width={W * zoom} height={H * zoom} className="block" role="img" aria-label="Diagrama da rede">
              <defs>
                <linearGradient id="uf-chassi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1e293b" /><stop offset="1" stopColor="#0b1220" /></linearGradient>
                <linearGradient id="uf-rack" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#334155" /><stop offset=".08" stopColor="#1f2937" /><stop offset="1" stopColor="#111827" /></linearGradient>
                <pattern id="uf-defeito" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="transparent" /><rect width="2.5" height="6" fill="#dc2626" opacity=".75" /></pattern>
                <linearGradient id="uf-cabo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2b3038" /><stop offset="1" stopColor="#1c2026" /></linearGradient>
                <linearGradient id="uf-sfp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#94a3b8" /><stop offset="1" stopColor="#475569" /></linearGradient>
                {(["hub", "cto", "verde"] as const).map((k) => (
                  <linearGradient key={k} id={`uf-spl-${k}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={TEMA_SPL[k].fundo} /><stop offset="1" stopColor="#0b0d10" /></linearGradient>
                ))}
                {(["hub", "cto", "verde"] as const).map((k) => (
                  <linearGradient key={`l${k}`} id={`uf-leque-${k}`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={TEMA_SPL[k].borda} stopOpacity=".55" /><stop offset="1" stopColor={TEMA_SPL[k].borda} stopOpacity=".08" /></linearGradient>
                ))}
              </defs>
              <defs>
                <pattern id="gradeUR" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M16 0H0V16" fill="none" stroke="#22252b" strokeWidth=".7" /></pattern>
              </defs>
              <rect x={minX} y={minY} width={W} height={H} fill="url(#gradeUR)" />

              {/* Caixas */}
              {caixasDes.map((cx) => {
                const info = infoDe.get(cx.chave);
                const t = info?.tipo ?? "outro";
                const m = modelos.get(cx.chave)!;
                const ocup = new Set(m.ligacoes.flatMap((l) => [idPonto(l.a), idPonto(l.b)]));
                return (
                  <g key={cx.chave} data-caixa={cx.chave}>
                    <rect x={cx.x} y={cx.y} width={cx.w} height={cx.h} rx={10} fill="#1d2025" stroke={destaque === cx.chave ? "#facc15" : ehChaveRascunho(cx.chave) ? "#f59e0b" : COR_TIPO[t] ?? "#475569"} strokeWidth={destaque === cx.chave ? 4 : ehChaveRascunho(cx.chave) ? 2 : 1.4} strokeDasharray={ehChaveRascunho(cx.chave) ? "7 5" : undefined} />
                    <rect x={cx.x} y={cx.y} width={cx.w} height={30} rx={10} fill={COR_TIPO[t] ?? "#475569"} opacity={0.9} {...arrastavel(cx.chave, "box")}>
                      <title>Arraste para mover a caixa</title>
                    </rect>
                    <g transform={`translate(${cx.x + 8} ${cx.y + 4})`} pointerEvents="none" dangerouslySetInnerHTML={{ __html: iconeSvg(t, 22) }} />
                    <text x={cx.x + 36} y={cx.y + 13} fontSize={10} fontWeight={800} fill="#fff" pointerEvents="none">{cortar(info?.nome ?? cx.chave, 40)}</text>
                    <text x={cx.x + 36} y={cx.y + 24} fontSize={8} fill="#f1f5f9" opacity={0.85} pointerEvents="none">{TIPO_ELEMENTO_LABEL[t]}{ehChaveRascunho(cx.chave) ? " · provisória, fora da rede" : onVerNoMapa ? (
                        <tspan pointerEvents="auto" className="cursor-pointer" fill="#fde68a" fontWeight={700} textDecoration="underline" onClick={(e) => { e.stopPropagation(); onVerNoMapa("el", cx.chave); }}>
                          <title>Ver esta caixa no Mapa da rede</title>{` · ⌖ ${cx.chave.startsWith("PT:") ? cx.chave.slice(3) : "no mapa"}`}
                        </tspan>
                      ) : cx.chave.startsWith("PT:") ? ` · ${cx.chave.slice(3)}` : ""}{(() => { const n = m.ligacoes.filter((l) => l.tipo === "fusao").length; return n ? ` · ${n} fus${n > 1 ? "ões" : "ão"}` : ""; })()}{eds[cx.chave] ? " · alterada" : ""}</text>
                    {t === "predio" && onEditarPredio && (
                      <g className="cursor-pointer" onClick={(e) => { e.stopPropagation(); onEditarPredio(cx.chave); }}>
                        <title>Qual fibra alimenta cada CDOI, blocos e andares</title>
                        <rect x={cx.x + cx.w - (cx.arrumada ? 206 : 124)} y={cx.y + 6} width={96} height={18} rx={9} fill="#fff" />
                        <text x={cx.x + cx.w - (cx.arrumada ? 158 : 76)} y={cx.y + 18} fontSize={8.5} fontWeight={800} fill="#0369a1" textAnchor="middle">✎ Editar no prédio</text>
                      </g>
                    )}
                    {t === "predio" && (
                      <text x={cx.x + 16} y={cx.y + 48} fontSize={8.5} fill="#7dd3fc" pointerEvents="none">Fibra de cada CDOI, blocos e andares: na janela do prédio.</text>
                    )}
                    {modo === "editar" && comSpl(cx.chave) && !travada(cx.chave) && (
                      <g className="cursor-pointer" onClick={(e) => { e.stopPropagation(); setNovoSpl(cx.chave); setSplSel(null); setSel(null); }}>
                        <title>Colocar um splitter nesta caixa</title>
                        <rect x={cx.x + cx.w - (cx.arrumada ? 196 : 114)} y={cx.y + 6} width={84} height={18} rx={9} fill="#fff" />
                        <text x={cx.x + cx.w - (cx.arrumada ? 154 : 72)} y={cx.y + 18} fontSize={8.5} fontWeight={800} fill="#0f172a" textAnchor="middle">+ Splitter</text>
                      </g>
                    )}
                    {cx.arrumada && !somenteVer && (
                      <g className="cursor-pointer" onClick={(e) => { e.stopPropagation(); reorganizar(cx.chave); }}>
                        <title>Volta ao desenho automático</title>
                        <rect x={cx.x + cx.w - 104} y={cx.y + 7} width={78} height={16} rx={8} fill="#00000040" />
                        <text x={cx.x + cx.w - 65} y={cx.y + 18} fontSize={8} fontWeight={700} fill="#fff" textAnchor="middle">↺ Reorganizar</text>
                      </g>
                    )}
                    {!somenteVer && <><g className="cursor-pointer" onClick={(e) => { e.stopPropagation(); setAbertas((a) => a.filter((x) => x !== cx.chave)); }}>
                      <title>Fechar esta caixa</title>
                      <circle cx={cx.x + cx.w - 14} cy={cx.y + 15} r={8} fill="#00000033" />
                      <path d={`M${cx.x + cx.w - 18} ${cx.y + 11} l8 8 M${cx.x + cx.w - 10} ${cx.y + 11} l-8 8`} stroke="#fff" strokeWidth={1.6} />
                    </g>
                    <g {...arrastavel(cx.chave, "tam")} className="cursor-nwse-resize">
                      <title>Arraste para mudar o tamanho</title>
                      <rect x={cx.x + cx.w - 22} y={cx.y + cx.h - 22} width={22} height={22} fill="transparent" />
                      <path d={`M${cx.x + cx.w - 5} ${cx.y + cx.h - 15} L${cx.x + cx.w - 15} ${cx.y + cx.h - 5} M${cx.x + cx.w - 5} ${cx.y + cx.h - 10} L${cx.x + cx.w - 10} ${cx.y + cx.h - 5}`} stroke={COR_TIPO[t] ?? "#94a3b8"} strokeWidth={1.8} strokeLinecap="round" />
                    </g></>}

                    {([[cx.bandeja, cx.bandejaEnt ? "BANDEJA DE SAÍDA" : "BANDEJA DE EMENDAS", "band"], [cx.bandejaEnt, "BANDEJA DE ENTRADA", "bandEnt"]] as const).map(([b, titulo, idB]) => b && (
                      <g key={titulo}><g pointerEvents="none">
                        <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} fill="#12161d" stroke="#2b3442" strokeWidth={1.2} />
                        {Array.from({ length: Math.max(1, Math.floor((b.h - 32) / SLOT)) }, (_, k) => (
                          <g key={k}>
                            <rect x={b.x + 8} y={b.y + 26 + k * SLOT + 2} width={b.w - 16} height={SLOT - 4} rx={4} fill="#161c25" stroke="#1f2733" strokeWidth={0.8} />
                            <text x={b.x + 14} y={b.y + 26 + k * SLOT + SLOT / 2 + 2.5} fontSize={6.5} fontWeight={700} fill="#475569">{k + 1}</text>
                          </g>
                        ))}
                        <rect x={b.x + b.w / 2 - 44} y={b.y + 5} width={88} height={13} rx={6.5} fill="#1f2937" />
                        <text x={b.x + b.w / 2} y={b.y + 14.5} fontSize={6.5} fontWeight={800} fill="#94a3b8" textAnchor="middle" letterSpacing={0.4}>{titulo}</text>
                      </g>
                        {/* só a faixa do título move a bandeja; nos slots, arrastar troca a fusão de lugar */}
                        <rect x={b.x} y={b.y} width={b.w} height={24} rx={10} fill="transparent" {...arrastavel(cx.chave, idB)}>{!somenteVer && <title>Arraste para mover a bandeja</title>}</rect>
                      </g>
                    ))}
                    {cx.bandejaDio && (() => {
                      const bd = cx.bandejaDio;
                      return (
                        <g>
                          <rect x={bd.x} y={bd.y} width={bd.w} height={bd.h} rx={10} fill="#12161d" stroke="#2b3442" strokeWidth={1.2} pointerEvents="none" />
                          <rect x={bd.x + bd.w / 2 - 48} y={bd.y + 5} width={96} height={13} rx={6.5} fill="#1f2937" pointerEvents="none" />
                          <text x={bd.x + bd.w / 2} y={bd.y + 14.5} fontSize={6.5} fontWeight={800} fill="#94a3b8" textAnchor="middle" letterSpacing={0.4} pointerEvents="none">PIGTAILS (FUSÕES)</text>
                          <rect x={bd.x} y={bd.y} width={bd.w} height={24} rx={10} fill="transparent" {...arrastavel(cx.chave, "bandDio")}>{!somenteVer && <title>Arraste para mover a bandeja</title>}</rect>
                        </g>
                      );
                    })()}
                    {/* ligações dentro da caixa */}
                    {m.ligacoes.map((l) => {
                      if (ocultos.has(`${cx.chave}#${idPonto(l.a)}`) || ocultos.has(`${cx.chave}#${idPonto(l.b)}`)) return null;
                      if (l.tipo === "dio" && l.a.k === "adaptador" && !cordaoNoAdaptador(cx.chave, l.a.n)) return null;
                      const ehEnt = l.tipo === "entrada";
                      const bandL = ehEnt ? cx.bandejaEnt : l.tipo === "fusao" || l.tipo === "perna" ? cx.bandeja : undefined;
                      const slot = bandL ? slotsDe.get(ehEnt ? `${cx.chave}|ent` : cx.chave)?.get(l.id) : undefined;
                      const arr = arrSlot && arrSlot.chave === cx.chave && arrSlot.id === l.id ? arrSlot.dy : 0;
                      // DIO: o pigtail do adaptador passa pela bandeja do grupo dele (ou pela linha, com o grupo aberto)
                      const nDio = l.tipo === "dio" && l.a.k === "adaptador" && cx.bandejaDio ? l.a.n : undefined;
                      const yDio = nDio !== undefined ? cx.linhaY!.get(nDio) ?? cx.gruposY![Math.floor((nDio - 1) / 12)] : 0;
                      const ySlot = slot !== undefined ? bandL!.y + 26 + slot * SLOT + SLOT / 2 + arr : yDio;
                      const bx = nDio !== undefined ? cx.bandejaDio : bandL;
                      const xl = bx ? bx.x + (nDio !== undefined ? 10 : 26) : 0, xr = bx ? bx.x + bx.w - (nDio !== undefined ? 10 : 12) : 0;
                      const d = slot !== undefined || nDio !== undefined
                        ? curvaSlot(`${cx.chave}#${idPonto(l.a)}`, `${cx.chave}#${idPonto(l.b)}`, xl, xr, ySlot)
                        : curva(`${cx.chave}#${idPonto(l.a)}`, `${cx.chave}#${idPonto(l.b)}`);
                      if (!d) return null;
                      const tr = aceso(`${cx.chave}#L:${l.id}`);
                      const sl = selLig?.chave === cx.chave && selLig.id === l.id;
                      const f = l.a.k === "fibra" ? l.a : l.b.k === "fibra" ? l.b : null;
                      const cor = f ? corFibra(f.fibra, f.cabo).hex : "#4ade80";
                      const sug = l.origem === "rota" && l.tipo === "fusao";
                      const corL = l.tipo === "cordao" ? "#facc15" : cor;
                      // fusão: cada fibra com a sua cor até o protetor. Na bandeja o traço vai da esquerda para a direita; solto, de a para b
                      const ka = `${cx.chave}#${idPonto(l.a)}`, kb = `${cx.chave}#${idPonto(l.b)}`;
                      const xA = centro(ka)?.[0] ?? 0, xB = centro(kb)?.[0] ?? 0;
                      const aNaEsquerda = xA <= xB;
                      const corA = l.a.k === "fibra" ? corFibra(l.a.fibra, l.a.cabo).hex : cor;
                      const corB = l.b.k === "fibra" ? corFibra(l.b.fibra, l.b.cabo).hex : cor;
                      const metades = l.tipo === "fusao" && corA !== corB ? partirNoMeio(d) : null;
                      const comecaEmA = slot === undefined || aNaEsquerda;
                      const tracos = metades ? [{ d: metades[0], cor: comecaEmA ? corA : corB }, { d: metades[1], cor: comecaEmA ? corB : corA }] : [{ d, cor: corL }];
                      // tem luz passando: a fibra dela tem sinal
                      const acesa = !!f && !!m.cabos.find((c) => c.lado === f.lado && c.chave === chaveCabo(f.cabo))?.sinal.has(f.fibra);
                      return (
                        <g key={l.id} className="cursor-pointer" onClick={(e) => { e.stopPropagation(); if (moveu.current) return; if (modo === "navegar") clicarPonto(cx.chave, l.a); else setSelLig(sl ? null : { chave: cx.chave, id: l.id }); }}>
                          <path d={d} fill="none" stroke="transparent" strokeWidth={10} />
                          {(tr || sl) && <path d={d} fill="none" stroke={tr ? LAR : "#facc15"} strokeWidth={6} opacity={0.85} strokeLinecap="round" />}
                          {l.tipo === "passa" ? <path d={d} fill="none" stroke="#94a3b8" strokeWidth={1.6} strokeDasharray="5 4" />
                            : sug ? <path d={d} fill="none" stroke="#fbbf24" strokeWidth={1.6} strokeDasharray="2 3" />
                              : <>
                                {acesa && tracos.map((t) => <path key={t.d} d={t.d} fill="none" stroke={t.cor} strokeWidth={7} opacity={0.18} strokeLinecap={metades ? "butt" : "round"} />)}
                                <path d={d} fill="none" stroke="#0b0d10" strokeWidth={3.6} />
                                {tracos.map((t) => <path key={t.d} d={t.d} fill="none" stroke={t.cor} strokeWidth={l.tipo === "cordao" ? 2.6 : 1.9} opacity={l.origem === "regra" ? 0.6 : 1} />)}
                              </>}
                          {acesa && <path d={d} fill="none" stroke="#ffffff" strokeWidth={1.1} opacity={0.85} strokeLinecap="round" className="fh-fluxo" pointerEvents="none" />}
                          {(l.tipo === "fusao" || ((l.tipo === "perna" || l.tipo === "entrada") && slot !== undefined)) && !sug && (() => {
                            const mc = slot !== undefined ? [(xl + xr) / 2, ySlot] as [number, number] : meioCurva(d);
                            if (!mc) return null;
                            const podeMover = slot !== undefined && modo === "editar" && l.origem === "cadastro";
                            // as pontas do protetor: a da esquerda e a da direita
                            const ca = aNaEsquerda ? corA : corB, cb = aNaEsquerda ? corB : corA;
                            return (
                              <g pointerEvents={podeMover ? undefined : "none"} className={podeMover ? "cursor-ns-resize" : undefined}
                                onClick={(e) => e.stopPropagation()}
                                onPointerDown={podeMover ? (e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setArrSlot({ chave: cx.chave, id: l.id, y0: e.clientY, dy: 0 }); } : undefined}
                                onPointerMove={podeMover ? (e) => { if (arrSlot?.id === l.id) setArrSlot(e.buttons & 1 ? { ...arrSlot, dy: (e.clientY - arrSlot.y0) / zoom } : null); } : undefined}
                                onPointerCancel={podeMover ? () => setArrSlot(null) : undefined}
                                onPointerUp={podeMover ? () => { if (arrSlot?.id === l.id) { moverFusao(cx.chave, l.id, Math.round(slot! + arrSlot.dy / SLOT), ehEnt); setArrSlot(null); } } : undefined}>
                                <title>{`${l.tipo === "perna" ? "Fusão da perna" : ehEnt ? "Fusão da entrada do splitter" : "Fusão"}${acesa ? " com luz" : ""}${slot !== undefined ? ` · slot ${slot + 1}` : ""}${podeMover ? " · arraste para mover" : ""}`}</title>
                                {podeMover && <rect x={mc[0] - 14} y={mc[1] - 8} width={28} height={16} fill="transparent" />}
                                {acesa && <rect x={mc[0] - 9} y={mc[1] - 4.5} width={18} height={9} rx={4.5} fill="none" stroke={cor} strokeWidth={1.4} className="fh-anel" />}
                                <rect x={mc[0] - 8} y={mc[1] - 3.5} width={16} height={7} rx={3.5} fill="#e2e8f0" stroke="#0b0d10" strokeWidth={0.8} />
                                <rect x={mc[0] - 8} y={mc[1] - 3.5} width={4} height={7} rx={2} fill={ca} />
                                <rect x={mc[0] + 4} y={mc[1] - 3.5} width={4} height={7} rx={2} fill={cb} />
                                <rect x={mc[0] - 2.5} y={mc[1] - 1.2} width={5} height={2.4} rx={1} fill={acesa ? "#facc15" : "#94a3b8"} />
                              </g>
                            );
                          })()}
                        </g>
                      );
                    })}

                    {/* bandejas do DIO por cima das fibras: o nome e as linhas não somem embaixo dos pigtails */}
                    {cx.bandejaDio && (() => {
                      const bd = cx.bandejaDio;
                      const ad = edDe(cx.chave).adaptadores;
                      return (
                        <g>
                          {cx.gruposY!.map((gy, g) => {
                            const de = g * 12 + 1, ate = Math.min(cx.capDio, g * 12 + 12);
                            const fundidos = ad.filter((a) => a.para && a.n >= de && a.n <= ate);
                            const acesos = fundidos.filter((a) => a.de && potChega.get(cx.chave)?.has(`${chaveCabo(a.de.cabo)}|${a.de.fibra}`)).length;
                            const aberta = bandejasAbertas.has(`${cx.chave}|${g}`);
                            return (
                              <g key={g}>
                                <g className="cursor-pointer" onClick={(e) => { e.stopPropagation(); setBandejasAbertas((x) => { const n = new Set(x); const k = `${cx.chave}|${g}`; if (n.has(k)) n.delete(k); else n.add(k); return n; }); }}>
                                  <title>{`Bandeja ${g + 1} · adapt. ${de}–${ate} · ${fundidos.length} fundido(s)${acesos ? ` · ${acesos} com luz` : ""}`}</title>
                                  <rect x={bd.x + 8} y={gy - 10} width={bd.w - 16} height={20} rx={5} fill={acesos ? "#0e3a44" : "#161c25"} stroke={acesos ? "#22d3ee" : "#2b3442"} strokeWidth={0.9} />
                                  <text x={bd.x + 14} y={gy + 3} fontSize={7.5} fontWeight={800} fill="#cbd5e1">{aberta ? "▾" : "▸"} Bandeja {g + 1}</text>
                                  <text x={bd.x + bd.w - 12} y={gy + 3} fontSize={7} fontWeight={700} fill={fundidos.length === ate - de + 1 ? "#86efac" : "#94a3b8"} textAnchor="end">{acesos > 0 && <tspan fill="#67e8f9">{`${acesos} com luz · `}</tspan>}{fundidos.length}/{ate - de + 1}</text>
                                </g>
                                {aberta && Array.from({ length: ate - de + 1 }, (_, j) => {
                                  const n = de + j;
                                  const a = ad.find((x) => x.n === n);
                                  const ly = cx.linhaY!.get(n)!;
                                  const luz = !!a?.de && potChega.get(cx.chave)?.has(`${chaveCabo(a.de.cabo)}|${a.de.fibra}`);
                                  const cf = a?.para ? corFibra(a.para.fibra, a.para.cabo) : null;
                                  return (
                                    <g key={n} pointerEvents="none">
                                      <rect x={bd.x + 12} y={ly - 5.5} width={bd.w - 24} height={11} rx={3} fill={luz ? "#155e75" : "#111827"} stroke={luz ? "#22d3ee" : "none"} strokeWidth={0.5} />
                                      <text x={bd.x + 17} y={ly + 2.5} fontSize={6.5} fontWeight={700} fill="#94a3b8">A{n}</text>
                                      {cf ? (
                                        <>
                                          <text x={bd.x + 34} y={ly + 2.5} fontSize={6.3} fontWeight={600} fill="#7dd3fc">{codigoDoCabo(a!.para!.cabo)?.replace("-", " ") ?? curto(semCodigo(a!.para!.cabo), 14)}</text>
                                          <circle cx={bd.x + bd.w - 34} cy={ly} r={3} fill={cf.hex} stroke="#0b0d10" strokeWidth={0.5} />
                                          <text x={bd.x + bd.w - 16} y={ly + 2.5} fontSize={6.5} fontWeight={700} fill="#cbd5e1" textAnchor="end">F{String(a!.para!.fibra).padStart(2, "0")}</text>
                                        </>
                                      ) : <text x={bd.x + bd.w - 16} y={ly + 2.5} fontSize={6.5} fill="#475569" textAnchor="end">sem fusão</text>}
                                    </g>
                                  );
                                })}
                              </g>
                            );
                          })}
                        </g>
                      );
                    })()}

                    {/* OLT: placa com as portas PON usadas */}
                    {t === "olt" && cx.olt && (
                      <g>
                        <rect x={cx.olt.x} y={cx.olt.y} width={BW} height={cx.olt.h} rx={6} fill="url(#uf-chassi)" stroke="#475569" strokeWidth={1.2} {...arrastavel(cx.chave, "olt")} />
                        <rect x={cx.olt.x} y={cx.olt.y} width={BW} height={20} rx={6} fill="#0b1220" pointerEvents="none" />
                        {Array.from({ length: 6 }, (_, k) => <rect key={k} x={cx.olt!.x + BW - 52 + k * 7} y={cx.olt!.y + 6} width={4} height={8} rx={1} fill="#334155" pointerEvents="none" />)}
                        <circle cx={cx.olt.x + 10} cy={cx.olt.y + 10} r={3} fill="#22c55e" className="fh-led" pointerEvents="none"><title>PWR</title></circle>
                        <circle cx={cx.olt.x + 19} cy={cx.olt.y + 10} r={3} fill="#38bdf8" className="fh-led" style={{ animationDelay: ".4s" }} pointerEvents="none"><title>RUN</title></circle>
                        <text x={cx.olt.x + 27} y={cx.olt.y + 13.5} fontSize={8.5} fontWeight={800} fill="#e2e8f0" pointerEvents="none">Portas PON</text>
                        {(cx.ponGrupos ?? []).map((g) => {
                          const cab = g.dio ? modelos.get(cx.chave)?.cabos.find((c) => c.outraChave === g.dio) : undefined;
                          const aberto = !!g.dio && abertas.includes(g.dio);
                          return (
                            <g key={`g${g.y}`} onClick={cab && !aberto ? () => abrirVizinha(cx.chave, cab) : undefined} style={{ cursor: cab && !aberto ? "pointer" : "default" }}>
                              <title>{g.dio ? (aberto ? `${g.nome} (já aberto)` : `Abrir o ${g.nome} ao lado`) : "PONs sem DIO"}</title>
                              <line x1={cx.olt!.x + 8} x2={cx.olt!.x + BW - 8} y1={g.y + 2} y2={g.y + 2} stroke="#334155" strokeWidth={0.8} />
                              <text x={cx.olt!.x + 10} y={g.y + 12} fontSize={7.5} fontWeight={800} fill={g.dio ? "#7dd3fc" : "#94a3b8"} textDecoration={cab && !aberto ? "underline" : undefined}>{`→ ${g.nome.length > 24 ? g.nome.slice(0, 23) + "…" : g.nome}`}</text>
                              <text x={cx.olt!.x + BW - 10} y={g.y + 12} fontSize={7} fontWeight={700} fill="#94a3b8" textAnchor="end">{g.qtd}</text>
                            </g>
                          );
                        })}
                        {(cx.ponLin ?? []).map(({ porta: pp, y: yy, n: adap }, k) => {
                          const xO = cx.olt!.x;
                          const lp = pp.match(/PL\s*0*(\d+)\D+0*(\d+)/i);
                          const rotulo = lp ? `0/${+lp[1]}/${+lp[2]}` : pp;
                          const viva = rotas.some((r) => r.id.startsWith(`${cx.chave}|${pp}>`));
                          const txOlt = rotas.find((r) => r.id.startsWith(`${cx.chave}|${pp}>`))?.elementos[0]?.potencia_saida;
                          return (
                            <g key={pp}>
                              <rect x={xO + 8} y={yy - 7} width={BW - 26} height={14} rx={3} fill="#0b1220" stroke={viva ? "#16a34a" : "#475569"} pointerEvents="none" />
                              {/* gaiola SFP */}
                              <rect x={xO + BW - 38} y={yy - 5} width={18} height={10} rx={1.5} fill="url(#uf-sfp)" stroke="#1e293b" pointerEvents="none" />
                              <rect x={xO + BW - 35} y={yy - 2.5} width={12} height={5} rx={1} fill="#0f172a" pointerEvents="none" />
                              <circle cx={xO + 15} cy={yy} r={3.2} fill={viva ? "#22c55e" : "#475569"} className={viva ? "fh-led" : undefined} style={{ animationDelay: `${(k % 4) * 0.25}s` }} pointerEvents="none" />
                              <text x={xO + 23} y={yy + 3} fontSize={8} fontWeight={700} fill="#e2e8f0" pointerEvents="none">PON {rotulo}{adap !== undefined && <tspan fontSize={6.5} fontWeight={600} fill="#94a3b8">{`  ad. ${adap}`}</tspan>}</text>
                              {viva && txOlt !== undefined && <text x={xO + BW - 41} y={yy + 2.5} fontSize={6.5} fontWeight={700} fill="#86efac" textAnchor="end" pointerEvents="none">{dbm(txOlt)}</text>}
                              {ponto(cx.chave, { k: "pon", porta: pp }, xO + BW, yy, "#facc15", true)}
                            </g>
                          );
                        })}
                      </g>
                    )}
                    {/* DIO: grade de adaptadores (porta N = fibra N do cabo que sai) */}
                    {t === "dio" && cx.dio && (
                      <g>
                        <rect x={cx.dio.x} y={cx.dio.y} width={cx.dio.w} height={cx.dio.h} rx={5} fill="url(#uf-rack)" stroke="#475569" strokeWidth={1.2} {...arrastavel(cx.chave, "dio")} />
                        {[[4, 4], [cx.dio.w - 4, 4], [4, cx.dio.h - 4], [cx.dio.w - 4, cx.dio.h - 4]].map(([dx, dy], k) => <circle key={k} cx={cx.dio!.x + dx} cy={cx.dio!.y + dy} r={1.8} fill="#94a3b8" stroke="#1e293b" pointerEvents="none" />)}
                        {(() => {
                          // quantos adaptadores têm cordão e quantos desses não têm pigtail fundido (o sinal para ali)
                          const usados = Array.from({ length: cx.capDio }, (_, k) => k + 1).filter((n) => !!cordaoNoAdaptador(cx.chave, n));
                          const semPig = usados.filter((n) => !m.ligacoes.some((l) => l.tipo === "dio" && l.a.k === "adaptador" && l.a.n === n && l.b.k === "fibra"));
                          return (
                            <>
                              <text x={cx.dio!.x + 8} y={cx.dio!.y + 13} fontSize={8.5} fontWeight={800} fill="#cbd5e1" pointerEvents="none">
                                Adaptadores <tspan fill="#7dd3fc">{usados.length} em uso</tspan><tspan fill="#64748b">{` · ${cx.capDio - usados.length} livres`}</tspan>
                              </text>
                              {semPig.length > 0 && (
                                <g>
                                  <title>{`Adaptador(es) ${semPig.join(", ")}: o cordão da OLT chega, mas nenhuma fibra de cabo está fundida no pigtail. O sinal não segue para a rua. Funda nas bandejas de pigtail (modo Editar conexões).`}</title>
                                  <rect x={cx.dio!.x + cx.dio!.w - 150} y={cx.dio!.y + 4} width={142} height={13} rx={6.5} fill="#451a03" stroke="#f59e0b" strokeWidth={0.8} />
                                  <text x={cx.dio!.x + cx.dio!.w - 79} y={cx.dio!.y + 13} fontSize={7} fontWeight={800} fill="#fcd34d" textAnchor="middle">{`⚠ ${semPig.length} sem pigtail: o sinal para aqui`}</text>
                                </g>
                              )}
                            </>
                          );
                        })()}
                        {Array.from({ length: cx.capDio }, (_, k) => {
                          const n = k + 1;
                          const pp = pos.get(`${cx.chave}#${idPonto({ k: "adaptador", n })}`)!;
                          const usado = !!cordaoNoAdaptador(cx.chave, n);
                          // a fibra do cabo de saída fundida neste adaptador (o pigtail)
                          const fundida = m.ligacoes.find((l) => l.tipo === "dio" && l.a.k === "adaptador" && l.a.n === n && l.b.k === "fibra")?.b as { cabo: string; fibra: number } | undefined;
                          return (
                            <g key={n}>
                              <title>{(() => {
                                const de = cordaoNoAdaptador(cx.chave, n);
                                const vem = de && modelos.get(cx.chave)?.cabos.find((x) => x.lado === "chega" && x.chave === chaveCabo(de.cabo));
                                const v = de ? potChega.get(cx.chave)?.get(`${chaveCabo(de.cabo)}|${de.fibra}`) : undefined;
                                return `Adaptador ${n} · ${vem?.outraChave ? `cordão ${cortar(infoDe.get(vem.outraChave)?.nome ?? "OLT", 20)}` : usado ? "em uso" : "livre"}${v !== undefined ? ` · ${dbm(v)} dBm` : ""}`;
                              })()}</title>
                              {(() => {
                                const de = cordaoNoAdaptador(cx.chave, n);
                                const luz = !!de && potChega.get(cx.chave)?.has(`${chaveCabo(de.cabo)}|${de.fibra}`);
                                return (
                                  <g pointerEvents="none">
                                    <text x={pp[0]} y={pp[1] - 12} fontSize={7} fill={luz ? "#a5f3fc" : usado ? "#bfdbfe" : "#64748b"} textAnchor="middle" fontWeight={800}>{n}</text>
                                    {luz && <rect x={pp[0] - 10} y={pp[1] - 9} width={20} height={18} rx={4} fill="none" stroke="#22d3ee" strokeWidth={1.6} className="fh-anel" />}
                                    <rect x={pp[0] - 9} y={pp[1] - 8} width={18} height={16} rx={3} fill={luz ? "#0e7490" : usado ? "#1e3a8a" : "#1f2937"} stroke={luz ? "#67e8f9" : usado ? "#60a5fa" : "#374151"} />
                                    <circle cx={pp[0]} cy={pp[1] - 1} r={4.2} fill={luz ? "#a5f3fc" : usado ? "#3b82f6" : "#0b1220"} stroke="#0b0d10" strokeWidth={0.6} />
                                    {fundida && <rect x={pp[0] - 6} y={pp[1] + 4.5} width={12} height={2.6} rx={1.3} fill={corFibra(fundida.fibra, fundida.cabo).hex}><title>{`Fundido: F${fundida.fibra} · ${rotuloCabo(fundida.cabo, 24)}`}</title></rect>}
                                  </g>
                                );
                              })()}
                              {(usado || modo === "editar") && ponto(cx.chave, { k: "adaptador", n }, pp[0], pp[1] + 16, "#60a5fa", usado)}
                            </g>
                          );
                        })}
                      </g>
                    )}
                    {/* clientes: da porta sai o drop até a ONT (cor pela potência; ⚠ quando a medida foge da conta) */}
                    {cx.onts?.map((o) => {
                      const cc = o.cliente_id ? clientes.find((q) => q.id === o.cliente_id) : undefined;
                      const sc = cc ? sinalCli.get(cc.id) : undefined;
                      const ont = sc?.ont;
                      const cor = COR_FAIXA[faixaOnt(cc?.pot_medida ?? ont)];
                      const al = sc?.diferenca !== undefined && Math.abs(sc.diferenca) > DIFERENCA_ALERTA;
                      const ym = o.y + ONT_H / 2;
                      const d = `M${o.xP} ${o.yP} C${o.xP + 20} ${o.yP}, ${o.x - 20} ${ym}, ${o.x} ${ym}`;
                      const escolhida = pernaSel?.chave === cx.chave && pernaSel.spl === o.spl && pernaSel.porta === o.porta;
                      return (
                        <g key={`ont${o.spl}|${o.porta}`} style={{ cursor: "pointer" }}
                          onClick={(e) => { e.stopPropagation(); setModo("clientes"); setPernaSel({ chave: cx.chave, spl: o.spl, porta: o.porta }); setSel(null); }}>
                          <title>{`${o.nome}${cc ? ` · ${cc.codigo}` : ""}\nporta ${o.porta}${sc?.porta !== undefined ? ` · ${dbm(sc.porta)} dBm` : ""}\nONT calculada ${ont !== undefined ? `${dbm(ont)} dBm (${TEXTO_FAIXA[faixaOnt(ont)]})` : "sem sinal"} · drop ${cc?.drop_m ?? 0} m${cc?.pot_medida !== undefined ? `\nmedida ${dbm(cc.pot_medida)} dBm${al ? ` · difere ${sc!.diferenca} dB da conta` : ""}` : ""}`}</title>
                          <path d={d} fill="none" stroke="#0b0d10" strokeWidth={4} strokeLinecap="round" />
                          <path d={d} fill="none" stroke={ont !== undefined ? cor : "#475569"} strokeWidth={2} strokeLinecap="round" strokeDasharray={ont !== undefined ? undefined : "3 3"} />
                          {ont !== undefined && <path d={d} fill="none" stroke="#ffffff" strokeWidth={1} opacity={0.85} strokeLinecap="round" className="fh-fluxo" />}
                          {cc?.drop_m !== undefined && <text x={(o.xP + o.x) / 2} y={(o.yP + ym) / 2 - 4} fontSize={7} fontWeight={700} fill="#94a3b8" textAnchor="middle">{cc.drop_m} m</text>}
                          <rect x={o.x} y={o.y} width={ONT_W} height={ONT_H} rx={8} fill="#0f172a" stroke={escolhida ? "#38bdf8" : al ? "#f59e0b" : cor} strokeWidth={escolhida || al ? 1.8 : 1.2} />
                          <rect x={o.x} y={o.y} width={5} height={ONT_H} rx={2.5} fill={cor} />
                          <circle cx={o.x + 18} cy={ym} r={9} fill={cor} />
                          <path d={`M${o.x + 18} ${ym - 5.5} l-5.5 4.6 h1.7 v5.2 h2.6 v-3.2 h2.4 v3.2 h2.6 v-5.2 h1.7 z`} fill="#fff" />
                          <text x={o.x + 32} y={o.y + 13} fontSize={9} fontWeight={800} fill="#e2e8f0">{curto(o.nome, 20)}</text>
                          <text x={o.x + 32} y={o.y + 25} fontSize={7.5} fill="#94a3b8">
                            {cc ? `${cc.codigo} · ` : ""}<tspan fontWeight={800} fill={COR_FAIXA[faixaOnt(ont)]}>{ont !== undefined ? `${dbm(ont)}` : "sem sinal"}</tspan>
                            {cc?.pot_medida !== undefined && <> · med <tspan fontWeight={800} fill={COR_FAIXA[faixaOnt(cc.pot_medida)]}>{dbm(cc.pot_medida)}</tspan></>}
                          </text>
                          {al && (
                            <g>
                              <circle cx={o.x + ONT_W - 2} cy={o.y + 2} r={7} fill="#f59e0b" stroke="#0f172a" strokeWidth={1.5} className="fh-led" />
                              <text x={o.x + ONT_W - 2} y={o.y + 5.5} fontSize={9} fontWeight={900} fill="#0f172a" textAnchor="middle">!</text>
                            </g>
                          )}
                        </g>
                      );
                    })}
                    {/* splitters (estilo GeoGrid: entrada à esquerda, leque, portas numeradas à direita) */}
                    {(() => { const pp = potPortas(cx.chave, edDe(cx.chave).splitters); return cx.spl.map(({ s, x, y, h, w, portas, id: idSpl }) => {
                      const kTema = t === "hub" ? "hub" : t === "cto" ? "cto" : "verde";
                      const tm = TEMA_SPL[kTema];
                      // tem luz entrando: alguma porta tem potência
                      const comLuz = portas.some((p) => pp.has(`${s.id}|${p.numero}`));
                      const modelo = catalogo.find((q) => q.id === s.modelo_id);
                      const ent = s.entrada.fibra;
                      const pon = ent ? rotas.find((r) => r.elementos.some((e) => chaveElemento(e) === cx.chave && !!e.cabo_entrada && chaveCabo(e.cabo_entrada) === chaveCabo(ent.cabo) && e.fibra_entrada === ent.fibra)) : undefined;
                      const yIn = y + SH + (portas.length * RP) / 2;
                      const idx = (edDe(cx.chave).splitters.indexOf(s) + 1) || 1;
                      return (
                        <g key={s.id}>
                          {comLuz && <rect x={x - 3} y={y - 3} width={w + 6} height={h + 6} rx={9} fill="none" stroke={tm.borda} strokeWidth={3} opacity={0.25} pointerEvents="none" />}
                          <rect x={x} y={y} width={w} height={h} rx={9} fill={`url(#uf-spl-${kTema})`} stroke={tm.borda} strokeWidth={1.2} {...arrastavel(cx.chave, idSpl)} />
                          <rect x={x} y={y} width={w} height={SH - 6} rx={9} fill={splSel?.chave === cx.chave && splSel.id === s.id ? "#a16207" : tm.cabeca}
                            {...arrastavel(cx.chave, idSpl)}
                            onClick={(e) => { if (modo !== "editar" || moveu.current) return; e.stopPropagation(); setSplSel({ chave: cx.chave, id: s.id }); setSelLig(null); setSel(null); }}>
                            <title>{modo === "editar" ? "Arraste para mover · clique para ver" : "Arraste para mover"}</title>
                          </rect>
                          <text x={x + 8} y={y + 15.5} fontSize={10} fontWeight={800} fill={tm.texto} pointerEvents="none">S{idx} · {s.relacao}</text>
                          <rect x={x + w - 64} y={y + 5} width={58} height={14} rx={7} fill="#0b0d10" opacity={0.55} pointerEvents="none" />
                          <text x={x + w - 35} y={y + 14.5} fontSize={7.5} fontWeight={700} fill={tm.suave} textAnchor="middle" pointerEvents="none">{pon ? portaPonDaRota(pon).rotulo.replace(/^.*· /, "") : ent ? `F${String(ent.fibra).padStart(2, "0")} · sem rota` : s.entrada.splitter ? "2º nível" : "sem entrada"}</text>
                          {!pon && ent && <rect x={x} y={y} width={w} height={h} rx={9} fill="none" stroke="#f59e0b" strokeWidth={1.6} strokeDasharray="4 3"><title>Esta fibra não tem rota: confira ou tire o splitter</title></rect>}
                          <path d={`M${x + 10} ${yIn - 5} L${x + w - 34} ${y + SH} L${x + w - 34} ${y + h - 8} L${x + 10} ${yIn + 5} Z`} fill={`url(#uf-leque-${kTema})`} opacity={comLuz ? 1 : 0.5} pointerEvents="none" />
                          {/* feixes de luz: da entrada até cada porta */}
                          {portas.map((p, k) => {
                            const yy = y + SH + k * RP + RP / 2;
                            const viva = pp.has(`${s.id}|${p.numero}`);
                            const d = `M${x + 10} ${yIn} L${x + w - 32} ${yy}`;
                            return (
                              <g key={`f${p.numero}`} pointerEvents="none">
                                <path d={d} stroke={tm.borda} strokeWidth={0.8} opacity={viva ? 0.7 : 0.25} />
                                {viva && <path d={d} stroke="#ffffff" strokeWidth={1} opacity={0.8} className="fh-fluxo" style={{ animationDelay: `${(k % 4) * 0.15}s` }} />}
                              </g>
                            );
                          })}
                          {comLuz && <rect x={x - 2} y={yIn - 6} width={12} height={12} rx={2} fill="none" stroke={tm.borda} strokeWidth={1.6} className="fh-anel" pointerEvents="none" />}
                          <rect x={x - 2} y={yIn - 6} width={12} height={12} rx={2} fill={tm.borda} stroke="#0b0d10" pointerEvents="none" />
                          <text x={x + 20} y={yIn + 3} fontSize={6.5} fill={tm.suave} pointerEvents="none">{perdaSplitter(s.relacao, modelo?.perda_db).toFixed(1).replace(".", ",")} dB</text>
                          {ponto(cx.chave, { k: "entrada", spl: s.id }, x - 6, yIn, tm.ponto, ocup.has(idPonto({ k: "entrada", spl: s.id })))}
                          {portas.map((p, k) => {
                            const yy = y + SH + k * RP + RP / 2;
                            const cor = p.status === "cliente" ? "#0284c7" : p.status === "ramal" ? "#d97706" : tm.porta;
                            const v = pp.get(`${s.id}|${p.numero}`);
                            const cv = v !== undefined ? COR_NIVEL[nivelPotencia(v)] : undefined;
                            return (
                              <g key={p.numero}>
                                <title>{`Porta ${p.numero} · ${p.status === "cliente" ? `cliente ${p.descricao ?? ""}` : p.status === "ramal" ? `ramal ${p.descricao ?? ""}` : "livre"}${v !== undefined ? ` · ${dbm(v)} dBm` : ""}`}</title>
                                <rect x={x + w - 78} y={yy - RP / 2 + 1.5} width={74} height={RP - 3} rx={4} fill="#ffffff" opacity={k % 2 ? 0.035 : 0} pointerEvents="none" />
                                {cv && <rect x={x + w - 33} y={yy - 9} width={29} height={18} rx={5} fill="none" stroke={cv} strokeWidth={1.2} opacity={0.9} pointerEvents="none" />}
                                <rect x={x + w - 31} y={yy - 7} width={25} height={14} rx={4} fill={cor} stroke="#0b0d10" />
                                <text x={x + w - 18.5} y={yy + 3} fontSize={8} fontWeight={800} fill="#fff" textAnchor="middle">{p.numero}</text>
                                {v !== undefined && <circle cx={x + w - 9} cy={yy - 4.5} r={1.8} fill="#facc15" className="fh-led" style={{ animationDelay: `${(k % 4) * 0.25}s` }} pointerEvents="none" />}
                                {p.status === "cliente" && (() => {
                                  const cc = p.cliente_id ? clientes.find((q) => q.id === p.cliente_id) : undefined;
                                  const sc = cc ? sinalCli.get(cc.id) : undefined;
                                  const vo = cc?.pot_medida ?? sc?.ont;
                                  const al = sc?.diferenca !== undefined && Math.abs(sc.diferenca) > DIFERENCA_ALERTA;
                                  return (
                                  <g pointerEvents="none">
                                    {al && <circle cx={x + w - 40} cy={yy} r={7.5} fill="none" stroke="#f59e0b" strokeWidth={1.6} className="fh-led" />}
                                    <circle cx={x + w - 40} cy={yy} r={5.5} fill={vo !== undefined ? COR_FAIXA[faixaOnt(vo)] : "#0284c7"} />
                                    <circle cx={x + w - 40} cy={yy - 1.6} r={1.7} fill="#e0f2fe" />
                                    <path d={`M${x + w - 43.2} ${yy + 3.4} a3.2 2.6 0 0 1 6.4 0 z`} fill="#e0f2fe" />
                                  </g>
                                  );
                                })()}
                                {p.status === "ramal" && <text x={x + w - 40} y={yy + 3} fontSize={8} fontWeight={800} textAnchor="middle" fill="#fbbf24" pointerEvents="none">↗</text>}
                                {cv && (
                                  <g pointerEvents="none">
                                    <rect x={x + w - (p.status === "livre" ? 74 : 86)} y={yy - 6} width={36} height={12} rx={6} fill={cv} opacity={0.2} />
                                    <text x={x + w - (p.status === "livre" ? 56 : 68)} y={yy + 2.6} fontSize={7} fontWeight={800} textAnchor="middle" fill={cv}>{dbm(v)}</text>
                                  </g>
                                )}
                                {pernaSel?.chave === cx.chave && pernaSel.spl === s.id && pernaSel.porta === p.numero && <rect x={x + w - 34} y={yy - 10} width={31} height={20} rx={5} fill="none" stroke="#38bdf8" strokeWidth={1.6} />}
                                {ponto(cx.chave, { k: "porta", spl: s.id, porta: p.numero }, x + w + 6, yy, tm.ponto, ocup.has(idPonto({ k: "porta", spl: s.id, porta: p.numero })))}
                              </g>
                            );
                          })}
                        </g>
                      );
                    }); })()}
                  </g>
                );
              })}

              {/* Cabos entre caixas abertas: uma linha por fibra, na cor dela */}
              {blocos.filter((b) => b.c.lado === "sai" && b.c.outraChave && abertas.includes(b.c.outraChave)).map((b) => {
                const dest = blocos.find((x) => x.chave === b.c.outraChave && x.c.lado === "chega" && x.c.chave === b.c.chave);
                if (!dest) return null;
                // a fibra entre as caixas segue a ligação dentro da caixa de onde ela sai (desligou lá, apaga aqui).
                // Se só a caixa de destino usa a fibra, ela aparece tracejada e apagada (sem sinal chegando).
                const ligA = new Set(modelos.get(b.chave)?.ligacoes.flatMap((l) => [idPonto(l.a), idPonto(l.b)]) ?? []);
                const ligB = new Set(modelos.get(dest.chave)?.ligacoes.flatMap((l) => [idPonto(l.a), idPonto(l.b)]) ?? []);
                const comSinal = (f: number) => ligA.has(idPonto({ k: "fibra", lado: "sai", cabo: b.c.nome, fibra: f }));
                const semSinal = (f: number) => !comSinal(f) && ligB.has(idPonto({ k: "fibra", lado: "chega", cabo: dest.c.nome, fibra: f }));
                const emUso = (f: number) => comSinal(f) || semSinal(f);
                // metros do trecho do cabo entre as duas caixas (o do desenho no mapa)
                const caboR = cabos.find((x) => chaveCabo(x.nome) === b.c.chave);
                const ia = caboR?.caminho?.indexOf(b.chave) ?? -1, ib = caboR?.caminho?.indexOf(dest.chave) ?? -1;
                const trR = ia >= 0 && ib >= 0 && Math.abs(ia - ib) === 1 ? caboR?.trechos?.[Math.min(ia, ib)] : undefined;
                const usadas = b.fibras.filter((f) => dest.fibras.includes(f) && emUso(f));
                const fMeio = usadas[0];
                const dMeio = fMeio !== undefined ? curvaEntre(`${b.chave}#${idPonto({ k: "fibra", lado: "sai", cabo: b.c.nome, fibra: fMeio })}`, `${dest.chave}#${idPonto({ k: "fibra", lado: "chega", cabo: dest.c.nome, fibra: fMeio })}`) : null;
                const pMeio = dMeio ? meioCurva(dMeio) : null;
                return (
                  <g key={`cab${b.chave}${b.c.id}`}>
                    {/* cordão OLT → DIO é sempre no mesmo local: sem etiqueta, para não empilhar uma por PON */}
                    {pMeio && trR?.metros !== undefined && !(b.oculto || dest.oculto) && (
                      <g pointerEvents="none">
                        <rect x={pMeio[0] - 30} y={pMeio[1] - 22} width={60} height={15} rx={7.5} fill="#0f172a" stroke="#334155" />
                        <text x={pMeio[0]} y={pMeio[1] - 11.5} fontSize={8} fontWeight={800} fill="#e2e8f0" textAnchor="middle">{trR.mesmo_poste ? "mesmo local" : `${Math.round(trR.metros).toLocaleString("pt-BR")} m`}</text>
                      </g>
                    )}
                    {b.fibras.filter((f) => dest.fibras.includes(f) && emUso(f)).map((f) => {
                      const ka = `${b.chave}#${idPonto({ k: "fibra", lado: "sai", cabo: b.c.nome, fibra: f })}`;
                      const kb = `${dest.chave}#${idPonto({ k: "fibra", lado: "chega", cabo: dest.c.nome, fibra: f })}`;
                      const d = (b.oculto || dest.oculto ? rotaCordao(ka, kb, dest.chave) : null) ?? curvaEntre(ka, kb);
                      if (!d) return null;
                      const cf = corFibra(f, b.c.nome);
                      const tr = aceso(ka) && aceso(kb);
                      return (
                        <g key={f} className="cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (moveu.current) return;
                            // a ponta mais perto do clique: a fibra que sai da caixa da esquerda ou a que chega na da direita
                            const r = (e.currentTarget as SVGGElement).getBoundingClientRect();
                            const perto = e.clientX < r.left + r.width / 2
                              ? { chave: b.chave, p: { k: "fibra" as const, lado: "sai" as const, cabo: b.c.nome, fibra: f } }
                              : { chave: dest.chave, p: { k: "fibra" as const, lado: "chega" as const, cabo: dest.c.nome, fibra: f } };
                            if (modo === "clientes") { setErro(`${cf.rotulo} do cabo ${rotuloCabo(b.c.nome, 26)}. Clientes se marcam nas portas dos splitters.`); return; }
                            // cordão: a ponta é a porta PON (OLT) ou o adaptador (DIO), que ficam embaixo da linha
                            void clicarPonto(perto.chave, ancoras.get(`${perto.chave}#${idPonto(perto.p)}`) ?? perto.p);
                          }}>
                          <title>{`${cf.rotulo} ${cf.nome.toLowerCase()} · ${rotuloCabo(b.c.nome, 24)}${semSinal(f) ? " · sem sinal" : ""}`}</title>
                          <path d={d} fill="none" stroke="transparent" strokeWidth={10} />
                          {tr && <path d={d} fill="none" stroke={LAR} strokeWidth={5} opacity={0.85} strokeLinecap="round" />}
                          {semSinal(f) ? (
                            <path d={d} fill="none" stroke={cf.hex} strokeWidth={1.4} strokeDasharray="3 4" opacity={0.45} />
                          ) : (
                            <>
                              <path d={d} fill="none" stroke="#0b0d10" strokeWidth={b.oculto ? 4.2 : 3.4} />
                              {/* luz correndo e brilho só onde chega sinal de verdade (ligada sem luz: só a linha) */}
                              {(b.c.sinal.has(f) || dest.c.sinal.has(f)) && <path d={d} fill="none" stroke={cf.hex} strokeWidth={8} opacity={0.15} strokeLinecap="round" />}
                              <path d={d} fill="none" stroke={cf.hex} strokeWidth={b.oculto ? 2.6 : 1.9} opacity={b.c.sinal.has(f) || dest.c.sinal.has(f) ? 1 : 0.7} />
                              {(b.c.sinal.has(f) || dest.c.sinal.has(f)) && <path d={d} fill="none" stroke="#ffffff" strokeWidth={1.1} opacity={0.85} strokeLinecap="round" className="fh-fluxo" pointerEvents="none" />}
                            </>
                          )}
                        </g>
                      );
                    })}
                  </g>
                );
              })}

              {/* blocos dos cabos (por cima) */}
              {blocos.filter((b) => !b.oculto).map(({ chave, c, x, y, fibras, h, id: idBloco }) => {
                const ehE = c.lado === "chega";
                const m = modelos.get(chave)!;
                const ocup = new Set(m.ligacoes.flatMap((l) => [idPonto(l.a), idPonto(l.b)]));
                const viz = c.outraChave && infoDe.get(c.outraChave);
                const aberta = !!c.outraChave && abertas.includes(c.outraChave);
                return (
                  <g key={`${chave}${c.id}`}>
                    <rect x={x} y={y} width={BW} height={h} rx={8} fill="url(#uf-cabo)" stroke={c.sinal.size ? (ehE ? "#047857" : "#1d4ed8") : "#3b4048"} strokeWidth={1.1} {...arrastavel(chave, idBloco)} />
                    <rect x={x} y={y} width={BW} height={HEAD_CABO - 6} rx={8} fill="#0b0d10" {...arrastavel(chave, idBloco)}><title>{`${rotuloCabo(c.nome, 60)} · arraste para mover`}</title></rect>
                    <rect x={x} y={y + HEAD_CABO - 9} width={BW} height={3} fill={ehE ? "#10b981" : "#3b82f6"} opacity={0.55} pointerEvents="none" />
                    <text x={x + 7} y={y + 12} fontSize={7.5} className={viz && !aberta ? "cursor-pointer" : undefined}
                      onClick={(e) => { e.stopPropagation(); abrirVizinha(chave, c); }}>
                      <title>{viz && !aberta ? `Clique para abrir ${viz.nome}` : ehE ? "Cabo que chega nesta caixa" : "Cabo que sai desta caixa"}</title>
                      <tspan fontWeight={800} fill={ehE ? "#6ee7b7" : "#93c5fd"}>{ehE ? "◀ chega" : "sai ▶"}{viz ? (ehE ? " de " : " para ") : ""}</tspan>
                      {viz && <tspan fill={!aberta ? "#60a5fa" : "#cbd5e1"} textDecoration={!aberta ? "underline" : undefined}>{curto(viz.nome, 24)}</tspan>}
                    </text>
                    <text x={x + 7} y={y + 23} fontSize={6.8}>
                      {ehCaboRascunho(c.nome) ? <tspan fill="#fcd34d">{curto(semCodigo(c.nome), 22)} · {c.capacidade}f</tspan> : onVerNoMapa ? (
                        <><tspan className="cursor-pointer" fill="#fbbf24" textDecoration="underline" onClick={(e) => { e.stopPropagation(); onVerNoMapa("cabo", chaveCabo(c.nome)); }}>
                          <title>Ver este cabo no Mapa da rede</title>{codigoDoCabo(c.nome) ?? "no mapa"}
                        </tspan><tspan fill="#64748b"> · {c.capacidade}f</tspan></>
                      ) : <tspan fill="#64748b">{codigoDoCabo(c.nome) ?? "sem código"} · {c.capacidade}f</tspan>}
                      {c.sinal.size > 0 && <tspan fill="#facc15" fontWeight={700}>{` · ${c.sinal.size} com luz`}</tspan>}
                    </text>
                    {fibras.map((f, k) => {
                      const cf = corFibra(f, c.nome);
                      const yy = y + HEAD_CABO + k * RC + RC / 2;
                      const pt: PontoUni = { k: "fibra", lado: c.lado, cabo: c.nome, fibra: f };
                      const sinal = c.sinal.has(f);
                      // o tubo começa aqui: divisor e o nome dele (no primeiro também, se o cabo tem mais de um: resumido, dá para saber qual aparece)
                      const tuboAnt = k > 0 ? corFibra(fibras[k - 1], c.nome).tubo : undefined;
                      const novoTubo = k > 0 ? tuboAnt !== cf.tubo : (corFibra(c.capacidade, c.nome).tubo ?? 1) > 1;
                      const v = ehE ? potChega.get(chave)?.get(`${chaveCabo(c.nome)}|${f}`) : undefined;
                      return (
                        <g key={f}>
                          <title>{`${cf.rotulo} ${cf.nome.toLowerCase()}${sinal ? ` · ${c.sinal.get(f)!.join(", ")}` : " · livre"}`}</title>
                          {/* fundo da linha: alternado; com luz, um brilho na cor da fibra */}
                          <rect x={x + 3} y={yy - RC / 2 + 1} width={BW - 6} height={RC - 2} rx={4} fill={sinal ? cf.hex : k % 2 ? "#ffffff" : "transparent"} opacity={sinal ? 0.14 : 0.025} pointerEvents="none" />
                          {novoTubo && (
                            <g pointerEvents="none">
                              <line x1={x + 6} x2={x + BW - 6} y1={yy - RC / 2} y2={yy - RC / 2} stroke="#475569" strokeWidth={0.8} strokeDasharray="3 2" />
                              <rect x={x + BW / 2 - 18} y={yy - RC / 2 - 5} width={36} height={10} rx={5} fill={cf.corTubo?.hex ?? "#64748b"} stroke="#0b0d10" strokeWidth={0.5} />
                              <text x={x + BW / 2} y={yy - RC / 2 + 2.6} fontSize={6.5} fontWeight={800} textAnchor="middle" fill={textoSobre(cf.corTubo?.hex ?? "#64748b")}>Tubo {cf.tubo}</text>
                            </g>
                          )}
                          <rect x={ehE ? x + 5 : x + BW - 10} y={yy - RC / 2 + 2} width={5} height={RC - 4} rx={2.5} fill={cf.corTubo?.hex ?? "#64748b"} pointerEvents="none" />
                          <rect x={ehE ? x + 14 : x + BW - 50} y={yy - 6.5} width={36} height={13} rx={3.5} fill={cf.hex} stroke={marcaFibra && chaveCabo(marcaFibra.cabo) === chaveCabo(c.nome) && marcaFibra.fibra === f ? "#38bdf8" : "#0b0d10"} strokeWidth={marcaFibra && chaveCabo(marcaFibra.cabo) === chaveCabo(c.nome) && marcaFibra.fibra === f ? 1.6 : 0.6}
                            className="cursor-pointer" onClick={(e) => { e.stopPropagation(); setMarcaFibra({ cabo: c.nome, fibra: f, portas: somenteVer ? portasDaFibra(chave, c, f) : undefined }); setObsFibra(marcaDe(c.nome, f)?.descricao ?? ""); }}>
                            {!somenteVer && <title>Marcar defeito, reserva ou obs.</title>}
                          </rect>
                          {marcaDe(c.nome, f)?.status === "rompida" && <rect x={ehE ? x + 14 : x + BW - 50} y={yy - 6.5} width={36} height={13} rx={3.5} fill="url(#uf-defeito)" pointerEvents="none" />}
                          <text x={ehE ? x + 32 : x + BW - 32} y={yy + 3} fontSize={7.5} fontWeight={800} textAnchor="middle" fill={textoSobre(cf.hex)} pointerEvents="none">{`F${String(f).padStart(2, "0")}`}</text>
                          <text x={ehE ? x + 55 : x + BW - 55} y={yy + 3} fontSize={7} fill="#94a3b8" textAnchor={ehE ? "start" : "end"} pointerEvents="none">{`T${cf.tubo ?? 1}`}</text>
                          {(() => {
                            const mk = marcaDe(c.nome, f);
                            if (!mk) return null;
                            // selos: no cabo que chega ficam depois da potência; no que sai, à esquerda
                            const x0 = ehE ? x + 124 : x + 8;
                            const selos: { k: string; cor: string; txt: string; dica: string }[] = [];
                            if (mk.status === "rompida") selos.push({ k: "d", cor: "#dc2626", txt: "DEF", dica: "Defeito: a luz não passa" });
                            if (mk.status === "reservada") selos.push({ k: "r", cor: "#d97706", txt: "RES", dica: "Reserva" });
                            if (mk.descricao) selos.push({ k: "o", cor: "#0369a1", txt: "OBS", dica: mk.descricao });
                            return selos.map((sx, i) => (
                              <g key={sx.k} className="cursor-pointer" onClick={(e) => { e.stopPropagation(); setMarcaFibra({ cabo: c.nome, fibra: f, portas: somenteVer ? portasDaFibra(chave, c, f) : undefined }); setObsFibra(mk.descricao ?? ""); }}>
                                <title>{sx.dica}</title>
                                <rect x={x0 + i * 15} y={yy - 5} width={14} height={10} rx={3} fill={sx.cor} />
                                <text x={x0 + i * 15 + 7} y={yy + 2} fontSize={5.2} fontWeight={900} fill="#fff" textAnchor="middle">{sx.txt}</text>
                              </g>
                            ));
                          })()}
                          {(somenteVer ? verPortas : sinal && !ehE) && (() => {
                            // de qual PON vem a luz desta fibra (no cabo que sai, o lado esquerdo do cartão está livre;
                            // no que chega, só para o técnico, no lugar da potência)
                            const ps = (somenteVer ? portasDaFibra(chave, c, f) : c.sinal.get(f)!).map((t) => t.match(/PON\s*(\S+)/i)?.[1] ?? t);
                            const nSel = (() => { const mk = marcaDe(c.nome, f); return mk ? (mk.status === "rompida" ? 1 : 0) + (mk.status === "reservada" ? 1 : 0) + (mk.descricao ? 1 : 0) : 0; })();
                            if (!ps.length) return null;
                            return <text x={ehE ? x + 80 : x + 8 + nSel * 15} y={yy + 2.6} fontSize={6.8} fontWeight={800} fill="#fde68a" pointerEvents="none">{`PON ${ps[0]}`}{ps.length > 1 && <tspan fill="#94a3b8">{` +${ps.length - 1}`}</tspan>}</text>;
                          })()}
                          {sinal && <circle cx={ehE ? x + 73 : x + BW - 73} cy={yy} r={3} fill="#facc15" className="fh-led" style={{ animationDelay: `${(k % 5) * 0.2}s` }} pointerEvents="none" />}
                          {v !== undefined && !(somenteVer && verPortas) && (
                            <g pointerEvents="none">
                              <rect x={x + 80} y={yy - 6} width={42} height={12} rx={6} fill={COR_NIVEL[nivelPotencia(v)]} opacity={0.2} />
                              <text x={x + 101} y={yy + 2.6} fontSize={7} fontWeight={800} textAnchor="middle" fill={COR_NIVEL[nivelPotencia(v)]}>{dbm(v)} dBm</text>
                            </g>
                          )}
                          {ehE && infoDe.get(chave)?.tipo === "ct" && (() => {
                            const at = atdDe(chave).find((q) => q.numero === f);
                            const sel = fibraCt?.chave === chave && fibraCt.fibra === f;
                            return (
                              <>
                                {sel && <rect x={x + BW + 2} y={yy - 7} width={86} height={14} rx={3} fill="none" stroke="#38bdf8" strokeWidth={1.4} />}
                                {at?.status === "cliente" && <text x={x + BW + 12} y={yy + 3} fontSize={7.5} fill="#7dd3fc">👤 {curto(at.descricao ?? "cliente", 14)}</text>}
                              </>
                            );
                          })()}
                          {ponto(chave, pt, x, yy, cf.hex, ocup.has(idPonto(pt)), "l")}
                          {ponto(chave, pt, x + BW, yy, cf.hex, ocup.has(idPonto(pt)), "r")}
                        </g>
                      );
                    })}
                    {fibras.length < c.capacidade && !soLuzAtivo(chave, c) && (
                      <text x={x + BW / 2} y={y + HEAD_CABO + fibras.length * RC + 12} fontSize={8} fill="#60a5fa" textAnchor="middle" className="cursor-pointer"
                        onClick={(e) => { e.stopPropagation(); setCabosAbertos((s) => new Set([...s, `${chave}|${c.id}`])); }}>
                        + {c.capacidade - fibras.length} fibras escondidas
                      </text>
                    )}
                    {fibras.length >= c.capacidade && cabosAbertos.has(`${chave}|${c.id}`) && (
                      <text x={x + BW / 2} y={y + HEAD_CABO + fibras.length * RC + 12} fontSize={8} fill="#60a5fa" textAnchor="middle" className="cursor-pointer"
                        onClick={(e) => { e.stopPropagation(); setCabosAbertos((s) => { const n = new Set(s); n.delete(`${chave}|${c.id}`); return n; }); }}>
                        − esconder as fibras sem uso
                      </text>
                    )}
                    {temLinkLuz(chave, c, fibras.length) && (() => {
                      const k = `${chave}|${c.id}`;
                      const ativo = soLuzAtivo(chave, c);
                      const yL = y + HEAD_CABO + fibras.length * RC + (!ativo && (fibras.length < c.capacidade || cabosAbertos.has(k)) ? RC : 0) + 12;
                      // mostrando só as com luz, o "+ N escondidas" some: "ver todas" volta para as 72
                      if (ativo) return (
                        <text x={x + BW / 2} y={yL} fontSize={8} fill="#facc15" textAnchor="middle" className="cursor-pointer"
                          onClick={(e) => { e.stopPropagation(); setSoLuz((s0) => { const n = new Set(s0); n.delete(k); return n; }); setCabosAbertos((s0) => new Set([...s0, k])); }}>
                          mostrando só as {c.sinal.size} com luz · ver todas
                        </text>
                      );
                      return (
                        <text x={x + BW / 2} y={yL} fontSize={8} fill="#facc15" textAnchor="middle" className="cursor-pointer"
                          onClick={(e) => { e.stopPropagation(); setSoLuz((s0) => new Set([...s0, k])); }}>
                          − mostrar só as {c.sinal.size} com luz
                        </text>
                      );
                    })()}
                  </g>
                );
              })}
            </svg>
            </div>
          )}
        </div>

        {/* Painel: rota traçada e a ligação escolhida (dá para esconder ou fechar a rota) */}
        {temPainel && !painelAberto && (
          <button type="button" onClick={() => setPainelOculto(null)} title="Mostrar o painel da rota"
            className="flex w-7 shrink-0 flex-col items-center gap-1 border-l border-slate-800 bg-[#0f1115] pt-3 text-[10px] font-bold text-orange-300 hover:bg-[#15181d]">
            <ChevronLeft className="h-4 w-4" />
            <span style={{ writingMode: "vertical-rl" }}>{caminho ? "Rota" : "Painel"}</span>
          </button>
        )}
        {painelAberto && (
          <aside className="w-72 shrink-0 overflow-y-auto border-l border-slate-800 bg-[#0f1115] p-3 text-[11px]">
            <div className="-mt-1 mb-2 flex items-center justify-end gap-1">
              {caminho && (
                <button type="button" onClick={() => { setTraco(null); setFibraTraco(null); }} title="Fechar a rota (o traço laranja some)"
                  className="flex items-center gap-1 rounded-md border border-slate-700 px-1.5 py-0.5 text-slate-400 hover:text-slate-100"><X className="h-3.5 w-3.5" /> Fechar rota</button>
              )}
              <button type="button" onClick={() => setPainelOculto(chavePainel)} title="Esconder o painel (volta pela tirinha da direita)"
                className="flex items-center gap-1 rounded-md border border-slate-700 px-1.5 py-0.5 text-slate-400 hover:text-slate-100">Esconder <ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
            {marcaFibra && (() => {
              const cf = corFibra(marcaFibra.fibra, marcaFibra.cabo);
              const mk = marcaDe(marcaFibra.cabo, marcaFibra.fibra);
              const def = mk?.status === "rompida", res = mk?.status === "reservada";
              const uso = res ? null : fibraEmUso(marcaFibra.cabo, marcaFibra.fibra);
              return (
                <div className="mb-3 space-y-2 rounded-xl border border-slate-700 bg-[#15181d] p-2.5">
                  <div className="flex items-center gap-2">
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-black" style={{ background: cf.hex, color: textoSobre(cf.hex) }}>F{String(marcaFibra.fibra).padStart(2, "0")}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-300" title={marcaFibra.cabo}>{rotuloCabo(marcaFibra.cabo, 40)}</span>
                    <button type="button" onClick={() => setMarcaFibra(null)} className="text-slate-500 hover:text-slate-200"><X className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button type="button" onClick={() => void marcarFibra(marcaFibra.cabo, marcaFibra.fibra, { status: def ? "livre" : "rompida" })}
                      className={`rounded-lg px-2 py-1.5 font-bold transition-colors ${def ? "bg-red-600 text-white ring-2 ring-red-300/40" : "border border-red-900 text-red-300 hover:bg-red-950"}`}>
                      ⚠ Defeito
                    </button>
                    <button type="button" disabled={!!uso} title={uso === "SEM_SINAL" ? "A fibra não recebe sinal de nenhuma OLT" : uso ? `Em uso (${uso})` : "Fibra acesa que não segue adiante: guardar para um projeto"}
                      onClick={() => void marcarFibra(marcaFibra.cabo, marcaFibra.fibra, { status: res ? "livre" : "reservada" })}
                      className={`rounded-lg px-2 py-1.5 font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${res ? "bg-amber-500 text-amber-950 ring-2 ring-amber-200/40" : "border border-amber-900 text-amber-300 hover:bg-amber-950"}`}>
                      ◆ Reserva
                    </button>
                  </div>
                  {uso && <p className="text-[10px] text-amber-300/80">{uso === "SEM_SINAL" ? "Esta fibra não recebe sinal: reserva é uma fibra acesa que ainda não segue adiante." : `Fibra em uso: ${uso}.`}</p>}
                  {def && <p className="text-[10px] text-red-300">Com defeito a luz não passa por esta fibra (o sinal já foi recalculado).</p>}
                  <textarea value={obsFibra} onChange={(e) => setObsFibra(e.target.value)} rows={2} placeholder="Observação (ex.: emenda refeita em 12/05)"
                    className="w-full rounded-lg border border-slate-700 bg-[#0b0d10] px-2 py-1.5 text-[11px] text-slate-200 outline-none focus:border-sky-600" />
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => void marcarFibra(marcaFibra.cabo, marcaFibra.fibra, { descricao: obsFibra.trim() || undefined })} className="rounded-lg bg-sky-700 px-2 py-1 font-semibold text-white hover:bg-sky-600">Gravar observação</button>
                    {(mk && (mk.status !== "livre" || mk.descricao)) && <button type="button" onClick={() => { setObsFibra(""); void marcarFibra(marcaFibra.cabo, marcaFibra.fibra, null); }} className="rounded-lg border border-slate-700 px-2 py-1 text-slate-300 hover:text-white">Limpar marcações</button>}
                  </div>
                </div>
              );
            })()}
            {modo === "editar" && novoSpl && (() => {
              const ed = edDe(novoSpl);
              const tipoCx = infoDe.get(novoSpl)?.tipo;
              const modelosSpl = catalogo.filter((q) => q.categoria === "splitter" && q.relacao);
              const opcoes = modelosSpl.length ? modelosSpl.map((q) => ({ relacao: q.relacao!, modelo_id: q.id, rotulo: `${q.nome || `Splitter ${q.relacao}`}` })) : RELACOES_SPLITTER.map((r) => ({ relacao: r, modelo_id: undefined, rotulo: `Splitter ${r}` }));
              const por = (r: string) => Number(r.split(":")[1] ?? 0);
              const sugere = (r: string) => (tipoCx === "hub" ? por(r) <= 8 : por(r) >= 8);
              const colocar = (o: (typeof opcoes)[number]) => {
                let n = ed.splitters.length + 1;
                while (ed.splitters.some((x) => x.id === `s${n}`)) n++;
                const sp: SplitterCaixa = { id: `s${n}`, relacao: o.relacao, ...(o.modelo_id ? { modelo_id: o.modelo_id } : {}), entrada: {}, portas: portasPara(o.relacao, []) };
                if (mudar(novoSpl, { ...ed, splitters: [...ed.splitters, sp] })) { setSplSel({ chave: novoSpl, id: sp.id }); setNovoSpl(null); }
              };
              return (
                <div className="mb-3 space-y-1.5 rounded-xl border border-slate-700 p-2">
                  <p className="font-semibold">Novo splitter · {cortar(infoDe.get(novoSpl)?.nome ?? "", 24)}</p>
                  <p className="text-slate-400">{tipoCx === "hub" ? "HUB: o splitter principal (1º nível), cada perna sai fundida numa fibra do cabo para as CTOs." : "CTO: o splitter de atendimento, cada porta é um cliente. Se a perna vem da HUB, a entrada é a fibra que chega."}</p>
                  <div className="flex flex-wrap gap-1">
                    {opcoes.map((o) => (
                      <button key={`${o.relacao}|${o.modelo_id ?? ""}`} type="button" onClick={() => colocar(o)}
                        className={`rounded-md px-2 py-1 font-semibold ${sugere(o.relacao) ? "bg-sky-600 text-white" : "border border-slate-600 text-slate-200"}`}>{o.rotulo}</button>
                    ))}
                  </div>
                  <p className="text-slate-500">Depois: clique na fibra que chega e na entrada do splitter (ou numa porta de outro splitter, para 2º nível). Salve no topo.</p>
                  <button type="button" onClick={() => setNovoSpl(null)} className="rounded-md border border-slate-700 px-2 py-1 text-slate-300">Cancelar</button>
                </div>
              );
            })()}
            {modo === "editar" && splSel && (() => {
              const ed = edDe(splSel.chave);
              const sp = ed.splitters.find((x) => x.id === splSel.id);
              if (!sp) return null;
              const idx = ed.splitters.indexOf(sp) + 1;
              const alimenta = ed.splitters.filter((x) => x.entrada.splitter?.id === sp.id);
              const comCliente = portasPara(sp.relacao, sp.portas).filter((p) => p.status === "cliente").length;
              return (
                <div className="mb-3 space-y-1.5 rounded-xl border border-slate-700 p-2">
                  <p className="font-semibold">S{idx} · {sp.relacao} · {cortar(infoDe.get(splSel.chave)?.nome ?? "", 22)}</p>
                  <p className="text-slate-400">{sp.entrada.fibra ? `Entrada: ${rotuloCabo(sp.entrada.fibra.cabo, 18)} F${String(sp.entrada.fibra.fibra).padStart(2, "0")}` : sp.entrada.splitter ? "Entrada: porta de outro splitter (2º nível)" : "Sem entrada"}</p>
                  {comCliente > 0 && <p className="text-amber-300">{comCliente} porta{comCliente !== 1 ? "s" : ""} com cliente: tirar o splitter solta esses clientes.</p>}
                  {alimenta.length > 0
                    ? <p className="text-amber-300">Alimenta {alimenta.length} splitter{alimenta.length !== 1 ? "s" : ""} de 2º nível: tire esses antes.</p>
                    : <button type="button" onClick={async () => { if (comCliente && !(await confirmar(`Tirar o S${idx}? ${comCliente} cliente(s) ficam sem porta.`, { ok: "Tirar" }))) return; mudar(splSel.chave, { ...ed, splitters: ed.splitters.filter((x) => x.id !== sp.id) }); setSplSel(null); }}
                      className="flex items-center gap-1 rounded-md bg-red-600 px-2 py-1 font-semibold text-white"><Trash2 className="h-3 w-3" /> Tirar este splitter</button>}
                  <p className="text-slate-500">Só vale depois de clicar em Salvar, no topo.</p>
                </div>
              );
            })()}
            {modo === "clientes" && fibraCt && (() => {
              const lista = atdDe(fibraCt.chave);
              const at = lista.find((x) => x.numero === fibraCt.fibra) ?? { numero: fibraCt.fibra, status: "livre" as StatusPorta };
              const mudarAt = (mm: Partial<PortaCaixa>) => {
                const nova = { ...at, ...mm };
                setAtds((a) => ({ ...a, [fibraCt.chave]: [...lista.filter((x) => x.numero !== fibraCt.fibra), nova].sort((x, y) => x.numero - y.numero) }));
              };
              return (
                <div className="mb-3 space-y-1.5 rounded-xl border border-sky-800 bg-sky-950/40 p-2">
                  <p className="font-semibold text-sky-200">CT {cortar(infoDe.get(fibraCt.chave)?.nome ?? "", 22)} · fibra {fibraCt.fibra}</p>
                  <div className="flex gap-1">
                    {(["livre", "cliente"] as StatusPorta[]).map((st) => (
                      <button key={st} type="button" onClick={() => mudarAt(st === "livre" ? { status: "livre", descricao: undefined, cliente_id: undefined } : { status: "cliente" })}
                        className={`rounded-md px-2 py-1 font-semibold ${at.status === st ? (st === "cliente" ? "bg-sky-600 text-white" : "bg-slate-600 text-white") : "bg-slate-800 text-slate-300"}`}>
                        {st === "livre" ? "Livre" : "Cliente"}
                      </button>
                    ))}
                  </div>
                  {at.status === "cliente" && (
                    <input value={at.descricao ?? ""} onChange={(e) => mudarAt({ descricao: e.target.value || undefined })} placeholder="Cliente / login"
                      className="w-full rounded border border-slate-700 bg-[#1b1d21] px-2 py-1 text-slate-200 outline-none focus:border-sky-500" />
                  )}
                  <p className="text-slate-500">A porta da CTO que desce nesta fibra se liga na CTO (Editar conexões: porta → fibra do cabo). Só vale depois de Salvar.</p>
                </div>
              );
            })()}
            {modo === "clientes" && pernaSel && (() => {
              const ed = edDe(pernaSel.chave);
              const sp = ed.splitters.find((x) => x.id === pernaSel.spl);
              if (!sp) return null;
              const pt = portasPara(sp.relacao, sp.portas).find((x) => x.numero === pernaSel.porta);
              if (!pt) return null;
              const mudarPorta = (mm: Partial<typeof pt>) => mudar(pernaSel.chave, {
                ...ed,
                splitters: ed.splitters.map((x) => (x.id === sp.id ? { ...x, portas: portasPara(x.relacao, x.portas).map((y) => (y.numero === pt.numero ? { ...y, ...mm } : y)) } : x)),
              });
              const fora = new Set([...ligacoesDosClientes(rotas, caixas)].filter(([, l]) => l.chave !== pernaSel.chave).map(([id]) => id));
              const ehRamal = pt.status === "ramal";
              return (
                <div className="mb-3 space-y-1.5 rounded-xl border border-sky-800 bg-sky-950/40 p-2">
                  <p className="font-semibold text-sky-200">S{ed.splitters.indexOf(sp) + 1} · porta {pt.numero} · {cortar(infoDe.get(pernaSel.chave)?.nome ?? "", 20)}</p>
                  {ehRamal ? (
                    <p className="text-slate-400">Esta porta está em ramal (ligada numa fibra que sai). Para mudar, use Editar conexões.</p>
                  ) : (
                    <>
                      <div className="flex gap-1">
                        {(["livre", "cliente"] as StatusPorta[]).map((st) => (
                          <button key={st} type="button" onClick={() => mudarPorta(st === "livre" ? { status: "livre", cliente_id: undefined, descricao: undefined, saida: undefined } : { status: "cliente", saida: undefined })}
                            className={`rounded-md px-2 py-1 font-semibold ${pt.status === st ? (st === "cliente" ? "bg-sky-600 text-white" : "bg-slate-600 text-white") : "bg-slate-800 text-slate-300"}`}>
                            {st === "livre" ? "Livre" : "Cliente"}
                          </button>
                        ))}
                      </div>
                      {pt.status === "cliente" && (
                        <div className="rounded-lg bg-white p-1.5 text-slate-800">
                          <BuscaCliente
                            cadastro={clientes}
                            clienteId={pt.cliente_id}
                            ocupado={(id) => fora.has(id) || ed.splitters.some((x) => x.portas.some((y) => y.cliente_id === id && !(x.id === sp.id && y.numero === pt.numero)))}
                            onEscolher={(c) => mudarPorta(c ? { cliente_id: c.id, descricao: c.nome } : { cliente_id: undefined, descricao: undefined })}
                          />
                        </div>
                      )}
                      {pt.status === "cliente" && pt.cliente_id && (() => {
                        const cc = clientes.find((q) => q.id === pt.cliente_id);
                        if (!cc) return null;
                        const sc = sinalCli.get(cc.id);
                        const al = sc?.diferenca !== undefined && Math.abs(sc.diferenca) > DIFERENCA_ALERTA;
                        const f = faixaOnt(sc?.ont);
                        return (
                          <div className="space-y-1 rounded-lg border border-slate-700 bg-slate-900/70 p-1.5">
                            <p className="font-bold text-slate-100">{cc.nome} <span className="font-mono text-[10px] font-normal text-slate-400">{cc.codigo}</span></p>
                            {(cc.ont_modelo || cc.ont_serial) && <p className="text-[10px] text-slate-400">ONT {cc.ont_modelo}{cc.ont_serial ? ` · ${cc.ont_serial}` : ""}</p>}
                            <div className="grid grid-cols-3 gap-1 text-center">
                              <div className="rounded-md bg-slate-800 p-1"><p className="font-black tabular-nums text-slate-100">{sc?.porta !== undefined ? dbm(sc.porta) : "—"}</p><p className="text-[9px] text-slate-400">porta</p></div>
                              <div className="rounded-md p-1 text-white" style={{ background: COR_FAIXA[f] }}><p className="font-black tabular-nums">{sc?.ont !== undefined ? dbm(sc.ont) : "—"}</p><p className="text-[9px]">ONT · {TEXTO_FAIXA[f]}</p></div>
                              <div className="rounded-md bg-slate-800 p-1"><p className="font-black tabular-nums" style={{ color: cc.pot_medida !== undefined ? COR_FAIXA[faixaOnt(cc.pot_medida)] : "#94a3b8" }}>{cc.pot_medida !== undefined ? dbm(cc.pot_medida) : "—"}</p><p className="text-[9px] text-slate-400">medida</p></div>
                            </div>
                            <p className="text-[10px] text-slate-400">drop {cc.drop_m ?? 0} m + conector da ONT{cc.pot_data ? ` · medida em ${cc.pot_data.split("-").reverse().join("/")}` : ""}</p>
                            {al && <p className="rounded-md bg-amber-500/15 px-1.5 py-1 text-[10px] font-semibold text-amber-300">⚠ A medida difere {sc!.diferenca! > 0 ? "+" : ""}{sc!.diferenca} dB da conta.</p>}
                          </div>
                        );
                      })()}
                    </>
                  )}
                  <p className="text-slate-500">Só vale depois de clicar em Salvar, no topo.</p>
                </div>
              );
            })()}
            {modo === "editar" && selLig && (() => {
              const m = modelos.get(selLig.chave);
              const l = m?.ligacoes.find((x) => x.id === selLig.id);
              if (!l) return null;
              return (
                <div className="mb-3 space-y-1.5 rounded-xl border border-slate-700 p-2">
                  <p className="font-semibold">{l.tipo === "passa" ? "Passa direto (nada ligado nela aqui: a fibra segue no cabo)" : l.origem === "rota" ? "Sugestão da rota" : l.origem === "regra" ? "Cor com cor" : "Ligação"}</p>
                                    {l.tipo !== "passa" && l.origem !== "rota" && <button type="button" onClick={() => {
                    if (mudar(selLig.chave, desligarRede(edDe(selLig.chave), l, mapas.get(selLig.chave)!))) setSelLig(null);
                  }} className="flex items-center gap-1 rounded-md bg-red-600 px-2 py-1 font-semibold text-white"><X className="h-3 w-3" /> Desligar</button>}
                </div>
              );
            })()}
            {caminho && (
              <div>
                <div className="mb-1.5 flex items-center gap-1.5">
                  <RouteIcon className="h-4 w-4 text-orange-400" />
                  <p className="font-bold text-orange-300">Rota</p>
                </div>
                {rotasTraco.length > 1 && (
                  <select className="mb-1.5 w-full rounded border border-slate-700 bg-[#1b1d21] px-1 py-0.5" value={rotaIdx} onChange={(e) => setRotaIdx(+e.target.value)}>
                    {rotasTraco.map((r, i) => <option key={r.rota.id} value={i}>{r.rota.nome}</option>)}
                  </select>
                )}
                <p className="mb-1.5 truncate text-slate-400">{caminho.rota.nome}</p>
                <div className="mb-2 flex gap-1">
                  <button type="button" onClick={() => setAbertas(caminho.passos.map((p) => p.chave).filter((k, i, a) => infoDe.has(k) && a.indexOf(k) === i))} className="rounded-md bg-orange-500 px-2 py-1 font-semibold text-white">Abrir a rota toda</button>
                </div>
                <ol className="space-y-0.5">
                  {caminho.passos.map((p, i) => {
                    const cf = p.fibra ? corFibra(p.fibra, p.cabo) : null;
                    const aberta = abertas.includes(p.chave);
                    return (
                      <li key={i}>
                        {i > 0 && p.cabo && (
                          <p className="ml-3 flex items-center gap-1 border-l-2 border-orange-500 py-0.5 pl-3 text-[10px] text-slate-400">
                            {cf && <span className="inline-block h-2 w-2 rounded-full" style={{ background: cf.hex }} />}{rotuloCabo(p.cabo, 20)}{cf ? ` · ${cf.rotulo}` : ""}
                          </p>
                        )}
                        <button type="button" disabled={!infoDe.has(p.chave)} onClick={() => irParaCaixa(p.chave)} title="Ir até esta caixa"
                          className={`flex w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left ${aberta ? "bg-orange-500/20 text-orange-200" : "text-slate-200 hover:bg-slate-800"} disabled:cursor-default disabled:hover:bg-transparent`}>
                          <IconeElemento tipo={p.tipo} tamanho={15} /> <span className="min-w-0 flex-1 truncate">{curto(p.nome, 30)}{p.porta ? ` · ${p.porta}` : ""}</span>
                          {p.pot !== undefined && <span className="shrink-0 tabular-nums text-[10px] font-semibold" style={{ color: COR_NIVEL[nivelPotencia(p.pot)] }}>{dbm(p.pot)}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </aside>
        )}
      </div>
      <p className="border-t border-slate-800 bg-[#0f1115] px-3 py-1.5 text-[10px] text-slate-500">
        {modo === "clientes"
          ? "Clique numa porta (perna) de splitter, ou numa fibra que chega na CT, para marcar o cliente ou deixar livre. Salve no topo."
          : modo === "navegar"
          ? "Clique numa fibra: a caixa do outro lado do cabo abre ao lado e o caminho acende em laranja. O nome azul embaixo do cabo também abre a vizinha."
          : sel ? "Agora clique no destino na mesma caixa (anel verde). Se a fibra estiver escondida, abra o cabo no \"+ fibras escondidas\", no pé dele." : "Clique num ponto e depois no destino. Clique numa linha para desligar ou aceitar, e no nome de um splitter para tirá-lo. Porta do DIO: clique na porta PON da OLT (ou no adaptador em uso) e depois no adaptador novo. Salve no topo."}
      </p>
    </div>
  );
}
