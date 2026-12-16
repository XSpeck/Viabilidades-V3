"use client";

// Mapa da rota enviada ao técnico: as caixas e o traçado dos cabos, desenhados como no Mapa da rede (só para olhar)

import IrParaCoordenada from "@/components/mapa/IrParaCoordenada";
import { Fragment, useEffect } from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { codigoDoCabo, rotuloCabo, semCodigo } from "@/lib/cabosRede";
import { COR_CAPACIDADE, corCapacidade } from "@/lib/corCabo";
import { formatMetros } from "@/lib/rotaOptica";
import { mapaDaRota, type RotaTecnico } from "@/lib/rotasTecnico";
import { iconeSvg } from "@/components/rota-optica/IconesRede";

const icone = (tipo: Parameters<typeof iconeSvg>[0], tam = 30, opacidade = 1) =>
  L.divIcon({ className: "", iconSize: [tam, tam], iconAnchor: [tam / 2, tam / 2], html: `<div style="width:${tam}px;height:${tam}px;opacity:${opacidade};filter:drop-shadow(0 1px 2px rgba(0,0,0,.4))">${iconeSvg(tipo, tam)}</div>` });

/** Ponto do meio do traçado, medido pelo comprimento (não pelo número de pontos) */
function meioDaLinha(pts: { lat: number; lon: number }[]): [number, number] | null {
  if (!pts.length) return null;
  if (pts.length === 1) return [pts[0].lat, pts[0].lon];
  const k = Math.cos((pts[0].lat * Math.PI) / 180);
  const seg = pts.slice(1).map((b, i) => Math.hypot(b.lat - pts[i].lat, (b.lon - pts[i].lon) * k));
  let falta = seg.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < seg.length; i++) {
    if (falta <= seg[i] || i === seg.length - 1) {
      const t = seg[i] ? Math.min(1, falta / seg[i]) : 0;
      return [pts[i].lat + (pts[i + 1].lat - pts[i].lat) * t, pts[i].lon + (pts[i + 1].lon - pts[i].lon) * t];
    }
    falta -= seg[i];
  }
  return null;
}

/** Etiqueta fixa com o código do cabo, para o técnico bater com o diagrama. Várias no mesmo ponto se empilham. */
const etiqueta = (texto: string, cor: string, pilha: number, opacidade: number) => {
  const esc = texto.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
  return L.divIcon({
    className: "",
    iconSize: [0, 0],
    html: `<div style="position:absolute;left:0;top:${pilha * 17}px;transform:translate(-50%,-50%);white-space:nowrap;opacity:${opacidade};font:700 10px/1 ui-monospace,monospace;color:#0f172a;background:#fff;border:2px solid ${cor};border-radius:4px;padding:2px 4px;box-shadow:0 1px 2px rgba(0,0,0,.35)">${esc}</div>`,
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
  // código de cada cabo no meio do traçado; quem cai no mesmo lugar vai para baixo do anterior
  const ocupado = new Map<string, number>();
  const rotulos = linhas.flatMap((l, i) => {
    const meio = meioDaLinha(l.pontos);
    if (!meio) return [];
    const lugar = `${meio[0].toFixed(5)},${meio[1].toFixed(5)}`;
    const pilha = ocupado.get(lugar) ?? 0;
    ocupado.set(lugar, pilha + 1);
    const cod = codigoDoCabo(l.nome);
    const txt = cod ?? (semCodigo(l.nome).length > 16 ? `${semCodigo(l.nome).slice(0, 15)}…` : semCodigo(l.nome));
    return [{ i, meio, pilha, txt, cor: corCapacidade(l.capacidade), op: l.entre ? 1 : 0.7 }];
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
      {rotulos.map((r) => (
        <Marker key={`rot${r.i}`} position={r.meio} icon={etiqueta(r.txt, r.cor, r.pilha, r.op)} interactive={false} zIndexOffset={500} />
      ))}
      {vizinhas.map((v) => (
        <Marker key={v.chave} position={ll(v)} icon={icone(v.tipo ?? "ceo", 22, 0.6)}>
          <Popup>{v.nome} (fora desta rota)</Popup>
        </Marker>
      ))}
      {pontos.map((p) => (
        <Marker key={p.chave} position={ll(p)} icon={icone(p.tipo ?? "ceo")}>
          {/* no mapa só o número (com muitas caixas os nomes se empilham); o nome está na lista de baixo e no toque */}
          <Tooltip direction="top" offset={[0, -14]} permanent><b>{ordem && ordem.indexOf(p.chave) >= 0 ? ordem.indexOf(p.chave) + 1 : p.nome}</b></Tooltip>
          <Popup>{ordem && ordem.indexOf(p.chave) >= 0 ? `${ordem.indexOf(p.chave) + 1} · ` : ""}{p.nome}</Popup>
        </Marker>
      ))}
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
