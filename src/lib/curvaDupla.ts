// Fusão no Diagrama com a cor das duas fibras: parte o traço em dois no protetor da emenda, para pintar cada metade.

/**
 * Parte o caminho de uma fusão no meio e devolve as duas metades (a que começa o traço e a que termina).
 * Aceita "M a C c1, c2, b" (solta) e "M a C c1, c2, p L q C c1, c2, b" (pela bandeja: o meio é o do slot).
 */
export function partirNoMeio(d: string): [string, string] | null {
  const n = d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi)?.map(Number);
  if (n?.length === 16) {
    const mx = (n[6] + n[8]) / 2, my = (n[7] + n[9]) / 2;
    return [
      `M${n[0]} ${n[1]} C ${n[2]} ${n[3]}, ${n[4]} ${n[5]}, ${n[6]} ${n[7]} L ${mx} ${my}`,
      `M${mx} ${my} L ${n[8]} ${n[9]} C ${n[10]} ${n[11]}, ${n[12]} ${n[13]}, ${n[14]} ${n[15]}`,
    ];
  }
  if (n?.length !== 8) return null;
  // De Casteljau em t = 0,5: as duas metades desenham exatamente a mesma curva
  const meio = (p: number[], q: number[]) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const a = [n[0], n[1]], c1 = [n[2], n[3]], c2 = [n[4], n[5]], b = [n[6], n[7]];
  const p = meio(a, c1), q = meio(c1, c2), r = meio(c2, b), s = meio(p, q), t = meio(q, r), m = meio(s, t);
  return [`M${a.join(" ")} C ${p.join(" ")}, ${s.join(" ")}, ${m.join(" ")}`, `M${m.join(" ")} C ${t.join(" ")}, ${r.join(" ")}, ${b.join(" ")}`];
}
