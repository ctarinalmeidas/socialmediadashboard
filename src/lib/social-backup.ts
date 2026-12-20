import "server-only";
import { createHash } from "node:crypto";
import { secondsLeft } from "./apify";
import { bdLeft, bdTiktok, brightdataReady } from "./brightdata";
import { readJson, writeJson } from "./private-json";
import type { CompetitorPost } from "./types";

/**
 * Recolha das redes sem ficar sem fonte (publicações e seguidores de Instagram, Facebook, TikTok, LinkedIn e X).
 * O Bright Data (5000 registos por mês) e o Apify (crédito do mês) continuam a ser as fontes principais, em `syncBrand`.
 * Este ficheiro junta:
 *
 * 1. Cache: o que uma fonte trouxe para uma conta fica guardado no armazenamento privado `pesquisas`
 *    (`redes/<rede>/<sha1>.json`) durante SOCIAL_CACHE_HOURS horas (por defeito 12). Carregar outra vez em
 *    "Atualizar dados" no mesmo dia não volta a gastar registos nem crédito.
 * 2. Reservas gratuitas e sem cartão, por ordem, para as contas que o Bright Data e o Apify não trouxeram:
 *    - Bright Data para o TikTok (o TikTok era só do Apify), dentro dos registos que sobram no mês
 *    - EnsembleData (ENSEMBLEDATA_TOKEN): 50 unidades por dia, renovam todos os dias; Instagram e TikTok
 *    - RapidAPI, plano Basic gratuito de um scraper de Instagram (RAPIDAPI_KEY): 1000 pedidos por mês
 *    - ScrapeCreators (SCRAPECREATORS_API_KEY): 100 créditos de oferta, uma só vez; todas as redes.
 *      Como não renovam, só servem a própria marca (os concorrentes esperam pela recolha seguinte).
 *    Uma fonte sem chave é saltada. Esgotada (401, 402, 403, 429 ou mensagem de crédito/limite) fica de fora
 *    até ao dia seguinte (EnsembleData), ao dia 1 (RapidAPI) ou 30 dias (ScrapeCreators); falha passageira, 10 minutos.
 * Nada pede cliques: sem chaves, fica tudo como antes.
 */

export type Net = "ig" | "tt" | "fb" | "li" | "x";
type Post = Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">;
export interface Got { posts: Post[]; followers: number | null; mediaCount: number | null; provider: string }
export interface Want {
  net: Net;
  /** @ (Instagram, TikTok, X) ou URL da página (Facebook, LinkedIn), já normalizado. */
  key: string;
  /** Publicações pedidas. */
  per: number;
  /** Conta da própria marca (tem prioridade e pode usar as reservas que não renovam). */
  brand: boolean;
}

const PLATFORM: Record<Net, string> = { ig: "Instagram", tt: "TikTok", fb: "Facebook", li: "LinkedIn", x: "X" };
const PREFIX: Record<Net, string> = { ig: "ig", tt: "tt", fb: "fb", li: "li", x: "x" };
type J = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : null);
const isObj = (v: unknown): v is J => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const get = (o: unknown, path: string): unknown => path.split(".").reduce<unknown>((a, k) => (a == null ? undefined : Array.isArray(a) ? a[Number(k)] : isObj(a) ? a[k] : undefined), o);
const first = (o: unknown, paths: string[]): unknown => { for (const p of paths) { const v = get(o, p); if (v != null && v !== "") return v; } return undefined; };
const firstNum = (o: unknown, paths: string[]): number | null => { for (const p of paths) { const v = num(get(o, p)); if (v != null) return v; } return null; };
const day = () => new Date().toISOString().slice(0, 10);
const month = () => new Date().toISOString().slice(0, 7);
const tomorrow = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); };
const nextMonth = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); };

/* ── Leitura tolerante das respostas (cada fonte tem o seu formato; os campos procuram-se por vários nomes) ── */
const DATE_KEYS = ["taken_at", "taken_at_timestamp", "create_time", "createTime", "created_at", "publishTime", "publish_time", "datePublished", "date_posted", "posted_at", "timestamp", "time"];
const POSTISH = ["shortcode", "code", "aweme_id", "post_id", "legacy", "tweet_id", "rest_id", ...DATE_KEYS];
const postish = (o: unknown) => isObj(o) && (isObj(o.node) ? POSTISH.some((k) => k in (o.node as J)) : POSTISH.some((k) => k in o));

/** A maior lista de objetos com cara de publicação em qualquer ponto da resposta. */
function findPosts(root: unknown): J[] {
  let best: J[] = [];
  const seen = new Set<unknown>();
  const walk = (v: unknown, depth: number) => {
    if (depth > 7 || v == null || typeof v !== "object" || seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v)) {
      const objs = v.filter(isObj);
      if (objs.length && objs.filter(postish).length >= Math.max(1, objs.length / 2) && objs.length > best.length) best = objs;
      for (const x of v.slice(0, 50)) walk(x, depth + 1);
      return;
    }
    for (const x of Object.values(v as J)) walk(x, depth + 1);
  };
  walk(root, 0);
  return best.map((o) => (isObj(o.node) ? (o.node as J) : o));
}

/** Seguidores em qualquer ponto da resposta (o primeiro número encontrado com um dos nomes conhecidos). */
const FOLLOWER_PATHS = ["follower_count", "followers_count", "followerCount", "edge_followed_by.count", "followers", "fans", "page_followers", "user_followers", "stats.followerCount", "legacy.followers_count"];
function findNumber(root: unknown, paths: string[]): number | null {
  const seen = new Set<unknown>();
  let out: number | null = null;
  const walk = (v: unknown, depth: number) => {
    if (out != null || depth > 6 || v == null || typeof v !== "object" || seen.has(v)) return;
    seen.add(v);
    if (!Array.isArray(v)) { const n = firstNum(v, paths); if (n != null) { out = n; return; } }
    for (const x of (Array.isArray(v) ? v.slice(0, 5) : Object.values(v as J))) walk(x, depth + 1);
  };
  walk(root, 0);
  return out;
}

const toIso = (v: unknown): string => {
  const n = num(v);
  if (n != null) return new Date(n < 1e12 ? n * 1000 : n).toISOString();
  const t = Date.parse(s(v));
  return Number.isFinite(t) ? new Date(t).toISOString() : "";
};
const imgOf = (v: unknown): string => (typeof v === "string" ? v : Array.isArray(v) ? imgOf(v[0]) : isObj(v) ? s(first(v, ["url", "url_list.0", "src", "uri"])) : "");

/** Uma publicação de qualquer fonte no formato do painel. */
export function normPost(raw: J, net: Net, handle: string): Post | null {
  const o: J = isObj(raw.legacy) ? { ...(raw.legacy as J), ...raw, views: get(raw, "views.count") ?? raw.views } : raw;
  let id = s(first(o, net === "x" ? ["id_str", "rest_id", "tweet_id", "id"] : net === "tt" ? ["aweme_id", "video_id", "post_id", "id"] : ["pk", "post_id", "id", "urn", "activity_urn"]));
  if (net === "ig") id = id.split("_")[0];
  const code = s(first(o, ["code", "shortcode"]));
  let url = s(first(o, ["url", "permalink", "post_url", "link", "share_url", "permalink_url"]));
  if (!id && url) id = url.replace(/[?#].*$/, "").replace(/\/$/, "").split("/").pop() ?? "";
  if (!id && code) id = code;
  if (!id) return null;
  if (!url && net === "ig" && code) url = `https://www.instagram.com/p/${code}/`;
  if (!url && net === "tt") url = `https://www.tiktok.com/@${handle}/video/${id}`;
  if (!url && net === "x") url = `https://x.com/${handle}/status/${id}`;
  const posted = toIso(first(o, DATE_KEYS));
  const likes = firstNum(o, ["like_count", "edge_liked_by.count", "edge_media_preview_like.count", "statistics.digg_count", "stats.diggCount", "digg_count", "diggCount", "favorite_count", "reactionCount", "reaction_count", "reactions_count", "reactions.total_count", "num_likes", "likeCount", "likes_count", "likes", "likes.count"]);
  const comments = firstNum(o, ["comment_count", "edge_media_to_comment.count", "edge_media_preview_comment.count", "statistics.comment_count", "stats.commentCount", "commentCount", "reply_count", "comments_count", "num_comments", "comments", "comments.count"]);
  const views = firstNum(o, ["play_count", "ig_play_count", "video_view_count", "video_play_count", "statistics.play_count", "stats.playCount", "playCount", "view_count", "viewCount", "videoViewCount", "views"]);
  const shares = firstNum(o, ["share_count", "statistics.share_count", "stats.shareCount", "shareCount", "retweet_count", "reshare_count", "num_shares", "shares", "repostCount"]);
  if (!posted && likes == null && comments == null) return null;
  const caption = s(first(o, ["caption.text", "edge_media_to_caption.edges.0.node.text", "desc", "full_text", "text", "description", "content", "message", "commentary", "caption", "title"]));
  const media = imgOf(first(o, ["image_versions2.candidates", "carousel_media.0.image_versions2.candidates", "display_url", "thumbnail_src", "thumbnail_url", "video.cover", "video.origin_cover", "video.dynamic_cover", "preview_image", "full_picture", "thumbnail", "image", "images", "entities.media.0.media_url_https", "extended_entities.media.0.media_url_https", "cover"]));
  const many = Array.isArray(o.carousel_media) || o.media_type === 8 || o.__typename === "GraphSidecar" || Array.isArray(o.image_post_info ?? get(o, "image_post_info.images")) || (Array.isArray(o.images) && o.images.length > 1);
  const video = o.media_type === 2 || o.is_video === true || /clips|reel|video/i.test(s(o.product_type) + s(o.type) + s(o.__typename)) || Boolean(get(o, "extended_entities.media.0.video_info"));
  const media_type = net === "ig" ? (many ? "Carrossel" : video ? "Reel" : "Imagem")
    : net === "tt" ? (many || o.image_post_info ? "Carrossel" : "Vídeo")
    : video ? "Vídeo" : many ? "Carrossel" : media ? "Imagem" : "Publicação";
  return { id: `${PREFIX[net]}_${id}`, platform: PLATFORM[net], handle, url, caption, media_type, media_url: media, posted_at: posted, likes, comments, views, shares };
}

/* ── Estado das reservas (esgotadas, unidades gastas) ───────────────────────── */
class SourceError extends Error { constructor(msg: string, public quota: boolean) { super(msg); } }
const quotaStatus = (st: number) => st === 401 || st === 402 || st === 403 || st === 429 || st === 432 || st === 433;
const statePath = () => `redes-estado/${month()}.json`;
interface State { blocked: Record<string, number>; used: Record<string, number> }
let state: State = { blocked: {}, used: {} };
let stateAt = 0;
async function loadState() {
  if (Date.now() - stateAt < 2 * 60_000) return;
  const saved = (await readJson<State>(statePath())) ?? { blocked: {}, used: {} };
  for (const [k, v] of Object.entries(saved.blocked ?? {})) if (v > (state.blocked[k] ?? 0)) state.blocked[k] = v;
  for (const [k, v] of Object.entries(saved.used ?? {})) if (v > (state.used[k] ?? 0)) state.used[k] = v;
  stateAt = Date.now();
}
const saveState = () => writeJson(statePath(), state);
const isBlocked = (id: string) => (state.blocked[id] ?? 0) > Date.now();
const block = (id: string, until: number) => { state.blocked[id] = Math.max(state.blocked[id] ?? 0, until); };
const used = (k: string) => state.used[k] ?? 0;
const spend = (k: string, n: number) => { state.used[k] = used(k) + n; };

async function getJson(url: string, headers: Record<string, string>, ms = 45000): Promise<{ j: unknown; units: number }> {
  const left = secondsLeft() - 10;
  if (left < 10) throw new SourceError("sem tempo", false);
  const r = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(Math.min(ms, left * 1000)) }).catch(() => { throw new SourceError("sem resposta", false); });
  const text = await r.text().catch(() => "");
  let j: unknown = null;
  try { j = JSON.parse(text); } catch { /* sem JSON */ }
  const msg = s(isObj(j) ? (j.detail ?? j.message ?? j.error) : "") || text.slice(0, 200);
  if (!r.ok) throw new SourceError(`${r.status} ${msg}`, quotaStatus(r.status) || /credit|quota|limit|exceed|balance|plan|insufficient|units/i.test(msg));
  return { j, units: Number(r.headers.get("units_charged")) || 0 };
}

/* ── Reservas ───────────────────────────────────────────────────────────────── */
interface Backup {
  id: string;
  nets: Net[];
  ready: () => boolean;
  /** Pode gastar mais agora? */
  room: (w: Want) => boolean;
  /** Quando fica esgotada: até quando sai da cadeia. */
  until: () => number;
  run: (w: Want) => Promise<Got>;
}

const ED = "https://ensembledata.com/apis";
const ED_DAILY = Number(process.env.ENSEMBLEDATA_DAILY) || 50;
const edKey = () => `ensembledata-${day()}`;
const RAPID_HOST = process.env.RAPIDAPI_IG_HOST || "best-instagram-scraper-free-1000-calls.p.rapidapi.com";
const RAPID_MONTHLY = Number(process.env.RAPIDAPI_IG_MONTHLY) || 1000;
const rapidKey = () => `rapidapi-${month()}`;
const SC = "https://api.scrapecreators.com";

const BACKUPS: Backup[] = [
  {
    id: "brightdata-tiktok", nets: ["tt"],
    ready: () => brightdataReady,
    room: () => true, // verificado em `backupFetch` com os registos que sobram
    until: nextMonth,
    run: async (w) => {
      const r = await bdTiktok([w.key], w.per);
      const p = r.profiles.find((x) => x.handle === w.key) ?? r.profiles[0];
      return { posts: r.posts.filter((x) => x.handle === w.key), followers: p?.followers ?? null, mediaCount: p?.posts ?? null, provider: "brightdata" };
    },
  },
  {
    id: "ensembledata", nets: ["ig", "tt"],
    ready: () => Boolean(process.env.ENSEMBLEDATA_TOKEN),
    room: () => used(edKey()) < ED_DAILY - 3,
    until: tomorrow,
    run: async (w) => {
      const t = `token=${encodeURIComponent(process.env.ENSEMBLEDATA_TOKEN!)}`;
      let units = 0;
      try {
        if (w.net === "ig") {
          const info = await getJson(`${ED}/instagram/user/info?username=${encodeURIComponent(w.key)}&${t}`, {});
          units += info.units;
          const user = isObj(info.j) && "data" in info.j ? (info.j as J).data : info.j;
          const uid = s(first(user, ["pk", "id", "pk_id", "user.pk", "user.id"]));
          const followers = findNumber(user, FOLLOWER_PATHS);
          const mediaCount = findNumber(user, ["media_count", "edge_owner_to_timeline_media.count", "posts_count"]);
          if (!uid) return { posts: [], followers, mediaCount, provider: "ensembledata" };
          const posts = await getJson(`${ED}/instagram/user/posts?user_id=${uid}&depth=1&chunk_size=${Math.min(12, w.per)}&${t}`, {});
          units += posts.units;
          return { posts: findPosts(posts.j).map((p) => normPost(p, "ig", w.key)).filter((p): p is Post => !!p).slice(0, w.per), followers, mediaCount, provider: "ensembledata" };
        }
        const vids = await getJson(`${ED}/tt/user/posts?username=${encodeURIComponent(w.key)}&depth=1&${t}`, {});
        units += vids.units;
        const posts = findPosts(vids.j).map((p) => normPost(p, "tt", w.key)).filter((p): p is Post => !!p).slice(0, w.per);
        const followers = findNumber(findPosts(vids.j)[0]?.author, FOLLOWER_PATHS);
        return { posts, followers, mediaCount: null, provider: "ensembledata" };
      } finally {
        spend(edKey(), units || 2);
      }
    },
  },
  {
    id: "rapidapi-instagram", nets: ["ig"],
    ready: () => Boolean(process.env.RAPIDAPI_KEY),
    room: () => used(rapidKey()) < RAPID_MONTHLY - 2,
    until: nextMonth,
    run: async (w) => {
      const h = { "x-rapidapi-key": process.env.RAPIDAPI_KEY!, "x-rapidapi-host": RAPID_HOST };
      const base = `https://${RAPID_HOST}`;
      let calls = 0;
      try {
        const [prof, posts] = await Promise.allSettled([
          getJson(`${base}/users/profile?user=${encodeURIComponent(w.key)}`, h).finally(() => { calls++; }),
          getJson(`${base}/users/posts?user=${encodeURIComponent(w.key)}`, h).finally(() => { calls++; }),
        ]);
        if (prof.status === "rejected" && posts.status === "rejected") throw posts.reason;
        const pj = prof.status === "fulfilled" ? prof.value.j : null;
        return {
          posts: posts.status === "fulfilled" ? findPosts(posts.value.j).map((p) => normPost(p, "ig", w.key)).filter((p): p is Post => !!p).slice(0, w.per) : [],
          followers: findNumber(pj, FOLLOWER_PATHS), mediaCount: findNumber(pj, ["media_count", "edge_owner_to_timeline_media.count", "posts_count", "posts"]), provider: "rapidapi",
        };
      } finally {
        spend(rapidKey(), calls);
      }
    },
  },
  {
    id: "scrapecreators", nets: ["ig", "tt", "fb", "li", "x"],
    ready: () => Boolean(process.env.SCRAPECREATORS_API_KEY),
    // Créditos de oferta que não renovam: só para a própria marca, salvo SCRAPECREATORS_RIVALS=1.
    room: (w) => w.brand || process.env.SCRAPECREATORS_RIVALS === "1",
    until: () => Date.now() + 30 * 86_400_000,
    run: async (w) => {
      const h = { "x-api-key": process.env.SCRAPECREATORS_API_KEY! };
      const q = encodeURIComponent(w.key);
      const [postsPath, profPath] = {
        ig: [`/v2/instagram/user/posts?handle=${q}&trim=true`, `/v1/instagram/profile?handle=${q}&trim=true`],
        tt: [`/v3/tiktok/profile/videos?handle=${q}&trim=true`, `/v1/tiktok/profile?handle=${q}`],
        fb: [`/v1/facebook/profile/posts?url=${q}`, `/v1/facebook/profile?url=${q}`],
        li: [`/v1/linkedin/company/posts?url=${q}`, `/v1/linkedin/company?url=${q}`],
        x: [`/v1/twitter/user-tweets?handle=${q}`, `/v1/twitter/profile?handle=${q}`],
      }[w.net];
      // O perfil (seguidores) só para a marca: cada pedido gasta um crédito.
      const [posts, prof] = await Promise.allSettled([getJson(SC + postsPath, h), w.brand ? getJson(SC + profPath, h) : Promise.reject(new SourceError("-", false))]);
      if (posts.status === "rejected") throw posts.reason;
      const pj = prof.status === "fulfilled" ? prof.value.j : null;
      const list = findPosts(posts.value.j);
      return {
        posts: list.map((p) => normPost(p, w.net, w.key)).filter((p): p is Post => !!p).slice(0, w.per),
        followers: findNumber(pj, FOLLOWER_PATHS) ?? (w.net === "tt" || w.net === "x" ? findNumber(list[0], ["author.follower_count", "core.user_results.result.legacy.followers_count"]) : null),
        mediaCount: null, provider: "scrapecreators",
      };
    },
  },
];

/** Reservas por ordem e se estão disponíveis agora (para `/api/sources`). */
export async function backupSources(): Promise<{ id: string; nets: Net[]; ready: boolean; blockedUntil: string | null; used?: number; limit?: number }[]> {
  await loadState();
  return BACKUPS.map((b) => ({
    id: b.id, nets: b.nets, ready: b.ready(), blockedUntil: isBlocked(b.id) ? new Date(state.blocked[b.id]).toISOString() : null,
    ...(b.id === "ensembledata" ? { used: used(edKey()), limit: ED_DAILY } : b.id === "rapidapi-instagram" ? { used: used(rapidKey()), limit: RAPID_MONTHLY } : {}),
  }));
}

/* ── Cache das recolhas ─────────────────────────────────────────────────────── */
const CACHE_MS = (Number(process.env.SOCIAL_CACHE_HOURS) || 12) * 3_600_000;
const cachePath = (net: Net, key: string) => `redes/${net}/${createHash("sha1").update(key.trim().toLowerCase()).digest("hex")}.json`;

/** O que já se recolheu desta conta nas últimas horas, se chega para o pedido (pelo menos `per` publicações ou todas as que a conta tem). */
export async function cacheGet(w: Want): Promise<Got | null> {
  const hit = await readJson<Got & { at: number; per: number }>(cachePath(w.net, w.key));
  if (!hit || Date.now() - hit.at > CACHE_MS) return null;
  if (hit.per < w.per && hit.posts.length >= hit.per) return null;
  return { posts: hit.posts, followers: hit.followers, mediaCount: hit.mediaCount, provider: `cache:${hit.provider}` };
}
/** Guarda uma recolha com publicações ou seguidores. */
export async function cachePut(w: Want, g: Got) {
  if (!g.posts.length && g.followers == null) return;
  await writeJson(cachePath(w.net, w.key), { ...g, provider: g.provider.replace(/^cache:/, ""), per: w.per, at: Date.now() });
}

/**
 * Recolhe pelas reservas as contas que as fontes principais não trouxeram. A marca primeiro.
 * Cada conta passa pelas reservas por ordem até uma trazer publicações. Para quando falta tempo ao pedido.
 */
export async function backupFetch(wants: Want[]): Promise<{ want: Want; got: Got }[]> {
  if (!wants.length || !BACKUPS.some((b) => b.ready())) return [];
  await loadState();
  const out: { want: Want; got: Got }[] = [];
  let bdBudget = brightdataReady ? await bdLeft().catch(() => 0) : 0;
  let changed = false;
  const order = [...wants].sort((a, z) => Number(z.brand) - Number(a.brand));
  for (const w of order) {
    if (secondsLeft() < 45) break;
    let best: Got | null = null;
    for (const b of BACKUPS) {
      if (!b.nets.includes(w.net) || !b.ready() || isBlocked(b.id) || !b.room(w)) continue;
      if (b.id === "brightdata-tiktok") { if (bdBudget < w.per + 1) continue; bdBudget -= w.per + 1; }
      try {
        const g = await b.run(w);
        changed = changed || b.id !== "brightdata-tiktok";
        if (g.posts.length) { best = g; break; }
        if (!best && g.followers != null) best = g;
      } catch (e) {
        const quota = e instanceof SourceError && e.quota;
        block(b.id, quota ? b.until() : Date.now() + 10 * 60_000);
        changed = true;
      }
    }
    if (best) { out.push({ want: w, got: best }); await cachePut(w, best); }
  }
  if (changed) await saveState();
  return out;
}
