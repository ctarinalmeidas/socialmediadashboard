import { VIDEO_FORMATS, defaultRatio } from "./constants";
import type { Post, Slide, Variant, Version } from "./types";
import { stickerLine } from "./stickers";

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

export type CreativeKind = "image" | "carousel" | "video" | "story";

/** Que tipo de criativo é, a partir do formato. */
/** Publicação só de texto (Facebook, LinkedIn, X): sem design nem slides. */
export const isTextPost = (format: string) => format === "Texto / LinkedIn" || format === "Texto";

export function creativeKind(format: string): CreativeKind {
  if (format === "Carrossel") return "carousel";
  if (format === "Stories") return "story";
  if (VIDEO_FORMATS.includes(format)) return "video";
  return "image";
}

/** Nome de cada peça conforme o formato: slide, cena, frame ou imagem. */
export function frameName(format: string): string {
  return { carousel: "Slide", video: "Cena", story: "Frame", image: "Imagem" }[creativeKind(format)];
}

/** Título e texto de um slide. Os antigos só tinham `text`, com o título entre ** **. */
export function slideCopy(s: Slide): Required<Omit<Slide, "id" | "text" | "stickerKind" | "stickerOpts">> {
  let title = s.title ?? "";
  let body = s.body ?? "";
  if (s.title === undefined && s.body === undefined) {
    const m = s.text.match(/^\s*\*\*(.+?)\*\*\s*([\s\S]*)$/);
    if (m) { title = m[1]; body = m[2].trim(); } else body = s.text;
  }
  return { title, body, visual: s.visual ?? "", time: s.time ?? "", voice: s.voice ?? "", sticker: s.sticker ?? "" };
}

/** Junta as mudanças a um slide e mantém o `text` em sincronia. */
export function patchSlide(s: Slide, patch: Partial<Slide>): Slide {
  const next = { ...slideCopy(s), ...patch };
  const text = [next.title && `**${next.title}**`, next.body].filter(Boolean).join(" ");
  return { ...s, ...next, text };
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
  if (isVideo(post) ? !post.script.trim() && post.slides.length === 0 : post.slides.length === 0) gaps.push("copy do criativo");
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
    ...post.slides.map((s, i) => {
      const c = slideCopy(s);
      return [`${frameName(post.format)} ${i + 1}${c.time ? ` (${c.time})` : ""}: ${[c.title, c.body].filter(Boolean).join(". ")}`, c.visual && `  Indicações: ${c.visual}`, c.voice && `  Voz off: ${c.voice}`, stickerLine(s) && `  Sticker: ${stickerLine(s)}`].filter(Boolean).join("\n");
    }),
    post.script && `Guião:\n${post.script}`,
    post.moodboard_note && `Moodboard: ${post.moodboard_note}`,
    "",
    post.caption && `Legenda:\n${post.caption}`,
    post.hashtags,
  ];
  return lines.filter((l) => typeof l === "string").join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** O que vale para uma rede: a variante, com o que estiver vazio a vir da base. */
/** Rede base da publicação: o Instagram quando está escolhido, senão a primeira rede. As outras partem dela. */
export function baseNet(post: Post): string {
  return post.platforms.includes("Instagram") ? "Instagram" : post.platforms[0] ?? "Instagram";
}

export function variantOf(post: Post, platform: string): Variant & { own: boolean; ownImg: boolean } {
  const v = (post.variants ?? []).find((x) => x.platform === platform);
  const base = baseNet(post);
  const ownImg = platform !== base && !!v?.img;
  let ratio = v?.ratio || defaultRatio(platform, post.format);
  if (platform !== base && !ownImg) {
    const b = (post.variants ?? []).find((x) => x.platform === base);
    ratio = b?.ratio || defaultRatio(base, post.format);
  }
  return {
    platform,
    ratio,
    caption: v?.caption ?? "",
    hashtags: v?.hashtags ?? "",
    note: v?.note ?? "",
    img: ownImg,
    own: !!(v?.caption || v?.hashtags),
    ownImg,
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
