/**
 * Só se propõe conteúdo para redes que a marca tem (Cat, 24/12: aparecia conteúdo para o TikTok numa marca sem TikTok).
 * Uma rede existe quando tem link na ficha, conta própria confirmada ou publicações já recolhidas. As marcadas "fora" na estratégia não contam.
 */
import { FORMATS, PLATFORMS } from "./constants";
import type { Brand, BrandLinks, Competitor, CompetitorPost } from "./types";

const LINK: [keyof BrandLinks, string][] = [["instagram", "Instagram"], ["facebook", "Facebook"], ["tiktok", "TikTok"], ["linkedin", "LinkedIn"], ["x", "X"], ["youtube", "YouTube"]];

export function ownNetworks(brand: Brand, posts: CompetitorPost[] = [], accounts: Competitor[] = []): string[] {
  const self = `self-${brand.id}`, me = accounts.find((c) => c.id === self), has = new Set<string>();
  for (const [k, v] of LINK) if (brand.links?.[k]?.trim()) has.add(v);
  if (me?.instagram) has.add("Instagram");
  if (me?.facebook) has.add("Facebook");
  if (me?.tiktok) has.add("TikTok");
  for (const p of posts) if (p.competitor_id === self) { const n = PLATFORMS.find((x) => x.toLowerCase() === (p.platform || "").toLowerCase()); if (n) has.add(n); }
  const plan = brand.channels ?? [];
  // Uma marca acabada de criar, ainda sem links nem recolha: valem as redes da estratégia.
  if (!has.size) for (const c of plan) has.add(c.platform);
  const on = PLATFORMS.filter((p) => has.has(p) && plan.find((c) => c.platform === p)?.role !== "fora");
  const main = plan.find((c) => c.role === "foco" && on.includes(c.platform))?.platform;
  return on.length ? [...on].sort((a, b) => Number(b === main) - Number(a === main)) : ["Instagram"];
}

/** Os formatos que cabem nas redes da marca. */
export function formatsFor(nets: string[]): string[] {
  const any = (...l: string[]) => l.some((x) => nets.includes(x));
  return FORMATS.filter((f) => (f === "TikTok" ? any("TikTok") : f === "Reel" || f === "Stories" ? any("Instagram", "Facebook") : f === "Texto / LinkedIn" ? any("LinkedIn", "Facebook", "X") : true));
}

/** Uma proposta para uma rede que a marca não tem passa para a rede principal, no formato equivalente. */
export function fitNetwork<T extends { platform: string; format: string }>(i: T, nets: string[]): T {
  const platform = nets.includes(i.platform) ? i.platform : nets[0], ok = formatsFor(nets);
  const format = ok.includes(i.format) ? i.format : ["TikTok", "Reel", "Stories"].includes(i.format) ? (ok.includes("Reel") ? "Reel" : "Vídeo") : i.format;
  return platform === i.platform && format === i.format ? i : { ...i, platform, format };
}
