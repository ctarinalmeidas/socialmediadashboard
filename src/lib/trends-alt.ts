import "server-only";
/**
 * Fontes das Tendências que não dependem do Apify (pedido da Cat a 16/12, depois de esgotar o crédito do Apify):
 * - Bright Data (vídeos do TikTok, publicações das hashtags do Instagram e anúncios por palavra-chave): em `radar-batch.ts`.
 * - YouTube Data API (oficial, grátis até 10 000 unidades por dia): vídeos em alta no país e vídeos por palavra-chave.
 *   Usa YOUTUBE_API_KEY; sem ela tenta a GEMINI_API_KEY, que funciona se a YouTube Data API v3 estiver ativa no mesmo projeto.
 * - Reddit: conversas encontradas pela pesquisa gratuita do Exa (sem conta).
 * O que não responde fica vazio: nunca se inventa.
 */
import { exaSearch } from "./web-reach";
import type { YtVideo } from "./radar-shared";

type Item = Record<string, unknown>;
export const bdTrendsReady = Boolean(process.env.BRIGHTDATA_API_KEY);
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));

/** Som usado no vídeo, só quando não é o som original de quem publicou (esse não é tendência). */
export function soundName(title: unknown, original: unknown, author = ""): string {
  const t = s(title).trim();
  if (!t || original === true || /^(som original|original sound|sonido original|son original|suono originale)/i.test(t)) return "";
  return author ? `${t} · ${author}` : t;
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
