/**
 * As redes para onde se propõe conteúdo no Brainstorm e no Refinar ideia. Que redes a marca tem decide-o só `brandNets`;
 * aqui ficam a ordem (a principal primeiro), a marca acabada de criar e os formatos que cabem em cada rede.
 */
import { brandNets } from "./brand-nets";
import { FORMATS, PLATFORMS } from "./constants";
import type { Brand, Competitor, CompetitorPost } from "./types";

export function ownNetworks(brand: Brand, posts: CompetitorPost[] = [], accounts: Competitor[] = []): string[] {
  const has = brandNets(brand, { competitors: accounts, competitor_posts: posts }), plan = (brand.channels ?? []).filter((c) => c.role !== "fora");
  // Uma marca acabada de criar, ainda sem links nem recolha: valem as redes da estratégia.
  const from: string[] = has.length ? has : plan.map((c) => c.platform);
  const on = PLATFORMS.filter((p) => from.includes(p)), main = plan.find((c) => c.role === "foco")?.platform;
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
