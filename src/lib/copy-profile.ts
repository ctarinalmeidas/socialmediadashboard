/**
 * Como a marca escreve, medido nas legendas que já publicou (pedido da Cat a 22/12: a copy segue o tom, os caracteres habituais,
 * a chamada à ação e as hashtags da marca, sem nada disto aparecer no ecrã). Sem modelo: só contas, para servir de regra ao pedido
 * e à validação. Sem dependências do servidor.
 */
import type { Brand, CompetitorPost, Post } from "./types";
import { publicAsPosts } from "./public-posts";
import { interactionsOf } from "./analytics";

export interface CopyProfile {
  /** Legendas usadas nas contas. */
  n: number;
  /** Caracteres sem hashtags: o intervalo em que cabe a maioria das legendas (percentis 15 e 85) e a mediana. */
  chars: { min: number; max: number; mid: number };
  paragraphs: number;
  /** Parte das legendas que abre com pergunta e que usa emojis, de 0 a 1. */
  question: number;
  emoji: number;
  /** Hashtags por legenda: mediana. */
  tags: number;
  /** "tu", "voce" ou "" quando as legendas não o mostram com clareza. */
  address: "tu" | "voce" | "";
  /** Frases reais com que a marca pede alguma coisa, das mais recentes para as mais antigas. */
  ctas: string[];
  /** As legendas que mais renderam, completas: a voz a seguir. */
  best: { caption: string; ratio: number }[];
}

const TAG = /#[\p{L}\p{N}_]+/gu;
export const withoutTags = (s: string) => (s || "").replace(TAG, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/ {2,}/g, " ").trim();
export const tagsIn = (s: string) => [...new Set(((s || "").match(TAG) ?? []).map((t) => t.toLowerCase()))];
export const hasEmoji = (s: string) => /\p{Extended_Pictographic}/u.test(s);

const quantile = (v: number[], q: number) => { const a = [...v].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * q)))] : 0; };
const share = (l: string[], f: (s: string) => boolean) => (l.length ? l.filter(f).length / l.length : 0);

/** Verbos de chamada à ação, com a forma de tratamento que cada um mostra. */
const VOCE = /\b(guarde|partilhe|comente|visite|encomende|descubra|experimente|saiba|conhe[cç]a|prove|envie|siga|reserve|compre|marque|fale|veja|aproveite|deixe|diga)\b/i;
const TU = /\b(guarda|partilha|comenta|visita|encomenda|descobre|experimenta|sabe mais|conhece|prova|envia|segue|reserva|compra|marca|fala|aproveita|deixa|diz-nos|conta-nos)\b/i;
const VOCE_WORDS = /\b(consigo|a sua|o seu|as suas|os seus|para si|você)\b/i, TU_WORDS = /\b(contigo|a tua|o teu|as tuas|os teus|para ti)\b/i;

/** Publicações da marca com legenda, sem repetidas: as do calendário já publicadas e as recolhidas das redes. */
export function ownPosts(brandId: string, posts: Post[], collected: CompetitorPost[]): Post[] {
  const seen = new Set<string>();
  return [...posts.filter((p) => p.brand_id === brandId && p.status === "Publicado"), ...publicAsPosts(collected, brandId, posts)]
    .filter((p) => { const k = withoutTags(p.caption).toLowerCase(); if (k.length < 15 || seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Com menos de 6 legendas não há hábito para medir: devolve null e valem só a ficha e o tom de voz. */
export function copyProfile(brand: Pick<Brand, "id">, posts: Post[], collected: CompetitorPost[], today: string): CopyProfile | null {
  const all = ownPosts(brand.id, posts, collected);
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 180 * 86400000).toISOString().slice(0, 10);
  const recent = all.filter((p) => p.date >= since);
  const list = (recent.length >= 6 ? recent : all).slice(0, 80);
  if (list.length < 6) return null;
  const texts = list.map((p) => withoutTags(p.caption));
  const len = texts.map((t) => [...t].length);
  const voce = texts.filter((t) => VOCE.test(t) || VOCE_WORDS.test(t)).length, tu = texts.filter((t) => TU_WORDS.test(t) || (TU.test(t) && !VOCE.test(t))).length;
  const med = quantile(list.map(interactionsOf), 0.5);
  const ctas = [...new Set(texts.flatMap((t) => t.split(/\n|(?<=[.!?])\s+/).map((x) => x.trim()).filter((x) => x.length > 8 && x.length < 120 && (VOCE.test(x) || TU.test(x))).slice(-1)))].slice(0, 6);
  return {
    n: list.length,
    chars: { min: quantile(len, 0.15), max: quantile(len, 0.85), mid: quantile(len, 0.5) },
    paragraphs: quantile(texts.map((t) => t.split(/\n+/).filter((x) => x.trim()).length), 0.5),
    question: share(texts, (t) => /\?/.test(t.split("\n")[0])),
    emoji: share(texts, hasEmoji),
    tags: quantile(list.map((p) => tagsIn(`${p.caption} ${p.hashtags}`).length), 0.5),
    address: voce >= 3 && voce >= tu * 2 ? "voce" : tu >= 3 && tu >= voce * 2 ? "tu" : "",
    ctas,
    best: [...list].sort((a, b) => interactionsOf(b) - interactionsOf(a)).slice(0, 4).map((p) => ({ caption: withoutTags(p.caption).slice(0, 900), ratio: med > 0 ? Math.round((interactionsOf(p) / med) * 10) / 10 : 0 })),
  };
}

/** Limites de caracteres da legenda: o hábito da marca com folga, nunca um intervalo impossível de cumprir. */
export function captionRange(p: CopyProfile | null): [number, number] {
  if (!p) return [80, 900];
  return [Math.max(40, Math.round(p.chars.min * 0.8)), Math.max(180, Math.round(p.chars.max * 1.2))];
}

/** O perfil em texto, para o pedido ao modelo. */
export function profileText(p: CopyProfile | null, examples = true): string {
  if (!p) return "Ainda há poucas legendas publicadas para medir o hábito da marca: segue o tom de voz da ficha.";
  const [min, max] = captionRange(p);
  return [
    `Medido em ${p.n} legendas publicadas:`,
    `- comprimento: entre ${min} e ${max} caracteres sem hashtags (o habitual é ${p.chars.mid}), em ${p.paragraphs} ${p.paragraphs === 1 ? "parágrafo" : "parágrafos"};`,
    `- abertura: ${p.question >= 0.5 ? "a maioria abre com uma pergunta" : p.question >= 0.2 ? "algumas abrem com pergunta, a maioria não" : "quase nunca abre com pergunta"};`,
    `- emojis: ${p.emoji >= 0.5 ? "usa, com moderação" : p.emoji >= 0.15 ? "usa poucas vezes (no máximo um)" : "não usa"};`,
    p.address ? `- tratamento: trata o público por ${p.address === "tu" ? "tu" : "você (sem escrever a palavra você)"};` : "- tratamento: o que estiver no tom de voz da ficha;",
    p.ctas.length ? `- chamadas à ação já usadas: ${p.ctas.map((c) => `“${c}”`).join(" ")}` : "",
    examples && `Legendas da marca que mais renderam (a voz a seguir; nunca copiar frases):\n${p.best.map((b) => `«${b.caption}»`).join("\n---\n")}`,
  ].filter(Boolean).join("\n");
}
