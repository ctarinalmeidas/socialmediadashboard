import "server-only";
import { admin } from "./server";
import { secondsLeft } from "./apify";
import { bdCount, brightdataReady } from "./brightdata";
import { exaSearch, readPage } from "./web-reach";
import { structured } from "./claude-run";
import { countryName } from "./country-check";
import { igHandle } from "./handles";
import type { Plan } from "./rival-discovery";
import type { SiteHit } from "./rival-sites";
import type { RadarData } from "./radar-shared";
import type { Brand } from "./types";

/**
 * Concorrentes pelo MERCADO (Cat, 20/12: "pensa em alternativas de chegares realmente aos concorrentes… através de SEO?").
 * Um concorrente é quem disputa as mesmas pesquisas e as mesmas prateleiras. Três vias, todas com serviços gratuitos:
 *
 * 1. `market` · SEO no Google do país (SERP do Bright Data, créditos gratuitos): para as palavras do núcleo, pesquisas de
 *    compra ("presunto comprar online", "melhor presunto") e de marca ("marcas de presunto"), mais o separador Shopping.
 *    Mede a visibilidade de cada domínio como uma ferramenta de SEO (posição pesada pela taxa de clique), quem paga
 *    anúncios nessas pesquisas e que produtos aparecem no Shopping. Lojas de muitas marcas não são concorrentes, mas são
 *    PRATELEIRAS: ficam para o passo seguinte. Junta ainda, sem custo, o que a recolha das Tendências já guardou:
 *    anunciantes da Meta Ad Library com as palavras do núcleo e contas que publicam nas hashtags do nicho.
 * 2. `shelf` · lê as prateleiras (as páginas das lojas que aparecem nas pesquisas, incluindo as lojas onde a própria marca
 *    está à venda) e os títulos do Shopping, e tira os nomes das marcas que lá se vendem. Só nomes escritos na página.
 * 3. `names` · de cada nome ao site oficial (uma pesquisa por nome), e daí segue a procura pelos sites que já existe:
 *    redes no rodapé (`sitecheck`), conta aberta e publicações sobre o produto (`confirm`) e juízo (`judge`).
 *
 * Cada candidato leva as provas de cada via ("Aparece em 5 de 8 pesquisas de compra, posição média 3"; "Anuncia no Google
 * em 'presunto comprar'"; "À venda no Continente e no El Corte Inglés"). Mais vias independentes = mais forte.
 */

/** Lojas e mercados de muitas marcas: não são concorrentes, são prateleiras onde os concorrentes estão. */
export const SHELF = /(^|\.)(continente|pingodoce|auchan|elcorteingles|intermarche|mercadona|lidl|aldi|minipreco|apolonia|coviran|spar|amanhecer|meusuper|recheio|makro|kuantokusta|worten|fnac|amazon|glovo|ubereats|bolt|garrafeiranacional|mercadodoboletim|mercearia\w*|\w*gourmet\w*|\w*delicatessen\w*|portugalgourmet|lojadoqueijo|casadosqueijos|mercadodacomida|eatportugal|tasteportugal|portugalfoods|portugalfood\w*|\w*market\w*)\.[a-z.]+$/i;
/** Nunca marcas nem prateleiras: redes, media, diretórios, receitas, entidades. */
const NOISE = /(^|\.)(instagram|facebook|fb|tiktok|youtube|youtu|twitter|x|linkedin|pinterest|reddit|wikipedia|wikimedia|google|bing|ebay|aliexpress|temu|shein|olx|custojusto|tripadvisor|thefork|timeout|nit|publico|observador|sapo|expresso|dn|jn|cmjornal|rtp|sic|tvi|cnn|noticiasaominuto|visao|sabado|eco|dinheirovivo|jornaldenegocios|vortexmag|racius|einforma|infoempresas|codigopostal|guiaempresas|portugalio|empresite|paginasamarelas|cylex|yelp|foursquare|booking|airbnb|trustpilot|wix|wixsite|shopify|myshopify|blogspot|wordpress|medium|issuu|scribd|linktr|tasteatlas|receitas|teleculinaria|pingodocereceitas|saborintenso|cozinhatradicional|gastronomias|clubedereceitas|deco|proteste|gov|europa|dre|ine|iapmei|visitportugal|turismodeportugal)\.[a-z.]+$/i;

const host = (u: string) => { try { return new URL(u.startsWith("http") ? u : `https://${u}`).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
const root = (h: string) => { const p = h.split("."); return p.length > 2 && /^(com|org|net|co|gov|edu)$/.test(p[p.length - 2]) ? p.slice(-3).join(".") : p.slice(-2).join("."); };
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const flat = (s: string) => fold(s).replace(/[^a-z0-9]/g, "");
/** Taxa de clique aproximada por posição no Google (curva habitual das ferramentas de SEO). */
const CTR = [0.28, 0.15, 0.1, 0.07, 0.05, 0.04, 0.03, 0.025, 0.02, 0.018];
const ctr = (pos: number) => CTR[pos - 1] ?? 0.01;
const leftMs = (reserve = 20) => Math.max(0, (Math.min(secondsLeft(), 280) - reserve) * 1000);
async function timed<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  if (ms <= 0) return fallback;
  let t: ReturnType<typeof setTimeout> | undefined;
  const out = await Promise.race([p.catch(() => fallback), new Promise<T>((r) => { t = setTimeout(() => r(fallback), ms); })]);
  if (t) clearTimeout(t);
  return out;
}

type Row = { link: string; title: string; source: string; kind: "organic" | "ad" | "shop" };

/** Uma pesquisa no Google pelo SERP do Bright Data (1 registo), já separada em orgânicos, anúncios e Shopping. */
async function serp(q: string, cc: string, shop = false): Promise<Row[]> {
  const zone = process.env.BRIGHTDATA_SERP_ZONE;
  if (!zone || !brightdataReady) return [];
  const gl = cc.toLowerCase();
  const hl = gl === "pt" ? "pt-PT" : gl === "br" ? "pt-BR" : gl;
  try {
    const r = await fetch("https://api.brightdata.com/request", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(30000),
      headers: { Authorization: `Bearer ${process.env.BRIGHTDATA_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ zone, format: "raw", url: `https://www.google.com/search?q=${encodeURIComponent(q)}&gl=${gl}&hl=${hl}&num=20${shop ? "&udm=28" : ""}&brd_json=1` }),
    });
    if (!r.ok) return [];
    bdCount(1);
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    const out: Row[] = [];
    const take = (list: unknown, kind: Row["kind"]) => {
      if (!Array.isArray(list)) return;
      for (const o of list as Record<string, unknown>[]) {
        if (!o || typeof o !== "object") continue;
        const link = String(o.link ?? o.url ?? o.display_link ?? "");
        const title = String(o.title ?? o.name ?? "");
        const source = String(o.shop ?? o.source ?? o.merchant ?? o.seller ?? o.display_link ?? "");
        if (link || title) out.push({ link, title, source, kind });
      }
    };
    take(j.organic, "organic");
    for (const k of ["paid", "top_ads", "bottom_ads", "ads"]) take(j[k], "ad");
    for (const k of ["product_listing_ads", "shopping", "popular_products", "shopping_results", "products"]) take(j[k], "shop");
    return out;
  } catch { return []; }
}

export interface MarketData {
  /** Sites de marcas que disputam as pesquisas, já com as provas. */
  sites: SiteHit[];
  /** Páginas de lojas de muitas marcas que aparecem nas pesquisas (prateleiras). */
  shelves: { url: string; store: string; query: string; mine: boolean }[];
  /** Títulos e lojas do Shopping (para tirar os nomes das marcas). */
  shop: { title: string; store: string; query: string }[];
  /** Anunciantes da Meta Ad Library com as palavras do núcleo (da última recolha das Tendências). */
  advertisers: string[];
  /** Contas que publicam nas hashtags do nicho (da última recolha das Tendências). */
  tagOwners: string[];
  queries: string[];
}

/** Pesquisas de compra e de marca para o núcleo, como as escreveria um cliente no país. */
export function marketQueries(brand: Partial<Brand>, plan: Plan): { buy: string[]; shop: string[] } {
  const cc = (brand.country || "PT").toUpperCase();
  const adj = cc === "PT" ? "portugueses" : cc === "BR" ? "brasileiros" : countryName(cc);
  const core = (plan.core?.length ? plan.core : [...plan.products, ...plan.terms]).slice(0, 4);
  const buy = core.flatMap((k, i) => (i < 2 ? [`${k} comprar online`, `melhor ${k}`, `marcas de ${k} ${adj}`] : [`${k} comprar online`, `marcas de ${k} ${adj}`]));
  return { buy: [...new Set(buy)].slice(0, 10), shop: core.slice(0, 3) };
}

/** 1. SEO e sinais do mercado. */
export async function phaseMarket(brand: Partial<Brand>, plan: Plan, exclude: string[] = []): Promise<MarketData> {
  const cc = (brand.country || "PT").toUpperCase();
  const { buy, shop } = marketQueries(brand, plan);
  const own = root(host(String(brand.links?.site ?? "")));
  const skip = new Set(exclude.map((x) => x.toLowerCase()));
  const mineQ = brand.name && plan.core?.[0] ? `"${brand.name}" ${plan.core[0]}` : "";
  const budget = Math.min(leftMs(40), 120_000);
  const [organic, shopping, mine, radarRow] = await Promise.all([
    timed(Promise.all(buy.map((q) => serp(q, cc).then((rows) => ({ q, rows })))), budget, []),
    timed(Promise.all(shop.map((k) => serp(k, cc, true).then((rows) => ({ q: k, rows })))), budget, []),
    mineQ ? timed(serp(mineQ, cc), budget, []) : Promise.resolve([] as Row[]),
    brand.id ? admin().from("insights").select("data").eq("brand_id", brand.id).eq("kind", "radar").order("created_at", { ascending: false }).limit(1).maybeSingle().then((r) => r.data, () => null) : Promise.resolve(null),
  ]);

  // Sem SERP do Bright Data: a pesquisa grátis do Exa dá pelo menos os orgânicos (sem posições nem anúncios).
  if (!organic.some((o) => o.rows.length)) {
    const ex = await timed(Promise.all(buy.slice(0, 6).map((q) => exaSearch(q, 10).then((r) => ({ q, rows: r.map((x) => ({ link: x.url, title: x.title, source: "", kind: "organic" as const })) })))), Math.min(leftMs(30), 60_000), []);
    organic.splice(0, organic.length, ...ex);
  }

  type Acc = { domain: string; url: string; title: string; vis: number; pos: number[]; queries: string[]; ads: string[]; shop: number };
  const acc = new Map<string, Acc>();
  const shelves: MarketData["shelves"] = [];
  const get = (link: string, title: string) => {
    const h = host(link);
    if (!h || NOISE.test(h)) return null;
    const d = root(h);
    if (d === own || skip.has(d)) return null;
    if (SHELF.test(h)) return { shelf: true as const, d, h };
    const cur = acc.get(d) ?? { domain: d, url: `https://${h}`, title, vis: 0, pos: [], queries: [], ads: [], shop: 0 };
    acc.set(d, cur);
    return { shelf: false as const, cur };
  };
  for (const { q, rows } of organic) {
    let pos = 0;
    for (const r of rows) {
      const g = get(r.link, r.title);
      if (r.kind === "organic") pos++;
      if (!g) continue;
      if (g.shelf) { if (r.kind === "organic" && pos <= 10 && !shelves.some((s) => s.url === r.link)) shelves.push({ url: r.link, store: g.d, query: q, mine: false }); continue; }
      if (r.kind === "ad") { if (!g.cur.ads.includes(q)) g.cur.ads.push(q); g.cur.vis += 0.1; continue; }
      if (pos > 20) continue;
      g.cur.vis += ctr(pos);
      g.cur.pos.push(pos);
      if (!g.cur.queries.includes(q)) g.cur.queries.push(q);
    }
  }
  const shopRows: MarketData["shop"] = [];
  for (const { q, rows: all } of shopping) for (const r of all.some((x) => x.kind === "shop") ? all.filter((x) => x.kind === "shop") : all) {
    if (r.title) shopRows.push({ title: r.title, store: r.source || host(r.link), query: q });
    const g = r.link ? get(r.link, r.title) : null;
    if (g && !g.shelf) g.cur.shop++;
  }
  // Lojas onde a própria marca está à venda: a mesma prateleira, a prova mais forte de "mesmo mercado".
  for (const r of mine.filter((x) => x.kind === "organic")) {
    const h = host(r.link);
    if (!h || !SHELF.test(h)) continue;
    const i = shelves.findIndex((x) => x.url === r.link);
    if (i >= 0) shelves.splice(i, 1);
    shelves.unshift({ url: r.link, store: root(h), query: mineQ, mine: true });
  }

  const n = organic.filter((o) => o.rows.length).length || 1;
  const sites: SiteHit[] = [...acc.values()]
    .filter((a) => a.queries.length || a.ads.length || a.shop)
    .map((a) => {
      const avg = a.pos.length ? Math.round(a.pos.reduce((x, y) => x + y, 0) / a.pos.length) : 0;
      const proof = [
        a.queries.length ? `Aparece no Google em ${a.queries.length} de ${n} pesquisas de compra${avg ? `, posição média ${avg}` : ""}` : "",
        a.ads.length ? `Anuncia no Google em "${a.ads[0]}"${a.ads.length > 1 ? ` e mais ${a.ads.length - 1}` : ""}` : "",
        a.shop ? "Tem produtos no Google Shopping" : "",
      ].filter(Boolean);
      return { domain: a.domain, url: a.url, title: a.title, queries: a.queries.length ? a.queries : a.ads, score: a.vis * 20 + a.queries.length * 2 + a.ads.length * 3 + Math.min(3, a.shop), proof };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 24);

  const radar = (radarRow as { data?: RadarData } | null)?.data;
  const ownName = flat(brand.name ?? "");
  const advertisers = [...new Set((radar?.networks ?? []).flatMap((k) => k.facebook?.pages ?? []).filter((p) => p && flat(p) !== ownName))].slice(0, 12);
  const ownIg = igHandle(brand.links?.instagram || brand.handle || "");
  const tagOwners = [...new Set((radar?.instagram?.tags ?? []).flatMap((t) => t.posts.map((p) => igHandle(p.owner))).filter((h) => h && h !== ownIg))].slice(0, 30);
  return { sites, shelves: shelves.slice(0, 8), shop: shopRows.slice(0, 60), advertisers, tagOwners, queries: buy };
}

export interface ShelfName { name: string; where: string[]; proof: string[] }

/** 2. Marcas que se vendem nas mesmas prateleiras (páginas das lojas e títulos do Shopping). Só nomes escritos na página. */
export async function phaseShelf(brand: Partial<Brand>, plan: Plan, shelves: MarketData["shelves"], shop: MarketData["shop"], advertisers: string[] = []): Promise<{ names: ShelfName[] }> {
  const products = (plan.core?.length ? plan.core : plan.products).slice(0, 8);
  const pages = await timed(Promise.all(shelves.slice(0, 6).map((s) => readPage(s.url, 9000).then((r) => ({ ...s, text: r.text })).catch(() => ({ ...s, text: "" })))), Math.min(leftMs(60), 90_000), [] as (MarketData["shelves"][number] & { text: string })[]);
  const read = pages.filter((p) => p.text.length > 300);
  const blocks = [
    ...read.map((p, i) => `[L${i}] Loja ${p.store}${p.mine ? ` (onde a ${brand.name} também está à venda)` : ""}, página para "${p.query}":\n${p.text.slice(0, 6000)}`),
    shop.length ? `[S] Títulos do Google Shopping:\n${shop.map((s) => `${s.title} · ${s.store}`).join("\n")}` : "",
  ].filter(Boolean);
  const out = new Map<string, ShelfName>();
  const put = (name: string, where: string, proof: string) => {
    const k = flat(name);
    if (k.length < 3 || k === flat(brand.name ?? "")) return;
    const cur = out.get(k) ?? { name, where: [], proof: [] };
    if (!cur.where.includes(where)) { cur.where.push(where); cur.proof.push(proof); }
    out.set(k, cur);
  };
  if (blocks.length) {
    const r = await timed(structured<{ items: { block: string; brands: string[] }[] }>(
      `Marca de referência: ${brand.name} (${plan.sector}). Produtos: ${products.join(", ")}.\n\n${blocks.join("\n\n")}\n\n` +
      `Para cada bloco ([L0], [L1]… ou [S]) lista as MARCAS ou PRODUTORES que vendem ${products.slice(0, 4).join(", ")} e aparecem escritos no texto (nos nomes dos produtos, na marca do artigo ou no filtro de marcas). ` +
      `Não incluas a própria loja, a ${brand.name}, marcas brancas de supermercado (ex.: Continente, Pingo Doce, Auchan, El Corte Inglés, Lidl), categorias, regiões, raças ou denominações (ex.: "Pata Negra", "Bísaro", "DOP") nem nomes inventados. Escreve cada nome tal como aparece.`,
      { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", items: { type: "object", additionalProperties: false, required: ["block", "brands"], properties: { block: { type: "string" }, brands: { type: "array", items: { type: "string" } } } } } } },
    ), leftMs(15), null);
    for (const it of r?.items ?? []) {
      const tag = it.block.replace(/[\[\]\s]/g, "");
      const page = tag.startsWith("L") ? read[Number(tag.slice(1))] : null;
      const text = flat(page ? page.text : shop.map((s) => s.title).join(" "));
      for (const b of it.brands.slice(0, 15)) {
        if (!b || !text.includes(flat(b))) continue; // só nomes escritos na página
        if (page) put(b, page.store, page.mine ? `À venda na mesma loja que a ${brand.name} (${page.store})` : `À venda em ${page.store} na pesquisa "${page.query}"`);
        else put(b, "Google Shopping", "Tem produtos no Google Shopping para as mesmas pesquisas");
      }
    }
  }
  for (const a of advertisers) put(a, "Meta Ad Library", "Anuncia no Facebook e no Instagram com as palavras do núcleo");
  const names = [...out.values()].sort((a, b) => b.where.length - a.where.length).slice(0, 16);
  return { names };
}

/** 3. De cada nome ao site oficial: uma pesquisa por nome; o domínio tem de ter o nome. Devolve no formato da procura pelos sites. */
export async function phaseNames(brand: Partial<Brand>, plan: Plan, names: ShelfName[], exclude: string[] = []): Promise<{ sites: SiteHit[]; missing: string[] }> {
  const cc = (brand.country || "PT").toUpperCase();
  const kw = plan.core?.[0] ?? plan.sector;
  const skip = new Set(exclude.map((x) => x.toLowerCase()));
  const own = root(host(String(brand.links?.site ?? "")));
  const list = names.slice(0, 8);
  const found = await timed(Promise.all(list.map(async (n) => {
    const q = `"${n.name}" ${kw}`;
    let rows = await serp(q, cc);
    if (!rows.length) rows = (await exaSearch(`${n.name} ${kw} site oficial`, 6).catch(() => [])).map((x) => ({ link: x.url, title: x.title, source: "", kind: "organic" as const }));
    const toks = fold(n.name).split(/[^a-z0-9]+/).filter((t) => t.length >= 4 && !/^(grupo|casa|quinta|marca|produtos|charcutaria|salsicharia|fumeiro|enchidos|presuntos?)$/.test(t));
    const key = toks.length ? toks : [flat(n.name)];
    const hit = rows.find((r) => { const h = host(r.link); if (!h || NOISE.test(h) || SHELF.test(h)) return false; const d = flat(root(h)); return key.some((t) => d.includes(t)); });
    if (!hit) return { n, site: null as SiteHit | null };
    const d = root(host(hit.link));
    if (d === own || skip.has(d)) return { n, site: null };
    return { n, site: { domain: d, url: `https://${host(hit.link)}`, title: hit.title, queries: [q], score: 5 + n.where.length * 3, proof: n.proof.slice(0, 3) } as SiteHit };
  })), Math.min(leftMs(20), 150_000), []);
  return { sites: found.flatMap((f) => (f.site ? [f.site] : [])), missing: found.filter((f) => !f.site).map((f) => f.n.name) };
}
