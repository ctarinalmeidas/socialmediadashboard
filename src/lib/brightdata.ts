import "server-only";
/**
 * Bright Data (Web Scraper API): terceira fonte de dados públicos, só usada quando o Apify falha ou não devolve uma conta.
 * Plano gratuito: 5000 registos por mês, sem cartão. Precisa de BRIGHTDATA_API_KEY; sem ela, nada corre.
 * Pedido síncrono (`/datasets/v3/scrape`); se demorar mais de ~1 minuto chega um `snapshot_id`, que se acompanha até ao fim
 * dentro do tempo que sobra ao pedido (`secondsLeft`).
 */
import { OutOfTime, secondsLeft } from "./apify";
import type { CompetitorPost } from "./types";
import type { Profile } from "./apify";

export const brightdataReady = Boolean(process.env.BRIGHTDATA_API_KEY);

const DS = {
  igProfiles: process.env.BRIGHTDATA_IG_PROFILES || "gd_l1vikfch901nx3by4",
  igPosts: process.env.BRIGHTDATA_IG_POSTS || "gd_lk5ns7kz21pck8jpis",
  fbPosts: process.env.BRIGHTDATA_FB_POSTS || "gd_lkaxegm826bjpoo9m5",
};
const API = "https://api.brightdata.com/datasets/v3";

type Item = Record<string, unknown>;
type Post = Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">;
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${process.env.BRIGHTDATA_API_KEY}` });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const rowsOf = (j: unknown): Item[] => (Array.isArray(j) ? (j as Item[]) : j && typeof j === "object" && Array.isArray((j as Item).data) ? ((j as Item).data as Item[]) : []).filter((x) => x && typeof x === "object" && !x.error && !x.error_code);

/** Corre um conjunto de dados e devolve os registos (sem erros). */
async function scrape(dataset: string, input: Item[], extra = ""): Promise<Item[]> {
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
      const p = await fetch(`${API}/progress/${id}`, { headers: headers(), cache: "no-store" }).then((x) => x.json()).catch(() => ({})) as { status?: string };
      if (p.status === "failed") throw new Error("Bright Data: a recolha falhou.");
      if (p.status === "ready") {
        const d = await fetch(`${API}/snapshot/${id}?format=json`, { headers: headers(), cache: "no-store" });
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
