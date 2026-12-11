import { VIDEO_FORMATS, defaultRatio } from "./constants";
import type { Post, Variant, Version } from "./types";

export function versionsOf(post: Post, versions: Version[]): Version[] {
  return versions.filter((v) => v.post_id === post.id).sort((a, b) => b.n - a.n);
}

/** Versão a mostrar: a marcada como final, senão a mais recente. */
export function finalVersion(post: Post, versions: Version[]): Version | undefined {
  const list = versionsOf(post, versions);
  return list.find((v) => v.final) ?? list[0];
}

export function coverOf(post: Post, versions: Version[]): { url: string; kind: Version["kind"] } | null {
  const v = finalVersion(post, versions);
  if (v) return { url: v.url, kind: v.kind };
  const r = post.refs.find((x) => x.url);
  return r ? { url: r.url, kind: "image" } : null;
}

export function isVideo(post: Post) {
  return VIDEO_FORMATS.includes(post.format);
}

/** O que falta ao brief para os criativos poderem avançar. */
export function briefGaps(post: Post): string[] {
  const gaps: string[] = [];
  if (!post.concept.trim()) gaps.push("conceito");
  if (!post.spec.trim()) gaps.push("especificações");
  if (!post.due) gaps.push("data de entrega");
  if (isVideo(post) ? !post.script.trim() && post.slides.length === 0 : post.slides.length === 0) gaps.push(isVideo(post) ? "guião" : "texto nas imagens");
  if (!post.caption.trim()) gaps.push("legenda");
  if (post.refs.length === 0) gaps.push("referências");
  return gaps;
}

export function briefText(post: Post, brandName: string): string {
  const lines = [
    `${brandName} · ${post.title}`,
    `Publicação: ${post.date} ${post.time} · ${post.format} · ${post.platforms.join(", ")}`,
    post.due ? `Entrega: ${post.due}` : "",
    "",
    post.concept && `Conceito: ${post.concept}`,
    post.objective && `Objetivo: ${post.objective}`,
    post.spec && `Formato: ${post.spec}`,
    ...post.slides.map((s, i) => `Imagem ${i + 1}: ${s.text.replace(/\*\*/g, "")}`),
    post.script && `Guião:\n${post.script}`,
    post.moodboard_note && `Moodboard: ${post.moodboard_note}`,
    "",
    post.caption && `Legenda:\n${post.caption}`,
    post.hashtags,
  ];
  return lines.filter((l) => typeof l === "string").join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** O que vale para uma rede: a variante, com o que estiver vazio a vir da base. */
export function variantOf(post: Post, platform: string): Variant & { own: boolean } {
  const v = (post.variants ?? []).find((x) => x.platform === platform);
  return {
    platform,
    ratio: v?.ratio || defaultRatio(platform, post.format),
    caption: v?.caption ?? "",
    hashtags: v?.hashtags ?? "",
    note: v?.note ?? "",
    own: !!(v?.caption || v?.hashtags),
  };
}

export function captionFor(post: Post, platform: string) {
  const v = variantOf(post, platform);
  return { caption: v.caption || post.caption, hashtags: v.hashtags || post.hashtags, own: v.own };
}

/** Atualiza a variante de uma rede (cria-a se não existir). */
export function withVariant(post: Post, platform: string, patch: Partial<Variant>): Variant[] {
  const list = post.variants ?? [];
  const cur = list.find((x) => x.platform === platform) ?? { platform, ratio: "", caption: "", hashtags: "", note: "" };
  const next = { ...cur, ...patch };
  return [...list.filter((x) => x.platform !== platform), next];
}

/** Versão a mostrar para uma rede: a final dessa rede, senão a final geral, senão a mais recente. */
export function finalFor(post: Post, versions: Version[], platform: string): Version | undefined {
  const list = versionsOf(post, versions);
  const mine = list.filter((v) => v.platform === platform);
  const all = list.filter((v) => !v.platform);
  return mine.find((v) => v.final) ?? mine[0] ?? all.find((v) => v.final) ?? all[0] ?? list[0];
}
