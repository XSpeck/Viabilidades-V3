// =====================
// Rota a pé pelo servidor do site: o navegador do auditor não fala direto com os serviços de rota
// (rede da empresa, bloqueador ou lentidão derrubavam o pedido e a rota caía na linha reta).
// Tenta, em ordem: OSRM a pé (openstreetmap.de), Valhalla pedestre (openstreetmap.de) e o OSRM de demonstração.
//   GET /api/rota-pe?tipo=rota&pts=lat,lon;lat,lon        → { distance, duration, geometry: [lat, lon][], fonte }
//   GET /api/rota-pe?tipo=tabela&pts=lat,lon;lat,lon;...  → { distances: (number | null)[] } (do 1º ponto até cada um dos outros)
// =====================
export const runtime = "nodejs";
export const maxDuration = 30;

type Pt = { lat: number; lon: number };
const UA = { "User-Agent": "Viabilidades-V3/1.0 rota-a-pe" };

function lerPontos(s: string | null): Pt[] | null {
  if (!s) return null;
  const pts = s.split(";").map((p) => {
    const [lat, lon] = p.split(",").map(Number);
    return { lat, lon };
  });
  if (pts.length < 2 || pts.length > 16) return null;
  if (pts.some((p) => !Number.isFinite(p.lat) || !Number.isFinite(p.lon) || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180)) return null;
  return pts;
}

async function json(url: string, ms = 9000) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms), cache: "no-store" });
  if (!res.ok) throw new Error(`retornou ${res.status}`);
  return res.json();
}

/** Polyline do Valhalla (precisão 6) → [lat, lon][] */
function decodificar6(s: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0, lat = 0, lon = 0;
  const um = () => {
    let r = 0, sh = 0, b: number;
    do { b = s.charCodeAt(i++) - 63; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20);
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  while (i < s.length) { lat += um(); lon += um(); out.push([lat / 1e6, lon / 1e6]); }
  return out;
}

const osrmCoords = (pts: Pt[]) => pts.map((p) => `${p.lon},${p.lat}`).join(";");

async function rota(pts: Pt[]) {
  const [a, b] = pts;
  const falhas: string[] = [];
  const tentar = async <T>(nome: string, f: () => Promise<T>) => {
    try { return await f(); } catch (e) { falhas.push(`${nome}: ${e instanceof Error ? e.message : "falhou"}`); return null; }
  };
  const osrm = (base: string) => async () => {
    const d = await json(`${base}/${osrmCoords([a, b])}?overview=full&geometries=geojson`);
    if (d.code !== "Ok" || !d.routes?.length) throw new Error("sem rota");
    const r = d.routes[0];
    return { distance: r.distance as number, duration: r.duration as number, geometry: (r.geometry.coordinates as [number, number][]).map(([lo, la]) => [la, lo] as [number, number]) };
  };
  const r1 = await tentar("OSRM a pé", osrm("https://routing.openstreetmap.de/routed-foot/route/v1/driving"));
  if (r1) return { ...r1, fonte: "osrm-pe" };
  const r2 = await tentar("Valhalla pedestre", async () => {
    const q = encodeURIComponent(JSON.stringify({ locations: [a, b].map((p) => ({ lat: p.lat, lon: p.lon })), costing: "pedestrian", units: "kilometers" }));
    const d = await json(`https://valhalla1.openstreetmap.de/route?json=${q}`);
    const leg = d.trip?.legs?.[0];
    if (!leg?.shape) throw new Error("sem rota");
    return { distance: Math.round((d.trip.summary.length as number) * 1000), duration: d.trip.summary.time as number, geometry: decodificar6(leg.shape) };
  });
  if (r2) return { ...r2, fonte: "valhalla" };
  const r3 = await tentar("OSRM demo", osrm("https://router.project-osrm.org/route/v1/foot"));
  if (r3) return { ...r3, fonte: "osrm-demo" };
  throw new Error(falhas.join(" · "));
}

async function tabela(pts: Pt[]) {
  try {
    const d = await json(`https://routing.openstreetmap.de/routed-foot/table/v1/driving/${osrmCoords(pts)}?sources=0&annotations=distance`);
    if (d.code === "Ok" && Array.isArray(d.distances?.[0])) return (d.distances[0] as (number | null)[]).slice(1);
  } catch { /* tenta o Valhalla */ }
  const q = encodeURIComponent(JSON.stringify({ sources: [pts[0]], targets: pts.slice(1), costing: "pedestrian", units: "kilometers" }));
  const d = await json(`https://valhalla1.openstreetmap.de/sources_to_targets?json=${q}`);
  const linha = d.sources_to_targets?.[0];
  if (!Array.isArray(linha)) throw new Error("sem tabela");
  return linha.map((c: { distance: number | null }) => (c.distance == null ? null : Math.round(c.distance * 1000)));
}

export async function GET(req: Request) {
  const u = new URL(req.url);
  const pts = lerPontos(u.searchParams.get("pts"));
  if (!pts) return Response.json({ erro: "pontos inválidos" }, { status: 400 });
  try {
    if (u.searchParams.get("tipo") === "tabela") return Response.json({ distances: await tabela(pts) }, { headers: { "Cache-Control": "public, max-age=86400" } });
    return Response.json(await rota(pts), { headers: { "Cache-Control": "public, max-age=86400" } });
  } catch (e) {
    return Response.json({ erro: e instanceof Error ? e.message : "falhou" }, { status: 502 });
  }
}
