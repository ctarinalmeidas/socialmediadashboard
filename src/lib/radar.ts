import "server-only";
/**
 * Recolha diária das tendências (pedido da Cat a 16/12: as tendências mudam todos os dias) para a página Tendências, a Visão geral e a leitura da manhã:
 * TikTok no país (hashtags, sons, criadores), Google "Em alta agora" (feed público e gratuito),
 * publicações de topo das hashtags do setor no Instagram e os anúncios novos dos concorrentes (já recolhidos todas as manhãs).
 * O modelo só liga à marca tendências que existem nos dados; nunca inventa números.
 */
import { apifyCanSpend, apifyOut, apifyReady, instagramHashtagPosts, secondsLeft, tiktokRadar, tiktokTagVideos, type IgTagPost } from "./apify";
import { brandContext } from "./brand-context";
import { loadVoice } from "./voice";
import { voiceText } from "./voice-shared";
import { keywordNets } from "./keyword-nets";
import { bdTrendsReady } from "./trends-alt";
import { harvest, keepThumbs, mergeIg, mergeTt, startBatch, type NicheRule } from "./radar-batch";
import { BD_MONTHLY, bdLeft, bdSpend, bdTake } from "./brightdata";
import { structured, aiReady } from "./claude-run";
import { isNicheTag, isNicheText, looksPT, nicheStems, BATCH_VERSION, type BatchJob, type GoogleNow, type NewsItem, type RadarData, type RadarIdea } from "./radar-shared";
import { ageDays, changeOf, isSensitive } from "./trend-signals";
import { igHandle } from "./handles";
import type { Brand } from "./types";
import { activeKw, monitoredKw } from "./keywords-shared";

const tag = (xml: string, name: string) => (xml.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`)) ?? [])[1]?.trim() ?? "";
const unescape = (t: string) => t.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** Google Trends, "Em alta agora" no país (feed RSS público, sem custo). */
export async function googleNow(country: string): Promise<GoogleNow[]> {
  const r = await fetch(`https://trends.google.com/trending/rss?geo=${(country || "PT").toUpperCase()}`, { signal: AbortSignal.timeout(10000), cache: "no-store", headers: { "User-Agent": "Mozilla/5.0" } });
  if (!r.ok) throw new Error(`Google Trends respondeu ${r.status}`);
  const xml = await r.text();
  return (xml.match(/<item>[\s\S]*?<\/item>/g) ?? []).slice(0, 20).map((it) => ({
    title: unescape(tag(it, "title")),
    traffic: tag(it, "ht:approx_traffic"),
    started: (() => { const d = new Date(tag(it, "pubDate")); return Number.isNaN(d.getTime()) ? "" : d.toISOString(); })(),
    news: (it.match(/<ht:news_item>[\s\S]*?<\/ht:news_item>/g) ?? []).slice(0, 2).map((n) => ({ title: unescape(tag(n, "ht:news_item_title")), url: unescape(tag(n, "ht:news_item_url")), source: unescape(tag(n, "ht:news_item_source")) })),
  })).filter((x) => x.title);
}

/**
 * Notícias dos últimos 30 dias com as palavras do núcleo, no país (Google Notícias, feed RSS público, sem conta nem custo).
 * Só ficam títulos que falam do nicho; temas sensíveis ficam marcados (acompanham-se, não viram oportunidade).
 */
export async function nicheNews(keywords: string[], country: string, stems: string[]): Promise<NewsItem[]> {
  const cc = (country || "PT").toUpperCase();
  const hl = cc === "PT" ? "pt-PT" : cc === "BR" ? "pt-BR" : "pt-PT";
  const ceid = cc === "PT" ? "PT:pt-150" : `${cc}:${hl.split("-")[0]}`;
  const lists = await Promise.all(keywords.slice(0, 6).map(async (k) => {
    try {
      const r = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(`"${k}" when:30d`)}&hl=${hl}&gl=${cc}&ceid=${ceid}`, { signal: AbortSignal.timeout(10000), cache: "no-store", headers: { "User-Agent": "Mozilla/5.0" } });
      if (!r.ok) return [] as NewsItem[];
      const xml = await r.text();
      return (xml.match(/<item>[\s\S]*?<\/item>/g) ?? []).slice(0, 12).map((it) => {
        const raw = unescape(tag(it, "title"));
        const source = unescape(tag(it, "source"));
        const title = source && raw.endsWith(` - ${source}`) ? raw.slice(0, -(source.length + 3)) : raw;
        const d = new Date(tag(it, "pubDate"));
        return { title, url: unescape(tag(it, "link")), source, date: Number.isNaN(d.getTime()) ? "" : d.toISOString(), k, sensitive: isSensitive(title) };
      });
    } catch { return [] as NewsItem[]; }
  }));
  const seen = new Set<string>();
  return lists.flat()
    .filter((x) => x.title && x.url && (!stems.length || isNicheText(x.title, stems)) && (ageDays(x.date) ?? 0) <= 30)
    .filter((x) => { const key = x.title.toLowerCase().slice(0, 60); if (seen.has(key)) return false; seen.add(key); return true; })
    .sort((a, b) => b.date.localeCompare(a.date))
    // No máximo 3 notícias por palavra-chave, para nenhum produto ocupar a lista.
    .filter((x, i, a) => a.slice(0, i).filter((y) => y.k === x.k).length < 3)
    .slice(0, 12);
}

async function timed<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const out = await Promise.race([p.catch(() => fallback), new Promise<T>((r) => { t = setTimeout(() => r(fallback), Math.max(0, ms)); })]);
  if (t) clearTimeout(t);
  return out;
}

export interface RadarInput { brand: Partial<Brand>; tags: string[]; kwTags?: string[]; keywords?: string[]; prev?: RadarData | null;
  /** Recolha com 5 ou mais dias, base da variação de cada sinal (a de ontem repete muitas vezes as partes semanais). */
  base?: RadarData | null; ads?: { pageName: string; body: string; started: string }[]; rising?: string[] }

/** Raízes do nicho, conta e país da marca, para filtrar o que chega das redes. */
export function nicheRule(brand: Partial<Brand>, keywords: string[] = [], kwTags: string[] = []): NicheRule {
  return {
    stems: nicheStems([...keywords, ...(brand.strat ? activeKw(brand as Brand, ["nucleo", "nicho"]) : []), ...kwTags]),
    own: igHandle(brand.links?.instagram || brand.handle || ""), brandName: brand.name ?? "", brandId: brand.id ?? "", country: (brand.country || "PT").toUpperCase(),
  };
}
/** Registos do mês que têm de sobrar para as publicações antes de começar a recolha semanal das Tendências. */
const BATCH_RESERVE = 400;

/**
 * Gastar crédito do Apify hoje? As fontes grátis (Google em alta, sugestões do YouTube e do Pinterest, leitura do modelo)
 * atualizam-se todos os dias. TikTok, hashtags do Instagram e anúncios por palavra-chave são pagos: refazem-se todos os dias
 * só com mais de metade do crédito do mês por gastar; senão uma vez por semana; sem crédito, fica a última recolha.
 */
export async function radarPaidToday(prev?: RadarData | null): Promise<boolean> {
  if (!apifyReady || apifyOut()) return false;
  const last = prev ? new Date(prev.paid_at ?? prev.fetched_at).getTime() : 0;
  const age = Date.now() - (Number.isNaN(last) ? 0 : last);
  if (age > 6.5 * 86400000) return apifyCanSpend(0);
  if (age > 20 * 3600000) return apifyCanSpend(0.5);
  return false;
}

/** Recolha com pelo menos `days` dias, para medir a variação de cada sinal. */
export async function olderRadar(brandId: string, days = 5): Promise<RadarData | null> {
  const { admin } = await import("./server");
  const { data } = await admin().from("insights").select("data").eq("brand_id", brandId).eq("kind", "radar").lte("created_at", new Date(Date.now() - days * 86400000).toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return (data?.data as RadarData | undefined) ?? null;
}

/** Última recolha guardada da marca (para reaproveitar as partes pagas). */
export async function lastRadar(brandId: string): Promise<RadarData | null> {
  const { admin } = await import("./server");
  const { data } = await admin().from("insights").select("data").eq("brand_id", brandId).eq("kind", "radar").order("created_at", { ascending: false }).limit(1).maybeSingle();
  return (data?.data as RadarData | undefined) ?? null;
}

export async function buildRadar({ brand, tags, kwTags = [], keywords = [], ads = [], rising = [], prev: saved = null, base = null }: RadarInput): Promise<RadarData> {
  const country = (brand.country || "PT").toUpperCase();
  const errors: string[] = [];
  const rule = nicheRule(brand, keywords, kwTags);
  // Primeiro o que ficou a correr na recolha anterior.
  const prev = saved ? (await harvest(saved, rule).catch(() => ({ data: saved, changed: false }))).data : null;
  const paid = await radarPaidToday(prev);
  const sources: string[] = ["Google em alta"];
  if (paid) sources.push("Apify (TikTok, Instagram, anúncios)");
  if (prev?.bd_at) sources.push("Bright Data (TikTok, Instagram, anúncios)");
  // Uma vez por semana, com registos do mês suficientes: entrega já os pedidos ao Bright Data, que correm em segundo plano.
  const bdDue = bdTrendsReady && !prev?.pending?.length && (prev?.bd_v !== BATCH_VERSION || !prev.bd_at || Date.now() - Date.parse(prev.bd_at) > 6.5 * 86400000);
  let batch: { jobs: BatchJob[]; errors: string[] } = { jobs: [], errors: [] };
  if (bdDue && keywords.length) {
    const left = await bdLeft().catch(() => 0);
    const now = new Date(), days = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
    // Recolha maior quando o que sobra acompanha os dias que faltam para o fim do mês.
    const wide = left > 1000 && left / BD_MONTHLY >= (0.8 * (days - now.getUTCDate() + 1)) / days;
    if (left > BATCH_RESERVE) batch = await timed(startBatch({ tags, kwTags, keywords, country, wide }), 75_000, { jobs: [], errors: ["Bright Data: sem resposta a tempo, fica para a próxima recolha."] });
    else errors.push("Bright Data: registos do mês reservados para as publicações.");
    errors.push(...batch.errors);
  }
  // Cada fonte tem o seu limite de tempo: uma fonte lenta nunca deita abaixo a página inteira.
  const cap = Math.max(20_000, (Math.min(secondsLeft(), 280) - 80) * 1000);
  type KwVideos = NonNullable<RadarData["tiktok"]["keyword"]>;
  const [tk0, now0, ig, tkKw0] = await Promise.all([
    !paid && prev ? Promise.resolve({ hashtags: prev.tiktok.hashtags, sounds: prev.tiktok.sounds, creators: prev.tiktok.creators, errors: [] as string[] }) :
    paid ? timed(tiktokRadar(country), cap, { hashtags: [], sounds: [], creators: [], errors: ["TikTok: sem resposta a tempo, fica para a próxima recolha."] }) : Promise.resolve({ hashtags: [], sounds: [], creators: [], errors: [apifyReady ? "TikTok: sem crédito do Apify, fica para quando houver." : "Sem APIFY_TOKEN: TikTok por recolher."] }),
    googleNow(country).catch((e) => { errors.push(`Google em alta: ${e instanceof Error ? e.message : "erro"}`); return [] as GoogleNow[]; }),
    !paid && prev ? Promise.resolve(null) :
    paid && tags.length ? timed(instagramHashtagPosts(tags).catch((e) => { errors.push(`Instagram: ${e instanceof Error ? e.message : "erro"}`); return {} as Record<string, IgTagPost[]>; }), cap, {} as Record<string, IgTagPost[]>) : Promise.resolve({} as Record<string, IgTagPost[]>),
    !paid && prev ? Promise.resolve(prev.tiktok.keyword ?? [] as KwVideos) :
    paid && kwTags.length ? timed(tiktokTagVideos(kwTags).catch((e) => { errors.push(`TikTok por palavra-chave: ${e instanceof Error ? e.message : "erro"}`); return [] as KwVideos; }), cap, [] as KwVideos) : Promise.resolve([] as KwVideos),
  ]);
  // Regra do nicho (igual para todas as marcas): só fica o que tem uma raiz das palavras-chave (núcleo e nicho),
  // nunca hashtags genéricas nem da própria marca, e só publicações em português de Portugal.
  const { stems, own } = rule;
  const niche = (t: string) => (stems.length ? isNicheTag(t, stems, brand.name ?? "") : false);
  const tk = { ...tk0, hashtags: tk0.hashtags.filter((h) => niche(h.name)), sounds: [] as typeof tk0.sounds, creators: tk0.creators.filter((c) => stems.length && isNicheText(`${c.bio} ${c.category}`, stems)) };
  const now = now0.filter((g) => stems.length && isNicheText(`${g.title} ${g.news.map((n) => n.title).join(" ")}`, stems));
  // Frescura: um vídeo ou publicação com data conhecida e mais de 90 dias já não conta como tendência.
  const fresh = (d?: string) => { const a = ageDays(d); return a == null || a <= 90; };
  const tkClean = tkKw0.map((x) => ({ ...x, videos: x.videos.filter((v) => looksPT(v.caption) && v.author.toLowerCase() !== own && fresh(v.date)) })).filter((x) => x.videos.length);
  // Junta-se à recolha anterior (até 90 dias), para o que foi recolhido por uma fonte não apagar o que veio da outra.
  const tkKw = mergeTt(prev?.tiktok.keyword ?? [], Object.fromEntries(tkClean.map((x) => [x.tag, x.videos])));
  errors.push(...tk.errors);
  // Palavras-chave da marca em cada rede (Instagram, TikTok, Facebook, Pinterest, YouTube).
  const kn = keywords.length && secondsLeft() > 60 ? await keywordNets(keywords, country, Math.max(20_000, (Math.min(secondsLeft(), 280) - 60) * 1000), tkKw, { paid, prev: prev?.networks ?? [] }).catch(() => ({ nets: [], errors: [] })) : { nets: [], errors: [] };
  errors.push(...kn.errors);
  const news = keywords.length && secondsLeft() > 30 ? await timed(nicheNews(keywords, country, stems), 15_000, [] as NewsItem[]) : prev?.news ?? [];
  if (news.length) sources.push("Google Notícias");
  const igNew = Object.fromEntries(Object.entries(ig ?? {}).map(([t, posts]) => [t, posts.filter((p) => looksPT(p.caption) && p.owner.toLowerCase() !== own && fresh(p.date))]));
  const igTags = mergeIg(prev?.instagram.tags ?? [], igNew)
    .filter((t) => !stems.length || niche(t.tag))
    .map((t) => ({ ...t, related: t.related.filter((r) => niche(r.tag)) }));
  if (brand.id && secondsLeft() > 70) await timed(keepThumbs(brand.id, { instagram: { tags: igTags }, tiktok: { ...tk, keyword: tkKw }, networks: kn.nets }), 40_000, undefined);
  if (kn.nets.some((x) => x.google?.searches.length || x.pinterest.length)) sources.push("pesquisas do Google e do Pinterest");

  let ideas: RadarIdea[] = [];
  const names = new Set<string>();
  const lines: string[] = [];
  const add = (src: RadarIdea["source"], name: string, extra = "") => { names.add(name.toLowerCase()); lines.push(`- [${src}] ${name}${extra}`); };
  tk.hashtags.slice(0, 20).forEach((h) => add("TikTok", h.name, `${h.views != null ? ` · ${Math.round(h.views).toLocaleString("pt-PT")} visualizações` : ""}${h.stage ? ` · ${h.stage}` : ""}`));
  tkKw.forEach((x) => add("TikTok", `#${x.tag}`, ` · palavra-chave da marca · ${x.videos.length} vídeos de topo${x.videos[0]?.views != null ? `, o primeiro com ${Math.round(x.videos[0].views).toLocaleString("pt-PT")} visualizações` : ""}`));
  tk.sounds.slice(0, 12).forEach((x) => add("TikTok", x.name, x.author ? ` (som de ${x.author})` : " (som)"));
  now.filter((g) => !isSensitive(g.title)).slice(0, 15).forEach((g) => add("Google", g.title, g.traffic ? ` · ${g.traffic} pesquisas` : ""));
  news.filter((x) => !x.sensitive).slice(0, 8).forEach((x) => add("Google", x.title, ` (notícia de ${x.source || "imprensa"}, ${x.date.slice(0, 10)})`));
  // Variação face à recolha anterior (com 3 ou mais dias): o modelo prefere o que está a crescer.
  const pn = new Map(((base ?? prev)?.networks ?? []).map((x) => [x.k, x]));
  const pct = (c: number | null | undefined, p: number | null | undefined) => { const v = changeOf(c, p); return v == null ? "" : ` · ${v > 0 ? "+" : ""}${v}% face à recolha anterior`; };
  kn.nets.forEach((x) => {
    const p = pn.get(x.k);
    if (x.instagram?.posts != null) add("Instagram", `#${x.tag}`, ` · ${Math.round(x.instagram.posts).toLocaleString("pt-PT")} publicações com a hashtag${pct(x.instagram.posts, p?.instagram?.posts)}`);
  });
  rising.slice(0, 10).forEach((q) => add("Google", q, " (pesquisa do setor a subir)"));
  kn.nets.forEach((n) => [...(n.google?.questions ?? []).slice(0, 3), ...(n.google?.searches ?? []).slice(0, 3)].forEach((q) => add("Google", q, ` (pesquisado no Google com "${n.k}")`)));
  kn.nets.forEach((n) => { if (n.facebook?.ads) add("Anúncios", n.k, ` · ${n.facebook.capped ? "10 ou mais" : n.facebook.ads} anúncios ativos com a palavra${n.facebook.pages.length ? `, de ${n.facebook.pages.join(", ")}` : ""}`); });
  igTags.forEach((t) => add("Instagram", `#${t.tag}`, ` · ${t.posts.length} publicações de topo${t.related.length ? ` · usadas com ${t.related.slice(0, 4).map((r) => `#${r.tag}`).join(", ")}` : ""}`));
  ads.slice(0, 10).forEach((a) => add("Anúncios", a.pageName, ` · anúncio novo de ${a.started}: "${a.body.slice(0, 120).replace(/\s+/g, " ")}"`));

  if (aiReady() && lines.length && secondsLeft() > 25) {
    const schema = { type: "object", additionalProperties: false, required: ["ideas"], properties: { ideas: { type: "array", items: { type: "object", additionalProperties: false, required: ["source", "trend", "why", "idea", "format"], properties: { source: { type: "string", enum: ["TikTok", "Google", "Instagram", "Anúncios"] }, trend: { type: "string" }, why: { type: "string" }, idea: { type: "string" }, format: { type: "string" } } } } } };
    const out = await timed(structured<{ ideas: RadarIdea[] }>(
      `${brandContext(brand)}\n\n${voiceText(await loadVoice(brand.id).catch(() => null), false)}\n\nTENDÊNCIAS RECOLHIDAS (${country})\n${lines.join("\n")}\n\n` +
      "Escolhe no máximo 6 tendências desta lista que são do nicho desta marca (os produtos e o processo dela, não o setor alimentar em geral nem temas gerais). " +
      "Cada tendência tem de passar três verificações, por esta ordem: adequação (a marca tem um ângulo próprio e verdadeiro, não é só colar o logótipo), segurança (nunca tragédias, acidentes, mortes, crimes, doenças, recolhas de produtos, contaminações, política, greves ou conflitos) e momento (prefere o que está a crescer face à recolha anterior; deixa de fora o que está a cair). " +
      "Para cada uma: source e trend exatamente como na lista (o nome tal e qual), why numa frase que cita o dado da lista (visualizações, publicações, anúncios ou a pesquisa) e a ligação à marca, sem números que não estejam na lista, idea com a publicação concreta numa frase, na voz da marca e sem travessões, format (Reel, Carrossel, Imagem ou Stories). Cobre produtos diferentes da marca: no máximo 2 tendências sobre o mesmo produto. Se nenhuma fizer sentido, devolve a lista vazia.",
      schema,
    ).catch((e) => { errors.push(`Leitura: ${e instanceof Error ? e.message : "erro"}`); return { ideas: [] as RadarIdea[] }; }), (Math.min(secondsLeft(), 280) - 15) * 1000, { ideas: [] as RadarIdea[] });
    ideas = out.ideas.filter((i) => names.has(i.trend.toLowerCase()) && !isSensitive(`${i.trend} ${i.idea}`)).slice(0, 6);
  }
  if (brand.id) await bdSpend(brand.id, bdTake()).catch(() => undefined); // registos do Bright Data desta recolha
  return { country, fetched_at: new Date().toISOString(), tiktok: { hashtags: tk.hashtags, sounds: tk.sounds, creators: tk.creators, keyword: tkKw }, google: { now }, instagram: { tags: igTags }, networks: kn.nets, news, ideas, errors, paid_at: paid ? new Date().toISOString() : prev?.paid_at ?? prev?.fetched_at, ...(batch.jobs.length ? { bd_at: new Date().toISOString(), bd_v: BATCH_VERSION, pending: batch.jobs, batch_ok: false } : { bd_at: prev?.bd_v === BATCH_VERSION ? prev.bd_at : undefined, bd_v: BATCH_VERSION, pending: prev?.pending, batch_ok: prev?.batch_ok }), youtube: { trending: [] }, sources };
}

/** Recolha no servidor (cron da manhã): lê as hashtags, os anúncios e as pesquisas a subir já guardados e grava insights kind = 'radar'. */
export async function radarForBrand(brandId: string): Promise<void> {
  const { admin } = await import("./server");
  const { radarTagsFor, newAds } = await import("./radar-shared");
  const sb = admin();
  const { data: brand } = await sb.from("brands").select("*").eq("id", brandId).maybeSingle();
  if (!brand) return;
  const [{ data: posts }, { data: ads }, { data: trends }] = await Promise.all([
    sb.from("competitor_posts").select("caption, posted_at").eq("brand_id", brandId).order("posted_at", { ascending: false }).limit(600),
    sb.from("insights").select("data").eq("brand_id", brandId).eq("kind", "ads").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("insights").select("data").eq("brand_id", brandId).eq("kind", "trends").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const t = (trends?.data ?? {}) as { terms?: string[]; trends?: { rising: { query: string }[] }[] };
  const adList = ((ads?.data ?? {}) as { ads?: { started: string; pageName: string; account: string; body: string }[] }).ads ?? [];
  const data = await buildRadar({
    brand: brand as Brand,
    ...radarTagsFor(brand as Brand, (posts ?? []) as { caption: string; posted_at: string }[], t.terms ?? []),
    keywords: monitoredKw(brand as Brand),
    ads: newAds(adList, (brand as Brand).name),
    rising: (t.trends ?? []).flatMap((x) => x.rising.map((r) => r.query)).slice(0, 10),
    prev: await lastRadar(brandId),
    base: await olderRadar(brandId).catch(() => null),
  });
  await sb.from("insights").insert({ id: crypto.randomUUID(), brand_id: brandId, kind: "radar", data, sources: [], created_at: data.fetched_at });
}
