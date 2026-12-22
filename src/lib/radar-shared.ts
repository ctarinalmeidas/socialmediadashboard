/**
 * Tendências (página própria, a seguir a Concorrentes): tipos partilhados entre o servidor e o painel.
 * Guardado em insights com kind = 'radar' e refeito todas as semanas.
 */
import type { TkCreator, TkHashtag, TkSound, IgTagPost } from "./apify";
import { activeKw, asTag, spreadKw } from "./keywords-shared";
import type { CompetitorPost } from "./types";

export type { TkCreator, TkHashtag, TkSound, IgTagPost };

export interface GoogleNow { title: string; traffic: string; started: string; news: { title: string; url: string; source: string }[] }
export interface IgTag { tag: string; posts: IgTagPost[]; median: number | null; related: { tag: string; n: number }[] }
export interface RadarIdea { source: "TikTok" | "Google" | "Instagram" | "Anúncios"; trend: string; why: string; idea: string; format: string }
/** Uma palavra-chave da marca em cada rede (só o que foi recolhido). */
export interface KwNet {
  k: string; tag: string;
  /** `at` = quando o número foi mesmo recolhido (as partes semanais repetem-se nos outros dias). */
  instagram?: { posts: number | null; related: string[]; url: string; at?: string };
  tiktok?: { videos: number; topViews: number | null; url: string; at?: string };
  facebook?: { ads: number; capped: boolean; pages: string[]; url: string; samples?: AdSample[]; at?: string };
  pinterest: string[]; youtube: string[];
  /** Conversas no Reddit com a palavra (pesquisa gratuita do Exa). */
  reddit?: { title: string; url: string }[];
  /** Vídeos mais vistos no país com a palavra, últimos 30 dias (YouTube Data API). */
  ytVideos?: YtVideo[];
  /** O que se pesquisa no Google com a palavra (sugestões do Google, frases de 2 ou mais palavras e perguntas). */
  google?: { searches: string[]; questions: string[] };
}

/** Um anúncio ativo da Meta Ad Library encontrado por palavra-chave do nicho. */
export interface AdSample { page: string; body: string; image: string; url: string; started: string }

/** Vídeo de topo de uma hashtag do nicho no TikTok. `music` é o som usado, quando a fonte o indica. */
export interface KwVideo { url: string; caption: string; author: string; cover: string; views: number | null; likes: number | null; date: string; music?: string }

/** Notícia recente com uma palavra-chave do núcleo (Google Notícias, feed RSS público e gratuito). */
export interface NewsItem { title: string; url: string; source: string; date: string; k: string; sensitive: boolean }

export interface YtVideo { title: string; channel: string; url: string; thumb: string; views: number | null; date: string }

/** Pedido entregue ao Bright Data que corre em segundo plano (`radar-batch.ts`). `k` = palavra, nos anúncios. */
export interface BatchJob { id: string; kind: "ig" | "tt" | "ads"; tags: string[]; k?: string; at: string }
/** Versão da recolha pelo Bright Data: uma recolha com versão anterior refaz-se logo, sem esperar pela semana. */
export const BATCH_VERSION = 2;

export interface RadarData {
  country: string;
  fetched_at: string;
  tiktok: { hashtags: TkHashtag[]; sounds: TkSound[]; creators: TkCreator[];
    /** Vídeos de topo das hashtags das palavras-chave da marca (#enchidos, #fumeiro). */
    keyword?: { tag: string; videos: KwVideo[] }[] };
  google: { now: GoogleNow[] };
  instagram: { tags: IgTag[] };
  /** Palavras-chave da marca em cada rede. */
  networks?: KwNet[];
  /** Ideias só para tendências que tocam a marca; cada uma cita a tendência tal como foi recolhida. */
  ideas: RadarIdea[];
  errors: string[];
  /** Última recolha das fontes pagas (TikTok e Instagram pelo Apify). Nos outros dias reaproveita-se essa parte. */
  paid_at?: string;
  /** Última recolha pelo Bright Data (TikTok por palavra-chave, hashtags do Instagram, anúncios), uma vez por semana. */
  bd_at?: string;
  bd_v?: number;
  /** Pedidos do Bright Data ainda a correr. */
  pending?: BatchJob[];
  /** Algum pedido da última recolha semanal trouxe dados. */
  batch_ok?: boolean;
  /** Vídeos em alta no YouTube no país (YouTube Data API, grátis). */
  youtube?: { trending: YtVideo[] };
  /** Notícias dos últimos 30 dias com as palavras do núcleo. Temas sensíveis ficam marcados e nunca viram oportunidade. */
  news?: NewsItem[];
  /** Fontes usadas nesta atualização, para mostrar na página. */
  sources?: string[];
}

/**
 * As recolhas dos últimos 30 dias numa só (pedido da Cat a 22/12: as tendências nunca se leem só de uma semana). Os números vêm
 * da mais recente; as tendências, os sons, os vídeos e as notícias das anteriores juntam-se, sem repetir.
 */
export function radarWindow(rows: { created_at: string; data: unknown }[], days = 30, now = Date.now()): RadarData | undefined {
  const list = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!list.length) return undefined;
  const past = list.filter((r, i) => i === 0 || now - Date.parse(r.created_at) <= days * 86400000).map((r) => r.data as RadarData);
  const cur = past[0];
  const uniq = <T,>(all: (T[] | undefined)[], key: (x: T) => string) => { const m = new Map<string, T>(); for (const x of all.flatMap((l) => l ?? [])) if (key(x) && !m.has(key(x))) m.set(key(x), x); return [...m.values()]; };
  const tags = [...new Set(past.flatMap((d) => (d.tiktok?.keyword ?? []).map((k) => k.tag)))];
  return {
    ...cur,
    ideas: uniq(past.map((d) => d.ideas), (i) => i.trend.toLowerCase()),
    news: uniq(past.map((d) => d.news), (n) => n.url).filter((n) => !n.date || now - Date.parse(n.date) <= days * 86400000),
    tiktok: {
      ...(cur.tiktok ?? { hashtags: [], creators: [] }),
      sounds: uniq(past.map((d) => d.tiktok?.sounds), (x) => x.name.toLowerCase()),
      keyword: tags.map((tag) => ({ tag, videos: uniq(past.map((d) => d.tiktok?.keyword?.find((k) => k.tag === tag)?.videos), (v) => v.url) })),
    },
  };
}

const median = (v: number[]) => { if (!v.length) return null; const a = [...v].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

/** As hashtags do setor: as mais usadas pela marca e pelos concorrentes nos últimos 90 dias; se forem poucas, os termos do Google sem espaços. */
export function radarTags(posts: Pick<CompetitorPost, "caption" | "posted_at">[], terms: string[] = [], max = 5): string[] {
  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const count = new Map<string, number>();
  for (const p of posts) {
    if (p.posted_at < since) continue;
    for (const t of new Set((p.caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((x) => x.slice(1).toLowerCase()))) count.set(t, (count.get(t) ?? 0) + 1);
  }
  const top = [...count.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([t]) => t);
  const fromTerms = terms.map((t) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")).filter((t) => t.length > 2);
  return [...new Set([...top, ...fromTerms])].slice(0, max);
}

/** Interações de uma publicação de hashtag (gostos + comentários). */
export const tagInteractions = (p: IgTagPost) => (p.likes ?? 0) + (p.comments ?? 0);

export function summariseTag(tag: string, posts: IgTagPost[]): IgTag {
  const rel = new Map<string, number>();
  for (const p of posts) for (const t of new Set(p.tags)) if (t !== tag) rel.set(t, (rel.get(t) ?? 0) + 1);
  const sorted = [...posts].sort((a, b) => tagInteractions(b) - tagInteractions(a));
  return { tag, posts: sorted, median: median(posts.filter((p) => p.likes != null).map(tagInteractions)), related: [...rel.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, n]) => ({ tag: t, n })) };
}

/** Anúncios da Meta Ad Library que começaram nos últimos `days` dias, só de outras marcas. */
export function newAds<A extends { started: string; pageName: string; account: string }>(ads: A[], brandName: string, days = 30): A[] {
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const own = brandName.toLowerCase();
  return ads.filter((a) => a.started >= since && a.account.toLowerCase() !== own && a.pageName.toLowerCase() !== own);
}

/** Hashtags da recolha: primeiro as palavras-chave da marca (núcleo e nicho), depois as mais usadas nas publicações, sem o nome da marca. */
export function radarTagsFor(brand: { name: string; strat?: unknown }, posts: Pick<CompetitorPost, "caption" | "posted_at">[], fallbackTerms: string[] = []): { tags: string[]; kwTags: string[] } {
  const kws = spreadKw([...activeKw(brand as never, ["nucleo"]), ...activeKw(brand as never, ["nicho"])], 50);
  const stems = nicheStems(kws);
  const own = asTag(brand.name);
  const kwTags = [...new Set(kws.map(asTag).filter((t) => t.length >= 4 && t.length <= 28 && !GENERIC_TAGS.has(t) && t !== own && !t.includes(own)))].slice(0, 14);
  // Das publicações só ficam hashtags do nicho (com uma raiz das palavras-chave), nunca genéricas nem da própria marca.
  const fromPosts = radarTags(posts, kwTags.length ? [] : fallbackTerms, 40).filter((t) => (stems.length ? isNicheTag(t, stems, brand.name) : !GENERIC_TAGS.has(t)) && t !== own && !t.includes(own));
  // Hashtags recolhidas: até 7 das palavras-chave e as do nicho mais usadas nas publicações, 14 no total; 8 para o TikTok.
  return { tags: [...new Set([...kwTags.slice(0, 7), ...fromPosts, ...kwTags])].slice(0, 14), kwTags: kwTags.slice(0, 8) };
}

/* ---------- Regra do nicho (igual para todas as marcas) ---------- */

/** Hashtags genéricas que nunca contam como tendência do nicho. */
export const GENERIC_TAGS = new Set([
  "gourmet", "food", "foodie", "foodporn", "instafood", "foodstagram", "foodlover", "foodlovers", "foodphotography", "delicious", "yummy", "tasty", "love", "instagood",
  "photooftheday", "picoftheday", "portugal", "lisboa", "lisbon", "porto", "comida", "comidaportuguesa", "gastronomia", "gastronomiaportuguesa", "receitas", "receita", "chef",
  "homemade", "healthy", "saudavel", "natal", "christmas", "pascoa", "verao", "summer", "fyp", "foryou", "foryoupage", "viral", "reels", "reel", "explore", "explorepage",
  "tiktok", "instagram", "trending", "pt", "portuguesa", "portugues", "madeinportugal", "feitoemportugal", "lifestyle", "family", "familia", "amigos", "friends", "weekend",
]);

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
/** Raízes das palavras do nicho (núcleo e nicho): "presunto" → "presunt", "enchidos" → "enchid". */
export function nicheStems(keywords: string[]): string[] {
  const out = new Set<string>();
  for (const k of keywords) {
    const t = fold(k);
    if (t.length >= 4) out.add(t.length > 6 ? t.slice(0, t.length - 2) : t);
    for (const w of k.split(/\s+/)) { const f = fold(w); if (f.length >= 5) out.add(f.slice(0, Math.max(5, f.length - 2))); }
  }
  return [...out];
}
/** Uma hashtag (ou um termo) é do nicho se tem uma raiz das palavras-chave e não é genérica nem da própria marca. */
export function isNicheTag(tag: string, stems: string[], own = ""): boolean {
  const t = fold(tag);
  if (!t || GENERIC_TAGS.has(t)) return false;
  const o = fold(own);
  if (o.length >= 3 && (t.includes(o) || o.includes(t))) return false;
  return stems.some((s) => t.includes(s));
}
/** Texto (legenda, título) que fala do nicho. */
export const isNicheText = (text: string, stems: string[]) => { const t = fold(text); return stems.some((s) => t.includes(s)); };
/** Legenda escrita em português de Portugal ou sem sinais de outra língua (exclui espanhol e português do Brasil). */
export function looksPT(text: string): boolean {
  const t = ` ${text.toLowerCase()} `;
  const es = (t.match(/ (el|los|las|muy|pero|para el|jamón|embutidos|ibérico|nuestro|nuestra|también|aquí|desde \d+ años|y) /g) ?? []).length;
  const br = (t.match(/ (você|vocês|gente|time|celular|ônibus|cardápio|café da manhã|delícia demais|a gente|tá|pra) /g) ?? []).length;
  return es < 2 && br < 2;
}
