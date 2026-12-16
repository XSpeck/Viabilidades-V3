// Cor do cabo no mapa pela quantidade de fibras (a mesma no Mapa da rede e no mapa do técnico)
export const COR_CAPACIDADE: [number, string][] = [
  [1, "#64748b"], [2, "#92400e"], [4, "#f97316"], [6, "#a855f7"], [12, "#16a34a"], [24, "#2563eb"],
  [36, "#0d9488"], [48, "#db2777"], [72, "#ca8a04"], [96, "#4338ca"], [144, "#0f172a"], [288, "#57534e"],
];
export function corCapacidade(n?: number): string {
  if (!n) return "#94a3b8";
  let cor = COR_CAPACIDADE[0][1];
  for (const [c, h] of COR_CAPACIDADE) if (n >= c) cor = h;
  return cor;
}
