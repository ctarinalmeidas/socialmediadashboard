import type { Brand, Competitor, CompetitorPost } from "./types";

const LINKS: [keyof Brand["links"], string][] = [["instagram", "Instagram"], ["facebook", "Facebook"], ["tiktok", "TikTok"], ["linkedin", "LinkedIn"], ["youtube", "YouTube"], ["x", "X"]];

/**
 * As redes que a marca tem mesmo (Cat, 24/12: "apenas me seja sugerido os canais que eu já tenho"): as que têm link em Ligações, conta
 * confirmada ou publicações recolhidas. As que a estratégia deixou de fora não contam. Nunca se propõe conteúdo para outra rede.
 */
export function brandNets(brand: Pick<Brand, "id" | "links" | "channels">, db: { competitors: Competitor[]; competitor_posts: CompetitorPost[] }): string[] {
  const me = db.competitors.find((c) => c.id === `self-${brand.id}`), out = new Set(db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}`).map((p) => p.platform as string));
  for (const [key, net] of LINKS) if (brand.links?.[key]?.trim()) out.add(net);
  if (me?.instagram) out.add("Instagram");
  if (me?.facebook) out.add("Facebook");
  if (me?.tiktok) out.add("TikTok");
  for (const c of brand.channels ?? []) if (c.role === "fora") out.delete(c.platform);
  return [...out];
}

/** A rede proposta, se a marca a tiver; senão, a primeira que tem. */
export const onBrandNet = (net: string, nets: string[]) => (!nets.length || nets.includes(net) ? net : nets[0]);
