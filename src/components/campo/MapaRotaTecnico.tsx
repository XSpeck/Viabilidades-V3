"use client";

// Mapa da rota enviada ao técnico: as caixas e o traçado dos cabos, desenhados como no Mapa da rede (só para olhar)

import IrParaCoordenada from "@/components/mapa/IrParaCoordenada";
import { Fragment, useEffect, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { codigoDoCabo, rotuloCabo, semCodigo } from "@/lib/cabosRede";
import { COR_CAPACIDADE, corCapacidade } from "@/lib/corCabo";
import { formatMetros } from "@/lib/rotaOptica";
import { mapaDaRota, type RotaTecnico } from "@/lib/rotasTecnico";
import { iconeSvg } from "@/components/rota-optica/IconesRede";

/** Ícone da caixa; com número, leva no canto a mesma bolinha preta da lista "Caixas" logo abaixo do mapa */
const icone = (tipo: Parameters<typeof iconeSvg>[0], tam = 30, opacidade = 1, numero?: number) =>
  L.divIcon({
    className: "",
    iconSize: [tam, tam],
    iconAnchor: [tam / 2, tam / 2],
    html: `<div style="position:relative;width:${tam}px;height:${tam}px;opacity:${opacidade}"><div style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.4))">${iconeSvg(tipo, tam)}</div>${
      numero === undefined ? "" : `<span style="position:absolute;right:-12px;top:-12px;display:flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 5px;box-sizing:border-box;border-radius:9999px;background:#111827;color:#fff;font:700 12px/1 ui-sans-serif,system-ui,sans-serif;border:2px solid #fff;box-shadow:0 1px 2px rgba(0,0,0,.4)">${numero}</span>`
    }</div>`,
  });

/** Ponto a uma fração do comprimento do traçado (0,5 = meio), medido pelo comprimento e não pelo número de pontos */
function pontoNaLinha(pts: { lat: number; lon: number }[], fr: number): [number, number] | null {
  if (!pts.length) return null;
  if (pts.length === 1) return [pts[0].lat, pts[0].lon];
  const k = Math.cos((pts[0].lat * Math.PI) / 180);
  const seg = pts.slice(1).map((b, i) => Math.hypot(b.lat - pts[i].lat, (b.lon - pts[i].lon) * k));
  let falta = seg.reduce((x, y) => x + y, 0) * fr;
  for (let i = 0; i < seg.length; i++) {
    if (falta <= seg[i] || i === seg.length - 1) {
      const t = seg[i] ? Math.min(1, falta / seg[i]) : 0;
      return [pts[i].lat + (pts[i + 1].lat - pts[i].lat) * t, pts[i].lon + (pts[i + 1].lon - pts[i].lon) * t];
    }
    falta -= seg[i];
  }
  return null;
}

const FRACOES = [0.5, 0.35, 0.65, 0.22, 0.78, 0.42, 0.58, 0.3, 0.7];

/** Etiquetas com o código de cada cabo: cada uma procura, ao longo do próprio cabo, um lugar que não cubra outra
 *  (refeito a cada zoom); sem lugar livre, desce abaixo da que está no caminho. */
function Etiquetas({ itens, caixasRota, caixasFora }: {
  itens: { pontos: { lat: number; lon: number }[]; txt: string; cor: string; op: number }[];
  /** Caixas da rota (ícone + número em cima) e vizinhas: as etiquetas não ficam por cima delas */
  caixasRota: [number, number][];
  caixasFora: [number, number][];
}) {
  const map = useMap();
  // a posição na tela só muda com o zoom ou o tamanho do mapa: refaz nesses dois casos
  const [, refazer] = useState(0);
  useMapEvents({ zoomend: () => refazer((n) => n + 1), resize: () => refazer((n) => n + 1) });
  const caixas: { x: number; y: number; w: number; h: number }[] = [
    ...caixasRota.map((ll) => { const p = map.latLngToContainerPoint(ll); return { x: p.x + 4, y: p.y - 4, w: 48, h: 48 }; }),
    ...caixasFora.map((ll) => { const p = map.latLngToContainerPoint(ll); return { x: p.x, y: p.y, w: 24, h: 24 }; }),
  ];
  const bate = (c: { x: number; y: number; w: number; h: number }) => caixas.some((o) => Math.abs(o.x - c.x) * 2 < o.w + c.w && Math.abs(o.y - c.y) * 2 < o.h + c.h);
  const H = 17;
  const postos = itens.map((it) => {
    const w = it.txt.length * 6.2 + 12;
    let escolhido: { ll: [number, number]; x: number; y: number } | null = null;
    for (const fr of FRACOES) {
      const ll = pontoNaLinha(it.pontos, fr);
      if (!ll) break;
      const p = map.latLngToContainerPoint(ll);
      if (!bate({ x: p.x, y: p.y, w, h: H })) { escolhido = { ll, x: p.x, y: p.y }; break; }
      escolhido ??= { ll, x: p.x, y: p.y };
    }
    if (!escolhido) return null;
    let dy = 0;
    while (dy < H * 8 && bate({ x: escolhido.x, y: escolhido.y + dy, w, h: H })) dy += H;
    caixas.push({ x: escolhido.x, y: escolhido.y + dy, w, h: H });
    return { ll: escolhido.ll, dy };
  });
  return (
    <>
      {itens.map((it, i) => postos[i] && (
        <Marker key={i} position={postos[i]!.ll} icon={etiqueta(it.txt, it.cor, postos[i]!.dy, it.op)} interactive={false} zIndexOffset={500} />
      ))}
    </>
  );
}

/** Etiqueta fixa com o código do cabo, para o técnico bater com o diagrama. */
const etiqueta = (texto: string, cor: string, dy: number, opacidade: number) => {
  const esc = texto.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
  return L.divIcon({
    className: "",
    iconSize: [0, 0],
    html: `<div style="position:absolute;left:0;top:${dy}px;transform:translate(-50%,-50%);white-space:nowrap;opacity:${opacidade};font:700 10px/1 ui-monospace,monospace;color:#0f172a;background:#fff;border:2px solid ${cor};border-radius:4px;padding:2px 4px;box-shadow:0 1px 2px rgba(0,0,0,.35)">${esc}</div>`,
  });
};

function Enquadrar({ pts }: { pts: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [28, 28], maxZoom: 18 });
    else if (pts.length === 1) map.setView(pts[0], 17);
    // só ao abrir a rota
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);
  return null;
}

export default function MapaRotaTecnico({ rota, ordem }: { rota: RotaTecnico; /** Chaves das caixas na ordem do cabo: vira o número de cada uma */ ordem?: string[] }) {
  const { pontos, vizinhas, linhas } = mapaDaRota(rota);
  const ll = (p: { lat: number; lon: number }) => [p.lat, p.lon] as [number, number];
  const todos = [...pontos.map(ll), ...vizinhas.map(ll), ...linhas.flatMap((l) => l.pontos.map(ll))];
  if (!todos.length) return <p className="rounded-xl border border-dashed border-gray-300 px-3 py-6 text-center text-sm text-gray-500">As caixas desta rota não têm lugar marcado no mapa.</p>;
  // código de cada cabo em cima do traçado, para o técnico bater com o diagrama
  const rotulos = linhas.map((l) => {
    const cod = codigoDoCabo(l.nome);
    const nome = semCodigo(l.nome);
    return { pontos: l.pontos, txt: cod ?? (nome.length > 16 ? `${nome.slice(0, 15)}…` : nome), cor: corCapacidade(l.capacidade), op: l.entre ? 1 : 0.7 };
  });
  const tamanhos = COR_CAPACIDADE.filter(([n]) => linhas.some((l) => l.capacidade !== undefined && corCapacidade(l.capacidade) === corCapacidade(n)));
  return (
    <div className="space-y-1.5">
    <MapContainer center={todos[0]} zoom={16} className="relative isolate z-0 h-72 w-full rounded-xl" scrollWheelZoom={false}>
      <IrParaCoordenada />
      <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
      <Enquadrar pts={todos} />
      {linhas.map((l, i) => {
        // o mesmo desenho do Mapa da rede: cor pelo tamanho do cabo, contorno escuro, projeto pontilhado.
        // O trecho que sai da rota (até a caixa vizinha) fica mais apagado.
        const cor = corCapacidade(l.capacidade);
        const grosso = Math.min(3, (l.capacidade ?? 12) / 24);
        const op = l.entre ? 1 : 0.55;
        return (
          <Fragment key={i}>
            <Polyline positions={l.pontos.map(ll)} interactive={false} pathOptions={{ color: "#0f172a", weight: 5 + grosso, opacity: 0.25 * op, lineCap: "round", lineJoin: "round" }} />
            <Polyline positions={l.pontos.map(ll)} pathOptions={{ color: cor, weight: 3 + grosso + (l.projeto ? 1 : 0), opacity: op, dashArray: l.projeto ? "1 9" : undefined, lineCap: "round", lineJoin: "round" }}>
              <Tooltip sticky><b>{rotuloCabo(l.nome, 30)}</b>{l.projeto ? " · PROJETO" : ""}{l.metros ? ` · ${formatMetros(l.metros)}` : ""}</Tooltip>
            </Polyline>
          </Fragment>
        );
      })}
      <Etiquetas itens={rotulos} caixasRota={pontos.map(ll)} caixasFora={vizinhas.map(ll)} />
      {vizinhas.map((v) => (
        <Marker key={v.chave} position={ll(v)} icon={icone(v.tipo ?? "ceo", 22, 0.6)}>
          <Popup>{v.nome} (fora desta rota)</Popup>
        </Marker>
      ))}
      {pontos.map((p) => {
        // no mapa só o número, na mesma bolinha da lista de baixo (com muitas caixas os nomes se empilham); o nome aparece no toque
        const n = ordem ? ordem.indexOf(p.chave) + 1 : 0;
        return (
          <Marker key={p.chave} position={ll(p)} icon={icone(p.tipo ?? "ceo", 30, 1, n > 0 ? n : undefined)}>
            {n === 0 && <Tooltip direction="top" offset={[0, -14]} permanent><b>{p.nome}</b></Tooltip>}
            <Popup>{n > 0 ? `${n} · ` : ""}{p.nome}</Popup>
          </Marker>
        );
      })}
    </MapContainer>
    {tamanhos.length > 0 && (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600">
        {tamanhos.map(([n, h]) => <span key={n} className="flex items-center gap-1"><span className="inline-block h-1.5 w-5 rounded-full" style={{ background: h }} />{n} FO</span>)}
        {linhas.some((l) => l.projeto) && <span>· pontilhado = projeto</span>}
      </p>
    )}
    </div>
  );
}
