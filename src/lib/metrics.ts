import type { Post, Stat } from "./types";

export const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : 0);

export function hasResults(p: Post) {
  return [p.views, p.reach, p.likes, p.comments, p.saves, p.shares, p.clicks].some((v) => typeof v === "number");
}

/** Interação = (gostos + comentários + guardados + partilhas) / alcance (ou visualizações). */
export function engagement(p: Post): number | null {
  const base = num(p.reach) || num(p.views);
  if (!base) return null;
  return ((num(p.likes) + num(p.comments) + num(p.saves) + num(p.shares)) / base) * 100;
}

export function avgEngagement(list: Post[]): number | null {
  const e = list.map(engagement).filter((x): x is number => x !== null);
  return e.length ? e.reduce((a, b) => a + b, 0) / e.length : null;
}

/** Soma do último registo de seguidores por marca e plataforma até uma data. */
export function followersAt(stats: Stat[], date: string): number {
  const m = new Map<string, number>();
  for (const s of [...stats].sort((a, b) => a.date.localeCompare(b.date))) if (s.date <= date) m.set(s.brand_id + "|" + s.platform, num(s.followers));
  return [...m.values()].reduce((a, b) => a + b, 0);
}

export const fmt = (n: number) => new Intl.NumberFormat("pt-PT", { notation: n >= 100000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(n);
export const pct = (n: number) => `${n.toLocaleString("pt-PT", { maximumFractionDigits: 1 })}%`;

/** Cores das séries por plataforma: ordem fixa (paleta categórica validada), a cor segue a plataforma. */
export const PLATFORM_COLOR: Record<string, string> = {
  Instagram: "#257de0",
  Facebook: "#f47230",
  TikTok: "#00b894",
  LinkedIn: "#f2a600",
  YouTube: "#ee7fac",
  Pinterest: "#008a17",
};
export const BAR_COLOR = "#f47230";
