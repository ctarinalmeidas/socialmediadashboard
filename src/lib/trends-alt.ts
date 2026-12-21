import "server-only";
/**
 * Fontes das Tendências que não dependem do Apify (pedido da Cat a 16/12, depois de esgotar o crédito do Apify):
 * - Bright Data (BRIGHTDATA_API_KEY, 5000 registos grátis por mês, partilhados com as publicações): vídeos do TikTok por
 *   palavra-chave no país, publicações de hashtags do Instagram (se o Bright Data aceitar a página da hashtag) e anúncios
 *   ativos na Meta Ad Library por palavra-chave. Cada pedido tem um limite de registos; corre uma vez por semana.
 * - YouTube Data API (oficial, grátis até 10 000 unidades por dia): vídeos em alta no país e vídeos por palavra-chave.
 *   Usa YOUTUBE_API_KEY; sem ela tenta a GEMINI_API_KEY, que funciona se a YouTube Data API v3 estiver ativa no mesmo projeto.
 * - Reddit: conversas encontradas pela pesquisa gratuita do Exa (sem conta).
 * O que não responde fica vazio: nunca se inventa.
 */
import { bdCount } from "./brightdata";
import { OutOfTime, secondsLeft, type IgTagPost } from "./apify";
import { exaSearch } from "./web-reach";
import type { AdSample, KwVideo, YtVideo } from "./radar-shared";

type Item = Record<string, unknown>;
const API = "https://api.brightdata.com/datasets/v3";
export const bdTrendsReady = Boolean(process.env.BRIGHTDATA_API_KEY);
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${process.env.BRIGHTDATA_API_KEY}` });
const rows = (j: unknown): Item[] => (Array.isArray(j) ? (j as Item[]) : j && typeof j === "object" && Array.isArray((j as Item).data) ? ((j as Item).data as Item[]) : []).filter((x) => x && typeof x === "object" && !x.error && !x.error_code);
const first = (v: unknown): string => (Array.isArray(v) ? s(typeof v[0] === "object" && v[0] ? (v[0] as Item).url ?? (v[0] as Item).image_url : v[0]) : s(v));

/** Descoberta no Bright Data (type=discover_new), com limite de registos por entrada para não gastar a quota do mês. */
async function discover(dataset: string, by: string, input: Item[], limit: number, maxSecs = 150): Promise<Item[]> {
  const out = await discoverRaw(dataset, by, input, limit, maxSecs);
  bdCount(out.length); // conta nos 5000 registos do mês (`bdSpend` no fim da recolha)
  return out;
}
async function discoverRaw(dataset: string, by: string, input: Item[], limit: number, maxSecs = 150): Promise<Item[]> {
  if (!bdTrendsReady || !input.length) return [];
  const left = secondsLeft() - 15;
  if (left < 30) throw new OutOfTime();
  const deadline = Date.now() + Math.min(left, maxSecs) * 1000;
  const r = await fetch(`${API}/scrape?dataset_id=${dataset}&format=json&include_errors=true&type=discover_new&discover_by=${by}&limit_multiple_results=${limit}`, {
    method: "POST", headers: headers(), body: JSON.stringify({ input }), cache: "no-store", signal: AbortSignal.timeout(Math.max(5000, deadline - Date.now())),
  }).catch(() => { throw new Error("Bright Data sem resposta."); });
  if (r.status === 202) {
    const { snapshot_id: id } = (await r.json().catch(() => ({}))) as { snapshot_id?: string };
    if (!id) return [];
    while (Date.now() < deadline - 8000) {
      await sleep(6000);
      const p = (await fetch(`${API}/progress/${id}`, { headers: headers(), cache: "no-store" }).then((x) => x.json()).catch(() => ({}))) as { status?: string };
      if (p.status === "failed") return [];
      if (p.status === "ready") return rows(await fetch(`${API}/snapshot/${id}?format=json`, { headers: headers(), cache: "no-store" }).then((x) => x.json()).catch(() => []));
    }
    throw new Error("Bright Data não terminou a tempo; fica para a recolha seguinte.");
  }
  if (!r.ok) { const t = await r.text().catch(() => ""); throw new Error(`Bright Data respondeu ${r.status}${t ? `: ${t.slice(0, 120)}` : ""}`); }
  return rows(await r.json().catch(() => []));
}

export type KwVideos = { tag: string; videos: KwVideo[] }[];
/** Som usado no vídeo, só quando não é o som original de quem publicou (esse não é tendência). */
export function soundName(title: unknown, original: unknown, author = ""): string {
  const t = s(title).trim();
  if (!t || original === true || /^(som original|original sound|sonido original|son original|suono originale)/i.test(t)) return "";
  return author ? `${t} · ${author}` : t;
}

/** TikTok: vídeos por palavra-chave no país (Bright Data, TikTok Posts, discover_by_keyword). */
export async function bdTiktokKeyword(keywords: { k: string; tag: string }[], country: string, per = 6, max = 4): Promise<KwVideos> {
  const list = keywords.slice(0, max);
  const items = await discover(process.env.BRIGHTDATA_TT_POSTS || "gd_lu702nij2f790tmv9h", "keyword", list.map((x) => ({ search_keyword: x.k, num_of_posts: per, country: country.toUpperCase() })), per);
  return list.map(({ k, tag }) => ({
    tag,
    videos: items.filter((it) => s(get(it, "discovery_input", "search_keyword") || it.search_keyword || it.keyword).toLowerCase() === k.toLowerCase() || list.length === 1)
      .map((it) => ({ url: s(it.url), caption: s(it.description), author: s(it.profile_username || it.account_id || it.author), cover: s(it.preview_image || it.cover_url), views: n(it.play_count), likes: n(it.digg_count), date: s(it.create_time || it.date_posted), music: soundName(get(it, "music", "title"), get(it, "music", "original"), s(get(it, "music", "authorname"))) }))
      .filter((v) => v.url).sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, per),
  })).filter((x) => x.videos.length);
}

/** Instagram: publicações recentes de uma hashtag (Bright Data, Instagram Posts, discover_by_url com a página da hashtag). */
export async function bdIgHashtag(tags: string[], per = 6, max = 3): Promise<Record<string, IgTagPost[]>> {
  const list = tags.slice(0, max);
  const items = await discover(process.env.BRIGHTDATA_IG_POSTS || "gd_lk5ns7kz21pck8jpis", "url", list.map((t) => ({ url: `https://www.instagram.com/explore/tags/${t}/`, num_of_posts: per })), per);
  const out: Record<string, IgTagPost[]> = {};
  for (const t of list) {
    out[t] = items.filter((it) => s(get(it, "discovery_input", "url") || it.input_url).includes(`/tags/${t}/`) || list.length === 1 || s(it.description).toLowerCase().includes(`#${t}`)).map((it) => ({
      url: s(it.url), image: first(it.photos) || s(it.thumbnail || it.display_url), owner: s(it.user_posted || it.username),
      caption: s(it.description), likes: n(it.likes), comments: n(it.num_comments), type: s(it.content_type || it.product_type),
      date: s(it.date_posted), tags: (Array.isArray(it.hashtags) ? it.hashtags : []).map((h) => s(h).replace(/^#/, "").toLowerCase()),
    })).filter((p) => p.url);
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v.length));
}

/** Meta Ad Library: anúncios ativos no país com a palavra (Bright Data, Meta Ad Library, discover_by_keyword). Até `limit`. */
export async function bdAdsKeyword(keyword: string, country: string, limit = 10): Promise<{ ads: number; pages: string[]; samples: AdSample[] } | null> {
  const items = await discover(process.env.BRIGHTDATA_META_ADS || "gd_mtveskb62h7q65ftgz", "keyword", [{ keyword, country: country.toUpperCase(), ad_type: "all" }], limit, 100);
  if (!items.length) return { ads: 0, pages: [], samples: [] };
  const active = items.filter((it) => it.is_active !== false);
  const pick = (it: Item, ...keys: string[]) => { for (const k of keys) { const v = it[k]; const x = Array.isArray(v) ? v[0] : v; const t = typeof x === "object" && x ? s((x as Item).url ?? (x as Item).text ?? (x as Item).original_image_url) : s(x); if (t) return t; } return ""; };
  const samples: AdSample[] = active.slice(0, 4).map((it) => {
    const id = pick(it, "ad_archive_id", "ad_id", "id", "library_id");
    return {
      page: pick(it, "advertiser_name", "page_name"),
      body: pick(it, "ad_creative_body", "body", "ad_creative_bodies", "ad_text", "text", "description").replace(/<[^>]+>/g, " ").slice(0, 200),
      image: pick(it, "image_url", "original_image_url", "resized_image_url", "images", "thumbnail", "video_preview_image_url"),
      url: id ? `https://www.facebook.com/ads/library/?id=${id}` : pick(it, "url", "ad_library_url"),
      started: pick(it, "ad_delivery_start_time", "start_date", "started_running", "start_time").slice(0, 10),
    };
  }).filter((x) => x.page || x.body);
  return { ads: active.length, pages: [...new Set(active.map((it) => s(it.advertiser_name || it.page_name)).filter(Boolean))].slice(0, 4), samples };
}

function get(o: unknown, ...path: string[]): unknown { return path.reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Item)[k] : undefined), o); }

/* ---------- YouTube Data API (oficial e grátis) ---------- */
const ytKey = () => process.env.YOUTUBE_API_KEY || process.env.GEMINI_API_KEY || "";
async function yt(path: string): Promise<Item | null> {
  const key = ytKey();
  if (!key) return null;
  try {
    const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}&key=${encodeURIComponent(key)}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    return r.ok ? ((await r.json()) as Item) : null;
  } catch { return null; }
}
const ytItems = (j: Item | null): YtVideo[] => ((j?.items as Item[] | undefined) ?? []).map((v) => {
  const id = typeof v.id === "string" ? v.id : s(get(v, "id", "videoId"));
  return { title: s(get(v, "snippet", "title")), channel: s(get(v, "snippet", "channelTitle")), url: id ? `https://www.youtube.com/watch?v=${id}` : "", thumb: s(get(v, "snippet", "thumbnails", "medium", "url")), views: n(Number(get(v, "statistics", "viewCount"))), date: s(get(v, "snippet", "publishedAt")) };
}).filter((v) => v.url && v.title);

/** Vídeos em alta no país (1 unidade da quota). */
export async function youtubeTrending(country: string): Promise<YtVideo[]> {
  return ytItems(await yt(`videos?part=snippet,statistics&chart=mostPopular&regionCode=${country.toUpperCase()}&maxResults=15`));
}
/** Vídeos mais vistos dos últimos 30 dias com a palavra-chave, no país (100 unidades por pesquisa). */
export async function youtubeSearch(k: string, country: string): Promise<YtVideo[]> {
  const after = new Date(Date.now() - 30 * 86400000).toISOString();
  return ytItems(await yt(`search?part=snippet&type=video&order=viewCount&maxResults=5&regionCode=${country.toUpperCase()}&relevanceLanguage=pt&publishedAfter=${after}&q=${encodeURIComponent(k)}`));
}

/* ---------- Reddit (pesquisa gratuita do Exa) ---------- */
export async function redditThreads(k: string, country: string): Promise<{ title: string; url: string }[]> {
  const hits = await exaSearch(`${k} ${country.toUpperCase() === "PT" ? "Portugal" : ""} reddit`, 6).catch(() => []);
  return hits.filter((h) => /reddit\.com\/r\//.test(h.url)).map((h) => ({ title: h.title, url: h.url })).slice(0, 4);
}
