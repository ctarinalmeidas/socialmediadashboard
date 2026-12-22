import "server-only";
/**
 * Recolha semanal das Tendências pelo Bright Data, em segundo plano (Cat, 22/12: "sem dados" no Instagram, TikTok e Facebook).
 * A descoberta por hashtag ou palavra-chave demora vários minutos (o TikTok chega a passar dos 6), mais do que um pedido da
 * Vercel aguenta. Por isso `startBatch` só entrega os pedidos (`/trigger`) e guarda os identificadores em `RadarData.pending`;
 * `harvest` vai buscar os que já terminaram, na página (`/api/radar/collect`), no cron das 7h00 ou na recolha seguinte.
 *
 * O que se pede, sempre com `limit_per_input` (limite por hashtag; `limit_multiple_results` é o total do pedido inteiro):
 * - Instagram: publicações da página de cada hashtag e, à parte, as publicações que o Google mostra para a hashtag
 *   (pesquisa com cache em `web-search.ts`, depois leitura de cada endereço, que é a via documentada).
 * - TikTok: vídeos da página de cada hashtag no país e, à parte, os que o Google mostra. O campo é `URL`, em maiúsculas.
 * - Meta Ad Library: um pedido por palavra. `ad_type` tem de ser "All ads": "all" é recusado.
 * Cada resultado junta-se ao que já estava recolhido (até 90 dias); o que não responde fica vazio, nunca se inventa.
 */
import type { IgTagPost } from "./apify";
import { secondsLeft } from "./apify";
import { bdCount } from "./brightdata";
import { isNicheTag, looksPT, summariseTag, type AdSample, type BatchJob, type KwVideo, type RadarData } from "./radar-shared";
import { persistImage, needsCopy, pool } from "./persist-media";
import { ageDays } from "./trend-signals";
import { soundName } from "./trends-alt";
import { searchAll } from "./web-search";

type Item = Record<string, unknown>;
const API = "https://api.brightdata.com/datasets/v3";
const DS = {
  ig: process.env.BRIGHTDATA_IG_POSTS || "gd_lk5ns7kz21pck8jpis",
  tt: process.env.BRIGHTDATA_TT_POSTS || "gd_lu702nij2f790tmv9h",
  ads: process.env.BRIGHTDATA_META_ADS || "gd_mtveskb62h7q65ftgz",
};
/** Limites das listas guardadas, para cada recolha não pesar no painel. */
const MAX_TAGS = 16, MAX_POSTS = 12;
const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${process.env.BRIGHTDATA_API_KEY}` });
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
const obj = (v: unknown): Item => (v && typeof v === "object" ? (v as Item) : {});
const first = (v: unknown): string => { const x = Array.isArray(v) ? v[0] : v; return typeof x === "object" && x ? s((x as Item).url ?? (x as Item).image_url) : s(x); };
const tagsIn = (text: string) => (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((x) => x.slice(1).toLowerCase());
const msg = (e: unknown) => (e instanceof Error ? e.message : "erro");

/* ---------- Entregar os pedidos ---------- */
async function trigger(dataset: string, input: Item[], discoverBy = "", limit = 0): Promise<string> {
  const q = `dataset_id=${dataset}&format=json&include_errors=true${discoverBy ? `&type=discover_new&discover_by=${discoverBy}` : ""}`;
  const r = await fetch(`${API}/trigger?${q}`, {
    method: "POST", headers: headers(), cache: "no-store", signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({ input, ...(limit ? { limit_per_input: limit } : {}) }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Bright Data respondeu ${r.status}: ${text.slice(0, 160)}`);
  let id = "";
  try { id = s((JSON.parse(text) as Item).snapshot_id); } catch { /* resposta sem JSON */ }
  if (!id) throw new Error("Bright Data não devolveu o pedido.");
  return id;
}

const IG_POST = /^https?:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(p|reel)\/([\w-]+)/i;
const TT_VIDEO = /^https?:\/\/(?:www\.)?tiktok\.com\/@[\w.-]+\/video\/\d+/i;

/** Publicações do Instagram e vídeos do TikTok que o Google mostra para cada hashtag. */
async function fromGoogle(tags: string[], country: string): Promise<{ ig: string[]; tt: string[] }> {
  // Início do mês de há 2 meses: a pesquisa fica igual durante o mês e aproveita a cache.
  const d = new Date();
  const after = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 2, 1)).toISOString().slice(0, 10);
  const res = await searchAll([...tags.map((t) => `site:instagram.com "#${t}" after:${after}`), ...tags.map((t) => `site:tiktok.com "#${t}" after:${after}`)], { cc: country });
  const links = res.flatMap((r) => r.rows.map((x) => x.link));
  return {
    ig: [...new Set(links.map((u) => u.match(IG_POST)).filter((m) => !!m).map((m) => `https://www.instagram.com/${m[1].toLowerCase()}/${m[2]}/`))],
    tt: [...new Set(links.map((u) => u.match(TT_VIDEO)?.[0] ?? "").filter(Boolean))],
  };
}

export interface BatchInput { tags: string[]; kwTags: string[]; keywords: string[]; country: string; wide: boolean }
export async function startBatch({ tags, kwTags, keywords, country, wide }: BatchInput): Promise<{ jobs: BatchJob[]; errors: string[] }> {
  const at = new Date().toISOString(), cc = country.toUpperCase();
  const igTags = tags.slice(0, wide ? 12 : 6), ttTags = kwTags.slice(0, wide ? 8 : 5), per = wide ? 8 : 6;
  const none: { ig: string[]; tt: string[] } = { ig: [], tt: [] };
  // A pesquisa tem 45 s: se demorar, seguem só os pedidos por hashtag.
  const found = await Promise.race([fromGoogle(igTags.slice(0, wide ? 6 : 4), cc).catch(() => none), new Promise<typeof none>((r) => setTimeout(() => r(none), 45_000))]);
  const errors: string[] = [];
  const plan: { job: Omit<BatchJob, "id" | "at">; label: string; run: () => Promise<string> }[] = [];
  if (igTags.length) plan.push({ label: "Instagram", job: { kind: "ig", tags: igTags }, run: () => trigger(DS.ig, igTags.map((t) => ({ url: `https://www.instagram.com/explore/tags/${encodeURIComponent(t)}/`, num_of_posts: per })), "url", per) });
  const igUrls = found.ig.slice(0, wide ? 40 : 15);
  if (igUrls.length) plan.push({ label: "Instagram", job: { kind: "ig", tags: igTags }, run: () => trigger(DS.ig, igUrls.map((url) => ({ url }))) });
  if (ttTags.length) plan.push({ label: "TikTok", job: { kind: "tt", tags: ttTags }, run: () => trigger(DS.tt, ttTags.map((t) => ({ URL: `https://www.tiktok.com/tag/${encodeURIComponent(t)}`, num_of_posts: per, country: cc })), "url", per) });
  const ttUrls = found.tt.slice(0, wide ? 30 : 12);
  if (ttUrls.length) plan.push({ label: "TikTok", job: { kind: "tt", tags: [...new Set([...ttTags, ...igTags])] }, run: () => trigger(DS.tt, ttUrls.map((url) => ({ url }))) });
  for (const k of keywords.slice(0, wide ? 8 : 5)) plan.push({ label: `Anúncios (${k})`, job: { kind: "ads", tags: [], k }, run: () => trigger(DS.ads, [{ keyword: k, country: cc, ad_type: "All ads" }], "keyword", ADS_LIMIT) });
  const jobs: BatchJob[] = [];
  await Promise.all(plan.map(async (p) => {
    try { jobs.push({ ...p.job, id: await p.run(), at }); }
    catch (e) { errors.push(`${p.label}: ${msg(e)}`); console.warn(`[tendencias] ${p.label}: ${msg(e)}`); }
  }));
  return { jobs, errors };
}
const ADS_LIMIT = 10;

/* ---------- Ir buscar os resultados ---------- */
/** Registos de um pedido: null enquanto não termina, "failed" se falhou. */
async function rowsOf(job: BatchJob): Promise<Item[] | null | "failed"> {
  const p = obj(await fetch(`${API}/progress/${job.id}`, { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(15_000) }).then((r) => r.json()).catch(() => null));
  if (p.status === "failed") return "failed";
  if (p.status !== "ready") return null;
  const r = await fetch(`${API}/snapshot/${job.id}?format=json`, { headers: headers(), cache: "no-store", signal: AbortSignal.timeout(40_000) }).catch(() => null);
  if (!r?.ok || r.status === 202) return null; // ainda a preparar o ficheiro
  const j = await r.json().catch(() => null);
  if (!Array.isArray(j)) return null;
  return (j as Item[]).filter((x) => x && typeof x === "object" && !x.error && !x.error_code);
}

/** Hashtag pedida que deu origem ao registo, quando a fonte a devolve. */
const askedTag = (it: Item): string => {
  const src = [obj(it.discovery_input), obj(it.input)].map((x) => s(x.url ?? x.URL)).find((u) => /\/tags?\//.test(u)) ?? "";
  const m = src.match(/\/tags?\/([^/?#]+)/);
  try { return m ? decodeURIComponent(m[1]).toLowerCase() : ""; } catch { return ""; }
};
const igPost = (it: Item): IgTagPost => {
  const caption = s(it.description);
  const own = [...new Set([...(Array.isArray(it.hashtags) ? it.hashtags.map((h) => s(h).replace(/^#/, "").toLowerCase()) : []), ...tagsIn(caption)])].slice(0, 20);
  return { url: s(it.url), image: first(it.photos) || first(it.images) || s(it.thumbnail || it.display_url), owner: s(it.user_posted || it.username), caption: caption.slice(0, 300), likes: n(it.likes), comments: n(it.num_comments), type: s(it.content_type || it.product_type), date: s(it.date_posted), tags: own };
};
const ttVideo = (it: Item): KwVideo => {
  const m = obj(it.music);
  return { url: s(it.url), caption: s(it.description).slice(0, 300), author: s(it.profile_username || it.account_id), cover: first(it.preview_image) || s(it.cover_url), views: n(it.play_count), likes: n(it.digg_count), date: s(it.create_time || it.date_posted), music: soundName(m.title, m.original, s(m.authorname)) };
};
const adSample = (it: Item): AdSample => {
  const id = s(it.library_id);
  return {
    page: s(it.advertiser_name), body: (s(it.description) || s(it.title) || s(it.link_description)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200),
    image: first(it.image_url) || first(it.video_preview_image), url: id ? `https://www.facebook.com/ads/library/?id=${id}` : s(it.url), started: s(it.start_date).slice(0, 10),
  };
};
const isFresh = (d?: string) => { const a = ageDays(d); return a == null || a <= 90; };
const keyOf = (url: string) => url.match(/\/(?:p|reel|video)\/([\w-]+)/i)?.[1] ?? url;

/** Junta o novo ao que já estava: sem repetidos, até 90 dias. O endereço da cópia guardada da imagem mantém-se. */
export function mergeIg(prev: RadarData["instagram"]["tags"], next: Record<string, IgTagPost[]>): RadarData["instagram"]["tags"] {
  const names = [...new Set([...Object.keys(next), ...prev.map((t) => t.tag)])];
  return names.map((tag) => {
    const by = new Map((prev.find((t) => t.tag === tag)?.posts ?? []).map((p) => [keyOf(p.url), p]));
    for (const p of next[tag] ?? []) { const old = by.get(keyOf(p.url)); by.set(keyOf(p.url), old?.image && !needsCopy(old.image) ? { ...p, image: old.image } : { ...p, image: p.image || old?.image || "" }); }
    const all = summariseTag(tag, [...by.values()].filter((p) => isFresh(p.date)));
    // As publicações com imagem vêm primeiro quando é preciso cortar.
    const keep = new Set([...all.posts].sort((a, b) => Number(!!b.image) - Number(!!a.image)).slice(0, MAX_POSTS));
    return { ...all, posts: all.posts.filter((p) => keep.has(p)) };
  }).filter((t) => t.posts.length).sort((a, b) => b.posts.length - a.posts.length).slice(0, MAX_TAGS);
}
export function mergeTt(prev: NonNullable<RadarData["tiktok"]["keyword"]>, next: Record<string, KwVideo[]>): NonNullable<RadarData["tiktok"]["keyword"]> {
  const names = [...new Set([...Object.keys(next), ...prev.map((t) => t.tag)])];
  return names.map((tag) => {
    const by = new Map((prev.find((t) => t.tag === tag)?.videos ?? []).map((v) => [keyOf(v.url), v]));
    for (const v of next[tag] ?? []) { const old = by.get(keyOf(v.url)); by.set(keyOf(v.url), old?.cover && !needsCopy(old.cover) ? { ...v, cover: old.cover } : { ...v, cover: v.cover || old?.cover || "" }); }
    return { tag, videos: [...by.values()].filter((v) => isFresh(v.date)).sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, MAX_POSTS) };
  }).filter((t) => t.videos.length).sort((a, b) => b.videos.length - a.videos.length).slice(0, MAX_TAGS);
}

/** Miniatura do vídeo pelo oEmbed oficial do TikTok (público, sem chave), quando a fonte não a traz. */
async function ttThumb(url: string): Promise<string> {
  const j = obj(await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, { cache: "no-store", signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return s(j.thumbnail_url);
}

/** Copia todas as miniaturas (publicações, vídeos e anúncios) para o armazenamento, porque as originais expiram em poucos dias. */
export async function keepThumbs(brandId: string, data: Pick<RadarData, "instagram" | "tiktok" | "networks">): Promise<void> {
  const done = new Map<string, Promise<string>>();
  const copy = (key: string, get: () => Promise<string>) => { let p = done.get(key); if (!p) { p = get(); done.set(key, p); } return p; };
  const jobs: (() => Promise<void>)[] = [];
  for (const t of data.instagram.tags) for (const p of t.posts) if (needsCopy(p.image)) jobs.push(async () => { const u = await copy(`ig-${keyOf(p.url)}`, () => persistImage(p.image, `radar/${brandId}/${keyOf(p.url)}`)); if (u) p.image = u; });
  for (const t of data.tiktok.keyword ?? []) for (const v of t.videos) if (!v.cover || needsCopy(v.cover)) jobs.push(async () => {
    const u = await copy(`tt-${keyOf(v.url)}`, async () => {
      const path = `radar/${brandId}/tt-${keyOf(v.url)}`;
      const got = v.cover ? await persistImage(v.cover, path) : "";
      if (got) return got;
      const thumb = await ttThumb(v.url);
      return thumb ? (await persistImage(thumb, path)) || thumb : "";
    });
    if (u) v.cover = u;
  });
  for (const k of data.networks ?? []) for (const a of k.facebook?.samples ?? []) { const id = a.url.match(/id=(\d+)/)?.[1]; if (id && needsCopy(a.image)) jobs.push(async () => { const u = await copy(`ad-${id}`, () => persistImage(a.image, `radar/${brandId}/ad-${id}`)); if (u) a.image = u; }); }
  await pool(jobs, 8);
}

/** Regras do nicho a aplicar ao que chega: raízes das palavras-chave, conta e nome da própria marca. */
export interface NicheRule { stems: string[]; own: string; brandName: string; brandId: string; country: string }

/**
 * Junta à recolha os pedidos que já terminaram. Os que ainda correm ficam em `pending`; os que falharam ou têm mais de
 * 2 dias saem. Se nenhum pedido da semana deu nada, `bd_at` é apagado para tentar outra vez na recolha seguinte.
 */
export async function harvest(prev: RadarData, rule: NicheRule): Promise<{ data: RadarData; changed: boolean }> {
  const jobs = prev.pending ?? [];
  if (!jobs.length || !process.env.BRIGHTDATA_API_KEY) return { data: prev, changed: false };
  const got = await Promise.all(jobs.map(async (job) => ({ job, rows: await rowsOf(job) })));
  const old = (j: BatchJob) => Date.now() - Date.parse(j.at) > 48 * 3600000;
  const pending = got.filter((x) => x.rows === null && !old(x.job)).map((x) => x.job);
  if (pending.length === jobs.length) return { data: prev, changed: false };

  const now = new Date().toISOString(), own = rule.own.toLowerCase();
  const niche = (t: string) => !rule.stems.length || isNicheTag(t, rule.stems, rule.brandName);
  const ig: Record<string, IgTagPost[]> = {}, tt: Record<string, KwVideo[]> = {};
  const ads = new Map<string, Item[]>();
  let kept = 0;
  for (const { job, rows } of got) {
    if (rows === "failed") console.warn(`[tendencias] pedido ${job.kind} falhou${job.k ? ` (${job.k})` : ""}`);
    if (!Array.isArray(rows)) continue;
    bdCount(rows.length);
    if (job.kind === "ads") { if (job.k) { ads.set(job.k, rows.filter((x) => x.is_active !== false)); kept++; } continue; }
    for (const it of rows) {
      const asked = askedTag(it);
      if (job.kind === "ig") {
        const p = igPost(it);
        if (!p.url || !looksPT(p.caption) || p.owner.toLowerCase() === own || !isFresh(p.date)) continue;
        const hits = job.tags.filter((t) => t === asked || p.tags.includes(t)).filter(niche);
        for (const t of hits) (ig[t] ??= []).push(p);
        kept += hits.length;
      } else {
        const v = ttVideo(it);
        if (!v.url || !looksPT(v.caption) || v.author.toLowerCase() === own || !isFresh(v.date)) continue;
        const mine = tagsIn(v.caption);
        const hits = job.tags.filter((t) => t === asked || mine.includes(t)).filter(niche);
        for (const t of hits) (tt[t] ??= []).push(v);
        kept += hits.length;
      }
    }
  }
  const igTags = mergeIg(prev.instagram.tags, ig).map((t) => ({ ...t, related: t.related.filter((r) => niche(r.tag)) }));
  const ttTags = mergeTt(prev.tiktok.keyword ?? [], tt);
  const networks = (prev.networks ?? []).map((x) => {
    const out = { ...x };
    const list = ads.get(x.k);
    if (list) out.facebook = { ads: list.length, capped: list.length >= ADS_LIMIT, pages: [...new Set(list.map((a) => s(a.advertiser_name)).filter(Boolean))].slice(0, 4), url: adsUrl(x.k, rule.country), samples: list.map(adSample).filter((a) => a.page || a.body).slice(0, 6), at: now };
    const vids = tt[x.tag] ? ttTags.find((t) => t.tag === x.tag)?.videos : undefined;
    if (vids?.length) out.tiktok = { videos: vids.length, topViews: vids[0].views, url: `https://www.tiktok.com/tag/${x.tag}`, at: now };
    return out;
  });
  const data: RadarData = { ...prev, instagram: { tags: igTags }, tiktok: { ...prev.tiktok, keyword: ttTags }, networks, pending, batch_ok: Boolean(prev.batch_ok) || kept > 0 };
  if (!pending.length && !data.batch_ok) data.bd_at = undefined;
  if (secondsLeft() > 35) await keepThumbs(rule.brandId, data).catch(() => undefined);
  return { data, changed: true };
}
export const adsUrl = (k: string, country: string) => `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${country.toUpperCase()}&q=${encodeURIComponent(k)}&search_type=keyword_unordered`;
