import "server-only";
/**
 * Bright Data (Web Scraper API): fonte principal das publicações públicas de Instagram, Facebook, LinkedIn e X
 * (o TikTok continua no Apify, que também serve de reserva quando o Bright Data falha ou o plano do mês acaba).
 * Plano gratuito: 5000 registos por mês, sem cartão. Precisa de BRIGHTDATA_API_KEY; sem ela, nada corre.
 * Cada registo devolvido conta: o painel soma-os por marca em `insights` (`kind = 'bdusage'`, um por marca e mês)
 * e só pede o que cabe no que sobra (`bdLeft`). BRIGHTDATA_MONTHLY muda o limite (por defeito 5000).
 * Pedido síncrono (`/datasets/v3/scrape`); se demorar mais de ~1 minuto chega um `snapshot_id`, que se acompanha até ao fim
 * dentro do tempo que sobra ao pedido (`secondsLeft`).
 */
import { OutOfTime, secondsLeft } from "./apify";
import { admin } from "./server";
import type { CompetitorPost } from "./types";
import type { Profile } from "./apify";

export const brightdataReady = Boolean(process.env.BRIGHTDATA_API_KEY);

const DS = {
  igProfiles: process.env.BRIGHTDATA_IG_PROFILES || "gd_l1vikfch901nx3by4",
  igPosts: process.env.BRIGHTDATA_IG_POSTS || "gd_lk5ns7kz21pck8jpis",
  fbPosts: process.env.BRIGHTDATA_FB_POSTS || "gd_lkaxegm826bjpoo9m5",
  liPosts: process.env.BRIGHTDATA_LI_POSTS || "gd_lyy3tktm25m4avu764",
  xProfiles: process.env.BRIGHTDATA_X_PROFILES || "gd_lwxmeb2u1cniijd7t4",
  ttProfiles: process.env.BRIGHTDATA_TT_PROFILES || "gd_l1villgoiiidt09ci",
  ttPosts: process.env.BRIGHTDATA_TT_POSTS || "gd_lu702nij2f790tmv9h",
};

/* ── Registos do mês ─────────────────────────────────────────────────────────── */
export const BD_MONTHLY = Number(process.env.BRIGHTDATA_MONTHLY) || 5000;
const month = () => new Date().toISOString().slice(0, 7);
let usageCache: { at: number; used: number } = { at: 0, used: 0 };
/** Registos já usados este mês (todas as marcas), guardado 2 minutos. */
export async function bdUsed(): Promise<number> {
  if (Date.now() - usageCache.at < 120_000) return usageCache.used;
  const { data } = await admin().from("insights").select("data").eq("kind", "bdusage").like("id", `bdusage-${month()}-%`);
  const used = (data ?? []).reduce((a, r) => a + (Number((r.data as { used?: number })?.used) || 0), 0);
  usageCache = { at: Date.now(), used };
  return used;
}
/** Registos que ainda sobram este mês. */
export async function bdLeft(): Promise<number> { return brightdataReady ? Math.max(0, BD_MONTHLY - (await bdUsed())) : 0; }
/** Soma os registos gastos por uma marca este mês. */
export async function bdSpend(brandId: string, n: number) {
  if (!n) return;
  const sb = admin();
  const id = `bdusage-${month()}-${brandId}`;
  const { data } = await sb.from("insights").select("data").eq("id", id).maybeSingle();
  const prev = Number((data?.data as { used?: number } | undefined)?.used) || 0;
  await sb.from("insights").upsert({ id, brand_id: brandId, kind: "bdusage", data: { used: prev + n, month: month() }, sources: [], created_at: new Date().toISOString() });
  usageCache = { at: Date.now(), used: usageCache.used + n };
}
const API = "https://api.brightdata.com/datasets/v3";

type Item = Record<string, unknown>;
type Post = Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">;
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${process.env.BRIGHTDATA_API_KEY}` });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const rowsOf = (j: unknown): Item[] => (Array.isArray(j) ? (j as Item[]) : j && typeof j === "object" && Array.isArray((j as Item).data) ? ((j as Item).data as Item[]) : []).filter((x) => x && typeof x === "object" && !x.error && !x.error_code);

/** Corre um conjunto de dados e devolve os registos (sem erros). */
/** Registos devolvidos desde o arranque do pedido (para `bdSpend`). */
let spentNow = 0;
export const bdTake = () => { const n = spentNow; spentNow = 0; return n; };
/** Para recolhas do Bright Data feitas fora deste ficheiro (Tendências, `trends-alt.ts`): somam ao mesmo contador. */
export const bdCount = (n: number) => { spentNow += n; };
async function scrape(dataset: string, input: Item[], extra = ""): Promise<Item[]> {
  const rows = await scrapeRaw(dataset, input, extra);
  spentNow += rows.length;
  return rows;
}
async function scrapeRaw(dataset: string, input: Item[], extra = ""): Promise<Item[]> {
  if (!brightdataReady || !input.length) return [];
  const left = secondsLeft() - 15;
  if (left < 30) throw new OutOfTime();
  const deadline = Date.now() + Math.min(left, 200) * 1000;
  const r = await fetch(`${API}/scrape?dataset_id=${dataset}&format=json&include_errors=true${extra}`, {
    method: "POST", headers: headers(), body: JSON.stringify({ input }), cache: "no-store",
    signal: AbortSignal.timeout(Math.max(5, deadline - Date.now())),
  }).catch(() => { throw new Error("Bright Data sem resposta."); });
  if (r.status === 202) {
    const { snapshot_id: id } = (await r.json().catch(() => ({}))) as { snapshot_id?: string };
    if (!id) throw new Error("Bright Data não devolveu o pedido.");
    while (Date.now() < deadline - 8000) {
      await sleep(6000);
      const p = await fetch(`${API}/progress/${id}`, { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(15000) }).then((x) => x.json()).catch(() => ({})) as { status?: string };
      if (p.status === "failed") throw new Error("Bright Data: a recolha falhou.");
      if (p.status === "ready") {
        const d = await fetch(`${API}/snapshot/${id}?format=json`, { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(Math.max(8000, deadline - Date.now())) });
        return rowsOf(await d.json().catch(() => []));
      }
    }
    throw new Error("Bright Data não terminou a tempo; fica para a atualização seguinte.");
  }
  if (!r.ok) { const t = await r.text().catch(() => ""); throw new Error(`Bright Data respondeu ${r.status}${t ? `: ${t.slice(0, 160)}` : ""}`); }
  return rowsOf(await r.json().catch(() => []));
}

const igType = (t: string, n: number) => {
  const x = t.toLowerCase();
  if (x.includes("carousel") || n > 1) return "Carrossel";
  if (x.includes("video") || x.includes("reel") || x.includes("clip")) return "Reel";
  return "Imagem";
};
const firstUrl = (v: unknown): string => (Array.isArray(v) ? s(typeof v[0] === "object" ? (v[0] as Item).url : v[0]) : s(v));

/** Instagram: perfil (seguidores, publicações) e as últimas publicações de cada conta. */
export async function bdInstagram(handles: string[], perAccount = 12): Promise<{ profiles: Profile[]; posts: Post[] }> {
  if (!handles.length) return { profiles: [], posts: [] };
  const urls = handles.map((h) => ({ url: `https://www.instagram.com/${h}/` }));
  const [prof, posts] = await Promise.allSettled([
    scrape(DS.igProfiles, urls),
    scrape(DS.igPosts, urls.map((u) => ({ ...u, num_of_posts: perAccount })), "&type=discover_new&discover_by=url"),
  ]);
  if (prof.status === "rejected" && posts.status === "rejected") throw prof.reason;
  const profiles: Profile[] = (prof.status === "fulfilled" ? prof.value : []).map((it) => ({
    handle: s(it.account || it.username).toLowerCase(), followers: n(it.followers), posts: n(it.posts_count), bio: s(it.biography), name: s(it.full_name),
  })).filter((p) => p.handle);
  const out: Post[] = [];
  for (const p of posts.status === "fulfilled" ? posts.value : []) {
    const id = s(p.post_id || p.shortcode || p.pk);
    const handle = s(p.user_posted).toLowerCase();
    if (!id || !handle) continue;
    const pics = Array.isArray(p.photos) ? p.photos.length : 0;
    out.push({
      id: `ig_${id}`, platform: "Instagram", handle, url: s(p.url), caption: s(p.description),
      media_type: igType(s(p.content_type || p.product_type), pics), media_url: s(p.thumbnail) || firstUrl(p.photos) || firstUrl(p.images),
      posted_at: s(p.date_posted), likes: n(p.likes), comments: n(p.num_comments), views: n(p.video_view_count) ?? n(p.video_play_count), shares: null,
    });
  }
  return { profiles, posts: out };
}

/** Facebook: últimas publicações de cada página, com os seguidores da página. `handle` = URL pedido, para ligar à conta certa. */
export async function bdFacebook(urls: string[], perPage = 10): Promise<{ posts: Post[]; followers: { url: string; followers: number }[] }> {
  if (!urls.length) return { posts: [], followers: [] };
  const items = await scrape(DS.fbPosts, urls.map((url) => ({ url, num_of_posts: perPage })));
  const posts: Post[] = [];
  const followers = new Map<string, number>();
  for (const it of items) {
    const id = s(it.post_id || it.shortcode);
    const input = s((it.input as Item | undefined)?.url) || s(it.page_url || it.user_url);
    const f = n(it.page_followers);
    if (input && f != null) followers.set(input, f);
    if (!id) continue;
    const att = (Array.isArray(it.attachments) ? it.attachments : []) as Item[];
    const video = att.some((a) => s(a.type).toLowerCase().includes("video")) || s(it.post_type).toLowerCase().includes("video") || s(it.post_type).toLowerCase().includes("reel");
    posts.push({
      id: `fb_${id}`, platform: "Facebook", handle: input, url: s(it.url), caption: s(it.content),
      media_type: video ? "Vídeo" : att.length > 1 ? "Carrossel" : att.length ? "Imagem" : "Publicação",
      media_url: s(att[0]?.thumbnail_url || att[0]?.url),
      posted_at: s(it.date_posted), likes: n(it.likes), comments: n(it.num_comments), views: n(it.video_view_count) ?? n(it.play_count), shares: n(it.num_shares),
    });
  }
  return { posts, followers: [...followers].map(([url, followers]) => ({ url, followers })) };
}

const shortcode = (u: string) => u.replace(/[?#].*$/, "").replace(/\/$/, "").split("/").pop() ?? "";

/** LinkedIn: publicações das páginas de empresa desde `sinceDays` dias, com os seguidores da página. `handle` = URL pedido. */
export async function bdLinkedin(urls: string[], sinceDays = 14): Promise<{ posts: Post[]; followers: { url: string; followers: number }[] }> {
  if (!urls.length) return { posts: [], followers: [] };
  const start = new Date(Date.now() - sinceDays * 86400000).toISOString();
  const items = await scrape(DS.liPosts, urls.map((url) => ({ url, start_date: start })), "&type=discover_new&discover_by=company_url");
  const posts: Post[] = [];
  const followers = new Map<string, number>();
  for (const it of items) {
    const input = s((it.input as Item | undefined)?.url) || s(it.use_url || it.user_url || it.company_url);
    const f = n(it.user_followers);
    if (input && f != null) followers.set(input, f);
    const id = s(it.id || it.post_id) || shortcode(s(it.url));
    if (!id) continue;
    const imgs = Array.isArray(it.images) ? it.images : [];
    const video = Boolean(it.videos && (!Array.isArray(it.videos) || it.videos.length)) || s(it.post_type).toLowerCase().includes("video");
    const doc = s(it.post_type).toLowerCase().includes("document");
    posts.push({
      id: `li_${id}`, platform: "LinkedIn", handle: input, url: s(it.url), caption: s(it.post_text || it.title),
      media_type: video ? "Vídeo" : doc || imgs.length > 1 ? "Carrossel" : imgs.length ? "Imagem" : "Publicação",
      media_url: firstUrl(imgs) || s(it.video_thumbnail),
      posted_at: s(it.date_posted), likes: n(it.num_likes), comments: n(it.num_comments), views: null, shares: n(it.num_shares ?? it.num_reposts),
    });
  }
  return { posts, followers: [...followers].map(([url, followers]) => ({ url, followers })) };
}

/** X: um registo por perfil, com os seguidores e as publicações mais recentes que o perfil mostra. */
export async function bdX(handles: string[]): Promise<{ profiles: { handle: string; followers: number | null }[]; posts: Post[] }> {
  if (!handles.length) return { profiles: [], posts: [] };
  const items = await scrape(DS.xProfiles, handles.map((h) => ({ url: `https://x.com/${h}` })));
  const profiles: { handle: string; followers: number | null }[] = [];
  const posts: Post[] = [];
  for (const it of items) {
    const handle = (s(it.id || it.user_name || it.username) || shortcode(s((it.input as Item | undefined)?.url || it.url))).replace(/^@/, "").toLowerCase();
    if (!handle) continue;
    profiles.push({ handle, followers: n(it.followers) });
    for (const p of (Array.isArray(it.posts) ? it.posts : []) as Item[]) {
      const id = s(p.post_id || p.id) || shortcode(s(p.post_url || p.url));
      if (!id) continue;
      const photos = Array.isArray(p.photos) ? p.photos : [];
      const video = Array.isArray(p.videos) ? p.videos.length > 0 : Boolean(p.videos);
      posts.push({
        id: `x_${id}`, platform: "X", handle, url: s(p.post_url || p.url), caption: s(p.description || p.text),
        media_type: video ? "Vídeo" : photos.length > 1 ? "Carrossel" : photos.length ? "Imagem" : "Publicação",
        media_url: firstUrl(photos),
        posted_at: s(p.date_posted), likes: n(p.likes), comments: n(p.replies), views: n(p.views), shares: n(p.reposts),
      });
    }
  }
  return { profiles, posts };
}

/**
 * TikTok: reserva quando o Apify não traz o perfil (sem crédito ou falha). Perfil (seguidores, vídeos)
 * e os últimos vídeos de cada conta (TikTok Posts, discover_by=profile_url). Conta nos mesmos registos do mês.
 */
export async function bdTiktok(handles: string[], perAccount = 8): Promise<{ profiles: Profile[]; posts: Post[] }> {
  if (!handles.length) return { profiles: [], posts: [] };
  const urls = handles.map((h) => ({ url: `https://www.tiktok.com/@${h}` }));
  const [prof, posts] = await Promise.allSettled([
    scrape(DS.ttProfiles, urls),
    scrape(DS.ttPosts, urls.map((u) => ({ ...u, num_of_posts: perAccount })), "&type=discover_new&discover_by=profile_url"),
  ]);
  if (prof.status === "rejected" && posts.status === "rejected") throw prof.reason;
  const handleOf = (it: Item) => (s(it.profile_username || it.account_id_name || it.username) || s(it.url || it.profile_url).replace(/^.*\/@/, "").replace(/[/?#].*$/, "")).replace(/^@/, "").toLowerCase();
  const profiles: Profile[] = (prof.status === "fulfilled" ? prof.value : []).map((it) => ({
    handle: handleOf(it), followers: n(it.followers), posts: n(it.videos_count), bio: s(it.biography || it.signature), name: s(it.nickname),
  })).filter((p) => p.handle);
  const out: Post[] = [];
  for (const p of posts.status === "fulfilled" ? posts.value : []) {
    const id = s(p.post_id || p.id);
    const handle = handleOf(p);
    if (!id || !handle) continue;
    const created = p.create_time;
    const posted = typeof created === "number" ? new Date(created * (created < 1e12 ? 1000 : 1)).toISOString() : s(created);
    out.push({
      id: `tt_${id}`, platform: "TikTok", handle, url: s(p.url) || `https://www.tiktok.com/@${handle}/video/${id}`, caption: s(p.description),
      media_type: Array.isArray(p.carousel_images) && p.carousel_images.length ? "Carrossel" : "Vídeo",
      media_url: s(p.preview_image || p.cover_image || p.thumbnail),
      posted_at: posted, likes: n(p.digg_count ?? p.likes), comments: n(p.comment_count), views: n(p.play_count), shares: n(p.share_count),
    });
    if (!profiles.some((x) => x.handle === handle) && n(p.profile_followers) != null) profiles.push({ handle, followers: n(p.profile_followers), posts: null, bio: "", name: "" });
  }
  return { profiles, posts: out };
}
