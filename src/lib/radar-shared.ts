/**
 * Tendências (página própria, a seguir a Concorrentes): tipos partilhados entre o servidor e o painel.
 * Guardado em insights com kind = 'radar' e refeito todas as semanas.
 */
import type { TkCreator, TkHashtag, TkSound, IgTagPost } from "./apify";
import { activeKw, asTag } from "./keywords-shared";
import type { CompetitorPost } from "./types";

export type { TkCreator, TkHashtag, TkSound, IgTagPost };

export interface GoogleNow { title: string; traffic: string; started: string; news: { title: string; url: string; source: string }[] }
export interface IgTag { tag: string; posts: IgTagPost[]; median: number | null; related: { tag: string; n: number }[] }
export interface RadarIdea { source: "TikTok" | "Google" | "Instagram" | "Anúncios"; trend: string; why: string; idea: string; format: string }
/** Uma palavra-chave da marca em cada rede (só o que foi recolhido). */
export interface KwNet {
  k: string; tag: string;
  instagram?: { posts: number | null; related: string[]; url: string };
  tiktok?: { videos: number; topViews: number | null; url: string };
  facebook?: { ads: number; capped: boolean; pages: string[]; url: string };
  pinterest: string[]; youtube: string[];
  /** Conversas no Reddit com a palavra (pesquisa gratuita do Exa). */
  reddit?: { title: string; url: string }[];
  /** Vídeos mais vistos no país com a palavra, últimos 30 dias (YouTube Data API). */
  ytVideos?: YtVideo[];
}

export interface YtVideo { title: string; channel: string; url: string; thumb: string; views: number | null; date: string }

export interface RadarData {
  country: string;
  fetched_at: string;
  tiktok: { hashtags: TkHashtag[]; sounds: TkSound[]; creators: TkCreator[];
    /** Vídeos de topo das hashtags das palavras-chave da marca (#enchidos, #fumeiro). */
    keyword?: { tag: string; videos: { url: string; caption: string; author: string; cover: string; views: number | null; likes: number | null; date: string }[] }[] };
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
  /** Vídeos em alta no YouTube no país (YouTube Data API, grátis). */
  youtube?: { trending: YtVideo[] };
  /** Fontes usadas nesta atualização, para mostrar na página. */
  sources?: string[];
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
export function newAds<A extends { started: string; pageName: string; account: string }>(ads: A[], brandName: string, days = 7): A[] {
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const own = brandName.toLowerCase();
  return ads.filter((a) => a.started >= since && a.account.toLowerCase() !== own && a.pageName.toLowerCase() !== own);
}

/** Hashtags da recolha: primeiro as palavras-chave da marca (núcleo e nicho), depois as mais usadas nas publicações, sem o nome da marca. */
export function radarTagsFor(brand: { name: string; strat?: unknown }, posts: Pick<CompetitorPost, "caption" | "posted_at">[], fallbackTerms: string[] = []): { tags: string[]; kwTags: string[] } {
  const kwTags = [...new Set(activeKw(brand as never, ["nucleo", "nicho"]).map(asTag).filter((t) => t.length >= 4 && t.length <= 28))].slice(0, 6);
  const own = asTag(brand.name);
  const fromPosts = radarTags(posts, kwTags.length ? [] : fallbackTerms, 8).filter((t) => t !== own && !t.includes(own));
  return { tags: [...new Set([...kwTags.slice(0, 4), ...fromPosts])].slice(0, 6), kwTags: kwTags.slice(0, 3) };
}
