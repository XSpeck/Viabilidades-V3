export interface Cto {
  name: string;
  lat: number;
  lon: number;
  tipo?: "CTO" | "CDOI";
}

export interface RouteResult {
  distance: number;       // metros (rota real ou linha reta)
  distanceWithBuffer: number; // metros + 50m de sobra
  duration: number;       // segundos
  geometry: [number, number][]; // [lat, lon] para Leaflet
  isStraightLine: boolean;
  warningMsg?: string;
}

export interface CtoWithRoute extends Cto {
  straightDistance: number; // linha reta em metros
  route?: RouteResult;
}

// =====================
// Haversine (linha reta)
// =====================
/** O que muda ao trocar a base de CTOs pela de um arquivo novo (comparação por nome) */
export interface DiferencaCtos {
  novas: string[];
  removidas: string[];
  /** mesmo nome, mas mudou de lugar (mais de 10 m) */
  movidas: string[];
  iguais: number;
}

export function compararCtos(atuais: Cto[], novas: Cto[]): DiferencaCtos {
  const porNome = new Map(atuais.map((c) => [c.name, c]));
  const nomesNovos = new Set(novas.map((c) => c.name));
  const d: DiferencaCtos = { novas: [], removidas: [], movidas: [], iguais: 0 };
  for (const c of novas) {
    const antes = porNome.get(c.name);
    if (!antes) d.novas.push(c.name);
    else if (haversineDistance(antes.lat, antes.lon, c.lat, c.lon) > 10) d.movidas.push(c.name);
    else d.iguais++;
  }
  for (const c of atuais) if (!nomesNovos.has(c.name)) d.removidas.push(c.name);
  return d;
}

export function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(2)}km`;
}

// =====================
// Parse KML
// =====================
export function parseCtoKml(kmlText: string): Cto[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(kmlText, "application/xml");
  const placemarks = doc.querySelectorAll("Placemark");
  const ctos: Cto[] = [];

  placemarks.forEach((p) => {
    const name = p.querySelector("name")?.textContent?.trim() ?? "CTO";
    const isCdoi = name.toUpperCase().startsWith("CDOI");

    const coordsEl = p.querySelector("coordinates");
    if (!coordsEl?.textContent) return;

    const parts = coordsEl.textContent.trim().split(",");
    if (parts.length < 2) return;

    const lon = parseFloat(parts[0]);
    const lat = parseFloat(parts[1]);
    if (!isFinite(lat) || !isFinite(lon)) return;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return;

    ctos.push({ name, lat, lon, tipo: isCdoi ? "CDOI" : "CTO" });
  });

  return ctos;
}

// =====================
// Firestore — importar e buscar CTOs
// =====================

const CTOS_DOC = "ctos_data/all";

export async function importCtosToFirestore(
  ctos: Cto[],
  onProgress?: (done: number, total: number) => void,
  importadoPor?: string
): Promise<void> {
  const { db } = await import("./firebase");
  const { doc, setDoc } = await import("firebase/firestore");

  onProgress?.(0, ctos.length);
  await setDoc(doc(db, CTOS_DOC), {
    ctos,
    total: ctos.length,
    atualizado_em: new Date().toISOString(),
    ...(importadoPor ? { importado_por: importadoPor } : {}),
  });
  onProgress?.(ctos.length, ctos.length);
}

// =====================
// Buscar CTOs (Firestore + cache sessionStorage)
// =====================
const SESSION_KEY = "viab_ctos_v3";

export async function getCtosFromFirestore(): Promise<Cto[]> {
  const { db } = await import("./firebase");
  const { doc, getDoc } = await import("firebase/firestore");
  const snap = await getDoc(doc(db, CTOS_DOC));
  if (!snap.exists()) return [];
  return (snap.data().ctos as Cto[]) ?? [];
}

/** Total e última importação (quem e quando) */
export async function infoCtosNoFirestore(): Promise<{ total: number; atualizado_em?: string; importado_por?: string }> {
  const { db } = await import("./firebase");
  const { doc, getDoc } = await import("firebase/firestore");
  const snap = await getDoc(doc(db, CTOS_DOC));
  if (!snap.exists()) return { total: 0 };
  const x = snap.data();
  return { total: (x.total as number) ?? 0, atualizado_em: x.atualizado_em as string | undefined, importado_por: x.importado_por as string | undefined };
}

export async function countCtosInFirestore(): Promise<number> {
  try {
    const cached = sessionStorage.getItem(SESSION_KEY);
    if (cached) {
      const parsed: Cto[] = JSON.parse(cached);
      if (parsed.length > 0) return parsed.length;
    }
  } catch {}
  const { db } = await import("./firebase");
  const { doc, getDoc } = await import("firebase/firestore");
  const snap = await getDoc(doc(db, CTOS_DOC));
  if (!snap.exists()) return 0;
  return (snap.data().total as number) ?? 0;
}

export async function getCtos(): Promise<Cto[]> {
  // Cache de sessão
  try {
    const cached = sessionStorage.getItem(SESSION_KEY);
    if (cached) {
      const parsed: Cto[] = JSON.parse(cached);
      if (parsed.length > 0) return parsed;
    }
  } catch {}

  // Buscar do Firestore
  const ctos = await getCtosFromFirestore();
  if (ctos.length === 0) throw new Error("Nenhuma CTO encontrada. Importe o arquivo KML na página de Administração.");

  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(ctos)); } catch {}
  return ctos;
}

// =====================
// Encontrar CTOs próximas
// =====================
export function findNearestCtos(
  clientLat: number,
  clientLon: number,
  ctos: Cto[],
  radiusM: number
): CtoWithRoute[] {
  return ctos
    .map((cto) => ({
      ...cto,
      straightDistance: haversineDistance(clientLat, clientLon, cto.lat, cto.lon),
    }))
    .filter((c) => c.straightDistance <= radiusM)
    .sort((a, b) => a.straightDistance - b.straightDistance);
}

// =====================
// Rota OSRM (a pé)
// =====================
const ROTA_PE = "https://routing.openstreetmap.de/routed-foot";
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET com nova tentativa quando o servidor pede calma (429: muitos pedidos juntos) */
async function buscarComCalma(url: string, tentativas = 3, ms = 8000): Promise<Response> {
  for (let k = 0; ; k++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
    if (res.status !== 429 || k >= tentativas - 1) return res;
    await espera(700 * (k + 1));
  }
}

/** Rotas já calculadas nesta aba (abrir a mesma viabilidade de novo não pede tudo outra vez) */
const cacheRotas = new Map<string, RouteResult>();
const chaveRota = (a: number, b: number, c: number, d: number) => [a, b, c, d].map((v) => v.toFixed(6)).join(",");

/** Distância a pé do cliente até cada CTO, num pedido só (serviço de tabela) */
export async function distanciasAPe(lat: number, lon: number, alvos: { lat: number; lon: number }[]): Promise<(number | null)[] | null> {
  if (!alvos.length) return [];
  // 1º pelo servidor do site (não depende da rede de quem está usando)
  try {
    const pts = [`${lat},${lon}`, ...alvos.map((a) => `${a.lat},${a.lon}`)].join(";");
    const res = await fetch(`/api/rota-pe?tipo=tabela&pts=${pts}`, { signal: AbortSignal.timeout(25000) });
    if (res.ok) {
      const d = await res.json();
      if (Array.isArray(d.distances)) return d.distances;
    }
  } catch { /* tenta direto */ }
  const coords = [`${lon},${lat}`, ...alvos.map((a) => `${a.lon},${a.lat}`)].join(";");
  try {
    const res = await buscarComCalma(`${ROTA_PE}/table/v1/driving/${coords}?sources=0&annotations=distance`);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.code !== "Ok" || !Array.isArray(data.distances?.[0])) return null;
    return (data.distances[0] as (number | null)[]).slice(1);
  } catch {
    return null;
  }
}

export async function getWalkingRoute(
  startLat: number,
  startLon: number,
  endLat: number,
  endLon: number,
  straightLineM: number
): Promise<RouteResult> {
  // O servidor de demonstração do OSRM só tem o perfil de CARRO (ignora o "foot": respeita contramão);
  // o routing.openstreetmap.de tem o perfil a pé de verdade. O antigo fica só de reserva.
  const chave = chaveRota(startLat, startLon, endLat, endLon);
  const guardada = cacheRotas.get(chave);
  if (guardada) return guardada;
  const coords = `${startLon},${startLat};${endLon},${endLat}`;
  const falhas: string[] = [];
  // 1º pelo servidor do site: ele tenta o OSRM a pé, o Valhalla e o OSRM de demonstração
  let viaSite: { distance: number; duration: number; geometry: [number, number][] } | undefined;
  try {
    const res = await fetch(`/api/rota-pe?tipo=rota&pts=${startLat},${startLon};${endLat},${endLon}`, { signal: AbortSignal.timeout(30000) });
    const d = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(d.geometry) && d.geometry.length >= 2) viaSite = d;
    else falhas.push(`servidor do site: ${d.erro ?? `retornou ${res.status}`}`);
  } catch (e) {
    falhas.push(`servidor do site: ${e instanceof Error ? e.message : "timeout"}`);
  }
  if (viaSite) {
    if (viaSite.distance > straightLineM * 5) {
      return buildStraightLine(startLat, startLon, endLat, endLon, straightLineM, `⚠️ Rota a pé (${formatDistance(viaSite.distance)}) muito longa vs linha reta (${formatDistance(straightLineM)}). Usando linha reta.`);
    }
    const r: RouteResult = { distance: viaSite.distance, distanceWithBuffer: viaSite.distance + 50, duration: viaSite.duration, geometry: viaSite.geometry, isStraightLine: false };
    cacheRotas.set(chave, r);
    return r;
  }
  // reserva: direto do navegador
  const servidores = [
    { nome: "rota a pé (openstreetmap.de)", url: `${ROTA_PE}/route/v1/driving/${coords}?overview=full&geometries=geojson` },
    { nome: "OSRM demo (perfil de carro)", url: `https://router.project-osrm.org/route/v1/foot/${coords}?overview=full&geometries=geojson` },
  ];
  try {
    let route: { distance: number; duration: number; geometry: { coordinates: [number, number][] } } | undefined;
    for (const sv of servidores) {
      try {
        const res = await buscarComCalma(sv.url);
        if (!res.ok) throw new Error(`retornou ${res.status}`);
        const data = await res.json();
        if (data.code !== "Ok" || !data.routes?.length) throw new Error("sem rota");
        route = data.routes[0];
        break;
      } catch (e) {
        falhas.push(`${sv.nome}: ${e instanceof Error ? e.message : "timeout"}`);
      }
    }
    if (!route) throw new Error(falhas.join(" · "));
    const distance: number = route.distance;

    // Verificação de sanidade: se rota > 5x linha reta, provável erro de dado
    let warningMsg: string | undefined;
    if (distance > straightLineM * 5) {
      warningMsg = `⚠️ Rota OSRM (${formatDistance(distance)}) muito longa vs linha reta (${formatDistance(straightLineM)}). Usando linha reta.`;
      return buildStraightLine(startLat, startLon, endLat, endLon, straightLineM, warningMsg);
    }

    // Converter coordenadas GeoJSON [lon, lat] → Leaflet [lat, lon]
    const geometry: [number, number][] = route.geometry.coordinates.map(
      ([lon, lat]: [number, number]) => [lat, lon]
    );

    const r: RouteResult = {
      distance,
      distanceWithBuffer: distance + 50,
      duration: route.duration,
      geometry,
      isStraightLine: false,
    };
    cacheRotas.set(chave, r);
    return r;
  } catch (e) {
    const msg = `⚠️ Rota real indisponível (${e instanceof Error ? e.message : "timeout"}). Distância em linha reta.`;
    return buildStraightLine(startLat, startLon, endLat, endLon, straightLineM, msg);
  }
}

function buildStraightLine(
  startLat: number,
  startLon: number,
  endLat: number,
  endLon: number,
  distance: number,
  warningMsg: string
): RouteResult {
  return {
    distance,
    distanceWithBuffer: distance + 50,
    duration: 0,
    geometry: [[startLat, startLon], [endLat, endLon]],
    isStraightLine: true,
    warningMsg,
  };
}

// =====================
// Calcular rotas em paralelo
// =====================
export async function calculateRoutes(
  clientLat: number,
  clientLon: number,
  ctos: CtoWithRoute[],
  maxCtos = 8,
  /** Quantas ganham o desenho da rota pela rua (as outras ficam só ordenadas) */
  comDesenho = 6,
): Promise<CtoWithRoute[]> {
  let top = ctos.slice(0, maxCtos);
  // 1) um pedido só: a distância pela rua até todas (o servidor público recusa muitos pedidos juntos)
  const dist = await distanciasAPe(clientLat, clientLon, top);
  if (dist) {
    const pela = (i: number) => dist[i] ?? Infinity;
    top = top.map((c, i) => ({ c, i })).sort((a, b) => pela(a.i) - pela(b.i)).map((x) => x.c);
  }
  // 2) o desenho da rota das que vão aparecer, duas por vez
  const n = Math.min(top.length, comDesenho);
  const rotas: (RouteResult | undefined)[] = new Array(top.length).fill(undefined);
  for (let k = 0; k < n; k += 2) {
    const lote = top.slice(k, Math.min(n, k + 2));
    const r = await Promise.allSettled(lote.map((cto) => getWalkingRoute(clientLat, clientLon, cto.lat, cto.lon, cto.straightDistance)));
    r.forEach((x, j) => { if (x.status === "fulfilled") rotas[k + j] = x.value; });
  }
  // só as que ganharam o desenho (pela tabela, as mais perto pela rua): as outras, só com linha reta, passariam na frente
  return top
    .slice(0, n)
    .map((cto, i) => ({ ...cto, route: rotas[i] }))
    .sort((a, b) => {
      const da = a.route?.distance ?? a.straightDistance;
      const db = b.route?.distance ?? b.straightDistance;
      return da - db;
    });
}
