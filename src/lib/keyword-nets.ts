import "server-only";
/**
 * Palavras-chave da marca em cada rede (pedido da Cat a 16/12): para as palavras do núcleo, o que existe de facto em
 * Instagram (publicações da hashtag e hashtags relacionadas), TikTok (vídeos de topo da hashtag), Facebook (anúncios
 * ativos com a palavra na Biblioteca de Anúncios do país), Pinterest e YouTube (pesquisas sugeridas). Só dados recolhidos;
 * uma fonte sem resposta fica vazia e diz-se porquê.
 */
import { apifyReady, instagramTagStats, metaAds } from "./apify";
import { asTag } from "./keywords-shared";
import type { KwNet } from "./radar-shared";
import { bdAdsKeyword, redditThreads, youtubeSearch } from "./trends-alt";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";

async function timed<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const out = await Promise.race([p.catch(() => fallback), new Promise<T>((r) => { t = setTimeout(() => r(fallback), Math.max(0, ms)); })]);
  if (t) clearTimeout(t);
  return out;
}

async function ytSuggest(q: string, cc: string): Promise<string[]> {
  try {
    const r = await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=${cc === "pt" ? "pt-PT" : cc}&gl=${cc}&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(8000), cache: "no-store", headers: { "User-Agent": UA } });
    if (!r.ok) return [];
    const j = (await r.json()) as [string, string[]];
    return (j[1] ?? []).filter((x) => x.toLowerCase() !== q.toLowerCase()).slice(0, 8);
  } catch { return []; }
}

/** Pesquisas sugeridas do Pinterest (a mesma caixa de pesquisa do site, sem conta). Devolve [] se o Pinterest fechar o pedido. */
async function pinSuggest(q: string, cc: string): Promise<string[]> {
  try {
    const data = encodeURIComponent(JSON.stringify({ options: { term: q, pin_scope: "pins", no_fetch_context_on_resource: false }, context: {} }));
    const r = await fetch(`https://www.pinterest.com/resource/AdvancedTypeaheadResource/get/?source_url=%2F&data=${data}`, {
      signal: AbortSignal.timeout(8000), cache: "no-store",
      headers: { "User-Agent": UA, Accept: "application/json", "Accept-Language": cc === "pt" ? "pt-PT,pt;q=0.9" : cc, "X-Requested-With": "XMLHttpRequest", "X-Pinterest-AppState": "active" },
    });
    if (!r.ok) return [];
    const j = (await r.json()) as { resource_response?: { data?: { items?: { query?: string; label?: string; type?: string }[] } } };
    return (j.resource_response?.data?.items ?? []).filter((x) => !x.type || x.type === "query").map((x) => x.query || x.label || "").filter((x) => x && x.toLowerCase() !== q.toLowerCase()).slice(0, 8);
  } catch { return []; }
}

export async function keywordNets(keywords: string[], country: string, budgetMs: number, tiktok: { tag: string; videos: { views: number | null; url: string }[] }[] = [], opts: { paid?: boolean; bdAds?: boolean; prev?: KwNet[] } = {}): Promise<{ nets: KwNet[]; errors: string[] }> {
  const kws = keywords.slice(0, 6);
  if (!kws.length) return { nets: [], errors: [] };
  const cc = (country || "PT").toLowerCase();
  const errors: string[] = [];
  const tags = kws.map(asTag);
  const paid = opts.paid ?? apifyReady;
  const adsUrl = (k: string) => `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${cc.toUpperCase()}&q=${encodeURIComponent(k)}&search_type=keyword_unordered`;
  const [ig, fb, yt, pin, red, ytv, bdFb] = await Promise.all([
    paid ? timed(instagramTagStats(tags).catch((e) => { errors.push(`Instagram (hashtags): ${e instanceof Error ? e.message : "erro"}`); return []; }), budgetMs, []) : Promise.resolve([]),
    paid ? Promise.all(kws.slice(0, 4).map((k) => timed(metaAds("", `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${cc.toUpperCase()}&q=${encodeURIComponent(k)}&search_type=keyword_unordered`, true, 10), Math.min(budgetMs, 95_000), null))) : Promise.resolve(kws.map(() => null)),
    Promise.all(kws.map((k) => ytSuggest(k, cc))),
    Promise.all(kws.map((k) => pinSuggest(k, cc))),
    Promise.all(kws.slice(0, 4).map((k) => timed(redditThreads(k, cc), 35_000, []))),
    Promise.all(kws.map((k) => timed(youtubeSearch(k, cc), 12_000, []))),
    // Sem Apify: anúncios ativos por palavra-chave pelo Bright Data (até 10 por palavra, uma vez por semana).
    opts.bdAds && !paid ? Promise.all(kws.slice(0, 4).map((k) => timed(bdAdsKeyword(k, cc).catch(() => null), Math.min(budgetMs, 110_000), null))) : Promise.resolve(kws.map(() => null)),
  ]);
  if (pin.every((x) => !x.length)) errors.push("Pinterest: sem sugestões nesta recolha.");
  const nets: KwNet[] = kws.map((k, i) => {
    const tag = tags[i];
    const g = ig.find((x) => x.tag === tag);
    const t = tiktok.find((x) => x.tag === tag);
    const ads = fb[i];
    const bd = bdFb[i];
    const old = opts.prev?.find((x) => x.k === k);
    return {
      k, tag,
      instagram: !paid && old?.instagram ? old.instagram : g ? { posts: g.posts, related: g.related.map((r) => r.tag).filter((r) => r !== tag).slice(0, 6), url: `https://www.instagram.com/explore/tags/${tag}/` } : undefined,
      tiktok: !t && old?.tiktok ? old.tiktok : t ? { videos: t.videos.length, topViews: t.videos[0]?.views ?? null, url: `https://www.tiktok.com/tag/${tag}` } : undefined,
      facebook: bd ? { ads: bd.ads, capped: bd.ads >= 10, pages: bd.pages, url: adsUrl(k) } : !paid && old?.facebook ? old.facebook : ads ? { ads: ads.length, capped: ads.length >= 10, pages: [...new Set(ads.map((a) => a.pageName).filter(Boolean))].slice(0, 4), url: `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${cc.toUpperCase()}&q=${encodeURIComponent(k)}&search_type=keyword_unordered` } : undefined,
      pinterest: pin[i], youtube: yt[i],
      reddit: red[i]?.length ? red[i] : old?.reddit ?? [],
      ytVideos: ytv[i].length ? ytv[i] : old?.ytVideos ?? [],
    };
  });
  return { nets, errors };
}
