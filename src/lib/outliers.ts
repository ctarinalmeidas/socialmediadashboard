/**
 * Publicações fora do normal: comparadas com a própria conta (não com as outras),
 * para uma conta pequena não ficar sempre atrás de uma grande.
 * Regra: pelo menos 2,5× a mediana de interações da conta, com 6 ou mais publicações para comparar.
 */
import type { CompetitorPost } from "./types";

export const interactions = (p: Pick<CompetitorPost, "likes" | "comments" | "shares">) => (p.likes ?? 0) + (p.comments ?? 0) + (p.shares ?? 0);

function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export interface Scored { post: CompetitorPost; total: number; median: number; ratio: number }

export function scorePosts(posts: CompetitorPost[]): Scored[] {
  const byAccount = new Map<string, CompetitorPost[]>();
  for (const p of posts) {
    const k = `${p.competitor_id}|${p.platform}`;
    byAccount.set(k, [...(byAccount.get(k) ?? []), p]);
  }
  const out: Scored[] = [];
  for (const list of byAccount.values()) {
    const med = median(list.map(interactions));
    for (const p of list) {
      const total = interactions(p);
      out.push({ post: p, total, median: med, ratio: list.length >= 6 && med > 0 ? total / med : 0 });
    }
  }
  return out;
}

export function outliers(posts: CompetitorPost[], min = 2.5): Scored[] {
  return scorePosts(posts).filter((s) => s.ratio >= min).sort((a, b) => b.ratio - a.ratio);
}
