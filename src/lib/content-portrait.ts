/**
 * Retrato do conteúdo da marca (Cat, 21/12: "este tipo de recolha de informações sobre o tipo de conteúdo que é atualmente
 * publicado deve ficar na página da marca, escrito em detalhe, para que o dashboard tenha noção do tipo de conteúdos
 * produzidos e esteja interligado com os conteúdos, imagens e copy sugeridos").
 *
 * Mesma estrutura para qualquer marca, só com o que foi recolhido das publicações públicas da própria marca:
 * 1 Assuntos, 2 Tipo de publicação, 3 Foco da mensagem (leitura do modelo, `content-tags.ts`),
 * 4 Formato e redes, 5 Imagem, 6 Copy, 7 Ritmo (contados aqui, sem modelo),
 * e por fim o que se repete (marcas da casa) e o que nunca aparece (espaço por explorar).
 * Cada linha diz a parte das publicações e, quando há números suficientes, como rende face ao habitual da conta.
 * Janela: últimos 90 dias; com menos de 12 publicações, 180 dias.
 * Fica em `brands.strat.contentPortrait` (jsonb, sem migração), refeito a cada leitura diária, e entra em todos os pedidos
 * ao modelo (`brand-context.ts`), nos factos do "Gerar calendário" e nas Publicações recomendadas.
 */
import { FORMAT, ctaOf, dayOf, hookOf, hourOf } from "./post-analysis";
import { FOCUS, IMAGES, NO_IMAGE, TYPES, minGroup, type PostTags, type TagsData } from "./content-shared";
import type { CompetitorPost } from "./types";

export interface PortraitLine {
  name: string;
  /** Publicações com este valor. */
  n: number;
  /** Parte das publicações da secção, de 0 a 1. */
  share: number;
  /** Mediana do grupo face à mediana da conta (1 = o habitual); só com publicações suficientes e números. */
  ratio: number | null;
  /** Até 2 descrições concretas tiradas da leitura das publicações (o que mostram ou o que se vê). */
  examples?: string[];
}
export interface PortraitSection {
  key: "subject" | "type" | "focus" | "format" | "image" | "copy" | "rhythm";
  title: string;
  /** A secção escrita por extenso, com os números. */
  text: string;
  lines: PortraitLine[];
}
export interface ContentPortrait {
  at: string;
  /** Publicações usadas e publicações lidas pelo modelo. */
  n: number;
  read: number;
  days: number;
  /** Publicações por semana na janela. */
  perWeek: number;
  sections: PortraitSection[];
  /** O que aparece em pelo menos 40% das publicações: o que faz a marca reconhecível hoje. */
  repeats: string[];
  /** Categorias que nunca aparecem: espaço por explorar. */
  gaps: string[];
}

const DAY = 86400000;
const pc = (x: number) => `${Math.round(x * 100)}%`;
const med = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const inter = (p: CompetitorPost) => (p.likes ?? 0) + (p.comments ?? 0) + (p.shares ?? 0);
const hasNums = (p: CompetitorPost) => p.likes !== null || p.comments !== null;
const hashCount = (c: string) => (c.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;
const emojiAt = (c: string) => /\p{Extended_Pictographic}/u.test(c);
const listText = (lines: PortraitLine[], max = 4) => lines.slice(0, max).map((l) => `${l.name} (${pc(l.share)})`).join(", ");
const x = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;
/** O que mais e o que menos rende na secção, face ao habitual da conta. */
const bestWorst = (lines: PortraitLine[], lower = true) => {
  const nm = (l: PortraitLine) => (lower ? l.name.toLowerCase() : l.name);
  const r = lines.filter((l) => l.ratio !== null).sort((a, b) => b.ratio! - a.ratio!);
  const best = r[0] && r[0].ratio! >= 1.15 ? r[0] : null;
  const worst = r.length > 1 && r[r.length - 1].ratio! <= 0.85 ? r[r.length - 1] : null;
  return [best ? ` O que mais rende é ${nm(best)} (${x(best.ratio!)} o habitual)` : "", worst ? `${best ? " e" : " O que"} menos rende é ${nm(worst)} (${x(worst.ratio!)})` : ""].join("") + (best || worst ? "." : "");
};
const part = (v: number) => (v === 0 ? "nenhuma publicação" : `${pc(v)} das publicações`);

/**
 * @param own publicações públicas da própria marca (`competitor_posts` com `competitor_id = self-<marca>`)
 * @param tags leituras do modelo (`insights` id `tags-<marca>`)
 */
export function contentPortrait(own: CompetitorPost[], tags: TagsData | undefined, now = Date.now()): ContentPortrait | null {
  const byDate = (days: number) => own.filter((p) => p.posted_at && now - Date.parse(p.posted_at) <= days * DAY);
  let days = 90;
  let posts = byDate(90);
  if (posts.length < 12) { days = 180; posts = byDate(180); }
  if (posts.length < 4) return null;

  // habitual de cada rede (uma rede maior não pesa mais)
  const base = new Map<string, number>();
  for (const pf of new Set(posts.map((p) => p.platform))) base.set(pf, med(posts.filter((p) => p.platform === pf && hasNums(p)).map(inter)));
  const rel = (p: CompetitorPost) => { const m = base.get(p.platform) ?? 0; return hasNums(p) && m > 0 ? inter(p) / m : null; };
  const all = med(posts.map(rel).filter((x): x is number => x !== null));
  const minN = minGroup(posts.length);

  const group = (list: CompetitorPost[], valueOf: (p: CompetitorPost) => string, exOf?: (p: CompetitorPost) => string): PortraitLine[] => {
    const m = new Map<string, CompetitorPost[]>();
    for (const p of list) { const v = valueOf(p); if (v) m.set(v, [...(m.get(v) ?? []), p]); }
    const total = [...m.values()].reduce((a, l) => a + l.length, 0) || 1;
    return [...m.entries()].map(([name, l]) => {
      const rs = l.map(rel).filter((x): x is number => x !== null);
      const ratio = rs.length >= minN && all > 0 ? med(rs) / all : null;
      const ord = [...l].sort((a, b) => (rel(b) ?? 0) - (rel(a) ?? 0));
      const examples = exOf ? [...new Set(ord.map(exOf).filter(Boolean))].slice(0, 2) : undefined;
      return { name, n: l.length, share: l.length / total, ratio, ...(examples?.length ? { examples } : {}) };
    }).sort((a, b) => b.n - a.n || (b.ratio ?? 0) - (a.ratio ?? 0));
  };

  const t = (p: CompetitorPost): PostTags | undefined => tags?.tags[p.id];
  const read = posts.filter((p) => t(p));
  const seen = read.filter((p) => t(p)!.image !== NO_IMAGE);
  const sections: PortraitSection[] = [];

  /* 1 a 3: leitura do modelo */
  if (read.length >= 4) {
    const subj = group(read, (p) => t(p)!.subject, (p) => t(p)!.angle ?? "");
    sections.push({ key: "subject", title: "Assuntos", lines: subj, text: `Das ${read.length} publicações lidas, a marca fala sobretudo de ${listText(subj)}.${subj.length > 4 ? ` Também aparecem ${subj.slice(4).map((l) => l.name).join(", ")}.` : ""}${bestWorst(subj, false)}` });
    const type = group(read, (p) => t(p)!.type, (p) => t(p)!.angle ?? "");
    sections.push({ key: "type", title: "Tipo de publicação", lines: type, text: `O tipo mais comum é ${type[0].name.toLowerCase()} (${pc(type[0].share)}).${type.length > 1 ? ` Seguem-se ${type.slice(1, 4).map((l) => `${l.name.toLowerCase()} (${pc(l.share)})`).join(", ")}.` : ""}${bestWorst(type)}` });
    const focus = group(read, (p) => t(p)!.focus);
    sections.push({ key: "focus", title: "Foco da mensagem", lines: focus, text: `A mensagem centra-se em ${listText(focus, 3).toLowerCase()}.${bestWorst(focus)}` });
  }

  /* 4: formato e redes */
  const fmt = group(posts, (p) => FORMAT[p.media_type] ?? (p.media_type || "Outro"));
  const nets = group(posts, (p) => p.platform);
  sections.push({ key: "format", title: "Formato e redes", lines: [...fmt, ...(nets.length > 1 ? nets.map((l) => ({ ...l, name: `Publicado no ${l.name}` })) : [])], text: `Formatos: ${listText(fmt, 3)}.${bestWorst(fmt)}${nets.length > 1 ? ` Redes: ${nets.map((l) => `${l.name} ${pc(l.share)}`).join(", ")}.` : ` Publica só no ${nets[0]?.name ?? ""}.`}` });

  /* 5: imagem */
  if (seen.length >= 4) {
    const img = group(seen, (p) => t(p)!.image, (p) => t(p)!.visual ?? "");
    const people = seen.filter((p) => t(p)!.people).length / seen.length;
    const text = seen.filter((p) => t(p)!.text).length / seen.length;
    sections.push({ key: "image", title: "Imagem", lines: [...img, { name: "Com pessoas", n: Math.round(people * seen.length), share: people, ratio: null }, { name: "Com texto por cima", n: Math.round(text * seen.length), share: text, ratio: null }],
      text: `As imagens mostram sobretudo ${listText(img, 3).toLowerCase()}.${bestWorst(img)} ${people === 0 ? "Nenhuma tem pessoas" : `${pc(people)} têm pessoas`} e ${text === 0 ? "nenhuma leva" : `${pc(text)} levam`} texto por cima da imagem.${img[0]?.examples?.[0] ? ` Exemplo do que se vê: ${img[0].examples[0]}.` : ""}` });
  }

  /* 6: copy */
  const caps = posts.filter((p) => p.caption?.trim());
  if (caps.length >= 4) {
    const len = med(caps.map((p) => p.caption.trim().length));
    const hooks = group(caps, (p) => t(p)?.hook || hookOf(p.caption));
    const cta = caps.filter((p) => ctaOf(p.caption) === "Com chamada à ação").length / caps.length;
    const q = caps.filter((p) => p.caption.includes("?")).length / caps.length;
    const emo = caps.filter((p) => emojiAt(p.caption)).length / caps.length;
    const tagsMed = med(caps.map((p) => hashCount(p.caption)));
    const ctaL: PortraitLine = { name: "Com chamada à ação", n: Math.round(cta * caps.length), share: cta, ratio: null };
    sections.push({ key: "copy", title: "Copy", lines: [...hooks, ctaL, { name: "Com pergunta", n: Math.round(q * caps.length), share: q, ratio: null }, { name: "Com emojis", n: Math.round(emo * caps.length), share: emo, ratio: null }],
      text: `Legendas com ${Math.round(len)} caracteres a meio da distribuição (${len < 125 ? "curtas" : len <= 400 ? "médias" : "longas"}) e ${tagsMed === 0 ? "sem hashtags" : `${tagsMed} hashtags`} por publicação. Abrem sobretudo com ${listText(hooks, 3).toLowerCase()}.${bestWorst(hooks)} Chamada à ação: ${part(cta)}; pergunta na legenda: ${part(q)}; emojis: ${part(emo)}.` });
  }

  /* 7: ritmo */
  const weeks = Math.max(1, days / 7);
  const perWeek = posts.length / weeks;
  const dayL = group(posts, (p) => dayOf(p.posted_at));
  const hourL = group(posts, (p) => hourOf(p.posted_at));
  sections.push({ key: "rhythm", title: "Ritmo", lines: [...dayL.slice(0, 3), ...hourL.slice(0, 2)], text: `${perWeek.toFixed(1).replace(".", ",")} publicações por semana nos últimos ${days} dias. Os dias mais usados são ${dayL.slice(0, 2).map((l) => `${l.name.toLowerCase()} (${pc(l.share)})`).join(" e ")}; a hora mais comum é ${hourL[0]?.name.toLowerCase() ?? ""}.` });

  /* o que se repete e o que nunca aparece */
  const repeats: string[] = [];
  for (const s of sections) if (s.key !== "rhythm") for (const l of s.lines) if (l.share >= 0.4 && l.n >= 3) repeats.push(`${s.title}: ${l.name} em ${pc(l.share)} das publicações`);
  const gaps: string[] = [];
  if (read.length >= 8) {
    const missing = (list: readonly string[], k: "type" | "focus" | "image") => list.filter((v) => !read.some((p) => t(p)![k] === v));
    const ty = missing(TYPES, "type"); if (ty.length) gaps.push(`Tipos que nunca aparecem: ${ty.join(", ").toLowerCase()}`);
    const fo = missing(FOCUS, "focus"); if (fo.length) gaps.push(`Focos que nunca aparecem: ${fo.join(", ").toLowerCase()}`);
    if (seen.length >= 8) { const im = missing(IMAGES, "image"); if (im.length) gaps.push(`Imagens que nunca aparecem: ${im.join(", ").toLowerCase()}`); }
  }
  const fmts = new Set(fmt.map((l) => l.name));
  const noFmt = ["Imagem", "Carrossel", "Vídeo ou Reel"].filter((f) => !fmts.has(f));
  if (noFmt.length) gaps.push(`Formatos que nunca usa: ${noFmt.join(", ").toLowerCase()}`);

  return { at: new Date(now).toISOString(), n: posts.length, read: read.length, days, perWeek, sections, repeats, gaps };
}

/** O retrato em texto, para os pedidos ao modelo. */
export function portraitText(p: ContentPortrait | undefined | null): string {
  if (!p) return "";
  return [
    `O que a marca publica hoje (${p.n} publicações públicas dos últimos ${p.days} dias; manter a coerência com isto e usar o que rende acima do habitual, propor o que falta só com razão nos dados):`,
    ...p.sections.map((s) => `- ${s.title}: ${s.text}`),
    p.repeats.length ? `- O que se repete: ${p.repeats.join("; ")}.` : "",
    p.gaps.length ? `- Por explorar: ${p.gaps.join("; ")}.` : "",
  ].filter(Boolean).join("\n");
}
