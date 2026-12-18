// =====================
// Exportar a rede (ou só uma PON) em KML: elementos em pastas por tipo e cabos como linhas pelo traçado.
// Gerado no navegador, sem servidor. Clientes não entram (dados pessoais).
// =====================
import { chaveCabo, semCodigo, type CaboRede } from "./cabosRede";
import { portasFinais, type CaixaRede } from "./caixasRede";
import { comprimentoTracado, formatMetros, TIPO_ELEMENTO_LABEL, type TipoElementoRota } from "./rotaOptica";
import { tracadoDoTrecho, type SinalRede } from "./sinalRede";
import { dbmCurto } from "./textoCompleto";

/** Pastas do arquivo, na ordem; o DIO vai com a estação */
const PASTAS: { titulo: string; tipos: TipoElementoRota[]; cor: string }[] = [
  { titulo: "Estações (OLT e DIO)", tipos: ["olt", "dio"], cor: "ff7f3f1e" },
  { titulo: "CEO", tipos: ["ceo"], cor: "ff2a2aa6" },
  { titulo: "CT", tipos: ["ct"], cor: "ff8b5cf6" },
  { titulo: "HUB", tipos: ["hub"], cor: "ff0b9ef5" },
  { titulo: "CTO", tipos: ["cto"], cor: "ff81b910" },
  { titulo: "Prédios", tipos: ["predio"], cor: "ffe9a50e" },
];

/** Texto seguro dentro do XML */
export function xml(s: string | number | undefined): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
const coord = (p: { lat: number; lon: number }) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)},0`;
const dados = (campos: [string, string | number | undefined][]) =>
  `<ExtendedData>${campos.filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `<Data name="${xml(k)}"><value>${xml(v)}</value></Data>`).join("")}</ExtendedData>`;

export interface OpcoesKml {
  caixas: CaixaRede[];
  cabos: CaboRede[];
  sinal: SinalRede;
  /** Rótulo da PON ("OLT1 · PON 0/3/2"): só o que essa PON acende; vazio = rede toda */
  pon?: string;
  /** Nome do documento */
  nome?: string;
}

export function gerarKmlRede({ caixas, cabos, sinal, pon, nome }: OpcoesKml): string {
  const elDe = new Map(caixas.map((c) => [c.chave, c]));
  const pons = (chave: string) => [...(sinal.caixas.get(chave) ?? [])];
  // dBm que chega em cada elemento (o melhor caminho)
  const potDe = new Map<string, number>();
  for (const r of sinal.rotas) r.elementos.forEach((e, k) => {
    const v = k === 0 ? e.potencia_saida : e.potencia_entrada;
    const ch = e.codigo ? `PT:${e.codigo.toUpperCase()}` : "";
    if (ch && v !== undefined && (potDe.get(ch) ?? -99) < v) potDe.set(ch, v);
  });
  const naPon = (chave: string) => !pon || pons(chave).includes(pon);

  // ---------- elementos ----------
  const pastas = PASTAS.map((pa, i) => {
    const els = caixas
      .filter((c) => c.tipo && pa.tipos.includes(c.tipo as TipoElementoRota) && !c.predio_id && c.lat !== undefined && c.lon !== undefined && naPon(c.chave))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
    if (!els.length) return "";
    const marcas = els.map((c) => {
      const spl = c.splitters ?? [];
      const finais = spl.length ? portasFinais(spl) : [];
      const ocupadas = finais.filter((f) => f.porta.status !== "livre").length;
      const cdois = c.tipo === "predio" ? caixas.filter((x) => x.predio_id === c.chave) : [];
      const linhas = [
        `${TIPO_ELEMENTO_LABEL[c.tipo as TipoElementoRota] ?? c.tipo}${c.codigo ? ` · ${c.codigo}` : ""}`,
        pons(c.chave).length ? `PON: ${pons(c.chave).join(", ")}` : "Sem sinal",
        potDe.has(c.chave) ? `Potência: ${dbmCurto(potDe.get(c.chave), true)}` : "",
        spl.length ? `Splitters: ${spl.map((s) => s.relacao).join(" + ")}` : "",
        finais.length ? `Portas: ${ocupadas} ocupada(s) de ${finais.length}` : "",
        ...cdois.map((d) => `${d.nome}${potDe.has(d.chave) ? ` · ${dbmCurto(potDe.get(d.chave), true)}` : ""}${d.splitters?.length ? ` · ${d.splitters.map((s) => s.relacao).join(" + ")}` : ""}`),
      ].filter(Boolean);
      return `<Placemark><name>${xml(c.nome)}</name><styleUrl>#el${i}</styleUrl><description>${xml(linhas.join("\n"))}</description>${dados([
        ["codigo", c.codigo], ["tipo", c.tipo], ["pon", pons(c.chave).join(", ")],
        ["potencia_dbm", potDe.has(c.chave) ? potDe.get(c.chave)!.toFixed(2) : undefined],
        ["splitters", spl.map((s) => s.relacao).join(" + ")],
        ["portas", finais.length || undefined], ["portas_ocupadas", finais.length ? ocupadas : undefined],
        ["cdois", cdois.length ? cdois.map((d) => d.nome).join(" | ") : undefined],
      ])}<Point><coordinates>${coord({ lat: c.lat!, lon: c.lon! })}</coordinates></Point></Placemark>`;
    });
    return `<Folder><name>${xml(pa.titulo)} (${els.length})</name>${marcas.join("")}</Folder>`;
  });

  // ---------- cabos ----------
  const daEstacao = (k: string) => { const t = elDe.get(k)?.tipo; return t === "olt" || t === "dio"; };
  const ponsDoCabo = new Map<string, Set<string>>();
  for (const [key, v] of sinal.trechos) {
    const k = key.replace(/\|[^|]*\|[^|]*$/, ""); // "<cabo>|<fibra>|<trecho>"
    ponsDoCabo.set(k, (ponsDoCabo.get(k) ?? new Set()).add(v.rotulo));
  }
  const linhasCabo = cabos.flatMap((c) => {
    const cam = c.caminho ?? [];
    if (cam.length < 2) return [];
    if (cam.some((k) => elDe.get(k)?.predio_id)) return []; // cabo interno do prédio: sem traçado na rua
    if ((c.capacidade ?? 0) <= 1 && cam.length === 2 && daEstacao(cam[0]) && daEstacao(cam[1])) return []; // cordão da estação
    const k = chaveCabo(c.nome);
    const ponsCabo = [...(ponsDoCabo.get(k) ?? [])];
    if (pon && !ponsCabo.includes(pon)) return [];
    const pts: { lat: number; lon: number }[] = [];
    let metros = 0;
    for (let t = 0; t < cam.length - 1; t++) {
      const tr = tracadoDoTrecho(c, t, elDe);
      metros += c.trechos?.[t]?.metros ?? comprimentoTracado(tr);
      for (const p of tr) { const u = pts[pts.length - 1]; if (!u || u.lat !== p.lat || u.lon !== p.lon) pts.push(p); }
    }
    if (pts.length < 2) return [];
    const est = (c.capacidade ?? 0) >= 48 ? 3 : (c.capacidade ?? 0) >= 12 ? 2 : 1;
    const caminho = cam.map((x) => elDe.get(x)?.nome ?? x).join(" → ");
    return [`<Placemark><name>${xml(semCodigo(c.nome))}</name><styleUrl>#cabo${est}${ponsCabo.length ? "" : "x"}</styleUrl><description>${xml([
      `${c.capacidade ?? "?"} fibras · ${formatMetros(metros)}`, caminho, ponsCabo.length ? `PON: ${ponsCabo.join(", ")}` : "Sem sinal",
    ].join("\n"))}</description>${dados([
      ["codigo", k], ["fibras", c.capacidade], ["metros", Math.round(metros)], ["caminho", caminho], ["pon", ponsCabo.join(", ")],
    ])}<LineString><tessellate>1</tessellate><coordinates>${pts.map(coord).join(" ")}</coordinates></LineString></Placemark>`];
  });

  const estilos = [
    ...PASTAS.map((pa, i) => `<Style id="el${i}"><IconStyle><color>${pa.cor}</color><scale>1.1</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle><LabelStyle><scale>0.8</scale></LabelStyle></Style>`),
    ...[1, 2, 3].flatMap((e) => [
      `<Style id="cabo${e}"><LineStyle><color>ff1e78ff</color><width>${e + 1}</width></LineStyle></Style>`,
      `<Style id="cabo${e}x"><LineStyle><color>ff9ca3af</color><width>${e + 1}</width></LineStyle></Style>`,
    ]),
  ];
  const titulo = nome ?? (pon ? `FibraHub · ${pon}` : "FibraHub · rede");
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(titulo)}</name>${estilos.join("")}${pastas.join("")}${linhasCabo.length ? `<Folder><name>Cabos (${linhasCabo.length})</name>${linhasCabo.join("")}</Folder>` : ""}</Document></kml>
`;
}

/** Nome do arquivo: fibrahub-rede-AAAA-MM-DD.kml ou fibrahub-PON-0-6-2-AAAA-MM-DD.kml */
export function nomeArquivoKml(pon?: string, hoje = new Date()): string {
  const data = hoje.toISOString().slice(0, 10);
  if (!pon) return `fibrahub-rede-${data}.kml`;
  const porta = pon.match(/(\d+\/\d+\/\d+)/)?.[1]?.replace(/\//g, "-") ?? pon.replace(/[^\w-]+/g, "-");
  return `fibrahub-PON-${porta}-${data}.kml`;
}
