import "server-only";
import type { Competitor, CompetitorPost } from "./types";

/** Versão da Graph API usada (Business Discovery). */
const GRAPH = "https://graph.facebook.com/v25.0";
export const metaReady = Boolean(process.env.META_ACCESS_TOKEN && process.env.META_IG_USER_ID);

interface DiscoveryMedia {
  id: string; caption?: string; media_type?: string; media_url?: string; thumbnail_url?: string;
  permalink?: string; timestamp?: string; like_count?: number; comments_count?: number;
}

/** Vai buscar seguidores e as últimas 12 publicações de uma conta profissional de Instagram. */
export async function discover(c: Competitor): Promise<{ followers: number | null; media_count: number | null; posts: CompetitorPost[] }> {
  const user = c.instagram.replace(/^@/, "").trim();
  if (!/^[a-z0-9._]{1,30}$/i.test(user)) throw new Error("Username de Instagram inválido.");
  const fields = `business_discovery.username(${user}){followers_count,media_count,media.limit(12){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count}}`;
  const url = `${GRAPH}/${process.env.META_IG_USER_ID}?fields=${encodeURIComponent(fields)}&access_token=${process.env.META_ACCESS_TOKEN}`;
  const r = await fetch(url, { cache: "no-store" });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error?.message ?? `Erro ${r.status} da Meta.`);
  const d = j.business_discovery ?? {};
  const now = new Date().toISOString();
  const posts: CompetitorPost[] = ((d.media?.data ?? []) as DiscoveryMedia[]).map((m) => ({
    id: m.id, competitor_id: c.id, brand_id: c.brand_id, platform: "Instagram",
    url: m.permalink ?? "", caption: (m.caption ?? "").slice(0, 2200), media_type: m.media_type ?? "",
    media_url: m.media_type === "VIDEO" ? m.thumbnail_url ?? "" : m.media_url ?? "",
    posted_at: m.timestamp ?? "", likes: m.like_count ?? null, comments: m.comments_count ?? null, fetched_at: now,
  }));
  return { followers: d.followers_count ?? null, media_count: d.media_count ?? null, posts };
}
