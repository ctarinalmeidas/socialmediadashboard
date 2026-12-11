/** Publicações públicas da própria marca (recolhidas sem login) no formato das publicações do painel, para o Desempenho. */
import { emptyPost } from "./seed";
import type { CompetitorPost, Post } from "./types";

const two = (n: number) => String(n).padStart(2, "0");

export function publicAsPosts(list: CompetitorPost[], brandId: string, known: Post[]): Post[] {
  const urls = new Set(known.map((p) => p.url).filter(Boolean));
  return list
    .filter((p) => p.competitor_id === `self-${brandId}` && p.posted_at && !urls.has(p.url))
    .map((p) => {
      const d = new Date(p.posted_at);
      const base = emptyPost(p.id, brandId, `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`);
      const title = (p.caption.split("\n")[0] || p.media_type).slice(0, 70);
      return {
        ...base, title, time: `${two(d.getHours())}:${two(d.getMinutes())}`, status: "Publicado" as const,
        format: p.media_type === "Reel" || p.media_type === "Vídeo" ? "Reel" : p.media_type === "Carrossel" ? "Carrossel" : "Imagem única",
        platforms: [p.platform], caption: p.caption, url: p.url,
        likes: p.likes, comments: p.comments, views: p.views, shares: p.shares, reach: null, saves: null, clicks: null,
        refs: p.media_url ? [{ id: "cover", url: p.media_url, note: "" }] : [],
      };
    });
}
