/** Vector math helpers. All stores/providers share these. */

export function dot(a: number[], b: number[]): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += (a[i] as number) * (b[i] as number);
  return s;
}

export function norm(a: number[]): number {
  return Math.sqrt(dot(a, a));
}

/** L2-normalise so cosine similarity reduces to a dot product. */
export function l2normalize(a: number[]): number[] {
  const n = norm(a);
  return n === 0 ? a.slice() : a.map((v) => v / n);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const d = norm(a) * norm(b);
  return d === 0 ? 0 : dot(a, b) / d;
}
