import { VIDEO_FORMATS } from "./constants";
import type { Post, Version } from "./types";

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
