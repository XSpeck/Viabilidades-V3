"use client";

// Mapa da rota enviada ao técnico: as caixas e o traçado dos cabos entre elas (só para olhar)

import IrParaCoordenada from "@/components/mapa/IrParaCoordenada";
import { Fragment, useEffect } from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { semCodigo } from "@/lib/cabosRede";
import { mapaDaRota, type RotaTecnico } from "@/lib/rotasTecnico";
import { iconeSvg } from "@/components/rota-optica/IconesRede";

const icone = (tipo: Parameters<typeof iconeSvg>[0]) =>
  L.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, 15], html: `<div style="width:30px;height:30px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.4))">${iconeSvg(tipo, 30)}</div>` });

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
  const { pontos, linhas } = mapaDaRota(rota);
  const ll = (p: { lat: number; lon: number }) => [p.lat, p.lon] as [number, number];
  const todos = [...pontos.map(ll), ...linhas.filter((l) => l.entre).flatMap((l) => l.pontos.map(ll))];
  if (!todos.length) return <p className="rounded-xl border border-dashed border-gray-300 px-3 py-6 text-center text-sm text-gray-500">As caixas desta rota não têm lugar marcado no mapa.</p>;
  return (
    <MapContainer center={todos[0]} zoom={16} className="relative isolate z-0 h-72 w-full rounded-xl" scrollWheelZoom={false}>
      <IrParaCoordenada />
      <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
      <Enquadrar pts={todos} />
      {linhas.map((l, i) => (
        <Fragment key={i}>
          {/* magenta com contorno branco: não existe rua dessa cor no mapa, então o cabo não some em cima de avenida */}
          {l.entre && <Polyline positions={l.pontos.map(ll)} pathOptions={{ color: "#ffffff", weight: 9, opacity: 0.95 }} />}
          <Polyline positions={l.pontos.map(ll)} pathOptions={l.entre ? { color: "#c026d3", weight: 5 } : { color: "#64748b", weight: 3, dashArray: "5 7", opacity: 0.8 }}>
            <Tooltip sticky>{semCodigo(l.nome)}</Tooltip>
          </Polyline>
        </Fragment>
      ))}
      {pontos.map((p) => (
        <Marker key={p.chave} position={ll(p)} icon={icone(p.tipo ?? "ceo")}>
          {/* no mapa só o número (com muitas caixas os nomes se empilham); o nome está na lista de baixo e no toque */}
          <Tooltip direction="top" offset={[0, -14]} permanent><b>{ordem && ordem.indexOf(p.chave) >= 0 ? ordem.indexOf(p.chave) + 1 : p.nome}</b></Tooltip>
          <Popup>{ordem && ordem.indexOf(p.chave) >= 0 ? `${ordem.indexOf(p.chave) + 1} · ` : ""}{p.nome}</Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
