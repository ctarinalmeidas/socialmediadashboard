/**
 * Análise das publicações por CONTEÚDO (Cat, 21/12: "que tipos de posts sobre que assuntos funcionam melhor,
 * focados em quê, com imagens de quê"). Cada publicação pública da marca é lida uma vez pelo modelo (imagem e legenda)
 * e fica com quatro etiquetas: assunto, tipo de publicação, foco da mensagem e o que a imagem mostra
 * (`content-tags.ts`, guardadas em `insights` id `tags-<marca>`, `kind = 'tags'`).
 * Aqui só se fazem contas: cada publicação face ao habitual da sua rede no período, agrupada por etiqueta.
 * Nada de notas nem graus de confiança; grupos com uma só publicação não contam.
 */
import { interactionsOf } from "./analytics";
import { median } from "./analytics-overview";
import type { CompetitorPost, Post } from "./types";

export const TYPES = [
  "Produto em destaque", "Novidade ou lançamento", "Receita ou sugestão de uso", "Dica ou curiosidade",
  "Bastidores e produção", "História e origem", "Pessoas da marca", "Clientes e comunidade",
  "Promoção ou passatempo", "Data ou época do ano", "Evento ou loja", "Humor ou tendência",
] as const;
export const FOCUS = [
  "Experiência e prazer", "Qualidade e características", "Ocasião e momento", "Como usar",
  "Origem e saber fazer", "Preço ou oferta", "Pessoas e emoção", "Valores e causas", "Pergunta à comunidade",
] as const;
export const IMAGES = [
  "Produto sozinho", "Produto servido ou à mesa", "Produto com pessoas", "Pessoas sem produto",
  "Mãos e processo", "Loja, fábrica ou espaço", "Paisagem e origem", "Grafismo com texto", "Montagem ou colagem",
] as const;
export const NO_IMAGE = "Sem imagem";

export interface PostTags {
  subject: string;
  type: string;
  focus: string;
  /** O que a imagem (ou a capa do vídeo) mostra; `NO_IMAGE` quando o modelo não a viu. */
  image: string;
  people: boolean;
  text: boolean;
}
export interface TagsData { tags: Record<string, PostTags>; subjects: string[]; at: string }

export const TAGS_ID = (brandId: string) => `tags-${brandId}`;

export type DimKey = "subject" | "type" | "focus" | "image";
export const DIM_LABEL: Record<DimKey, string> = { subject: "Assunto", type: "Tipo de publicação", focus: "Foco da mensagem", image: "O que a imagem mostra" };

export interface TagGroup {
  name: string;
  n: number;
  /** Peso no que se publica, de 0 a 1. */
  share: number;
  /** Mediana do grupo face à mediana de todas (1 = o habitual). */
  ratio: number;
  /** Publicações do grupo, da que mais rendeu para a que menos. */
  posts: { post: Post; rel: number }[];
}
export interface DimResult { key: DimKey; label: string; groups: TagGroup[]; single: number }
export interface ContentAnalysis {
  n: number;
  dims: DimResult[];
  /** Pessoas e texto sobre a imagem: com e sem. */
  flags: { label: string; yes: TagGroup | null; no: TagGroup | null }[];
  best: (TagGroup & { dim: string })[];
  weak: (TagGroup & { dim: string })[];
}

/** Etiquetas de cada publicação do painel: pelo id da publicação pública ou pela ligação (publicações do calendário já publicadas). */
export function tagLookup(data: TagsData | undefined, cposts: CompetitorPost[]) {
  const tags = data?.tags ?? {};
  const byUrl = new Map<string, PostTags>();
  for (const p of cposts) if (p.url && tags[p.id]) byUrl.set(p.url, tags[p.id]);
  return (p: Post): PostTags | undefined => tags[p.id] ?? (p.url ? byUrl.get(p.url) : undefined);
}

function groupBy(items: { key: string; post: Post; rel: number }[], total: number): TagGroup[] {
  const base = median(items.map((x) => x.rel));
  const m = new Map<string, { post: Post; rel: number }[]>();
  for (const x of items) m.set(x.key, [...(m.get(x.key) ?? []), { post: x.post, rel: x.rel }]);
  return [...m.entries()].map(([name, l]) => ({
    name, n: l.length, share: l.length / total,
    ratio: base > 0 ? median(l.map((x) => x.rel)) / base : 0,
    posts: [...l].sort((a, b) => b.rel - a.rel),
  })).sort((a, b) => b.ratio - a.ratio || b.n - a.n);
}

/**
 * @param posts publicações publicadas com números, já filtradas pelo período e pela marca
 * @param tagOf etiquetas de cada publicação (`tagLookup`)
 */
export function contentAnalysis(posts: Post[], tagOf: (p: Post) => PostTags | undefined): ContentAnalysis | null {
  const tagged = posts.map((post) => ({ post, t: tagOf(post) })).filter((x): x is { post: Post; t: PostTags } => !!x.t);
  if (tagged.length < 6) return null;
  // cada publicação face à mediana da sua rede no período, para o Facebook e o Instagram não se misturarem
  const med = new Map<string, number>();
  for (const pf of new Set(tagged.map((x) => x.post.platforms[0]))) med.set(pf, median(tagged.filter((x) => x.post.platforms[0] === pf).map((x) => interactionsOf(x.post))));
  const rows = tagged.map((x) => { const m = med.get(x.post.platforms[0]) ?? 0; return { ...x, rel: m > 0 ? interactionsOf(x.post) / m : 0 }; });
  const n = rows.length;

  const dims: DimResult[] = (["subject", "type", "focus", "image"] as DimKey[]).map((key) => {
    const items = rows.filter((r) => r.t[key] && r.t[key] !== NO_IMAGE).map((r) => ({ key: r.t[key], post: r.post, rel: r.rel }));
    const all = groupBy(items, items.length || 1);
    return { key, label: DIM_LABEL[key], groups: all.filter((g) => g.n >= 2), single: all.filter((g) => g.n < 2).reduce((s, g) => s + g.n, 0) };
  });

  const seen = rows.filter((r) => r.t.image !== NO_IMAGE);
  const flag = (label: string, yes: string, no: string, f: (t: PostTags) => boolean) => {
    const g = groupBy(seen.map((r) => ({ key: f(r.t) ? yes : no, post: r.post, rel: r.rel })), seen.length || 1);
    const pick = (name: string) => g.find((x) => x.name === name && x.n >= 2) ?? null;
    return { label, yes: pick(yes), no: pick(no) };
  };
  const flags = seen.length >= 6 ? [
    flag("Pessoas na imagem", "Com pessoas", "Sem pessoas", (t) => t.people),
    flag("Texto sobre a imagem", "Com texto", "Sem texto", (t) => t.text),
  ].filter((f) => f.yes && f.no) : [];

  // destaques: um por dimensão, grupos com 3 ou mais publicações e pelo menos 20% acima ou abaixo do habitual;
  // grupos com as mesmas publicações (ex.: "Produto em destaque" e "Produto sozinho") contam uma só vez; no máximo 3 de cada lado
  const pickOne = (up: boolean) => {
    const l = dims.map((d) => {
      const ok = d.groups.filter((g) => g.n >= 3 && (up ? g.ratio >= 1.2 : g.ratio <= 0.8));
      const g = up ? ok[0] : ok[ok.length - 1];
      return g ? { ...g, dim: d.label } : null;
    }).filter((x): x is TagGroup & { dim: string } => !!x).sort((a, b) => (up ? b.ratio - a.ratio : a.ratio - b.ratio));
    const seenSets = new Set<string>();
    return l.filter((g) => { const k = g.posts.map((x) => x.post.id).sort().join("|"); if (seenSets.has(k)) return false; seenSets.add(k); return true; }).slice(0, 3);
  };

  return { n, dims, flags, best: pickOne(true), weak: pickOne(false) };
}

/** "+80%" ou "−35%" face ao habitual. */
export const vsUsual = (ratio: number) => { const v = Math.round((ratio - 1) * 100); return v === 0 ? "igual" : `${v > 0 ? "+" : "−"}${Math.abs(v)}%`; };
