import "server-only";
import { activeKw, sharedKw } from "./keywords-shared";
import { apifyCanSpend, fbPagesIn, googleSearch, igHandlesIn, instagramFull, secondsLeft, type IgFull } from "./apify";
import { bdCount, bdFacebook, bdInstagram, brightdataReady } from "./brightdata";
import { exaSearch } from "./web-reach";
import { geminiGrounded } from "./gemini";
import { siteHtml } from "./find-socials";
import { igHandle } from "./handles";
import { countryName, countryOf } from "./country-check";
import { fitWords, type Checked, type Plan } from "./rival-discovery";
import { fitLine, offMarket, productFit } from "./rival-fit";
import type { Brand } from "./types";

/**
 * Concorrentes a partir dos SITES (o método que a equipa usa à mão):
 * 1. `sites`   pesquisa no Google (e na web) frases do nicho em português de Portugal, a partir do núcleo das palavras-chave
 *              ("presunto comprar online", "marcas portuguesas de enchidos"…), e junta os sites que aparecem.
 *              Lojas de muitas marcas, jornais, diretórios e redes sociais ficam de fora.
 * 2. `sitecheck` lê cada site e tira as ligações para o Instagram, Facebook e TikTok (rodapé). Sem redes no site, sai.
 *              Tem de partilhar palavras do núcleo com a marca e não pode ser de outro país.
 * 3. `confirm` abre a conta (Apify com crédito, senão Bright Data) e só passa com publicações recentes.
 * Depois o juízo (`phaseJudge`) tira revendedores, media e quem não vende o mesmo.
 *
 * Motores de pesquisa, por ordem: SERP do Bright Data (com BRIGHTDATA_SERP_ZONE), Google pelo Apify (com crédito),
 * Exa (grátis, sempre) e pesquisa Google do Gemini (só com faturação). Nunca se adivinha um @.
 */

export interface SiteHit { domain: string; url: string; title: string; queries: string[]; score: number;
  /** Provas do mercado (SEO, anúncios, Shopping, prateleiras), de `rival-market.ts`. */
  proof?: string[] }
export interface SiteFound {
  domain: string; url: string; title: string; text: string; queries: string[];
  instagram: string; facebook: string; tiktok: string; shared: string[]; countryProof: string[]; countrySure: boolean;
  proof?: string[];
}

const BLOCK = /(^|\.)(instagram|facebook|fb|tiktok|youtube|youtu|twitter|x|linkedin|pinterest|reddit|wikipedia|wikimedia|google|bing|amazon|ebay|aliexpress|temu|shein|olx|custojusto|kuantokusta|worten|fnac|elcorteingles|continente|pingodoce|auchan|intermarche|lidl|aldi|minipreco|mercadona|apolonia|glovo|ubereats|bolt|zomato|tripadvisor|thefork|timeout|nit|publico|observador|sapo|expresso|dn|jn|cmjornal|rtp|sic|tvi|cnn|noticiasaominuto|visao|sabado|eco|dinheirovivo|jornaldenegocios|vortexmag|racius|einforma|infoempresas|codigopostal|ciberforma|guiaempresas|portugalio|empresite|paginasamarelas|cylex|yelp|foursquare|booking|airbnb|trustpilot|mapadoportugal|wix|wixsite|shopify|myshopify|blogspot|wordpress|medium|issuu|scribd|slideshare|linktr|linkin|beacons|tasteatlas|receitas|teleculinaria|pingodocereceitas|saborintenso|cozinhatradicional|vaqueiro|nestle|gastronomias|clubedereceitas|gov|europa|dre|ine|iapmei|ccdr-?\w*|cm-\w+|visitportugal|turismodeportugal)\.[a-z.]+$/i;
const host = (u: string) => { try { return new URL(u.startsWith("http") ? u : `https://${u}`).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
const root = (h: string) => { const p = h.split("."); return p.length > 2 && /^(com|org|net|co|gov|edu)$/.test(p[p.length - 2]) ? p.slice(-3).join(".") : p.slice(-2).join("."); };
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

async function timed<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  if (ms <= 0) return fallback;
  let t: ReturnType<typeof setTimeout> | undefined;
  const out = await Promise.race([p.catch(() => fallback), new Promise<T>((r) => { t = setTimeout(() => r(fallback), ms); })]);
  if (t) clearTimeout(t);
  return out;
}
const leftMs = (reserve = 20) => Math.max(0, (Math.min(secondsLeft(), 280) - reserve) * 1000);

/** SERP API do Bright Data (Google, 1 registo por pesquisa, conta nos 5000 do mês). Só com a zona criada no painel. */
async function bdSerp(q: string, cc: string): Promise<{ url: string; title: string }[]> {
  const zone = process.env.BRIGHTDATA_SERP_ZONE;
  if (!zone || !brightdataReady) return [];
  const gl = cc.toLowerCase();
  const hl = gl === "pt" ? "pt-PT" : gl === "br" ? "pt-BR" : gl;
  try {
    const r = await fetch("https://api.brightdata.com/request", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${process.env.BRIGHTDATA_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ zone, format: "raw", url: `https://www.google.com/search?q=${encodeURIComponent(q)}&gl=${gl}&hl=${hl}&num=20&brd_json=1` }),
    });
    if (!r.ok) return [];
    bdCount(1);
    const j = (await r.json().catch(() => ({}))) as { organic?: { link?: string; title?: string }[] };
    return (j.organic ?? []).map((o) => ({ url: o.link ?? "", title: o.title ?? "" })).filter((o) => o.url);
  } catch { return []; }
}

/** Frases de pesquisa do nicho, como as escreveria um cliente, a partir do núcleo das palavras-chave. */
export function siteQueries(brand: Partial<Brand>, plan: Plan, round: number): string[] {
  const cc = (brand.country || "PT").toUpperCase();
  const where = countryName(cc);
  const adj = cc === "PT" ? "portugueses" : cc === "BR" ? "brasileiros" : where;
  const core = plan.core?.length ? plan.core : [...plan.terms, ...plan.products];
  const nicho = brand.strat ? activeKw(brand as Brand, ["nicho"], 6) : [];
  const pick = round === 1 ? core.slice(0, 3) : round === 2 ? core.slice(3, 6) : [...nicho.slice(0, 2), plan.sector].filter(Boolean);
  const ks = pick.length ? pick : core.slice(0, 3);
  const out: string[] = [];
  for (const k of ks) out.push(`${k} comprar online`, `marcas de ${k} ${adj}`, `${k} tradicional ${where}`);
  return [...new Set(out.map((q) => q.trim()))].slice(0, 9);
}

/** 1. Sites que aparecem nas pesquisas do nicho, por ordem de presença. */
export async function phaseSites(brand: Partial<Brand>, plan: Plan, round = 1, exclude: string[] = []): Promise<{ sites: SiteHit[]; queries: string[] }> {
  const cc = (brand.country || "PT").toUpperCase();
  const where = countryName(cc);
  const queries = siteQueries(brand, plan, round);
  const own = new Set([brand.links?.site].filter(Boolean).map((u) => root(host(String(u)))));
  const skip = new Set(exclude.map((x) => x.toLowerCase()));
  const hits = new Map<string, SiteHit>();
  const add = (url: string, title: string, q: string, w: number) => {
    const h = host(url);
    if (!h || BLOCK.test(h)) return;
    const d = root(h);
    if (own.has(d) || skip.has(d)) return;
    const cur = hits.get(d) ?? { domain: d, url: `https://${h}`, title, queries: [], score: 0 };
    if (!cur.queries.includes(q)) cur.queries.push(q);
    cur.score += w;
    hits.set(d, cur);
  };
  const budget = leftMs(30);
  const useApify = await apifyCanSpend(0.05).catch(() => false);
  const [serp, apify, exa, grounded] = await Promise.all([
    timed(Promise.all(queries.map((q) => bdSerp(q, cc).then((r) => ({ q, r })))), Math.min(budget, 90_000), []),
    useApify ? timed(googleSearch(queries, cc), Math.min(budget, 150_000), []) : Promise.resolve([]),
    timed(Promise.all(queries.slice(0, 6).map((q) => exaSearch(`${q} site oficial loja`, 8).then((r) => ({ q, r })))), Math.min(budget, 60_000), []),
    timed(geminiGrounded(`Lista até 15 marcas ou produtores de ${where} com site próprio que vendem ${(plan.core ?? plan.products).slice(0, 4).join(", ")}. Só marcas com produto próprio (não supermercados, lojas de muitas marcas, revistas ou receitas). Um site por linha, endereço completo (https://...).`), 50_000, ""),
  ]);
  for (const { q, r } of serp) r.forEach((x, i) => add(x.url, x.title, q, i < 5 ? 3 : 2));
  for (const s of apify) s.organic.forEach((x, i) => add(x.url, x.title, s.query, i < 5 ? 3 : 2));
  for (const { q, r } of exa) r.forEach((x) => add(x.url, x.title, q, 1.5));
  for (const m of grounded.matchAll(/https?:\/\/[^\s)\]>"']+/g)) add(m[0], "", "pesquisa Google do Gemini", 1.5);
  // Domínios do país primeiro; depois os que aparecem em mais pesquisas
  const tld = cc === "PT" ? ".pt" : cc === "BR" ? ".br" : `.${cc.toLowerCase()}`;
  const sites = [...hits.values()]
    .map((s) => ({ ...s, score: s.score + (s.queries.length - 1) * 2 + (s.domain.endsWith(tld) ? 3 : 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 30);
  return { sites, queries };
}

const TT_SKIP = new Set(["discover", "tag", "music", "foryou", "explore", "live", "about", "legal"]);
const ttIn = (t: string) => [...new Set([...t.matchAll(/tiktok\.com\/@([A-Za-z0-9._]{2,30})/g)].map((m) => m[1].toLowerCase()).filter((h) => !TT_SKIP.has(h)))];
const strip = (html: string) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").trim();
/** Entre várias contas no site, a que tem o nome do domínio (as outras costumam ser parceiros ou o criador do site). */
const bestOf = (list: string[], domain: string) => { const d = norm(domain.split(".")[0]); return list.find((h) => norm(h).includes(d) || d.includes(norm(h))) ?? list[0] ?? ""; };

/** 2. Lê cada site e fica só com os que têm redes ligadas e partilham o nicho. */
export async function phaseSiteCheck(brand: Partial<Brand>, plan: Plan, sites: SiteHit[]): Promise<{ found: SiteFound[]; rejected: { domain: string; reason: string }[] }> {
  const cc = (brand.country || "PT").toUpperCase();
  const own = igHandle(brand.links?.instagram || brand.handle || "");
  const core = plan.core ?? [];
  const need = core.length >= 6 ? 3 : core.length >= 3 ? 2 : 0;
  const found: SiteFound[] = [], rejected: { domain: string; reason: string }[] = [];
  await Promise.all(sites.slice(0, 10).map(async (s) => {
    const html = await timed(siteHtml(s.url), Math.min(leftMs(10), 40_000), "");
    if (!html) { rejected.push({ domain: s.domain, reason: "o site não abriu" }); return; }
    const ig = igHandlesIn(html).filter((h) => h !== own && !/^(p|reel|explore|stories|accounts)$/.test(h));
    const fb = fbPagesIn(html).filter((u) => !/sharer|share\.php|plugins|dialog|tr\?/.test(u));
    const tt = ttIn(html);
    if (!ig.length && !fb.length && !tt.length) { rejected.push({ domain: s.domain, reason: "sem redes sociais no site" }); return; }
    const title = (html.match(/<title[^>]*>([^<]{2,120})<\/title>/i)?.[1] ?? s.title).replace(/\s+/g, " ").trim();
    const off = offMarket(`${title} ${s.domain}`);
    if (off) { rejected.push({ domain: s.domain, reason: `fora do mercado (${off})` }); return; }
    const text = strip(html).slice(0, 20000);
    const shared = sharedKw(core, `${title} ${text}`);
    if (need && shared.length < need) { rejected.push({ domain: s.domain, reason: `só partilha ${shared.length} palavras-chave` }); return; }
    const v = countryOf({ website: s.url, name: title, bio: text.slice(0, 6000) }, cc);
    if (v.verdict === "nao") { rejected.push({ domain: s.domain, reason: `site de ${v.other || "outro país"}` }); return; }
    found.push({
      domain: s.domain, url: s.url, title, text: text.slice(0, 1200), queries: s.queries,
      instagram: bestOf(ig, s.domain), facebook: bestOf(fb, s.domain), tiktok: bestOf(tt, s.domain),
      shared, countryProof: v.reasons, countrySure: v.verdict === "sim", proof: s.proof,
    });
  }));
  return { found, rejected };
}

const DAY = 864e5;
/** 3. Confirma que as contas existem e publicam (últimos 60 dias). Devolve no formato do juízo. */
export async function phaseConfirm(brand: Partial<Brand>, plan: Plan, found: SiteFound[]): Promise<{ checked: Checked[]; rejected: { domain: string; reason: string }[] }> {
  const cc = (brand.country || "PT").toUpperCase();
  const core = plan.core ?? [];
  const words = fitWords(plan);
  const list = found.slice(0, 12);
  const recent = Date.now() - 60 * DAY;
  const igs = list.map((f) => f.instagram).filter(Boolean);
  const fbOnly = list.filter((f) => !f.instagram && f.facebook);
  type Seen = { name: string; bio: string; category: string; followers: number | null; posts: number | null; last: string; captions: string[]; picture: string; business: boolean; private: boolean; related: string[]; ig?: IgFull };
  const seen = new Map<string, Seen>();
  const viaApify = await apifyCanSpend(0.05).catch(() => false);
  if (igs.length && viaApify) {
    const full = await timed(instagramFull(igs, true), leftMs(20), [] as IgFull[]);
    for (const p of full) seen.set(p.handle, { name: p.name, bio: p.bio, category: p.category, followers: p.followers, posts: p.posts, last: p.lastPostAt, captions: p.captions, picture: p.picture, business: p.business, private: p.private, related: p.related, ig: p });
  }
  const missing = igs.filter((h) => !seen.has(h));
  if (missing.length && brightdataReady) {
    const r = await timed(bdInstagram(missing, 10), leftMs(20), { profiles: [], posts: [] });
    for (const h of missing) {
      const prof = r.profiles.find((p) => p.handle === h);
      const posts = r.posts.filter((p) => p.handle === h).sort((a, b) => b.posted_at.localeCompare(a.posted_at));
      if (!prof && !posts.length) continue;
      seen.set(h, { name: prof?.name ?? "", bio: prof?.bio ?? "", category: "", followers: prof?.followers ?? null, posts: prof?.posts ?? posts.length, last: posts[0]?.posted_at ?? "", captions: posts.map((p) => p.caption).filter(Boolean).slice(0, 10), picture: "", business: true, private: false, related: [] });
    }
  }
  const fbSeen = new Map<string, string>();
  const fbCaps = new Map<string, string[]>();
  if (fbOnly.length && brightdataReady) {
    const r = await timed(bdFacebook(fbOnly.map((f) => f.facebook), 8), leftMs(15), { posts: [], followers: [] });
    for (const f of fbOnly) {
      const mine = r.posts.filter((p) => p.handle === f.facebook);
      const last = mine.map((p) => p.posted_at).sort().pop();
      if (last) fbSeen.set(f.facebook, last);
      fbCaps.set(f.facebook, mine.map((p) => p.caption).filter(Boolean));
    }
  }
  const confirmedAny = viaApify || brightdataReady;
  const checked: Checked[] = [], rejected: { domain: string; reason: string }[] = [];
  for (const f of list) {
    const src: Checked["src"] = ["site"];
    if (f.instagram) {
      const p = seen.get(f.instagram);
      if (!p && confirmedAny) { rejected.push({ domain: f.domain, reason: `@${f.instagram} não abriu` }); continue; }
      if (p?.private) { rejected.push({ domain: f.domain, reason: "conta privada" }); continue; }
      if (p && ((p.posts ?? 0) <= 3 || !p.last || Date.parse(p.last) < recent)) { rejected.push({ domain: f.domain, reason: "sem publicações nos últimos 60 dias" }); continue; }
      const v = p?.ig ? countryOf(p.ig, cc) : null;
      if (v?.verdict === "nao") { rejected.push({ domain: f.domain, reason: `conta de ${v.other || "outro país"}` }); continue; }
      const off = p ? offMarket(`${p.name} ${f.instagram} ${p.category}`, p.bio) : "";
      if (off) { rejected.push({ domain: f.domain, reason: `fora do mercado (${off})` }); continue; }
      const fit = p ? productFit(p.captions, words) : undefined;
      if (fit && !fit.ok) { rejected.push({ domain: f.domain, reason: `só ${fitLine(fit)}` }); continue; }
      const proof = [...new Set([...(v?.reasons ?? []), ...f.countryProof])];
      checked.push({
        handle: f.instagram, name: p?.name || f.title.split(/[|\-–·]/)[0].trim() || f.domain, bio: p?.bio ?? "", category: p?.category ?? "", followers: p?.followers ?? null,
        website: f.url, picture: p?.picture ?? "", fbPage: f.facebook || p?.ig?.fbPage || "", business: p?.business ?? true, captions: p?.captions ?? [], related: p?.related ?? [],
        countryProof: proof, countrySure: Boolean(v?.verdict === "sim" || f.countrySure), confirmed: Boolean(v?.confirmed), src,
        shared: [...new Set([...f.shared, ...sharedKw(core, [p?.bio, ...(p?.captions ?? [])].join(" "))])],
        queries: f.queries, tiktok: f.tiktok, fit, market: f.proof,
      });
    } else if (f.facebook) {
      if (brightdataReady && !fbSeen.has(f.facebook)) { rejected.push({ domain: f.domain, reason: "página de Facebook sem publicações recentes" }); continue; }
      const last = fbSeen.get(f.facebook);
      if (last && Date.parse(last) < recent) { rejected.push({ domain: f.domain, reason: "sem publicações nos últimos 60 dias" }); continue; }
      const caps = fbCaps.get(f.facebook) ?? [];
      const fit = caps.length ? productFit(caps, words) : undefined;
      if (fit && !fit.ok) { rejected.push({ domain: f.domain, reason: `só ${fitLine(fit)}` }); continue; }
      checked.push({
        handle: "", name: f.title.split(/[|\-–·]/)[0].trim() || f.domain, bio: "", category: "", followers: null, website: f.url, picture: "", fbPage: f.facebook, business: true,
        captions: caps.slice(0, 8), related: [], countryProof: f.countryProof, countrySure: f.countrySure, confirmed: false, src, shared: f.shared, queries: f.queries, tiktok: f.tiktok, fit, market: f.proof,
      });
    } else rejected.push({ domain: f.domain, reason: "só tem TikTok" });
  }
  return { checked, rejected };
}
