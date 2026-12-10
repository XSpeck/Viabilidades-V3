"use client";

import IrParaCoordenada from "@/components/mapa/IrParaCoordenada";
import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { DemandaRede, PrioridadeDemanda } from "@/types";
import { interpretarLocalizacao } from "@/lib/localizacao";
import { haQuanto, listarPosicoes, posicoesNoMapa, type PosicaoTecnico } from "@/lib/posicoesTecnico";
import { corTecnicoHex } from "./constantes";

const REFERENCE_LAT = -28.6775;
const REFERENCE_LON = -49.3696;

const SEM_TECNICO = "Sem técnico";
const COR_SEM_TECNICO = "#9ca3af";
const corDe = (t: string) => (t === SEM_TECNICO ? COR_SEM_TECNICO : corTecnicoHex(t));
const tecnicosDe = (d: DemandaRede) => (d.tecnicos.length ? d.tecnicos : [SEM_TECNICO]);

const PRIORIDADE_SIZE: Record<PrioridadeDemanda, number> = {
  baixa: 10, media: 13, alta: 16, urgente: 20,
};

const PRIORIDADE_LABEL: Record<PrioridadeDemanda, string> = {
  baixa: "Baixa", media: "Média", alta: "Alta", urgente: "Urgente",
};

const STATUS_LABEL: Record<string, string> = {
  aberta: "Aberta", agendada: "Agendada", em_andamento: "Em andamento", concluida: "Concluída",
};

// ─── Helpers ──────────────────────────────────────────────────────
function decode(local: string): { lat: number; lon: number } | null {
  const lido = interpretarLocalizacao(local);
  if (lido) return { lat: lido.lat, lon: lido.lon };
  try {
    // lat,lon direto
    const m = local.trim().match(/^(-?\d+\.?\d*),\s*(-?\d+\.?\d*)$/);
    if (m) return { lat: parseFloat(m[1]), lon: parseFloat(m[2]) };
    // Plus Code
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { OpenLocationCode } = require("open-location-code");
    const olc   = new OpenLocationCode();
    const upper = local.trim().toUpperCase();
    const full  = olc.isFull(upper) ? upper : olc.recoverNearest(upper, REFERENCE_LAT, REFERENCE_LON);
    const d     = olc.decode(full);
    return { lat: (d.latitudeLo + d.latitudeHi) / 2, lon: (d.longitudeLo + d.longitudeHi) / 2 };
  } catch { return null; }
}

function makeIcon(color: string, size: number): L.DivIcon {
  return L.divIcon({
    className: "",
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2.5px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.35)"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2 + 4)],
  });
}

/** Técnico no mapa: gota com a inicial, na cor dele; apagada quando a posição já é velha */
function iconeTecnico(color: string, nome: string, recente: boolean): L.DivIcon {
  const letra = (nome.trim()[0] ?? "?").toUpperCase();
  return L.divIcon({
    className: "",
    html: `<div style="width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${recente ? color : "#9ca3af"};border:2.5px solid white;box-shadow:0 2px 8px rgba(0,0,0,.45);opacity:${recente ? 1 : 0.75};display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);color:white;font:700 13px system-ui">${letra}</span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
  });
}

interface Pin { demanda: DemandaRede; lat: number; lon: number; }

function FitBounds({ pins }: { pins: Pin[] }) {
  const map = useMap();
  useEffect(() => {
    if (pins.length === 0) return;
    if (pins.length === 1) { map.setView([pins[0].lat, pins[0].lon], 15); return; }
    map.fitBounds(
      L.latLngBounds(pins.map((p) => [p.lat, p.lon] as [number, number])),
      { padding: [40, 40] },
    );
  }, [pins, map]);
  return null;
}

// ─── Componente principal ─────────────────────────────────────────
export default function DemandasMap({ demandas, onAbrir }: { demandas: DemandaRede[]; onAbrir?: (id: string) => void }) {
  const [satellite, setSatellite]   = useState(false);
  const [hidden, setHidden]         = useState<Set<string>>(new Set());
  // Onde cada técnico estava da última vez que abriu a tela Campo. Lê uma vez ao abrir o mapa e quando pedem (banco gratuito)
  const [posicoes, setPosicoes]     = useState<PosicaoTecnico[]>([]);
  const [lidoEm, setLidoEm]         = useState(0);
  const [lendo, setLendo]           = useState(false);
  const lerPosicoes = () => {
    setLendo(true);
    listarPosicoes().then((ps) => { setPosicoes(ps); setLidoEm(Date.now()); }).catch((e) => console.warn("Não deu para ler a posição dos técnicos (publique a regra posicoes_tecnico):", e)).finally(() => setLendo(false));
  };
  useEffect(() => {
    let vivo = true;
    listarPosicoes().then((ps) => { if (vivo) { setPosicoes(ps); setLidoEm(Date.now()); } }).catch((e) => console.warn("Não deu para ler a posição dos técnicos (publique a regra posicoes_tecnico):", e));
    return () => { vivo = false; };
  }, []);
  const tecnicosNoMapa = posicoesNoMapa(posicoes, lidoEm);

  const allPins: Pin[] = demandas
    .filter((d) => !!d.local)
    .flatMap((d) => {
      const geo = decode(d.local!);
      return geo ? [{ demanda: d, ...geo }] : [];
    });

  const semLocal   = demandas.filter((d) => !d.local).length;
  const visible    = allPins.filter((p) => tecnicosDe(p.demanda).some((t) => !hidden.has(t)));
  const tecnicosPresentes = Array.from(new Set(demandas.flatMap(tecnicosDe))).sort((a, b) => (a === SEM_TECNICO ? 1 : b === SEM_TECNICO ? -1 : a.localeCompare(b)));

  function toggle(tec: string) {
    setHidden((prev) => {
      const next = new Set(prev);
      next.has(tec) ? next.delete(tec) : next.add(tec);
      return next;
    });
  }

  return (
    <div className="space-y-3">

      {/* Legenda / filtro por técnico */}
      <div className="flex flex-wrap items-start gap-2">
        <div className="flex flex-wrap gap-2 flex-1">
          {tecnicosPresentes.map((tec) => {
            const count = allPins.filter((p) => tecnicosDe(p.demanda).includes(tec)).length;
            const off   = hidden.has(tec);
            return (
              <button key={tec} onClick={() => toggle(tec)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                  off ? "opacity-40 bg-gray-50 border-gray-200 text-gray-400"
                      : "bg-white border-gray-300 text-gray-700 shadow-sm hover:shadow-md"
                }`}>
                <span className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ background: corDe(tec) }} />
                {tec}
                <span className="px-1.5 py-0.5 rounded-full text-xs bg-gray-100 text-gray-500 font-bold">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Legenda de tamanho + toggle satélite */}
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs text-gray-400 hidden sm:flex items-center gap-2">
            {(["baixa", "media", "alta", "urgente"] as PrioridadeDemanda[]).map((p) => (
              <span key={p} className="flex items-center gap-1">
                <span className="rounded-full bg-gray-400 inline-block"
                  style={{ width: PRIORIDADE_SIZE[p], height: PRIORIDADE_SIZE[p] }} />
                <span className="capitalize">{p}</span>
              </span>
            ))}
          </span>
          <button onClick={lerPosicoes} disabled={lendo} title="Onde cada técnico estava da última vez que abriu a tela Campo. Clique para atualizar."
            className="px-3 py-1.5 rounded-full text-xs font-semibold border bg-white text-gray-600 border-gray-300 hover:bg-gray-50 disabled:opacity-50">
            {lendo ? "Atualizando…" : `Técnicos no mapa (${tecnicosNoMapa.length}) ↻`}
          </button>
          <button onClick={() => setSatellite((s) => !s)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              satellite ? "bg-gray-800 text-white border-gray-800"
                        : "bg-white text-gray-600 border-gray-300 hover:bg-gray-50"
            }`}>
            {satellite ? "🗺️ Mapa" : "🛰️ Satélite"}
          </button>
        </div>
      </div>

      {tecnicosNoMapa.length > 0 && (
        <p className="text-xs text-gray-500">
          <b>Gota com a inicial</b> = onde o técnico estava da última vez com a tela Campo aberta (passe o mouse para ver há quanto tempo). <b>Cinza</b> = há mais de 30 minutos, pode não estar mais lá.
        </p>
      )}

      {/* Aviso demandas sem localização */}
      {semLocal > 0 && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          ⚠️ {semLocal} demanda(s) sem localização cadastrada não aparecem no mapa.
        </p>
      )}

      {/* Estado vazio */}
      {allPins.length === 0 && tecnicosNoMapa.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <p className="text-3xl mb-2">📍</p>
          <p className="text-sm">Nenhuma demanda com localização cadastrada.</p>
        </div>
      ) : (
        <div className="relative z-0 isolate rounded-xl overflow-hidden border shadow-sm" style={{ height: 500 }}>
          <MapContainer
            center={[REFERENCE_LAT, REFERENCE_LON]}
            zoom={13}
            style={{ height: "100%", width: "100%" }}
            zoomControl>
            <IrParaCoordenada />

            {satellite ? (
              <TileLayer
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                attribution="Esri World Imagery"
              />
            ) : (
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='&copy; <a href="https://www.openstreetmap.org">OpenStreetMap</a>'
              />
            )}

            <FitBounds pins={visible} />

            {tecnicosNoMapa.map((t) => (
              <Marker key={`tec-${t.uid}`} position={[t.lat, t.lon]} icon={iconeTecnico(corTecnicoHex(t.nome), t.nome, t.recente)} zIndexOffset={1000}>
                <Tooltip direction="top" offset={[0, -30]}>{t.nome} · {haQuanto(t.quando, lidoEm)}</Tooltip>
                <Popup>
                  <div style={{ fontFamily: "inherit", fontSize: 12 }}>
                    <p style={{ fontWeight: 700, fontSize: 14, marginBottom: 2 }}>{t.nome}</p>
                    <p>Visto aqui {haQuanto(t.quando, lidoEm)}{t.precisao ? ` · margem de ${t.precisao} m` : ""}</p>
                    <p style={{ color: "#6b7280" }}>Última posição com a tela Campo aberta{t.recente ? "" : " (pode não estar mais aqui)"}.</p>
                  </div>
                </Popup>
              </Marker>
            ))}

            {visible.map((p) => {
              const color = corDe(tecnicosDe(p.demanda)[0]);
              const size  = PRIORIDADE_SIZE[p.demanda.prioridade];
              return (
                <Marker key={p.demanda.id} position={[p.lat, p.lon]} icon={makeIcon(color, size)}>
                  <Popup>
                    <div style={{ minWidth: 190, fontFamily: "inherit" }}>
                      <p style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>{p.demanda.tipo}</p>
                      <p style={{ color: "#6b7280", fontSize: 12, marginBottom: 8, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical" }}>{p.demanda.descricao}</p>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                        <span style={{
                          width: 10, height: 10, borderRadius: "50%",
                          background: color, display: "inline-block", flexShrink: 0,
                        }} />
                        <strong style={{ fontSize: 13 }}>{tecnicosDe(p.demanda).join(", ")}</strong>
                      </div>
                      {p.demanda.bairro && (
                        <p style={{ fontSize: 12, marginBottom: 2 }}>
                          📍 <strong>{p.demanda.bairro}</strong>
                        </p>
                      )}
                      <p style={{ fontSize: 12, marginBottom: 2 }}>
                        Prioridade: <strong>{PRIORIDADE_LABEL[p.demanda.prioridade]}</strong>
                      </p>
                      <p style={{ fontSize: 12, marginBottom: 2 }}>
                        Status: <strong>{STATUS_LABEL[p.demanda.status] ?? p.demanda.status}</strong>
                      </p>
                      {p.demanda.data_agendamento && (
                        <p style={{ fontSize: 12 }}>
                          Agendado: <strong>
                            {new Date(p.demanda.data_agendamento + "T12:00:00").toLocaleDateString("pt-BR")}
                            {" — "}{p.demanda.periodo_agendamento}
                          </strong>
                        </p>
                      )}
                      {onAbrir && (
                        <button type="button" onClick={() => onAbrir(p.demanda.id)}
                          style={{ marginTop: 8, width: "100%", background: "#4f46e5", color: "white", border: "none", borderRadius: 6, padding: "5px 0", fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                          Abrir na lista
                        </button>
                      )}
                    </div>
                  </Popup>
                </Marker>
              );
            })}
          </MapContainer>
        </div>
      )}
    </div>
  );
}
