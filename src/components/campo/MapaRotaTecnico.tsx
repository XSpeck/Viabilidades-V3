"use client";

// Mapa da rota enviada ao técnico: as caixas e o traçado dos cabos, desenhados como no Mapa da rede (só para olhar)

import IrParaCoordenada from "@/components/mapa/IrParaCoordenada";
import { Fragment, useEffect } from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { rotuloCabo } from "@/lib/cabosRede";
import EtiquetasCabos, { textoEtiquetaCabo } from "@/components/mapa/EtiquetasCabos";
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
  const rotulos = linhas.map((l) => ({ pontos: l.pontos.map(ll), txt: textoEtiquetaCabo(l.nome), cor: corCapacidade(l.capacidade), op: l.entre ? 1 : 0.7 }));
  // a caixa da rota com a bolinha do número no canto, e as vizinhas menores
  const obstaculos = [...pontos.map((p) => ({ ll: ll(p), w: 48, h: 48, dx: 4, dy: -4 })), ...vizinhas.map((v) => ({ ll: ll(v), w: 24, h: 24 }))];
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
      <EtiquetasCabos itens={rotulos} obstaculos={obstaculos} />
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
