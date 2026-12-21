/**
 * Estrutura que funciona (Marca > Ficha; Cat, 21/12: "o objetivo é encontrar a estrutura perfeita para cada post para
 * maximizar a probabilidade dos próximos funcionarem melhor, até encontrarmos uma estrutura exata que nos ajuda a fazer
 * o calendário de conteúdo a longo prazo", sempre com exemplos de publicação, imagem e copy).
 *
 * Uma publicação é descrita pelos mesmos 9 elementos em qualquer marca: Formato, Tema, Imagem, Gancho, Estrutura do texto,
 * Informação (quanta), Tamanho do copy, Tom e Chamada à ação. Os elementos de leitura vêm do modelo (`content-tags.ts`);
 * formato, tamanho e chamada à ação são contados.
 * Em cada elemento, cada valor é medido face ao habitual da conta (cada publicação contra a mediana da sua rede):
 * a estrutura a seguir junta o valor que mais rende em cada elemento (pelo menos 1,1× e 3 ou mais publicações),
 * a estrutura a evitar o que menos rende (até 0,9×). Exemplos: as publicações reais acima do habitual que seguem mais
 * elementos da estrutura e as abaixo do habitual que seguem mais elementos da que se evita.
 * Janela de 90 dias (180 com menos de 12 publicações com números). Refaz-se a cada leitura diária, por isso afina-se
 * sozinha à medida que as publicações feitas com ela entram nos números.
 * Fica em `brands.strat.contentFormula` (jsonb, sem migração) e entra em todos os pedidos ao modelo (`brand-context.ts`),
 * nos factos do "Gerar calendário" e nas Publicações recomendadas.
 */
import { FORMAT, ctaOf, lengthOf } from "./post-analysis";
import { NO_IMAGE, firstLine, minGroup, type PostTags, type TagsData } from "./content-shared";
import type { CompetitorPost } from "./types";

export type PartKey = "format" | "subject" | "image" | "hook" | "structure" | "complexity" | "length" | "tone" | "cta";
export const PARTS: { key: PartKey; label: string }[] = [
  { key: "format", label: "Formato" },
  { key: "subject", label: "Tema" },
  { key: "image", label: "Imagem" },
  { key: "hook", label: "Gancho" },
  { key: "structure", label: "Estrutura do texto" },
  { key: "complexity", label: "Informação" },
  { key: "length", label: "Tamanho do copy" },
  { key: "tone", label: "Tom" },
  { key: "cta", label: "Chamada à ação" },
];

export interface FormulaPart {
  key: PartKey;
  label: string;
  value: string;
  /** Mediana das publicações com este valor face à mediana da conta. */
  ratio: number;
  n: number;
  /** Parte das publicações de hoje com este valor, de 0 a 1. */
  share: number;
}
export interface FormulaExample { id: string; rel: number; /** Elementos da estrutura que a publicação segue. */ match: number; /** Primeira linha da legenda. */ hook: string }
export interface ContentFormula {
  at: string;
  /** Publicações com números usadas e dias da janela. */
  n: number;
  days: number;
  best: FormulaPart[];
  worst: FormulaPart[];
  examples: FormulaExample[];
  weak: FormulaExample[];
}

const DAY = 86400000;
const med = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const inter = (p: CompetitorPost) => (p.likes ?? 0) + (p.comments ?? 0) + (p.shares ?? 0);
const hasNums = (p: CompetitorPost) => p.likes !== null || p.comments !== null;
const LENGTH: Record<string, string> = { "Curta (até 125 caracteres)": "Curto, até 125 caracteres", "Média (125 a 400)": "Médio, 125 a 400 caracteres", "Longa (mais de 400)": "Longo, mais de 400 caracteres" };

export function partValue(k: PartKey, p: CompetitorPost, t: PostTags | undefined): string {
  const cap = p.caption?.trim() ?? "";
  switch (k) {
    case "format": return FORMAT[p.media_type] ?? (p.media_type || "");
    case "length": return cap ? LENGTH[lengthOf(cap)] : "";
    case "cta": return cap ? ctaOf(cap) : "";
    case "image": return t && t.image !== NO_IMAGE ? t.image : "";
    default: return (t?.[k] as string | undefined) ?? "";
  }
}

/**
 * @param own publicações públicas da própria marca (`competitor_posts` com `competitor_id = self-<marca>`)
 * @param tags leituras do modelo (`insights` id `tags-<marca>`)
 */
export function contentFormula(own: CompetitorPost[], tags: TagsData | undefined, now = Date.now()): ContentFormula | null {
  const within = (days: number) => own.filter((p) => p.posted_at && hasNums(p) && now - Date.parse(p.posted_at) <= days * DAY);
  let days = 90;
  let posts = within(90);
  if (posts.length < 12) { days = 180; posts = within(180); }
  if (posts.length < 8) return null;

  const base = new Map<string, number>();
  for (const pf of new Set(posts.map((p) => p.platform))) base.set(pf, med(posts.filter((p) => p.platform === pf).map(inter)));
  const rows = posts.map((p) => { const m = base.get(p.platform) ?? 0; return { p, t: tags?.tags[p.id], rel: m > 0 ? inter(p) / m : 0 }; });
  const all = med(rows.map((r) => r.rel));
  if (all <= 0) return null;
  const minN = Math.max(3, minGroup(rows.length));

  const best: FormulaPart[] = [];
  const worst: FormulaPart[] = [];
  for (const { key, label } of PARTS) {
    const m = new Map<string, number[]>();
    let counted = 0;
    for (const r of rows) { const v = partValue(key, r.p, r.t); if (!v) continue; counted++; m.set(v, [...(m.get(v) ?? []), r.rel]); }
    const groups = [...m.entries()].filter(([, l]) => l.length >= minN).map(([value, l]) => ({ key, label, value, n: l.length, share: l.length / (counted || 1), ratio: med(l) / all }));
    if (groups.length < 2) continue;
    groups.sort((a, b) => b.ratio - a.ratio);
    if (groups[0].ratio >= 1.1) best.push(groups[0]);
    const low = groups[groups.length - 1];
    if (low.ratio <= 0.9) worst.push(low);
  }
  if (!best.length) return null;

  type R = (typeof rows)[number];
  const matches = (r: R, parts: FormulaPart[]) => parts.filter((x) => partValue(x.key, r.p, r.t) === x.value).length;
  const pick = (list: R[], parts: FormulaPart[], up: boolean, max: number) => {
    const seen = new Set<string>();
    return list.map((r) => ({ r, match: matches(r, parts) })).filter((x) => x.match > 0)
      .sort((a, b) => b.match - a.match || (up ? b.r.rel - a.r.rel : a.r.rel - b.r.rel))
      .filter((x) => { const k = firstLine(x.r.p.caption) || x.r.p.id; if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, max).map((x) => ({ id: x.r.p.id, rel: x.r.rel / all, match: x.match, hook: firstLine(x.r.p.caption) }));
  };
  const examples = pick(rows.filter((r) => r.rel > all), best, true, 3);
  const weak = worst.length ? pick(rows.filter((r) => r.rel < all), worst, false, 2) : [];
  return { at: new Date(now).toISOString(), n: rows.length, days, best, worst, examples, weak };
}

const x = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;

/** A estrutura em texto, para os pedidos ao modelo (com a primeira linha das publicações de exemplo). */
export function formulaText(f: ContentFormula | undefined | null): string {
  if (!f) return "";
  const ex = f.examples.filter((e) => e.hook).map((e) => `"${e.hook}" (${x(e.rel)} o habitual)`);
  return [
    `Estrutura de publicação que mais rende nesta marca (${f.n} publicações dos últimos ${f.days} dias; seguir esta estrutura em cada nova publicação, elemento a elemento, salvo razão nos dados):`,
    ...f.best.map((p) => `- ${p.label}: ${p.value} (${x(p.ratio)} o habitual, ${p.n} publicações)`),
    f.worst.length ? `Evitar: ${f.worst.map((p) => `${p.label.toLowerCase()} ${p.value.toLowerCase()} (${x(p.ratio)})`).join("; ")}.` : "",
    ex.length ? `Exemplos reais da estrutura: ${ex.join("; ")}.` : "",
  ].filter(Boolean).join("\n");
}
