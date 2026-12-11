/** Números do panorama, calculados só a partir das publicações recolhidas. Partilhado entre cliente e servidor. */
import { interactions, outliers } from "./outliers";
import type { Competitor, CompetitorPost } from "./types";

export interface AccountSummary {
  id: string; name: string; kind: string; platform: string; handle: string;
  followers: number | null; posts: number; avgInteractions: number; avgViews: number | null;
  rate: number | null; formats: Record<string, number>;
}

export function summarise(accounts: Competitor[], posts: CompetitorPost[], days = 30) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const recent = posts.filter((p) => p.posted_at >= since);
  const rows: AccountSummary[] = [];
  for (const c of accounts) {
    for (const platform of ["Instagram", "TikTok", "Facebook"]) {
      const l = recent.filter((p) => p.competitor_id === c.id && p.platform === platform);
      if (!l.length) continue;
      const followers = platform === "Instagram" ? c.followers : platform === "TikTok" ? c.tiktok_followers : null;
      const avg = l.reduce((a, p) => a + interactions(p), 0) / l.length;
      const withViews = l.filter((p) => p.views != null);
      const formats: Record<string, number> = {};
      for (const p of l) formats[p.media_type] = (formats[p.media_type] ?? 0) + 1;
      rows.push({
        id: c.id, name: c.name, kind: c.kind, platform, handle: l[0].handle,
        followers, posts: l.length, avgInteractions: Math.round(avg),
        avgViews: withViews.length ? Math.round(withViews.reduce((a, p) => a + (p.views ?? 0), 0) / withViews.length) : null,
        rate: followers ? (avg / followers) * 100 : null, formats,
      });
    }
  }
  return { rows, outliers: outliers(posts.filter((p) => p.posted_at >= new Date(Date.now() - 60 * 86400000).toISOString())).slice(0, 10), recent };
}
