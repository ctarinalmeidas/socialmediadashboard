/**
 * Testes estatísticos para a Analítica e a Visão geral (método das skills statistical-analysis e validate-data).
 * Tudo a partir das publicações recolhidas; sem amostra suficiente devolve null em vez de uma conclusão.
 * - Grupos (formato, pilar): mediana do grupo face à das restantes publicações e teste de Mann-Whitney
 *   (não assume distribuição normal; as interações nas redes são muito assimétricas).
 * - Tendência: regressão linear do logaritmo das interações ao longo do tempo (variação por semana).
 * - Fora do normal: desvio robusto face à mediana (MAD) no logaritmo das interações.
 */
import { cumulativeStdNormalProbability, linearRegression, median, medianAbsoluteDeviation, sampleCorrelation } from "simple-statistics";

export type Verdict = "confirmado" | "provavel" | "acaso";
const verdictOf = (p: number): Verdict => (p < 0.05 ? "confirmado" : p < 0.2 ? "provavel" : "acaso");

/** Mann-Whitney U, bilateral, aproximação normal com correção de empates. Precisa de 3 ou mais em cada lado. */
export function mannWhitney(a: number[], b: number[]): number | null {
  const n1 = a.length, n2 = b.length;
  if (n1 < 3 || n2 < 3) return null;
  const all = [...a.map((v) => ({ v, g: 0 })), ...b.map((v) => ({ v, g: 1 }))].sort((x, y) => x.v - y.v);
  const ranks = new Array<number>(all.length);
  let ties = 0;
  for (let i = 0; i < all.length; ) {
    let j = i;
    while (j + 1 < all.length && all[j + 1].v === all[i].v) j++;
    const r = (i + j + 2) / 2;
    for (let k = i; k <= j; k++) ranks[k] = r;
    const t = j - i + 1;
    ties += t * t * t - t;
    i = j + 1;
  }
  const r1 = all.reduce((s, x, i) => (x.g === 0 ? s + ranks[i] : s), 0);
  const u = r1 - (n1 * (n1 + 1)) / 2;
  const mu = (n1 * n2) / 2;
  const n = n1 + n2;
  const sigma = Math.sqrt(((n1 * n2) / 12) * (n + 1 - ties / (n * (n - 1))));
  if (!sigma) return 1;
  const z = (Math.abs(u - mu) - 0.5) / sigma;
  return Math.min(1, 2 * (1 - cumulativeStdNormalProbability(Math.max(0, z))));
}

export interface GroupTest { name: string; n: number; ratio: number; p: number; verdict: Verdict }

/** Cada grupo face às restantes publicações do período. Só grupos com 3 ou mais publicações e 3 ou mais fora. */
export function compareGroups(items: { key: string; value: number }[]): GroupTest[] {
  const all = items.map((x) => x.value);
  if (all.length < 6) return [];
  const base = median(all);
  if (!(base > 0)) return [];
  const keys = [...new Set(items.map((x) => x.key))];
  const out: GroupTest[] = [];
  for (const k of keys) {
    const g = items.filter((x) => x.key === k).map((x) => x.value);
    const rest = items.filter((x) => x.key !== k).map((x) => x.value);
    const p = mannWhitney(g, rest);
    if (p === null) continue;
    out.push({ name: k, n: g.length, ratio: median(g) / base, p, verdict: verdictOf(p) });
  }
  return out.sort((a, b) => b.ratio - a.ratio);
}

export interface Trend { weekly: number; n: number; p: number; verdict: Verdict; line: [number, number] }

/** Variação semanal das interações por publicação (regressão no logaritmo). Precisa de 8 publicações em 3 ou mais dias diferentes. */
export function trend(points: { day: number; value: number }[]): Trend | null {
  if (points.length < 8 || new Set(points.map((p) => p.day)).size < 3) return null;
  const xy = points.map((p) => [p.day, Math.log1p(Math.max(0, p.value))] as [number, number]);
  const { m, b } = linearRegression(xy);
  const r = sampleCorrelation(xy.map((x) => x[0]), xy.map((x) => x[1]));
  const n = xy.length;
  const t = Math.abs(r) >= 1 ? Infinity : Math.abs(r) * Math.sqrt((n - 2) / (1 - r * r));
  const p = isFinite(t) ? 2 * (1 - cumulativeStdNormalProbability(t)) : 0;
  return { weekly: (Math.exp(m * 7) - 1) * 100, n, p, verdict: verdictOf(p), line: [m, b] };
}

/** Publicações muito acima ou abaixo do habitual: |z robusto| ≥ 3,5 no logaritmo das interações. Precisa de 8 publicações. */
export function unusual<T>(list: T[], value: (x: T) => number): { item: T; z: number; ratio: number }[] {
  if (list.length < 8) return [];
  const logs = list.map((x) => Math.log1p(Math.max(0, value(x))));
  const med = median(logs), mad = medianAbsoluteDeviation(logs);
  const base = median(list.map(value));
  if (!mad || !(base > 0)) return [];
  return list
    .map((item, i) => ({ item, z: (0.6745 * (logs[i] - med)) / mad, ratio: value(item) / base }))
    .filter((x) => Math.abs(x.z) >= 3.5)
    .sort((a, b) => b.z - a.z);
}

/** Semanas sem nenhuma publicação no período (regularidade, da skill social-media-audit). */
export function emptyWeeks(dates: string[], from: string, to: string): number {
  const t0 = Date.parse(`${from}T12:00:00Z`), t1 = Date.parse(`${to}T12:00:00Z`);
  const weeks = Math.floor((t1 - t0) / (7 * 86400000));
  if (weeks < 2) return 0;
  let empty = 0;
  for (let w = 0; w < weeks; w++) {
    const a = t0 + w * 7 * 86400000, b = a + 7 * 86400000;
    if (!dates.some((d) => { const t = Date.parse(`${d}T12:00:00Z`); return t >= a && t < b; })) empty++;
  }
  return empty;
}

/**
 * Mann-Whitney por estratos (van Elteren), bilateral. Cada publicação só se compara com as do mesmo estrato (a mesma rede e a mesma
 * altura), para uma rede maior ou um mês mais forte não passarem por mérito do conteúdo. A variância vem da permutação dentro de cada
 * estrato, por isso os empates já estão contados. `used` = publicações do grupo com alguém com quem comparar.
 */
export function stratifiedRank(items: { value: number; inGroup: boolean; stratum: string }[]): { p: number; z: number; used: number } | null {
  const strata = new Map<string, { value: number; inGroup: boolean }[]>();
  for (const x of items) strata.set(x.stratum, [...(strata.get(x.stratum) ?? []), x]);
  let diff = 0, variance = 0, used = 0;
  for (const l of strata.values()) {
    const n = l.length, k = l.filter((x) => x.inGroup).length;
    if (!k || k === n) continue;
    const sorted = l.map((x) => x.value).sort((a, b) => a - b);
    const rank = (v: number) => (sorted.indexOf(v) + sorted.lastIndexOf(v)) / 2 + 1;
    const ranks = l.map((x) => rank(x.value)), mean = (n + 1) / 2, w = 1 / (n + 1);
    const s2 = ranks.reduce((s, r) => s + (r - mean) ** 2, 0) / (n - 1);
    diff += w * l.reduce((s, x, i) => (x.inGroup ? s + ranks[i] - mean : s), 0);
    variance += w * w * ((k * (n - k)) / n) * s2;
    used += k;
  }
  if (!variance) return null;
  const z = diff / Math.sqrt(variance);
  return { p: Math.min(1, 2 * (1 - cumulativeStdNormalProbability(Math.abs(z)))), z, used };
}

/** Benjamini-Hochberg: com muitos testes ao mesmo tempo alguns dão positivo por acaso; `q` é o valor p já corrigido por isso. */
export function falseDiscovery(ps: number[]): number[] {
  const order = ps.map((p, i) => [p, i] as const).sort((a, b) => b[0] - a[0]);
  const out = new Array<number>(ps.length);
  let min = 1;
  order.forEach(([p, i], k) => { min = Math.min(min, (p * ps.length) / (ps.length - k)); out[i] = min; });
  return out;
}
