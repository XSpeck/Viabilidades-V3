"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import { Marker, Popup, useMap, useMapEvents } from "react-leaflet";
import { LocateFixed, X } from "lucide-react";
import { interpretarLocalizacao } from "@/lib/localizacao";

/** Pino do lugar procurado (vermelho, para não confundir com as caixas) */
const iconePino = L.divIcon({
  className: "",
  iconSize: [28, 40],
  iconAnchor: [14, 38],
  popupAnchor: [0, -34],
  html: `<svg width="28" height="40" viewBox="0 0 28 40" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))"><path d="M14 1C7 1 1.5 6.4 1.5 13.3 1.5 22.5 14 39 14 39s12.5-16.5 12.5-25.7C26.5 6.4 21 1 14 1z" fill="#dc2626" stroke="#fff" stroke-width="2"/><circle cx="14" cy="13.5" r="4.6" fill="#fff"/></svg>`,
});

const fmt = (v: number) => v.toFixed(6);
const linkMaps = (p: { lat: number; lon: number }) => `https://www.google.com/maps?q=${fmt(p.lat)},${fmt(p.lon)}`;

/**
 * Botão do mapa para achar um lugar por coordenada: aceita "-28.69, -49.37", vírgula decimal,
 * graus/minutos/segundos (28°41'42"S 49°22'25"W), Plus Code e link do Google Maps.
 * Voa até o ponto e deixa um pino com as coordenadas (copiar / abrir no Google Maps / tirar).
 */
export default function IrParaCoordenada({ posicao = "topleft", botao = true }: { posicao?: L.ControlPosition; /** false: só o clique direito (o mapa já tem busca) */ botao?: boolean }) {
  const map = useMap();
  // o mapa só roda no navegador (sem SSR): a caixa do controle nasce aqui e o React desenha dentro dela
  const [caixa] = useState(() => {
    const d = L.DomUtil.create("div", "leaflet-control");
    L.DomEvent.disableClickPropagation(d);
    L.DomEvent.disableScrollPropagation(d);
    // o React troca o botão pelo campo no meio do clique; sem isto o clique chega ao mapa como clique no mapa
    // (no simulador de rompimento, isso marcaria um rompimento)
    L.DomEvent.on(d, "click dblclick contextmenu", L.DomEvent.stopPropagation);
    return d;
  });
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState(false);
  const [ponto, setPonto] = useState<{ lat: number; lon: number; n: number; clicado?: boolean } | null>(null);
  const [copiado, setCopiado] = useState<"" | "coord" | "link">("");

  // clique direito (ou segurar o dedo no celular) em qualquer ponto: pino com a coordenada para copiar
  useMapEvents({
    contextmenu: (e) => {
      setCopiado("");
      setPonto((p) => ({ lat: e.latlng.lat, lon: e.latlng.lng, n: (p?.n ?? 0) + 1, clicado: true }));
    },
  });

  useEffect(() => {
    if (!botao) return;
    const Ctrl = L.Control.extend({ onAdd: () => caixa, onRemove: () => {} });
    const c = new Ctrl({ position: posicao });
    c.addTo(map);
    return () => { c.remove(); };
  }, [map, posicao, caixa, botao]);

  function ir() {
    const r = interpretarLocalizacao(texto);
    if (!r) { setErro(true); return; }
    setErro(false);
    setAberto(false);
    setCopiado("");
    setPonto((p) => ({ lat: r.lat, lon: r.lon, n: (p?.n ?? 0) + 1 }));
    map.flyTo([r.lat, r.lon], Math.min(map.getMaxZoom() || 18, 18), { duration: 0.8 });
  }

  const painel = aberto ? (
    <div className="w-64 rounded-lg border-2 border-black/20 bg-white p-1.5 text-xs shadow" style={{ backgroundClip: "padding-box" }}>
      <div className="flex items-center gap-1">
        <input autoFocus value={texto} onChange={(e) => { setTexto(e.target.value); setErro(false); }}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") ir(); if (e.key === "Escape") setAberto(false); }}
          placeholder="-28.6951, -49.3737" aria-label="Coordenada"
          className={`min-w-0 flex-1 rounded-md border px-2 py-1 outline-none focus:border-indigo-400 ${erro ? "border-red-400" : "border-slate-300"}`} />
        <button type="button" onClick={ir} className="rounded-md bg-indigo-600 px-2 py-1 font-semibold text-white hover:bg-indigo-700">Ir</button>
        <button type="button" onClick={() => setAberto(false)} title="Fechar" className="rounded p-0.5 text-slate-400 hover:text-slate-700"><X className="h-3.5 w-3.5" /></button>
      </div>
      <p className={`mt-1 px-0.5 text-[10px] leading-tight ${erro ? "text-red-600" : "text-slate-500"}`}>
        {erro ? "Não entendi. Ex.: -28.6951, -49.3737 · 28°41'42\"S 49°22'25\"W · Plus Code" : "Lat, long · graus°min'seg\" · Plus Code · link do Google Maps"}
      </p>
      <p className="mt-0.5 px-0.5 text-[10px] leading-tight text-slate-400">Para copiar a coordenada de um ponto: clique com o botão direito no mapa (no celular, segure o dedo).</p>
    </div>
  ) : (
    <button type="button" onClick={() => setAberto(true)} title="Ir para uma coordenada"
      className="flex h-[34px] w-[34px] items-center justify-center rounded-[4px] border-2 border-black/20 bg-white text-slate-700 hover:bg-slate-50" style={{ backgroundClip: "padding-box" }}>
      <LocateFixed className="h-4 w-4" />
    </button>
  );

  return (
    <>
      {botao && createPortal(painel, caixa)}
      {ponto && (
        <Marker key={ponto.n} position={[ponto.lat, ponto.lon]} icon={iconePino} zIndexOffset={5000}
          eventHandlers={{ add: (e) => (e.target as L.Marker).openPopup() }}>
          <Popup>
            <div className="space-y-1.5 text-xs">
              <p className="font-semibold text-slate-800">{ponto.clicado ? "Ponto no mapa" : "Coordenada procurada"}</p>
              <p className="font-mono tabular-nums text-slate-700">{fmt(ponto.lat)}, {fmt(ponto.lon)}</p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700 hover:bg-slate-200"
                  onClick={() => { void navigator.clipboard?.writeText(`${fmt(ponto.lat)}, ${fmt(ponto.lon)}`); setCopiado("coord"); }}>
                  {copiado === "coord" ? "Copiado ✓" : "Copiar coordenada"}
                </button>
                <button type="button" className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700 hover:bg-slate-200"
                  onClick={() => { void navigator.clipboard?.writeText(linkMaps(ponto)); setCopiado("link"); }}>
                  {copiado === "link" ? "Copiado ✓" : "Copiar link do Maps"}
                </button>
                <a href={linkMaps(ponto)} target="_blank" rel="noopener noreferrer"
                  className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-indigo-700 hover:bg-slate-200">Abrir no Maps</a>
                <button type="button" className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-red-600 hover:bg-slate-200" onClick={() => setTimeout(() => setPonto(null), 0)}>Tirar o pino</button>
              </div>
            </div>
          </Popup>
        </Marker>
      )}
    </>
  );
}
