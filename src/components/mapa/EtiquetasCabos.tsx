"use client";

// Etiquetas fixas com o código de cada cabo, em cima do traçado (Mapa da rede e mapa da rota do técnico):
// quem olha bate o código do diagrama com o do mapa e vê para onde o cabo vai.

import { useState } from "react";
import L from "leaflet";
import { Marker, useMap, useMapEvents } from "react-leaflet";
import { codigoDoCabo, semCodigo } from "@/lib/cabosRede";

type LL = [number, number];

export interface ItemEtiqueta {
  pontos: LL[];
  txt: string;
  /** Cor da borda (a do tamanho do cabo) */
  cor: string;
  op?: number;
}

/** Área que a etiqueta não cobre (o ícone de uma caixa), em pixels em volta do ponto */
export interface Obstaculo {
  ll: LL;
  w: number;
  h: number;
  dx?: number;
  dy?: number;
}

/** O texto da etiqueta: o código do cabo ou, sem código, o nome encurtado */
export function textoEtiquetaCabo(nome: string): string {
  const cod = codigoDoCabo(nome);
  if (cod) return cod;
  const n = semCodigo(nome);
  return n.length > 16 ? `${n.slice(0, 15)}…` : n;
}

/** Ponto a uma fração do comprimento do traçado (0,5 = meio), medido pelo comprimento e não pelo número de pontos */
export function pontoNaLinha(pts: LL[], fr: number): LL | null {
  if (!pts.length) return null;
  if (pts.length === 1) return pts[0];
  const k = Math.cos((pts[0][0] * Math.PI) / 180);
  const seg = pts.slice(1).map((b, i) => Math.hypot(b[0] - pts[i][0], (b[1] - pts[i][1]) * k));
  let falta = seg.reduce((x, y) => x + y, 0) * fr;
  for (let i = 0; i < seg.length; i++) {
    if (falta <= seg[i] || i === seg.length - 1) {
      const t = seg[i] ? Math.min(1, falta / seg[i]) : 0;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
    }
    falta -= seg[i];
  }
  return null;
}

// do meio para as pontas, de 5 em 5%: com zoom bem perto, o meio de um trecho longo fica fora da tela
const FRACOES = [0.5, ...Array.from({ length: 9 }, (_, i) => [0.45 - i * 0.05, 0.55 + i * 0.05]).flat()];
const H = 17;

const icone = (texto: string, cor: string, dy: number, opacidade: number) => {
  const esc = texto.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
  return L.divIcon({
    className: "",
    iconSize: [0, 0],
    html: `<div style="position:absolute;left:0;top:${dy}px;transform:translate(-50%,-50%);white-space:nowrap;opacity:${opacidade};font:700 10px/1 ui-monospace,monospace;color:#0f172a;background:#fff;border:2px solid ${cor};border-radius:4px;padding:2px 4px;box-shadow:0 1px 2px rgba(0,0,0,.35);pointer-events:none">${esc}</div>`,
  });
};

/**
 * Cada etiqueta procura, ao longo do próprio cabo, um lugar que não cubra outra etiqueta nem uma caixa (refeito a cada
 * zoom). Sem lugar livre: `empilhar` desce abaixo da que está no caminho; senão a etiqueta fica de fora (rede cheia).
 * `soNaTela` só põe as que caem na parte visível do mapa (rede grande), tirando `margem` em pixels (botões por cima do
 * mapa); `zoomMin` esconde todas abaixo desse zoom.
 */
export default function EtiquetasCabos({ itens, obstaculos = [], empilhar = true, soNaTela = false, zoomMin = 0, margem }: {
  itens: ItemEtiqueta[];
  obstaculos?: Obstaculo[];
  empilhar?: boolean;
  soNaTela?: boolean;
  zoomMin?: number;
  margem?: { cima?: number; baixo?: number; esq?: number; dir?: number };
}) {
  const map = useMap();
  const [, refazer] = useState(0);
  const mudou = () => refazer((n) => n + 1);
  useMapEvents({ zoomend: mudou, resize: mudou, moveend: () => { if (soNaTela) mudou(); } });
  if (map.getZoom() < zoomMin) return null;
  const tam = map.getSize();
  const m = { cima: 0, baixo: 0, esq: 0, dir: 0, ...margem };
  const naTela = (x: number, y: number) => x >= m.esq + 40 && y >= m.cima + 10 && x <= tam.x - m.dir - 40 && y <= tam.y - m.baixo - 10;
  const caixas: { x: number; y: number; w: number; h: number }[] = [];
  for (const o of obstaculos) {
    const p = map.latLngToContainerPoint(o.ll);
    if (!soNaTela || naTela(p.x, p.y)) caixas.push({ x: p.x + (o.dx ?? 0), y: p.y + (o.dy ?? 0), w: o.w, h: o.h });
  }
  const bate = (c: { x: number; y: number; w: number; h: number }) => caixas.some((o) => Math.abs(o.x - c.x) * 2 < o.w + c.w && Math.abs(o.y - c.y) * 2 < o.h + c.h);
  const postos: { ll: LL; dy: number; it: ItemEtiqueta }[] = [];
  for (const it of itens) {
    const w = it.txt.length * 6.2 + 12;
    let livre: { ll: LL; x: number; y: number } | null = null;
    let primeiro: { ll: LL; x: number; y: number } | null = null;
    for (const fr of FRACOES) {
      const ll = pontoNaLinha(it.pontos, fr);
      if (!ll) break;
      const p = map.latLngToContainerPoint(ll);
      if (soNaTela && !naTela(p.x, p.y)) continue;
      primeiro ??= { ll, x: p.x, y: p.y };
      if (!bate({ x: p.x, y: p.y, w, h: H })) { livre = { ll, x: p.x, y: p.y }; break; }
    }
    let dy = 0;
    if (!livre) {
      if (!empilhar || !primeiro) continue;
      livre = primeiro;
      while (dy < H * 8 && bate({ x: livre.x, y: livre.y + dy, w, h: H })) dy += H;
    }
    caixas.push({ x: livre.x, y: livre.y + dy, w, h: H });
    postos.push({ ll: livre.ll, dy, it });
  }
  return (
    <>
      {postos.map(({ ll, dy, it }, i) => (
        <Marker key={i} position={ll} icon={icone(it.txt, it.cor, dy, it.op ?? 1)} interactive={false} zIndexOffset={500} />
      ))}
    </>
  );
}
