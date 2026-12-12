import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { BrandField, Post } from "./types";
import { BRAND_FIELDS } from "./constants";

export const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
export const BETAS: Anthropic.Beta.AnthropicBeta[] = ["server-side-fallback-2026-07-01"];

export function anthropic() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY em falta");
  return new Anthropic();
}

export function textOf(content: Anthropic.Beta.BetaContentBlock[]): string {
  return content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("");
}

export { brandContext } from "./brand-context";

/** Concorrentes e as suas publicações mais recentes, para o Claude comparar. */
export function competitorsContext(list: { name: string; instagram?: string; followers?: number | null; posts?: { date: string; caption: string; type: string; likes: number | null; comments: number | null }[] }[] = []): string {
  return list.slice(0, 10).map((c) =>
    `## ${c.name}${c.instagram ? ` (@${c.instagram})` : ""}${c.followers ? `, ${c.followers} seguidores` : ""}\n` +
    (c.posts ?? []).slice(0, 8).map((p) => `- ${p.date.slice(0, 10)} · ${p.type} · ${p.likes ?? "?"} gostos, ${p.comments ?? "?"} comentários · ${p.caption.slice(0, 200).replace(/\n/g, " ")}`).join("\n")
  ).join("\n\n");
}

export function postsContext(posts: Partial<Post>[]): string {
  return posts
    .slice(-40)
    .map((p) => `- ${p.date ?? "sem data"} · ${p.format} · ${p.pillar || "sem pilar"} · ${p.status} · ${p.title}`)
    .join("\n");
}

export const FIELD_KEYS = BRAND_FIELDS.map((f) => f.key) as BrandField[];

export { PT_STYLE } from "./brand-context";
