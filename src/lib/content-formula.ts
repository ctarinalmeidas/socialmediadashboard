/**
 * Estrutura do post que funciona (Marca > Ficha; Cat, 21/12: encontrar a estrutura de publicação que mais rende, até haver
 * uma estrutura exata para o calendário de longo prazo; "mais sucinto, a temática não é relevante, é a nível de estrutura
 * do post", sempre com exemplos reais dos copys, ganchos, perguntas e respostas que funcionaram).
 *
 * Cinco partes da estrutura, iguais para qualquer marca, como um post se lê: Abertura (a primeira linha), Desenvolvimento
 * (pergunta e resposta, lista, história, problema e solução…), Fecho (o que pede no fim), Tamanho do copy e Visual
 * (formato e se a imagem leva texto). Abertura, desenvolvimento e fecho são lidos pelo modelo (`content-tags.ts`);
 * tamanho e visual são contados. Em cada parte, cada valor é medido face ao habitual da conta (cada publicação contra a
 * mediana da sua rede); fica o que mais rende (1,1× ou mais, 3 ou mais publicações), o que menos rende (0,9× ou menos)
 * e as 2 publicações com esse valor que mais renderam, com o trecho que mostra essa parte.
 * Janela de 90 dias (180 com menos de 12 publicações com números). Refaz-se a cada leitura diária, por isso afina-se
 * com as publicações novas. Fica em `brands.strat.contentFormula` (jsonb, sem migração) e entra em todos os pedidos ao
 * modelo (`brand-context.ts`), nos factos do "Gerar calendário" e nas Publicações recomendadas.
 */
import { FORMAT, lengthOf } from "./post-analysis";
import { NO_IMAGE, firstLine, minGroup, type PostTags, type TagsData } from "./content-shared";
import type { CompetitorPost } from "./types";

export type PartKey = "open" | "develop" | "close" | "length" | "visual";
export const PARTS: { key: PartKey; label: string }[] = [
  { key: "open", label: "Abertura" },
  { key: "develop", label: "Desenvolvimento" },
  { key: "close", label: "Fecho" },
  { key: "length", label: "Tamanho do copy" },
  { key: "visual", label: "Visual" },
];

export interface FormulaExample {
  id: string;
  /** Vezes o habitual da conta. */
  rel: number;
  /** O trecho que mostra a parte: a primeira linha, o copy sem hashtags ou a última frase. */
  text: string;
  /** Caracteres do copy sem hashtags. */
  chars: number;
}
export interface FormulaPart {
  key: PartKey;
  label: string;
  value: string;
  /** Mediana das publicações com este valor face à mediana da conta. */
  ratio: number;
  n: number;
  /** O valor que menos rende na mesma parte. */
  worse?: { value: string; ratio: number; n: number };
  /** As publicações com este valor que mais renderam (até 2). */
  examples: FormulaExample[];
}
export interface ContentFormula {
  at: string;
  /** Publicações com números usadas e dias da janela. */
  n: number;
  days: number;
  parts: FormulaPart[];
}

const DAY = 86400000;
const med = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const inter = (p: CompetitorPost) => (p.likes ?? 0) + (p.comments ?? 0) + (p.shares ?? 0);
const hasNums = (p: CompetitorPost) => p.likes !== null || p.comments !== null;
const LENGTH: Record<string, string> = { "Curta (até 125 caracteres)": "Curto, até 125 caracteres", "Média (125 a 400)": "Médio, 125 a 400 caracteres", "Longa (mais de 400)": "Longo, mais de 400 caracteres" };

/** O copy sem hashtags nem menções soltas no fim, com as linhas em branco recolhidas. */
export const copyOf = (caption: string) => caption.split("\n").map((l) => l.trim()).filter((l) => l && !/^([#@][\p{L}\p{N}_.]+\s*)+$/u.test(l)).join("\n");
const lastLine = (caption: string) => { const l = copyOf(caption).split("\n"); return l[l.length - 1] ?? ""; };

export function partValue(k: PartKey, p: CompetitorPost, t: PostTags | undefined): string {
  if (k === "visual") {
    const f = FORMAT[p.media_type] ?? (p.media_type || "");
    if (!f) return "";
    return !t || t.image === NO_IMAGE ? f : `${f} ${t.text ? "com texto na imagem" : "sem texto na imagem"}`;
  }
  const cap = copyOf(p.caption ?? "");
  if (!cap) return "";
  switch (k) {
    case "length": return LENGTH[lengthOf(cap)];
    case "open": return t?.hook ?? "";
    case "develop": return t?.structure ?? "";
    case "close": return t?.close ?? "";
  }
}

const excerpt = (k: PartKey, caption: string) => (k === "open" ? firstLine(caption) : k === "close" ? lastLine(caption) : copyOf(caption).slice(0, 500));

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

  const parts: FormulaPart[] = [];
  for (const { key, label } of PARTS) {
    const m = new Map<string, typeof rows>();
    for (const r of rows) { const v = partValue(key, r.p, r.t); if (v) m.set(v, [...(m.get(v) ?? []), r]); }
    const groups = [...m.entries()].filter(([, l]) => l.length >= minN).map(([value, l]) => ({ value, l, ratio: med(l.map((r) => r.rel)) / all }));
    if (groups.length < 2) continue;
    groups.sort((a, b) => b.ratio - a.ratio);
    const top = groups[0];
    if (top.ratio < 1.1) continue;
    const low = groups[groups.length - 1];
    const seen = new Set<string>();
    const examples = [...top.l].filter((r) => r.rel > all).sort((a, b) => b.rel - a.rel)
      .filter((r) => { const k = excerpt(key, r.p.caption ?? "") || r.p.id; if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, 2).map((r) => ({ id: r.p.id, rel: r.rel / all, text: excerpt(key, r.p.caption ?? ""), chars: copyOf(r.p.caption ?? "").length }));
    parts.push({ key, label, value: top.value, ratio: top.ratio, n: top.l.length, examples,
      ...(low.ratio <= 0.9 ? { worse: { value: low.value, ratio: low.ratio, n: low.l.length } } : {}) });
  }
  if (!parts.length) return null;
  return { at: new Date(now).toISOString(), n: rows.length, days, parts };
}

/** A estrutura numa frase: como abre, como se desenvolve, como fecha, tamanho e visual. */
export function formulaRecipe(f: ContentFormula): string {
  const v = (k: PartKey) => f.parts.find((p) => p.key === k)?.value.toLowerCase();
  const steps = [v("open") && `Abre com ${v("open")}`, v("develop") && `desenvolve em ${v("develop")}`, v("close") && `fecha com ${v("close")}`].filter(Boolean).join(", ");
  const rest = [v("length") && `copy ${v("length")}`, v("visual")].filter(Boolean).join("; ");
  const cap = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}.`;
  return [steps, rest].filter(Boolean).map(cap).join(" ");
}

const x = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;

/** A estrutura em texto, para os pedidos ao modelo (com a primeira linha dos exemplos). */
export function formulaText(f: ContentFormula | undefined | null): string {
  if (!f?.parts?.length) return "";
  return [
    formulaRecipe(f),
    `Estrutura de post que mais rende nesta marca (${f.n} publicações dos últimos ${f.days} dias; seguir em cada nova legenda, salvo razão nos dados):`,
    ...f.parts.map((p) => `- ${p.label}: ${p.value} (${x(p.ratio)} o habitual, ${p.n} publicações)${p.worse ? `; evitar ${p.worse.value.toLowerCase()} (${x(p.worse.ratio)})` : ""}${p.examples[0] ? `. Exemplo real: "${p.examples[0].text.replace(/\s+/g, " ").slice(0, 160)}" (${x(p.examples[0].rel)})` : ""}`),
  ].join("\n");
}
