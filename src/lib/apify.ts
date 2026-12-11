import "server-only";
/**
 * Dados públicos das redes sem login nas contas das marcas, através do Apify.
 * Os atores podem ser trocados por variáveis de ambiente se algum deixar de funcionar.
 */
import type { CompetitorPost } from "./types";

export const apifyReady = Boolean(process.env.APIFY_TOKEN);

const ACTORS = {
  instagram: process.env.APIFY_INSTAGRAM_ACTOR || "apify/instagram-profile-scraper",
  tiktok: process.env.APIFY_TIKTOK_ACTOR || "clockworks/tiktok-scraper",
  facebook: process.env.APIFY_FACEBOOK_ACTOR || "apify/facebook-posts-scraper",
  trends: process.env.APIFY_TRENDS_ACTOR || "automation-lab/tiktok-trends-scraper",
};

type Item = Record<string, unknown>;
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const get = (o: unknown, path: string): unknown => path.split(".").reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as Item)[k] : undefined), o);

/** Corre um ator e devolve os itens do dataset (espera até ao fim, no máximo ~4 minutos). */
export async function runActor(actor: string, input: unknown, timeoutSecs = 240): Promise<Item[]> {
  const id = actor.replace("/", "~");
  const url = `https://api.apify.com/v2/acts/${encodeURIComponent(id)}/run-sync-get-dataset-items?timeout=${timeoutSecs}&clean=true`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.APIFY_TOKEN}` },
    body: JSON.stringify(input),
    cache: "no-store",
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    throw new Error(`Apify (${actor}) respondeu ${r.status}${t ? `: ${t.slice(0, 160)}` : ""}`);
  }
  const j = await r.json();
  return Array.isArray(j) ? (j as Item[]) : [];
}

export interface Account { competitor_id: string; brand_id: string }
export interface Profile { handle: string; followers: number | null; posts: number | null; bio: string; name: string }

const typeOf = (t: string) => {
  const x = t.toLowerCase();
  if (x.includes("sidecar") || x.includes("carousel")) return "Carrossel";
  if (x.includes("video") || x.includes("reel") || x.includes("clip")) return "Reel";
  if (x.includes("image") || x.includes("photo")) return "Imagem";
  return t || "Publicação";
};

/** Instagram: perfil + ~12 publicações mais recentes de cada conta. */
export async function instagram(handles: string[]): Promise<{ profiles: Profile[]; posts: (Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">)[] }> {
  if (!handles.length) return { profiles: [], posts: [] };
  const items = await runActor(ACTORS.instagram, { usernames: handles });
  const profiles: Profile[] = [];
  const posts: (Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">)[] = [];
  for (const it of items) {
    const handle = s(it.username).toLowerCase();
    if (!handle) continue;
    profiles.push({ handle, followers: n(it.followersCount), posts: n(it.postsCount), bio: s(it.biography), name: s(it.fullName) });
    const latest = Array.isArray(it.latestPosts) ? (it.latestPosts as Item[]) : [];
    for (const p of latest) {
      const id = s(p.id || p.shortCode);
      if (!id) continue;
      posts.push({
        id: `ig_${id}`, platform: "Instagram", handle, url: s(p.url) || (p.shortCode ? `https://www.instagram.com/p/${s(p.shortCode)}/` : ""),
        caption: s(p.caption), media_type: typeOf(s(p.type) || s(p.productType)), media_url: s(p.displayUrl),
        posted_at: s(p.timestamp), likes: n(p.likesCount), comments: n(p.commentsCount),
        views: n(p.videoViewCount) ?? n(p.videoPlayCount), shares: null,
      });
    }
  }
  return { profiles, posts };
}

/** TikTok: últimos vídeos de cada perfil. */
export async function tiktok(handles: string[]): Promise<{ profiles: Profile[]; posts: (Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">)[] }> {
  if (!handles.length) return { profiles: [], posts: [] };
  const items = await runActor(ACTORS.tiktok, { profiles: handles, resultsPerPage: 12, shouldDownloadVideos: false, shouldDownloadCovers: false, shouldDownloadSubtitles: false, shouldDownloadSlideshowImages: false });
  const profiles = new Map<string, Profile>();
  const posts: (Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">)[] = [];
  for (const it of items) {
    const handle = s(get(it, "authorMeta.name")).toLowerCase();
    const id = s(it.id);
    if (!handle || !id) continue;
    if (!profiles.has(handle)) profiles.set(handle, { handle, followers: n(get(it, "authorMeta.fans")), posts: n(get(it, "authorMeta.video")), bio: s(get(it, "authorMeta.signature")), name: s(get(it, "authorMeta.nickName")) });
    posts.push({
      id: `tt_${id}`, platform: "TikTok", handle, url: s(it.webVideoUrl), caption: s(it.text),
      media_type: it.isSlideshow ? "Carrossel" : "Vídeo", media_url: s(get(it, "videoMeta.coverUrl")),
      posted_at: s(it.createTimeISO), likes: n(it.diggCount), comments: n(it.commentCount), views: n(it.playCount), shares: n(it.shareCount),
    });
  }
  return { profiles: [...profiles.values()], posts };
}

/** Facebook: últimas publicações de cada página. */
export async function facebook(urls: string[]): Promise<{ posts: (Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">)[] }> {
  if (!urls.length) return { posts: [] };
  const items = await runActor(ACTORS.facebook, { startUrls: urls.map((url) => ({ url })), resultsLimit: 10 });
  const posts: (Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">)[] = [];
  for (const it of items) {
    const id = s(it.postId || it.id);
    if (!id) continue;
    posts.push({
      id: `fb_${id}`, platform: "Facebook", handle: s(it.facebookUrl || it.pageUrl || it.inputUrl).toLowerCase(), url: s(it.url || it.topLevelUrl), caption: s(it.text),
      media_type: it.isVideo ? "Vídeo" : "Publicação", media_url: s(get(it, "media.0.thumbnail") || get(it, "media.0.photo_image.uri")),
      posted_at: s(it.time || it.timestamp), likes: n(it.likes), comments: n(it.comments), views: n(it.viewsCount), shares: n(it.shares),
    });
  }
  return { posts };
}

export interface TrendRow { name: string; kind: string; views: number | null; momentum: number | null; stage: string; url: string }

/** Tendências do TikTok no país (hashtags e sons). Falha em silêncio: o resto do painel continua. */
export async function tiktokTrends(country: string): Promise<TrendRow[]> {
  const out: TrendRow[] = [];
  for (const trendType of ["hashtag", "sound"] as const) {
    try {
      const items = await runActor(ACTORS.trends, { trendType, countryCode: (country || "PT").toUpperCase(), period: "7", maxResults: 20 }, 120);
      for (const it of items) {
        const name = s(it.name || it.hashtagName || it.title);
        if (!name) continue;
        out.push({ name, kind: trendType === "hashtag" ? "Hashtag" : "Som", views: n(it.videoViews) ?? n(it.playCount), momentum: n(it.momentumPct), stage: s(it.trendStage), url: s(it.hashtagUrl || it.exampleVideoUrl) });
      }
    } catch (e) {
      console.warn("tendências TikTok:", e instanceof Error ? e.message : e);
    }
  }
  return out;
}
