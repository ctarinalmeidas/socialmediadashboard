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
  const personas = (b.personas ?? []).filter((x) => x.name).map((x) =>
    `- ${x.name}${x.age ? ` (${x.age})` : ""}${x.evidence === "confirmado" ? "" : " [hipótese]"}: ${x.description} Quer conseguir: ${x.job ?? ""} Deseja: ${x.needs} Impede: ${x.pains} Hesita: ${x.objections ?? ""} Acredita: ${x.beliefs ?? ""} Onde está: ${x.channels}` +
    (x.language ? `\n  Nas palavras deles: ${x.language.replace(/\n/g, " | ")}` : ""));
  const channels = (b.channels ?? []).filter((c) => c.role !== "fora").map((c) => `${c.platform} (${c.role}${c.perWeek ? `, ${c.perWeek}/semana` : ""})`);
  const journey = (b.journey ?? []).filter((j) => j.goal || j.content).map((j) => `- ${j.stage}: objetivo ${j.goal}; conteúdo ${j.content}; canais ${j.channels}; medir ${j.kpi}`);
  return [
    `Marca: ${b.name}`, b.handle ? `Handle: @${b.handle}` : "", ...links, ...rows,
    voice.length ? `Brand voice:\n${voice.join("\n")}` : "",
    b.words_use ? `Palavras a usar: ${b.words_use}` : "", b.words_avoid ? `Palavras a evitar: ${b.words_avoid}` : "",
    pillars.length ? `Pilares em detalhe:\n${pillars.join("\n")}` : "",
    personas.length ? `Segmentos do público:\n${personas.join("\n")}` : "",
    b.objective ? `Objetivo principal: ${b.objective}${b.objective2 ? `; secundário: ${b.objective2}` : ""}` : "",
    b.wedge ? `Ângulo para ganhar: ${b.wedge}` : "",
    channels.length ? `Redes: ${channels.join(", ")}` : "",
    journey.length ? `Customer journey:\n${journey.join("\n")}` : "",
    ...profileContext(b),
    b.notes ? `Notas: ${b.notes}` : "",
  ].filter(Boolean).join("\n");
}

function profileContext(b: Partial<Brand>): string[] {
  const pr = b.profile ?? {};
  const list = (label: string, v?: string[]) => (v?.length ? `${label}: ${v.join(" | ")}` : "");
  const kw = (b.keywords ?? []).filter((k) => k.primary).map((k) => `${k.pillar}: ${k.primary}${k.cluster.length ? ` (${k.cluster.join(", ")})` : ""}${k.hashtags.length ? ` ${k.hashtags.join(" ")}` : ""}`);
  const sig = (b.signals ?? []).slice(0, 15).map((s) => `- [${s.kind}] "${s.text}"${s.count > 1 ? ` (${s.count}×)` : ""}`);
  const rp = (b.repurpose ?? []).filter((r) => r.hook || r.cta || r.register).map((r) => `- ${r.platform}: abre com ${r.hook}; ${r.format}; ${r.length}; CTA ${r.cta}; registo ${r.register}`);
  const facts = (b.sources ?? []).filter((s) => s.checked && s.claim).map((s) => `- ${s.claim} (fonte: ${s.source})`);
  return [
    pr.oneLiner ? `A marca numa frase: ${pr.oneLiner}` : "",
    list("Ponto de vista", pr.pov), list("Provas (só estas podem ser usadas)", pr.proof), list("Chamadas à ação da marca", pr.ctas),
    list("NUNCA afirmar", pr.noClaims), list("Temas a evitar", pr.avoid),
    pr.emoji ? `Emojis: ${pr.emoji}` : "", pr.hashtagPolicy ? `Hashtags: ${pr.hashtagPolicy}` : "",
    kw.length ? `Palavras-chave por pilar (a principal na primeira frase):\n${kw.join("\n")}` : "",
    sig.length ? `O que o público diz, nas palavras dele:\n${sig.join("\n")}` : "",
    rp.length ? `Regras por rede:\n${rp.join("\n")}` : "",
    facts.length ? `Factos confirmados (os únicos números que se podem citar):\n${facts.join("\n")}` : "",
  ];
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
