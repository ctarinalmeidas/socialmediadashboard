import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Brand, BrandField, Post } from "./types";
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

/** Resumo da ficha para dar contexto ao Claude. */
export function brandContext(b: Partial<Brand>): string {
  const rows = BRAND_FIELDS.map((f) => {
    const v = b[f.key as keyof Brand];
    const s = Array.isArray(v) ? v.join(", ") : (v as string) || "";
    return s ? `${f.label}: ${s}` : "";
  }).filter(Boolean);
  const links = Object.entries(b.links ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
  return [`Marca: ${b.name}`, b.handle ? `Handle: @${b.handle}` : "", ...links, ...rows, b.notes ? `Notas: ${b.notes}` : ""].filter(Boolean).join("\n");
}

export function postsContext(posts: Partial<Post>[]): string {
  return posts
    .slice(-40)
    .map((p) => `- ${p.date ?? "sem data"} · ${p.format} · ${p.pillar || "sem pilar"} · ${p.status} · ${p.title}`)
    .join("\n");
}

export const FIELD_KEYS = BRAND_FIELDS.map((f) => f.key) as BrandField[];

export const PT_STYLE =
  "Escreve sempre em português europeu (de Portugal), com tom profissional e direto, como uma colega sénior de social media. " +
  "Nunca inventes números, resultados, seguidores ou métricas: se não os encontraste numa fonte, diz que não há dados. " +
  "Separa claramente o que é facto (com a fonte) do que é recomendação tua.";
