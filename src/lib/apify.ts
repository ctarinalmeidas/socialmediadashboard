import "server-only";
/**
 * Dados públicos das redes sem login nas contas das marcas, através do Apify.
 * Os atores podem ser trocados por variáveis de ambiente se algum deixar de funcionar.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { CompetitorPost } from "./types";
import { FB_POST, IG_POST, saysSomething, type PlaceHit, type PublicComment } from "./feedback-shared";
export type { PublicComment } from "./feedback-shared";

/**
 * Limite de tempo do pedido: a Vercel corta a função aos 300 segundos. Cada rota que usa o Apify corre dentro de
 * `withBudget`, e cada ator só espera o tempo que ainda sobra; o que não couber fica para a atualização seguinte.
 */
const budget = new AsyncLocalStorage<number>();
export const withBudget = <T>(ms: number, fn: () => Promise<T>): Promise<T> => budget.run(Date.now() + ms, fn);
/** Segundos que ainda sobram ao pedido (Infinity fora de `withBudget`). */
export const secondsLeft = () => { const d = budget.getStore(); return d ? Math.floor((d - Date.now()) / 1000) : Infinity; };
export class OutOfTime extends Error { constructor() { super("Sem tempo para mais recolhas neste pedido; o resto fica para a atualização seguinte."); } }

export const apifyReady = Boolean(process.env.APIFY_TOKEN);

/** O crédito mensal do Apify acabou: as rotas passam às outras fontes (Bright Data, leitura direta) sem falhar. */
export class NoCredit extends Error { constructor() { super("Apify sem crédito este mês."); } }
let creditOutAt = 0;
const OUT_MS = 6 * 3600_000;
export const apifyOut = () => Date.now() - creditOutAt < OUT_MS;
const isCreditError = (status: number, text: string) =>
  status === 402 || /not-enough-usage|usage[- ]limit|hard limit|monthly usage|exceeded.*(limit|usage)|insufficient (credit|funds)|platform-feature-disabled/i.test(text);

export interface ApifyCredit { used: number; limit: number; left: number; share: number; out: boolean; resets: string }
let creditCache: { at: number; v: ApifyCredit | null } = { at: 0, v: null };
/** Crédito do mês (GET /users/me/limits), guardado 10 minutos. null se não houver chave ou o Apify não responder. */
export async function apifyCredit(): Promise<ApifyCredit | null> {
  if (!apifyReady) return null;
  if (Date.now() - creditCache.at < 600_000) return creditCache.v;
  let v: ApifyCredit | null = null;
  try {
    const r = await fetch("https://api.apify.com/v2/users/me/limits", { headers: { Authorization: `Bearer ${process.env.APIFY_TOKEN}` }, cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      const d = ((await r.json()) as { data?: { monthlyUsageCycle?: { endAt?: string }; limits?: { maxMonthlyUsageUsd?: number }; current?: { monthlyUsageUsd?: number } } }).data ?? {};
      const limit = Number(d.limits?.maxMonthlyUsageUsd ?? 5) || 5;
      const used = Number(d.current?.monthlyUsageUsd ?? 0) || 0;
      const left = Math.max(0, limit - used);
      v = { used, limit, left, share: limit ? left / limit : 0, out: left < 0.05 || apifyOut(), resets: d.monthlyUsageCycle?.endAt ?? "" };
      if (left < 0.05) creditOutAt = Date.now();
    }
  } catch { /* sem resposta: decide-se pelo erro dos atores */ }
  creditCache = { at: Date.now(), v };
  return v;
}
/** Há crédito para gastar? `share` = fração mínima do mês que tem de sobrar (0,5 = metade). Sem leitura do crédito, só o erro conta. */
export async function apifyCanSpend(share = 0): Promise<boolean> {
  if (!apifyReady || apifyOut()) return false;
  const c = await apifyCredit();
  return c ? !c.out && c.share >= share : true;
}

const ACTORS = {
  instagram: process.env.APIFY_INSTAGRAM_ACTOR || "apify/instagram-profile-scraper",
  tiktok: process.env.APIFY_TIKTOK_ACTOR || "clockworks/tiktok-scraper",
  facebook: process.env.APIFY_FACEBOOK_ACTOR || "apify/facebook-posts-scraper",
  trends: process.env.APIFY_TRENDS_ACTOR || "automation-lab/tiktok-trends-scraper",
  ads: process.env.APIFY_ADS_ACTOR || "apify/facebook-ads-scraper",
  igPosts: process.env.APIFY_IG_POSTS_ACTOR || "apify/instagram-scraper",
  fbPages: process.env.APIFY_FB_PAGES_ACTOR || "apify/facebook-pages-scraper",
  gmaps: process.env.APIFY_GMAPS_ACTOR || "compass/crawler-google-places",
  gmapsReviews: process.env.APIFY_GMAPS_REVIEWS_ACTOR || "compass/Google-Maps-Reviews-Scraper",
  igComments: process.env.APIFY_IG_COMMENTS_ACTOR || "apify/instagram-comment-scraper",
  fbComments: process.env.APIFY_FB_COMMENTS_ACTOR || "apify/facebook-comments-scraper",
  google: process.env.APIFY_GOOGLE_ACTOR || "apify/google-search-scraper",
  igSearch: process.env.APIFY_IG_SEARCH_ACTOR || "apify/instagram-search-scraper",
  gtrends: process.env.APIFY_GTRENDS_ACTOR || "apify/google-trends-scraper",
  igHashtag: process.env.APIFY_IG_HASHTAG_ACTOR || "apify/instagram-hashtag-scraper",
  igTagStats: process.env.APIFY_IG_TAG_STATS_ACTOR || "apify/instagram-hashtag-analytics-scraper",
};

type Item = Record<string, unknown>;
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const get = (o: unknown, path: string): unknown => path.split(".").reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as Item)[k] : undefined), o);

/** Corre um ator e devolve os itens do dataset (espera até ao fim, no máximo ~4 minutos). */
export async function runActor(actor: string, input: unknown, timeoutSecs = 240, memoryMb?: number): Promise<Item[]> {
  if (apifyOut()) throw new NoCredit();
  const left = secondsLeft() - 15;
  if (left < 25) throw new OutOfTime();
  const secs = Math.min(timeoutSecs, left);
  const id = actor.replace("/", "~");
  const url = `https://api.apify.com/v2/acts/${encodeURIComponent(id)}/run-sync-get-dataset-items?timeout=${secs}&clean=true${memoryMb ? `&memory=${memoryMb}` : ""}`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.APIFY_TOKEN}` },
    body: JSON.stringify(input),
    cache: "no-store",
    signal: AbortSignal.timeout((secs + 10) * 1000),
  }).catch((e) => {
    throw new Error(e instanceof Error && e.name === "TimeoutError" ? `Apify (${actor}) não respondeu a tempo.` : `Apify (${actor}) sem resposta.`);
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    if (isCreditError(r.status, t)) { creditOutAt = Date.now(); creditCache = { at: 0, v: null }; throw new NoCredit(); }
    throw new Error(`Apify (${actor}) respondeu ${r.status}${t ? `: ${t.slice(0, 160)}` : ""}`);
  }
  const j = await r.json();
  return Array.isArray(j) ? (j as Item[]) : [];
}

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

/** Instagram: total de publicações de cada hashtag e hashtags relacionadas (0,0023 USD por hashtag). */
export async function instagramTagStats(tags: string[]): Promise<{ tag: string; posts: number | null; related: { tag: string; info: string }[] }[]> {
  if (!tags.length) return [];
  const items = await runActor(ACTORS.igTagStats, { hashtags: tags }, 120);
  const rel = (v: unknown) => ((Array.isArray(v) ? v : []) as Item[]).map((r) => ({ tag: s(r.hash).replace(/^#/, ""), info: s(r.info) })).filter((r) => r.tag);
  return items.map((it) => ({ tag: s(it.name || it.id || it.searchTerm).replace(/^#/, "").toLowerCase(), posts: n(it.postsCount), related: [...rel(it.related), ...rel(it.frequent)].slice(0, 10) })).filter((x) => x.tag);
}

/** TikTok por hashtag das palavras-chave da marca: os vídeos com mais visualizações de cada hashtag (dados públicos). */
export async function tiktokTagVideos(tags: string[], perTag = 8): Promise<{ tag: string; videos: { url: string; caption: string; author: string; cover: string; views: number | null; likes: number | null; date: string; music?: string }[] }[]> {
  if (!tags.length) return [];
  const items = await runActor(ACTORS.tiktok, { hashtags: tags, resultsPerPage: perTag, shouldDownloadVideos: false, shouldDownloadCovers: false, shouldDownloadSubtitles: false, shouldDownloadSlideshowImages: false }, 150);
  const by = new Map<string, { url: string; caption: string; author: string; cover: string; views: number | null; likes: number | null; date: string; music?: string }[]>();
  for (const it of items) {
    const text = s(it.text);
    const tag = tags.find((t) => s(it.input).toLowerCase() === t || text.toLowerCase().includes(`#${t}`)) ?? s(it.input).toLowerCase();
    if (!tag || !s(it.webVideoUrl)) continue;
    by.set(tag, [...(by.get(tag) ?? []), { url: s(it.webVideoUrl), caption: text, author: s(get(it, "authorMeta.name")), cover: s(get(it, "videoMeta.coverUrl")), views: n(it.playCount), likes: n(it.diggCount), date: s(it.createTimeISO), music: get(it, "musicMeta.musicOriginal") === true ? "" : [s(get(it, "musicMeta.musicName")), s(get(it, "musicMeta.musicAuthor"))].filter(Boolean).join(" · ") }]);
  }
  return tags.map((tag) => ({ tag, videos: (by.get(tag) ?? []).sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, perTag) })).filter((x) => x.videos.length);
}

/** Facebook: últimas publicações de cada página. `handle` fica com o URL tal como foi pedido (inputUrl), para ligar à conta certa. */
export async function facebook(urls: string[], limit = 15): Promise<{ posts: (Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">)[] }> {
  if (!urls.length) return { posts: [] };
  const items = await runActor(ACTORS.facebook, { startUrls: urls.map((url) => ({ url })), resultsLimit: limit }, 240, 1024);
  const posts: (Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">)[] = [];
  for (const it of items) {
    const id = s(it.postId || it.id);
    if (!id) continue;
    const media = (Array.isArray(it.media) ? it.media : []) as Item[];
    const pic = media.find((m) => m.thumbnail || get(m, "photo_image.uri") || get(m, "image.uri"));
    const video = Boolean(it.isVideo) || media.some((m) => m.__typename === "Video" || m.is_playable === true);
    const reactions = n(it.likes) ?? n(it.reactionLikeCount);
    posts.push({
      id: `fb_${id}`, platform: "Facebook", handle: s(it.inputUrl || it.facebookUrl || it.pageUrl), url: s(it.url || it.topLevelUrl), caption: s(it.text),
      media_type: video ? "Vídeo" : media.filter((m) => m.thumbnail).length > 1 ? "Carrossel" : media.length ? "Imagem" : "Publicação",
      media_url: s(pic?.thumbnail || get(pic, "photo_image.uri") || get(pic, "image.uri")),
      posted_at: s(it.time) || (n(it.timestamp) ? new Date(n(it.timestamp)! * 1000).toISOString() : ""),
      likes: reactions, comments: n(it.comments), views: n(it.viewsCount) ?? n(it.videoViewCount), shares: n(it.shares),
    });
  }
  return { posts };
}

/** Páginas de Facebook: seguidores e gostos da página (dados públicos). */
export async function facebookPages(urls: string[]): Promise<{ url: string; followers: number | null; likes: number | null; name: string; intro: string; category: string }[]> {
  if (!urls.length) return [];
  const items = await runActor(ACTORS.fbPages, { startUrls: urls.map((url) => ({ url })) }, 180, 1024);
  return items.map((it) => ({
    url: s(it.inputUrl || it.facebookUrl || it.pageUrl), followers: n(it.followers) ?? n(it.followersCount), likes: n(it.likes) ?? n(it.likesCount),
    name: s(it.title || it.pageName || it.name), intro: s(it.intro || it.about || it.info), category: s(Array.isArray(it.categories) ? (it.categories as unknown[]).join(", ") : it.category),
  }));
}

/** Instagram em profundidade (auditoria inicial): até `limit` publicações por conta, para além das 12 do perfil. */
export async function instagramDeep(handles: string[], limit = 50): Promise<(Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">)[]> {
  if (!handles.length) return [];
  const items = await runActor(ACTORS.igPosts, { directUrls: handles.map((h) => `https://www.instagram.com/${h}/`), resultsType: "posts", resultsLimit: limit, addParentData: false }, 240, 2048);
  const out: (Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">)[] = [];
  for (const p of items) {
    const id = s(p.id || p.shortCode);
    const handle = s(p.ownerUsername).toLowerCase();
    if (!id || !handle) continue;
    out.push({
      id: `ig_${id}`, platform: "Instagram", handle, url: s(p.url) || (p.shortCode ? `https://www.instagram.com/p/${s(p.shortCode)}/` : ""),
      caption: s(p.caption), media_type: typeOf(s(p.type) || s(p.productType)), media_url: s(p.displayUrl),
      posted_at: s(p.timestamp), likes: n(p.likesCount), comments: n(p.commentsCount), views: n(p.videoViewCount) ?? n(p.videoPlayCount), shares: null,
    });
  }
  return out;
}

/** Uma publicação do Instagram pelo link (Brainstorm). */
export async function instagramPost(url: string): Promise<{ caption: string; media_url: string; handle: string } | null> {
  const [p] = await runActor(ACTORS.igPosts, { directUrls: [url.split("?")[0]], resultsType: "posts", resultsLimit: 1, addParentData: false }, 90, 1024);
  return p && (p.caption || p.displayUrl) ? { caption: s(p.caption), media_url: s(p.displayUrl), handle: s(p.ownerUsername) } : null;
}

export interface TrendRow { name: string; kind: string; views: number | null; momentum: number | null; stage: string; url: string }

/** Tendências do TikTok no país (hashtags e sons). Falha em silêncio: o resto do painel continua. */
export async function tiktokTrends(country: string): Promise<TrendRow[]> {
  const out: TrendRow[] = [];
  for (const trendType of ["hashtag", "sound"] as const) {
    try {
      const items = await runActor(ACTORS.trends, { trendType, countryCode: (country || "PT").toUpperCase(), period: 30, maxResults: 20 }, 120);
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

/** Anúncio público da Meta Ad Library, tal como aparece no cartão da biblioteca. */
export interface MetaAd {
  id: string; account: string; pageName: string; avatar: string; active: boolean; started: string; ended: string;
  platforms: string[]; versions: number; body: string; image: string; video: boolean; linkUrl: string; caption: string;
  title: string; cta: string; format: string; libraryUrl: string;
  /** Imagens dos cartões (carrossel ou catálogo), a primeira é a mesma de `image`. */
  gallery?: string[];
}

const first = (...v: unknown[]) => s(v.find((x) => typeof x === "string" && x.trim() && !x.includes("{{")) ?? "");
const textOf = (v: unknown) => (typeof v === "string" ? v : s(get(v, "text") || get(v, "markup.__html") || get(v, "markup")));
const isoDay = (v: unknown) => {
  if (typeof v === "number") return new Date(v * (v < 1e12 ? 1000 : 1)).toISOString().slice(0, 10);
  const t = s(v);
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : t;
};
const plat = (p: string) => ({ FACEBOOK: "Facebook", INSTAGRAM: "Instagram", MESSENGER: "Messenger", AUDIENCE_NETWORK: "Audience Network", THREADS: "Threads", WHATSAPP: "WhatsApp" }[p.toUpperCase()] ?? p);

/**
 * Anúncios ativos de uma conta na Meta Ad Library (ator apify/facebook-ads-scraper, pago por anúncio dentro do crédito gratuito).
 * `url` é a página de Facebook da conta ou uma pesquisa da biblioteca; com pesquisa por nome, só ficam anúncios de páginas com esse nome.
 */
export async function metaAds(account: string, url: string, byName: boolean, limit = 8): Promise<MetaAd[]> {
  // A pesquisa por nome na biblioteca falha muitas vezes do lado do Facebook (erro 500 repetido): espera menos.
  const items = await runActor(ACTORS.ads, { startUrls: [{ url }], resultsLimit: limit, activeStatus: "active", isDetailsPerAd: false, onlyTotal: false }, byName ? 90 : 180, 1024);
  const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
  const want = norm(account);
  const out: MetaAd[] = [];
  for (const it of items) {
    const id = s(it.adArchiveID || it.adArchiveId || it.ad_archive_id);
    if (!id || it.error) continue;
    const snap = (it.snapshot ?? {}) as Item;
    const cards = (Array.isArray(snap.cards) ? snap.cards : []) as Item[];
    const images = (Array.isArray(snap.images) ? snap.images : []) as Item[];
    const videos = (Array.isArray(snap.videos) ? snap.videos : []) as Item[];
    const card = cards[0] ?? {};
    const pageName = first(snap.pageName, it.pageName, snap.page_name);
    if (byName && want && !norm(pageName).includes(want) && !want.includes(norm(pageName) || "#")) continue;
    out.push({
      id,
      account,
      pageName: pageName || account,
      avatar: first(snap.page_profile_picture_url, snap.pageProfilePictureUrl),
      active: it.isActive !== false,
      started: isoDay(it.startDateFormatted ?? it.startDate ?? it.start_date),
      ended: isoDay(it.endDateFormatted ?? ""),
      platforms: ((Array.isArray(it.publisherPlatform) ? it.publisherPlatform : []) as unknown[]).map((p) => plat(s(p))),
      versions: n(it.collationCount) ?? 1,
      body: first(textOf(snap.body), s(card.body), textOf(card.body)),
      image: first(get(images[0], "resizedImageUrl"), get(images[0], "originalImageUrl"), get(images[0], "original_image_url"), get(images[0], "resized_image_url"), card.resizedImageUrl, card.originalImageUrl, card.original_image_url, card.resized_image_url, get(videos[0], "videoPreviewImageUrl"), get(videos[0], "video_preview_image_url"), card.videoPreviewImageUrl, card.video_preview_image_url),
      video: videos.length > 0 || Boolean(card.video_hd_url || card.video_sd_url || card.videoHdUrl || card.videoSdUrl),
      linkUrl: first(snap.linkUrl, snap.link_url, card.linkUrl, card.link_url),
      caption: first(snap.caption, card.caption),
      title: first(snap.title, card.title, snap.linkDescription, snap.link_description),
      cta: first(snap.ctaText, snap.cta_text, card.ctaText, card.cta_text),
      format: s(snap.display_format || snap.displayFormat),
      libraryUrl: `https://www.facebook.com/ads/library/?id=${id}`,
      gallery: cards.map((c) => first(c.resizedImageUrl, c.originalImageUrl, c.resized_image_url, c.original_image_url, c.videoPreviewImageUrl, c.video_preview_image_url)).filter(Boolean).slice(0, 6),
    });
  }
  return out;
}

/** Comentários públicos das publicações dadas (Instagram e Facebook), sem login. `own` reconhece as respostas da própria marca, que ficam de fora. */
export async function publicComments(posts: { url: string; platform: string }[], perPost = 15, own: (author: string) => boolean = () => false): Promise<{ comments: PublicComment[]; errors: string[] }> {
  // O ator de comentários do Instagram só aceita links de publicações (/p/ ou /reel/); um link diferente faz falhar o pedido todo.
  const ig = posts.filter((p) => IG_POST.test(p.url)).map((p) => p.url);
  const fb = posts.filter((p) => FB_POST.test(p.url)).map((p) => p.url);
  const comments: PublicComment[] = [];
  const errors: string[] = [];
  const [a, b] = await Promise.allSettled([
    ig.length ? runActor(ACTORS.igComments, { directUrls: ig, resultsLimit: perPost }, 200, 1024) : Promise.resolve([]),
    fb.length ? runActor(ACTORS.fbComments, { startUrls: fb.map((url) => ({ url })), resultsLimit: perPost, includeNestedComments: false }, 200, 1024) : Promise.resolve([]),
  ]);
  if (a.status === "fulfilled") {
    for (const it of a.value) {
      const text = s(it.text);
      if (saysSomething(text) && !own(s(it.ownerUsername))) comments.push({ text, platform: "Instagram", post_url: s(it.postUrl || it.inputUrl || it.url), date: isoDay(it.timestamp ?? ""), likes: n(it.likesCount) });
    }
  } else errors.push(`Instagram: ${a.reason instanceof Error ? a.reason.message : "sem resposta"}`);
  if (b.status === "fulfilled") {
    for (const it of b.value) {
      const text = s(it.text);
      if (saysSomething(text) && !own(s(it.profileName))) comments.push({ text, platform: "Facebook", post_url: s(it.facebookUrl || it.postUrl || it.inputUrl), date: isoDay(it.date ?? ""), likes: n(Number(it.likesCount)) });
    }
  } else errors.push(`Facebook: ${b.reason instanceof Error ? b.reason.message : "sem resposta"}`);
  return { comments, errors };
}

/** Fichas do Google Maps com este nome no país (0,004 USD por ficha). */
export async function mapsPlaces(name: string, country: string): Promise<PlaceHit[]> {
  const items = await runActor(ACTORS.gmaps, { searchStringsArray: [name], countryCode: country.toLowerCase(), language: "pt-PT", maxCrawledPlacesPerSearch: 6, maxReviews: 0, maxImages: 0 }, 120);
  return items.filter((it) => it.permanentlyClosed !== true).map((it) => ({ id: s(it.placeId), name: s(it.title), url: s(it.url), website: s(it.website), rating: n(it.totalScore), count: n(it.reviewsCount), address: s(it.address), phone: s(it.phone) })).filter((p) => p.name && p.url);
}

/** Avaliações do Google das fichas dadas, das mais recentes para as mais antigas (0,0006 USD por avaliação). Não se pede quem escreveu. */
export async function mapsReviews(urls: string[], perPlace = 60): Promise<{ reviews: PublicComment[]; places: PlaceHit[] }> {
  if (!urls.length) return { reviews: [], places: [] };
  const items = await runActor(ACTORS.gmapsReviews, { startUrls: urls.map((url) => ({ url })), maxReviews: perPlace, reviewsSort: "newest", language: "pt-PT", reviewsOrigin: "google", personalData: false }, 180);
  const reviews: PublicComment[] = [], places = new Map<string, PlaceHit>();
  for (const it of items) {
    const url = s(it.url), id = s(it.placeId);
    if (id && !places.has(id)) places.set(id, { id, name: s(it.title), url, website: "", rating: n(it.totalScore), count: n(it.reviewsCount), address: s(it.address) });
    const text = s(it.text);
    if (saysSomething(text)) reviews.push({ text, platform: "Google", post_url: url, date: isoDay(it.publishedAtDate ?? ""), likes: n(it.likesCount), stars: n(it.stars), place: s(it.title) });
  }
  return { reviews, places: [...places.values()] };
}


/* ---------- Pesquisa Google (só a página de resultados: título, link, descrição, "Outras perguntas", pesquisas relacionadas) ---------- */

export interface SerpResult { title: string; url: string; description: string }
export interface Serp { query: string; organic: SerpResult[]; questions: { question: string; answer: string; url: string }[]; related: string[] }

/** Cada pesquisa custa uma página de resultados (cerca de 0,0045 USD no plano gratuito). */
export async function googleSearch(queries: string[], country = "PT", pages = 1): Promise<Serp[]> {
  const qs = [...new Set(queries.map((q) => q.trim()).filter(Boolean))].slice(0, 12);
  if (!qs.length) return [];
  const cc = (country || "PT").toLowerCase();
  const items = await runActor(ACTORS.google, {
    queries: qs.join("\n"), maxPagesPerQuery: pages, countryCode: cc, ...(cc === "pt" ? { languageCode: "pt-PT" } : {}), mobileResults: false, saveHtmlToKeyValueStore: false, includeUnfilteredResults: false,
  }, 180);
  const by = new Map<string, Serp>();
  for (const it of items) {
    const query = s(get(it, "searchQuery.term")) || s(it.query);
    const cur = by.get(query) ?? { query, organic: [], questions: [], related: [] };
    for (const o of (Array.isArray(it.organicResults) ? (it.organicResults as Item[]) : [])) cur.organic.push({ title: s(o.title), url: s(o.url), description: s(o.description) });
    for (const q of (Array.isArray(it.peopleAlsoAsk) ? (it.peopleAlsoAsk as Item[]) : [])) if (s(q.question)) cur.questions.push({ question: s(q.question), answer: s(q.answer).slice(0, 400), url: s(q.url) });
    for (const r of (Array.isArray(it.relatedQueries) ? (it.relatedQueries as Item[]) : [])) if (s(r.title)) cur.related.push(s(r.title));
    by.set(query, cur);
  }
  return [...by.values()];
}

const IG_SKIP = new Set(["p", "reel", "reels", "explore", "stories", "accounts", "tv", "about", "developer", "legal", "direct", "tags", "web"]);
/** Contas de Instagram citadas em links (instagram.com/<conta>). */
export function igHandlesIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/instagram\.com\/([A-Za-z0-9._]{2,30})/g)) {
    const h = m[1].replace(/\.+$/, "").toLowerCase();
    if (!IG_SKIP.has(h)) out.add(h);
  }
  return [...out];
}
const FB_SKIP = new Set(["groups", "events", "watch", "marketplace", "photo", "photo.php", "permalink.php", "story.php", "sharer", "share", "login", "help", "policies", "reel", "hashtag", "people", "profile.php", "pages", "ads", "business", "gaming"]);
export function fbPagesIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/facebook\.com\/(?:profile\.php\?(?:[^"'\s<>]*?&(?:amp;)?)?id=|people\/[^/"'\s<>]+\/)(\d{5,})/g)) out.add(`https://www.facebook.com/profile.php?id=${m[1]}`);
  for (const m of text.matchAll(/facebook\.com\/([A-Za-z0-9.\-]{2,60})/g)) {
    const h = m[1].replace(/\.+$/, "");
    if (!FB_SKIP.has(h.toLowerCase())) out.add(`https://www.facebook.com/${h}`);
  }
  return [...out];
}

/* ---------- Google Trends ---------- */

export interface TrendTerm {
  term: string;
  timeline: { date: string; label: string; value: number }[];
  regions: { name: string; value: number }[];
  top: { query: string; value: number }[];
  rising: { query: string; value: string }[];
  topics: { title: string; type: string; value: string }[];
}

const arr = (o: Item, ...keys: string[]): Item[] => {
  for (const k of keys) { const v = get(o, k); if (Array.isArray(v)) return v as Item[]; }
  return [];
};
const firstNum = (v: unknown): number => (Array.isArray(v) ? Number(v[0]) || 0 : Number(v) || 0);

/** Interesse ao longo do tempo, regiões e pesquisas relacionadas de cada termo (0,006 USD por termo). */
export async function googleTrends(terms: string[], geo = "PT", timeRange = "today 12-m"): Promise<TrendTerm[]> {
  const list = [...new Set(terms.map((t) => t.trim()).filter(Boolean))].slice(0, 5);
  if (!list.length) return [];
  const input: Item = { searchTerms: list, geo: (geo || "PT").toUpperCase(), viewedFrom: (geo || "pt").toLowerCase(), isMultiple: false, maxItems: list.length };
  if (timeRange && timeRange !== "today 12-m") input.timeRange = timeRange;
  const items = await runActor(ACTORS.gtrends, input, 240);
  return items.map((it) => {
    const timeline = arr(it, "interestOverTime_timelineData", "interestOverTime.timelineData", "timelineData").map((p) => ({
      date: p.time ? new Date(Number(p.time) * 1000).toISOString().slice(0, 10) : s(p.formattedAxisTime), label: s(p.formattedAxisTime) || s(p.formattedTime), value: firstNum(p.value),
    }));
    const regions = arr(it, "interestBySubregion", "interestByCity", "interestByRegion", "interestBy").map((r) => ({ name: s(r.geoName), value: firstNum(r.value) })).filter((r) => r.name && r.value > 0).sort((a, b) => b.value - a.value).slice(0, 10);
    const top = arr(it, "relatedQueries_top", "relatedQueries.top").map((q) => ({ query: s(q.query), value: Number(q.value) || 0 })).filter((q) => q.query).slice(0, 15);
    const rising = arr(it, "relatedQueries_rising", "relatedQueries.rising").map((q) => ({ query: s(q.query), value: s(q.formattedValue) || s(q.value) })).filter((q) => q.query).slice(0, 15);
    const topics = [...arr(it, "relatedTopics_rising", "relatedTopics.rising"), ...arr(it, "relatedTopics_top", "relatedTopics.top")].map((t) => ({ title: s(get(t, "topic.title")), type: s(get(t, "topic.type")), value: s(t.formattedValue) || s(t.value) })).filter((t) => t.title).slice(0, 12);
    return { term: s(it.searchTerm) || s(it.inputUrlOrTerm), timeline, regions, top, rising, topics };
  }).filter((t) => t.term);
}


/* ---------- Procura de concorrentes no Instagram ---------- */

export interface IgFull {
  handle: string; name: string; bio: string; followers: number | null; posts: number | null;
  category: string; website: string; picture: string; verified: boolean; private: boolean; business: boolean;
  /** Contas que o próprio Instagram sugere como semelhantes. */
  related: string[];
  /** País de "Sobre esta conta" (só quando a conta o mostra e se pediu `about`). */
  country: string;
  city: string; fbPage: string; lastPostAt: string; captions: string[]; locations: string[];
}

/** Perfis completos: sugeridos pelo Instagram, morada, página de Facebook ligada e últimas publicações. `about` junta o país (0,007 USD por perfil). */
export async function instagramFull(handles: string[], about = false): Promise<IgFull[]> {
  const list = [...new Set(handles.filter(Boolean))].slice(0, 40);
  if (!list.length) return [];
  const items = await runActor(ACTORS.instagram, { usernames: list, includeAboutSection: about }, 200);
  return items.filter((it) => s(it.username)).map((it) => {
    const latest = Array.isArray(it.latestPosts) ? (it.latestPosts as Item[]) : [];
    const dates = latest.map((p) => s(p.timestamp)).filter(Boolean).sort();
    return {
      handle: s(it.username).toLowerCase(), name: s(it.fullName), bio: s(it.biography), followers: n(it.followersCount), posts: n(it.postsCount),
      category: s(it.businessCategoryName), website: s(it.externalUrl), picture: s(it.profilePicUrl), verified: Boolean(it.verified),
      private: Boolean(it.private), business: Boolean(it.isBusinessAccount),
      related: (Array.isArray(it.relatedProfiles) ? (it.relatedProfiles as Item[]) : []).map((r) => s(r.username).toLowerCase()).filter(Boolean),
      country: s(get(it, "about.country") || get(it, "about.accountBasedIn") || get(it, "aboutSection.country") || it.accountBasedIn || it.country),
      city: s(get(it, "businessAddress.city_name")), fbPage: s(it.facebookPage),
      lastPostAt: dates[dates.length - 1] ?? "",
      captions: latest.slice(0, 12).map((p) => s(p.caption).replace(/\s+/g, " ").slice(0, 240)).filter(Boolean),
      locations: [...new Set(latest.map((p) => s(p.locationName)).filter(Boolean))].slice(0, 4),
    };
  });
}

/** Pesquisa de perfis do Instagram por termos (0,0027 USD por resultado). */
export async function instagramSearchUsers(terms: string[], limit = 15): Promise<{ handle: string; term: string }[]> {
  const list = [...new Set(terms.map((t) => t.replace(/[!?.,:;\-+=*&%$#@/\\~^|<>()[\]{}"'`]/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 4);
  if (!list.length) return [];
  const items = await runActor(ACTORS.igSearch, { search: list.join(","), searchType: "user", searchLimit: limit }, 150);
  return items.map((it) => ({ handle: s(it.username).toLowerCase(), term: s(it.searchTerm) })).filter((x) => x.handle);
}


/* ---------- Tendências das redes (página Tendências) ---------- */

export interface TkHashtag { name: string; views: number | null; videos: number | null; stage: string; momentum: number | null; url: string; curve: number[]; formal: boolean }
export interface TkSound { name: string; author: string; cover: string; url: string; commercial: boolean | null; uses: number | null }
export interface TkCreator { handle: string; name: string; followers: number | null; avatar: string; url: string; bio: string; category: string }

/**
 * Tendências do TikTok no país: hashtags (Creative Center; nos países fora da lista do Creative Center vêm do Explore),
 * sons e criadores (TikTok Explore com localização no país). Ator automation-lab/tiktok-trends-scraper:
 * 0,002 USD por hashtag, 0,05 USD por arranque + 0,0062 USD por som ou criador.
 */
export async function tiktokRadar(country: string): Promise<{ hashtags: TkHashtag[]; sounds: TkSound[]; creators: TkCreator[]; errors: string[] }> {
  const cc = (country || "PT").toUpperCase();
  const errors: string[] = [];
  const run = (trendType: string, maxResults: number) =>
    runActor(ACTORS.trends, { trendType, countryCode: cc, period: 30, maxResults }, 150, 2048).catch((e) => { errors.push(`TikTok (${trendType}): ${e instanceof Error ? e.message : "erro"}`); return [] as Item[]; });
  const [h, so, cr] = await Promise.all([run("hashtag", 20), run("sound", 15), run("creator", 12)]);
  const hashtags = h.map((it) => ({
    name: s(it.name).replace(/^#?/, "#"), views: n(it.videoViews), videos: n(it.publishedVideoCount), stage: s(it.trendStage || it.trend), momentum: n(it.momentumPct),
    url: s(it.hashtagUrl) || `https://www.tiktok.com/tag/${encodeURIComponent(s(it.name).replace(/^#/, ""))}`,
    curve: (Array.isArray(it.popularityCurve) ? (it.popularityCurve as Item[]) : []).map((p) => Number(p.value) || 0).slice(-14),
    formal: Boolean(it.isFormalRanking),
  })).filter((x) => x.name.length > 1);
  const sounds = so.map((it) => ({ name: s(it.name), author: s(it.soundAuthor), cover: s(it.soundCover), url: s(it.linkedVideoUrl || it.exampleVideoUrl), commercial: typeof it.isCommercial === "boolean" ? it.isCommercial : null, uses: n(it.videosInSample) })).filter((x) => x.name);
  const creators = cr.map((it) => {
    const handle = s(it.creatorHandle || it.name).replace(/^@?/, "@");
    return { handle, name: s(it.name), followers: n(it.followerCount), avatar: s(it.creatorAvatarUrl), url: s(it.creatorUrl) || `https://www.tiktok.com/${handle}`, bio: s(it.creatorBio).slice(0, 140), category: s(it.category) };
  }).filter((x) => x.handle.length > 1);
  return { hashtags, sounds, creators, errors };
}

export interface IgTagPost { url: string; image: string; owner: string; caption: string; likes: number | null; comments: number | null; type: string; date: string; tags: string[] }

/** Publicações de topo de hashtags do Instagram (apify/instagram-hashtag-scraper, 0,0026 USD por publicação; no plano gratuito só a primeira página). */
export async function instagramHashtagPosts(tags: string[], perTag = 10): Promise<Record<string, IgTagPost[]>> {
  const list = [...new Set(tags.map((t) => t.replace(/^#/, "").replace(/[^\p{L}\p{N}_]/gu, "").toLowerCase()).filter(Boolean))].slice(0, 5);
  if (!list.length) return {};
  const items = await runActor(ACTORS.igHashtag, { hashtags: list, resultsType: "posts", resultsLimit: perTag }, 180, 1024);
  const out: Record<string, IgTagPost[]> = Object.fromEntries(list.map((t) => [t, [] as IgTagPost[]]));
  for (const it of items) {
    const caption = s(it.caption);
    const own = (Array.isArray(it.hashtags) ? (it.hashtags as unknown[]).map((x) => s(x).toLowerCase()) : (caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((x) => x.slice(1).toLowerCase()));
    const key = list.find((t) => s(it.inputUrl).toLowerCase().includes(t) || s(it.searchTerm ?? it.query).toLowerCase() === t) ?? list.find((t) => own.includes(t));
    if (!key) continue;
    out[key].push({
      url: s(it.url) || (it.shortCode ? `https://www.instagram.com/p/${s(it.shortCode)}/` : ""), image: s(it.displayUrl), owner: s(it.ownerUsername),
      caption: caption.slice(0, 300), likes: n(it.likesCount), comments: n(it.commentsCount), type: typeOf(s(it.type) || s(it.productType)), date: s(it.timestamp), tags: own.slice(0, 30),
    });
  }
  return out;
}
