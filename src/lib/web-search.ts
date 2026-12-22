import "server-only";
import { createHash } from "node:crypto";
import { apifyCanSpend, googleSearch, type Serp } from "./apify";
import { bdCount, bdLeft, brightdataReady } from "./brightdata";
import { exaSearch } from "./web-reach";
import { admin, liveServer } from "./server";

/**
 * Pesquisa Google sem nunca ficar sem fonte. Uma só porta para todas as pesquisas do painel
 * (concorrentes, redes de uma marca, Tendências, mercado).
 *
 * 1. Cache: a mesma pesquisa (texto, país, tipo) feita nos últimos 7 dias volta do armazenamento privado
 *    `pesquisas` do Supabase e não gasta nada. Só se guardam respostas com resultados.
 * 2. Cadeia de fontes, todas gratuitas e sem cartão. Passa à seguinte sozinha quando uma não tem chave,
 *    esgotou o plano do mês (fica de fora até ao dia 1) ou falha (fica de fora 10 minutos):
 *    - Bright Data SERP (BRIGHTDATA_SERP_ZONE; reserva BD_RESERVE registos do mês para as publicações)
 *    - SerpApi (SERPAPI_KEY, 250 pesquisas por mês)
 *    - Tavily (TAVILY_API_KEY, 1000 créditos por mês; só resultados orgânicos)
 *    - Serper.dev (SERPER_API_KEY, 2500 pesquisas uma só vez; depois das que renovam todos os meses)
 *    - DuckDuckGo e Exa, sem chave (só resultados orgânicos)
 *    - Apify Google Search (APIFY_TOKEN, enquanto houver crédito do mês), por último e numa só recolha
 *      para todas as pesquisas que ficaram por resolver
 *    Quem não sabe dar perguntas, anúncios ou Shopping só entra quando todos os outros falharam,
 *    e no caso de Shopping nunca (devolveria lojas a misturar com resultados normais).
 * Nada disto pede cliques: sem chaves, a cadeia usa só o que existir.
 */

export type RowKind = "organic" | "ad" | "shop";
export interface SearchRow { link: string; title: string; snippet: string; source: string; kind: RowKind }
export interface WebSerp {
  query: string; rows: SearchRow[]; questions: { question: string; answer: string; url: string }[]; related: string[];
  /** Fonte que respondeu ("cache:<fonte>" quando veio da cache); vazio quando nenhuma respondeu. */
  provider: string;
}
export interface SearchOpts {
  cc?: string;
  /** Pesquisa no separador Shopping (só fontes com Google Shopping). */
  shop?: boolean;
  /** Precisa das "Outras perguntas" e pesquisas relacionadas (Tendências). */
  questions?: boolean;
  /** Dias que a cache vale (por defeito 7). 0 = não usar a cache. */
  maxAgeDays?: number;
}

const BD_RESERVE = Number(process.env.BD_SERP_RESERVE) || 500;
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
type J = Record<string, unknown>;
const arr = (v: unknown): J[] => (Array.isArray(v) ? (v as J[]).filter((x) => x && typeof x === "object") : []);
const month = () => new Date().toISOString().slice(0, 7);
const nextMonth = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).getTime(); };
const lang = (cc: string) => (cc === "pt" ? "pt-PT" : cc === "br" ? "pt-BR" : cc);
const COUNTRY: Record<string, string> = { pt: "portugal", br: "brazil", es: "spain", fr: "france", gb: "united kingdom", us: "united states", de: "germany", it: "italy" };

/** Erro de uma fonte. `quota` = plano esgotado ou chave recusada (fica de fora até ao fim do mês). */
class SourceError extends Error { constructor(msg: string, public quota: boolean) { super(msg); } }
const quotaStatus = (st: number) => st === 401 || st === 402 || st === 403 || st === 432 || st === 433;
/** Demasiados pedidos ao mesmo tempo: passa em minutos, não é o plano do mês que acabou. */
const tooFast = (st: number, msg: string) => /rate.?limit|too many requests|per (second|minute|hour)|throughput|concurren/i.test(msg) || (st === 429 && !/credit|quota|month|run out|plan|balance/i.test(msg));
async function call(url: string, init: RequestInit, ms = 30000): Promise<J> {
  const r = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(ms) }).catch(() => { throw new SourceError("sem resposta", false); });
  const text = await r.text().catch(() => "");
  let j: J = {};
  try { j = JSON.parse(text) as J; } catch { /* resposta sem JSON */ }
  const msg = s(j.error || j.message || j.detail || text.slice(0, 200));
  // Pesquisa sem resultados (a SerpApi responde 200 com "error"): não é falha da fonte
  if (r.ok && /no results|returned any results/i.test(msg)) return {};
  if (!r.ok || j.error) throw new SourceError(`${r.status} ${msg}`, !tooFast(r.status, msg) && (quotaStatus(r.status) || /credit|quota|limit|run out|exceed|balance|plan|insufficient/i.test(msg)));
  return j;
}

/* ── Fontes ──────────────────────────────────────────────────────────────────── */
interface Source {
  id: string;
  ready: () => boolean | Promise<boolean>;
  /** Sabe dar Shopping, anúncios e "Outras perguntas" (Google completo). */
  full: boolean;
  run: (q: string, cc: string, shop: boolean) => Promise<Omit<WebSerp, "query" | "provider">>;
}

const take = (list: unknown, kind: RowKind, out: SearchRow[]) => {
  for (const o of arr(list)) {
    const link = s(o.link ?? o.url ?? o.product_link ?? o.display_link);
    const title = s(o.title ?? o.name);
    const source = s(o.source ?? o.shop ?? o.merchant ?? o.seller ?? o.displayed_link ?? o.display_link);
    if (link || title) out.push({ link, title, snippet: s(o.snippet ?? o.description ?? o.content), source, kind });
  }
};
const questionsOf = (list: unknown) => arr(list).map((q) => ({ question: s(q.question), answer: s(q.snippet ?? q.answer).slice(0, 400), url: s(q.link ?? q.url) })).filter((q) => q.question);
const relatedOf = (list: unknown) => arr(list).map((r) => s(r.query ?? r.title)).filter(Boolean);

const SOURCES: Source[] = [
  {
    id: "brightdata", full: true,
    ready: async () => Boolean(process.env.BRIGHTDATA_SERP_ZONE && brightdataReady) && (await bdLeft().catch(() => 0)) > BD_RESERVE,
    run: async (q, cc, shop) => {
      const j = await call("https://api.brightdata.com/request", {
        method: "POST", headers: { Authorization: `Bearer ${process.env.BRIGHTDATA_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ zone: process.env.BRIGHTDATA_SERP_ZONE, format: "raw", url: `https://www.google.com/search?q=${encodeURIComponent(q)}&gl=${cc}&hl=${lang(cc)}&num=20${shop ? "&udm=28" : ""}&brd_json=1` }),
      });
      bdCount(1);
      const rows: SearchRow[] = [];
      take(j.organic, "organic", rows);
      for (const k of ["paid", "top_ads", "bottom_ads", "ads"]) take(j[k], "ad", rows);
      for (const k of ["product_listing_ads", "shopping", "popular_products", "shopping_results", "products"]) take(j[k], "shop", rows);
      return { rows, questions: questionsOf(j.people_also_ask), related: relatedOf(j.related) };
    },
  },
  {
    id: "serpapi", full: true,
    ready: () => Boolean(process.env.SERPAPI_KEY),
    run: async (q, cc, shop) => {
      const p = new URLSearchParams({ engine: shop ? "google_shopping" : "google", q, gl: cc, hl: cc === "pt" || cc === "br" ? "pt" : cc, api_key: process.env.SERPAPI_KEY! });
      if (cc === "pt") p.set("google_domain", "google.pt");
      const j = await call(`https://serpapi.com/search.json?${p}`, { method: "GET" });
      const rows: SearchRow[] = [];
      take(j.organic_results, "organic", rows);
      take(j.ads, "ad", rows);
      for (const k of ["shopping_results", "inline_shopping_results", "immersive_products"]) take(j[k], "shop", rows);
      return { rows, questions: questionsOf(j.related_questions), related: relatedOf(j.related_searches) };
    },
  },
  {
    id: "tavily", full: false,
    ready: () => Boolean(process.env.TAVILY_API_KEY),
    run: async (q, cc) => {
      const j = await call("https://api.tavily.com/search", {
        method: "POST", headers: { Authorization: `Bearer ${process.env.TAVILY_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, max_results: 10, search_depth: "basic", topic: "general", ...(COUNTRY[cc] ? { country: COUNTRY[cc] } : {}) }),
      });
      const rows: SearchRow[] = [];
      take(j.results, "organic", rows);
      return { rows, questions: [], related: [] };
    },
  },
  {
    id: "serper", full: true,
    ready: () => Boolean(process.env.SERPER_API_KEY),
    run: async (q, cc, shop) => {
      const j = await call(`https://google.serper.dev/${shop ? "shopping" : "search"}`, {
        method: "POST", headers: { "X-API-KEY": process.env.SERPER_API_KEY!, "Content-Type": "application/json" },
        body: JSON.stringify({ q, gl: cc, hl: lang(cc).toLowerCase() }),
      });
      const rows: SearchRow[] = [];
      take(j.organic, "organic", rows);
      take(j.ads, "ad", rows);
      take(j.shopping, "shop", rows);
      return { rows, questions: questionsOf(j.peopleAlsoAsk), related: relatedOf(j.relatedSearches) };
    },
  },
  {
    id: "duckduckgo", full: false,
    ready: () => true,
    run: async (q, cc) => {
      const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=${cc}-${cc === "pt" ? "pt" : cc === "br" ? "pt" : "en"}`, {
        cache: "no-store", signal: AbortSignal.timeout(15000),
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "Accept-Language": lang(cc) },
      }).catch(() => { throw new SourceError("sem resposta", false); });
      if (!r.ok) throw new SourceError(String(r.status), false);
      const html = await r.text();
      const rows: SearchRow[] = [];
      const strip = (x: string) => x.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
      const blocks = html.split(/class="result__a"/).slice(1);
      for (const b of blocks) {
        const href = b.match(/href="([^"]+)"/)?.[1] ?? "";
        const title = b.match(/>([\s\S]*?)<\/a>/)?.[1] ?? "";
        const snippet = b.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/)?.[1] ?? "";
        let link = href.replace(/&amp;/g, "&");
        const u = link.match(/[?&]uddg=([^&]+)/);
        if (u) link = decodeURIComponent(u[1]);
        if (link.startsWith("//")) link = `https:${link}`;
        if (!/^https?:/.test(link) || /duckduckgo\.com\/y\.js|[?&]ad_domain=/.test(link)) continue;
        rows.push({ link, title: strip(title), snippet: strip(snippet), source: "", kind: "organic" });
      }
      return { rows: rows.slice(0, 15), questions: [], related: [] };
    },
  },
  {
    id: "exa", full: false,
    ready: () => true,
    run: async (q) => ({ rows: (await exaSearch(q, 10)).map((x) => ({ link: x.url, title: x.title, snippet: x.text.slice(0, 300), source: "", kind: "organic" as const })), questions: [], related: [] }),
  },
];

/* ── Estado das fontes (esgotadas este mês) e cache, no armazenamento privado `pesquisas` ─────────── */
const BUCKET = "pesquisas";
let bucketOk = false;
async function bucket() {
  if (bucketOk) return;
  const sb = admin();
  const { data } = await sb.storage.getBucket(BUCKET);
  if (!data) await sb.storage.createBucket(BUCKET, { public: false }).catch(() => undefined);
  bucketOk = true;
}
async function readJson<T>(path: string): Promise<T | null> {
  if (!liveServer) return null;
  try {
    const { data } = await admin().storage.from(BUCKET).download(path);
    return data ? (JSON.parse(await data.text()) as T) : null;
  } catch { return null; }
}
async function writeJson(path: string, value: unknown) {
  if (!liveServer) return;
  try {
    await bucket();
    await admin().storage.from(BUCKET).upload(path, new Blob([JSON.stringify(value)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
  } catch { /* a cache é só uma poupança */ }
}

/** Fonte → até quando fica de fora (ms). Guardado por mês; as falhas curtas só na memória. */
let blocked: Record<string, number> = {};
let blockedAt = 0;
const statePath = () => `estado/${month()}.json`;
async function loadBlocked() {
  if (Date.now() - blockedAt < 5 * 60_000) return;
  const saved = (await readJson<Record<string, number>>(statePath())) ?? {};
  for (const [k, v] of Object.entries(saved)) if (v > (blocked[k] ?? 0)) blocked[k] = v;
  blockedAt = Date.now();
}
async function block(id: string, quota: boolean) {
  const until = quota ? nextMonth() : Date.now() + 10 * 60_000;
  blocked = { ...blocked, [id]: Math.max(blocked[id] ?? 0, until) };
  if (quota) {
    const saved = (await readJson<Record<string, number>>(statePath())) ?? {};
    await writeJson(statePath(), { ...saved, [id]: until });
  }
}
const isBlocked = (id: string) => (blocked[id] ?? 0) > Date.now();

/** Fontes por ordem e se estão disponíveis agora (para diagnóstico). */
export async function searchSources(): Promise<{ id: string; ready: boolean; blockedUntil: string | null }[]> {
  await loadBlocked();
  return Promise.all(SOURCES.map(async (x) => ({ id: x.id, ready: Boolean(await x.ready()), blockedUntil: isBlocked(x.id) ? new Date(blocked[x.id]).toISOString() : null })));
}

const cacheKey = (q: string, cc: string, shop: boolean) => createHash("sha1").update(`${cc}|${shop ? "shop" : "web"}|${q.trim().toLowerCase().replace(/\s+/g, " ")}`).digest("hex");

const FULL = new Set(SOURCES.filter((x) => x.full).map((x) => x.id).concat("apify"));
const toSerp = (q: string, r: Serp, provider: string): WebSerp => ({
  query: q, provider, questions: r.questions, related: r.related,
  rows: r.organic.map((o) => ({ link: o.url, title: o.title, snippet: o.description, source: "", kind: "organic" as const })),
});

async function cached(q: string, cc: string, opts: SearchOpts): Promise<WebSerp | null> {
  const maxAge = (opts.maxAgeDays ?? 7) * 86_400_000;
  if (maxAge <= 0) return null;
  const hit = await readJson<WebSerp & { at: number }>(`serp/${cacheKey(q, cc, Boolean(opts.shop))}.json`);
  if (!hit || Date.now() - hit.at > maxAge) return null;
  if (opts.questions && !FULL.has(hit.provider)) return null;
  return { query: q, rows: hit.rows, questions: hit.questions, related: hit.related, provider: `cache:${hit.provider}` };
}
const save = (cc: string, shop: boolean, r: WebSerp) => writeJson(`serp/${cacheKey(r.query, cc, shop)}.json`, { ...r, at: Date.now() });

/** A cadeia sem a cache e sem o Apify. Devolve o melhor que conseguiu (pode vir vazio). */
async function chain(q: string, cc: string, opts: SearchOpts): Promise<WebSerp> {
  const shop = Boolean(opts.shop);
  const needFull = shop || Boolean(opts.questions);
  await loadBlocked();
  // Para Google completo (Shopping, perguntas), as fontes completas primeiro; as só de orgânicos nunca servem Shopping
  const order = shop ? SOURCES.filter((x) => x.full) : needFull ? [...SOURCES.filter((x) => x.full), ...SOURCES.filter((x) => !x.full)] : SOURCES;
  let partial: WebSerp | null = null;
  for (const src of order) {
    if (isBlocked(src.id)) continue;
    if (!(await Promise.resolve(src.ready()).catch(() => false))) continue;
    try {
      const r = await src.run(q, cc, shop);
      if (!r.rows.length) continue;
      const out: WebSerp = { query: q, ...r, provider: src.id };
      if (needFull && !src.full) { partial ??= out; continue; }
      return out;
    } catch (e) {
      await block(src.id, e instanceof SourceError ? e.quota : false);
    }
  }
  return partial ?? { query: q, rows: [], questions: [], related: [], provider: "" };
}
const good = (r: WebSerp, opts: SearchOpts) => r.rows.length > 0 && (!opts.questions || FULL.has(r.provider.replace(/^cache:/, "")));

/** Uma pesquisa: cache primeiro, depois a cadeia de fontes e, no fim, o Apify. Nunca lança erro; sem nada, `rows` vem vazio. */
export async function webSearch(query: string, opts: SearchOpts = {}): Promise<WebSerp> {
  return (await searchAll([query], opts))[0] ?? { query: query.trim(), rows: [], questions: [], related: [], provider: "" };
}

/** Várias pesquisas em paralelo. O que nenhuma fonte gratuita resolveu vai junto ao Apify numa só recolha. */
export async function searchAll(queries: string[], opts: SearchOpts = {}): Promise<WebSerp[]> {
  const cc = (opts.cc || "PT").toLowerCase();
  const shop = Boolean(opts.shop);
  const qs = [...new Set(queries.map((q) => q.trim()).filter(Boolean))].slice(0, 12);
  const out = await Promise.all(qs.map(async (q) => {
    const c = await cached(q, cc, opts);
    if (c) return c;
    const r = await chain(q, cc, opts);
    if (good(r, opts)) await save(cc, shop, r);
    return r;
  }));
  const missing = shop ? [] : qs.filter((_, i) => !good(out[i], opts));
  if (missing.length && !isBlocked("apify") && (await apifyCanSpend(0.05).catch(() => false))) {
    const got = await googleSearch(missing, cc.toUpperCase()).catch(() => { void block("apify", false); return [] as Serp[]; });
    for (const g of got) {
      const i = qs.findIndex((q) => q.toLowerCase() === g.query.trim().toLowerCase());
      if (i < 0 || !g.organic.length) continue;
      out[i] = toSerp(qs[i], g, "apify");
      await save(cc, shop, out[i]);
    }
  }
  return out;
}

/** Várias pesquisas no formato antigo do Apify (`Serp`), para quem já o usava. Pesquisas vazias ficam de fora. */
export async function searchMany(queries: string[], country = "PT", opts: Omit<SearchOpts, "cc"> = {}): Promise<Serp[]> {
  const res = await searchAll(queries, { ...opts, cc: country });
  return res.filter((r) => r.rows.length || r.questions.length).map((r) => ({
    query: r.query,
    organic: r.rows.filter((x) => x.kind === "organic").map((x) => ({ title: x.title, url: x.link, description: x.snippet })),
    questions: r.questions,
    related: r.related,
  }));
}
