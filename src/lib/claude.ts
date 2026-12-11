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
  const voice = (b.voice_traits ?? []).filter((t) => t.trait).map((t) => `- ${t.trait}: ${t.description}${t.example ? ` (ex.: "${t.example}")` : ""}`);
  const pillars = (b.pillar_details ?? []).filter((d) => d.description || d.share !== null).map((d) => `- ${d.name}${d.share !== null ? ` (${d.share}%)` : ""}: ${d.description}${d.examples ? ` Exemplos: ${d.examples}` : ""}`);
  const personas = (b.personas ?? []).filter((x) => x.name).map((x) => `- ${x.name} (${x.age}): ${x.description} Procura: ${x.needs} Incomoda: ${x.pains} Onde está: ${x.channels}`);
  const journey = (b.journey ?? []).filter((j) => j.goal || j.content).map((j) => `- ${j.stage}: objetivo ${j.goal}; conteúdo ${j.content}; canais ${j.channels}; medir ${j.kpi}`);
  return [
    `Marca: ${b.name}`, b.handle ? `Handle: @${b.handle}` : "", ...links, ...rows,
    voice.length ? `Brand voice:\n${voice.join("\n")}` : "",
    b.words_use ? `Palavras a usar: ${b.words_use}` : "", b.words_avoid ? `Palavras a evitar: ${b.words_avoid}` : "",
    pillars.length ? `Pilares em detalhe:\n${pillars.join("\n")}` : "",
    personas.length ? `Personas:\n${personas.join("\n")}` : "",
    journey.length ? `Customer journey:\n${journey.join("\n")}` : "",
    b.notes ? `Notas: ${b.notes}` : "",
  ].filter(Boolean).join("\n");
}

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

export const PT_STYLE =
  "Escreve sempre em português europeu (de Portugal), com tom profissional e direto, como uma colega sénior de social media. " +
  "Nunca inventes números, resultados, seguidores ou métricas: se não os encontraste numa fonte, diz que não há dados. " +
  "Separa claramente o que é facto (com a fonte) do que é recomendação tua.";
