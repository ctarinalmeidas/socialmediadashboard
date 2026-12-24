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
import { FB_POST, IG_POST, saysSomething, type PlaceHit, type PublicComment } from "./feedback-shared";
import type { Profile } from "./apify";

export const brightdataReady = Boolean(process.env.BRIGHTDATA_API_KEY);

const DS = {
  igProfiles: process.env.BRIGHTDATA_IG_PROFILES || "gd_l1vikfch901nx3by4",
  igPosts: process.env.BRIGHTDATA_IG_POSTS || "gd_lk5ns7kz21pck8jpis",
  fbPosts: process.env.BRIGHTDATA_FB_POSTS || "gd_lkaxegm826bjpoo9m5",
  liPosts: process.env.BRIGHTDATA_LI_POSTS || "gd_lyy3tktm25m4avu764",
  igComments: process.env.BRIGHTDATA_IG_COMMENTS || "gd_ltppn085pokosxh13",
  fbComments: process.env.BRIGHTDATA_FB_COMMENTS || "gd_lkay758p1eanlolqw8",
  gmaps: process.env.BRIGHTDATA_GMAPS || "gd_m8ebnr0q2qlklc02fz",
  gmapsReviews: process.env.BRIGHTDATA_GMAPS_REVIEWS || "gd_luzfs1dn2oa0teb81",
  xProfiles: process.env.BRIGHTDATA_X_PROFILES || "gd_lwxmeb2u1cniijd7t4",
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
async function scrape(dataset: string, input: Item[], extra = "", limit = 0): Promise<Item[]> {
  const rows = await scrapeRaw(dataset, input, extra, limit);
  spentNow += rows.length;
  return rows;
}
async function scrapeRaw(dataset: string, input: Item[], extra = "", limit = 0): Promise<Item[]> {
  if (!brightdataReady || !input.length) return [];
  const left = secondsLeft() - 15;
  if (left < 30) throw new OutOfTime();
  const deadline = Date.now() + Math.min(left, 200) * 1000;
  const r = await fetch(`${API}/scrape?dataset_id=${dataset}&format=json&include_errors=true${extra}`, {
    method: "POST", headers: headers(), body: JSON.stringify({ input, ...(limit ? { limit_per_input: limit } : {}) }), cache: "no-store",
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
export async function bdInstagram(handles: string[], perAccount = 12): Promise<{ profiles: Profile[]; posts: Post[]; said: (PublicComment & { handle: string; author: string })[] }> {
  if (!handles.length) return { profiles: [], posts: [], said: [] };
  const urls = handles.map((h) => ({ url: `https://www.instagram.com/${h}/` }));
  const [prof, posts] = await Promise.allSettled([
    scrape(DS.igProfiles, urls),
    scrape(DS.igPosts, urls.map((u) => ({ ...u, num_of_posts: perAccount })), "&type=discover_new&discover_by=url"),
  ]);
  if (prof.status === "rejected" && posts.status === "rejected") throw prof.reason;
  const profiles: Profile[] = (prof.status === "fulfilled" ? prof.value : []).map((it) => ({
    handle: s(it.account || it.username).toLowerCase(), followers: n(it.followers), posts: n(it.posts_count), bio: s(it.biography), name: s(it.full_name),
  })).filter((p) => p.handle);
  const out: Post[] = [], said: (PublicComment & { handle: string; author: string })[] = [];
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
    // A publicação já traz os últimos comentários: não gastam mais nenhum registo.
    for (const c of Array.isArray(p.latest_comments) ? (p.latest_comments as Item[]) : []) {
      const text = s(c?.comments ?? c?.comment ?? c?.text);
      if (saysSomething(text)) said.push({ text, platform: "Instagram", post_url: s(p.url), date: dayOf(c.date_of_comment ?? c.comment_date ?? c.date ?? c.timestamp), likes: n(c.likes), handle, author: s(c.user_commenting ?? c.username ?? c.user) });
    }
  }
  return { profiles, posts: out, said };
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

const dayOf = (v: unknown) => { const t = Date.parse(s(v)); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : ""; };

/** Um pedido entregue que não acabou a tempo: `id` serve para o ir buscar mais tarde (`bdResume`). */
export class BdPending extends Error { constructor(readonly id: string) { super("A recolha continua em segundo plano."); } }

/** Os registos de um pedido entregue: null enquanto não termina. Se só vierem erros, lança o motivo. */
export async function bdResume(id: string): Promise<Item[] | null> {
  const p = await fetch(`${API}/progress/${id}`, { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(15000) }).then((r) => r.json()).catch(() => null) as { status?: string } | null;
  if (p?.status === "failed") throw new Error("a recolha falhou.");
  if (p?.status !== "ready") return null;
  const r = await fetch(`${API}/snapshot/${id}?format=json`, { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(40000) }).catch(() => null);
  if (!r?.ok || r.status === 202) return null;
  const j = await r.json().catch(() => null) as unknown;
  if (!Array.isArray(j)) return null;
  const rows = rowsOf(j), bad = (j as Item[]).find((x) => x?.error || x?.error_code);
  spentNow += rows.length;
  if (!rows.length && bad) console.warn(`[comentarios] ${id}: ${s(bad.error_code)} ${s(bad.error).slice(0, 160)}`);
  return rows;
}

/** Entrega o pedido e espera o que couber. Os comentários e as avaliações passam muitas vezes de um minuto, o limite do pedido síncrono. */
async function later(dataset: string, input: Item[], extra = "", limit = 0): Promise<Item[]> {
  if (!brightdataReady || !input.length) return [];
  if (secondsLeft() < 40) throw new OutOfTime();
  const r = await fetch(`${API}/trigger?dataset_id=${dataset}&format=json&include_errors=true${extra}`, {
    method: "POST", headers: headers(), body: JSON.stringify({ input, ...(limit ? { limit_per_input: limit } : {}) }), cache: "no-store", signal: AbortSignal.timeout(20000),
  }).catch(() => { throw new Error("Bright Data sem resposta."); });
  const t = await r.text();
  if (!r.ok) throw new Error(`Bright Data respondeu ${r.status}: ${t.slice(0, 160)}`);
  let id = "";
  try { id = s((JSON.parse(t) as Item).snapshot_id); } catch { /* resposta sem JSON */ }
  if (!id) throw new Error("Bright Data não devolveu o pedido.");
  const end = Date.now() + Math.min(secondsLeft() - 60, 90) * 1000;
  while (Date.now() < end) {
    await sleep(6000);
    const rows = await bdResume(id);
    if (rows) return rows;
  }
  throw new BdPending(id);
}

/** O nome da conta vem por vezes tapado ("met***r"): o endereço do perfil confirma quem escreveu. */
export function commentRows(net: "Instagram" | "Facebook", rows: Item[], own: (author: string) => boolean): PublicComment[] {
  return rows.flatMap((r): PublicComment[] => {
    const text = s(r.comment ?? r.comment_text), by = s(r.comment_user_url ?? r.user_url).replace(/[?#].*$/, "").replace(/\/+$/, "").split("/").pop() ?? "";
    if (!saysSomething(text) || own(s(r.comment_user ?? r.user_name)) || (by && own(by))) return [];
    return [{ text, platform: net, post_url: s(r.post_url) || s((r.input as Item | undefined)?.url) || s(r.url), date: dayOf(r.comment_date ?? r.date_created), likes: n(r.likes_number ?? r.num_likes) }];
  });
}
/** Comentários públicos de publicações do Instagram ou do Facebook. `own` reconhece as respostas da própria marca. */
export async function bdComments(net: "Instagram" | "Facebook", urls: string[], perPost: number, own: (author: string) => boolean): Promise<PublicComment[]> {
  const list = urls.filter((u) => (net === "Instagram" ? IG_POST : FB_POST).test(u)).map((url) => ({ url }));
  return commentRows(net, await later(net === "Instagram" ? DS.igComments : DS.fbComments, list, "", perPost), own);
}

export const placeRows = (rows: Item[]): PlaceHit[] => rows.filter((r) => r.permanently_closed !== true).map((r) => ({ id: s(r.place_id), name: s(r.name), url: s(r.url), website: s(r.open_website), rating: Number(r.rating) || null, count: n(r.reviews_count), address: s(r.address), phone: s(r.phone_number) })).filter((p) => p.name && p.url);
/** Fichas do Google Maps com este nome no país. */
export const bdPlaces = async (name: string, country: string): Promise<PlaceHit[]> => placeRows(await later(DS.gmaps, [{ country: country.toUpperCase(), keyword: name }], "&type=discover_new&discover_by=location", 6));

export function reviewRows(rows: Item[]): { reviews: PublicComment[]; places: PlaceHit[] } {
  const reviews: PublicComment[] = [], places = new Map<string, PlaceHit>();
  for (const r of rows) {
    const id = s(r.place_id), url = s((r.input as Item | undefined)?.url) || s(r.url);
    if (id && !places.has(id)) places.set(id, { id, name: s(r.place_name), url, website: "", rating: Number(r.place_general_rating) || null, count: n(r.overall_place_riviews), address: s(r.address) });
    const text = s(r.review);
    if (saysSomething(text)) reviews.push({ text, platform: "Google", post_url: url, date: dayOf(r.review_date), likes: n(r.number_of_likes), stars: n(r.review_rating), place: s(r.place_name) });
  }
  return { reviews, places: [...places.values()] };
}
/** Avaliações do Google das fichas dadas, das mais recentes para as mais antigas. */
export const bdReviews = async (urls: string[], perPlace = 60) => reviewRows(await later(DS.gmapsReviews, urls.map((url) => ({ url, sort_by: "Newest" })), "", perPlace));
