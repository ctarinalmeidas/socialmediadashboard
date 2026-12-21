/**
 * Análise das publicações por CONTEÚDO (Cat, 21/12: "que tipos de posts sobre que assuntos funcionam melhor,
 * focados em quê, com imagens de quê"). Cada publicação pública da marca é lida uma vez pelo modelo (imagem e legenda)
 * e fica com etiquetas: assunto, tipo de publicação, foco da mensagem, o que a imagem mostra, pessoas e texto na imagem
 * (`content-tags.ts`, guardadas em `insights` id `tags-<marca>`, `kind = 'tags'`).
 *
 * Regras iguais para todas as marcas (Cat, 21/12: "lógicas e bem aplicadas a qualquer marca"):
 * - Categorias genéricas (servem a comida, moda, serviços…); só o assunto é próprio de cada marca.
 * - Cada publicação conta face à mediana da SUA rede na janela (uma rede maior não pesa mais).
 * - Janela: o período escolhido se tiver pelo menos 12 publicações lidas; senão 90 dias; senão 180 dias.
 * - Um grupo só entra com um mínimo de publicações que cresce com a amostra: 2 até 25 publicações, depois 8% delas.
 * - O retrato "Rende mais" / "Rende menos" pede ainda: pelo menos 3 publicações, 20% de diferença na mediana e
 *   60% das publicações do grupo do mesmo lado do habitual (não pode ser uma só publicação a puxar).
 * Nada de notas nem graus de confiança.
 */
import { interactionsOf } from "./analytics";
import { median } from "./analytics-overview";
import type { CompetitorPost, Post } from "./types";

export const TYPES = [
  "Produto ou serviço em destaque", "Novidade ou lançamento", "Como usar, receita ou tutorial", "Dica ou curiosidade",
  "Bastidores e produção", "História e valores da marca", "Pessoas da marca", "Clientes e testemunhos",
  "Promoção ou passatempo", "Data ou época do ano", "Evento ou espaço físico", "Humor ou tendência",
] as const;
export const FOCUS = [
  "Experiência e sensações", "Qualidade e características", "Ocasião e momento", "Utilidade e como usar",
  "Origem e processo", "Preço ou oferta", "Pessoas e emoção", "Valores e causas", "Pergunta à comunidade",
] as const;
export const IMAGES = [
  "Produto isolado", "Produto em uso ou contexto", "Produto com pessoas", "Pessoas sem produto",
  "Processo ou bastidores", "Espaço físico", "Paisagem ou lugar", "Grafismo com texto", "Montagem ou ilustração",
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

export type DimKey = "subject" | "type" | "focus" | "image" | "people" | "text";
export const DIMS: { key: DimKey; label: string; short: string }[] = [
  { key: "subject", label: "Assunto", short: "Assunto" },
  { key: "type", label: "Tipo de publicação", short: "Tipo" },
  { key: "focus", label: "Foco da mensagem", short: "Foco" },
  { key: "image", label: "Imagem", short: "Imagem" },
  { key: "people", label: "Pessoas", short: "Pessoas" },
  { key: "text", label: "Texto na imagem", short: "Texto" },
];
/** Dimensões do mapa; pessoas e texto só entram no retrato. */
export const MAP_DIMS: DimKey[] = ["subject", "type", "focus", "image"];

const valueOf = (t: PostTags, k: DimKey): string => {
  if (k === "people") return t.image === NO_IMAGE ? "" : t.people ? "Com pessoas" : "Sem pessoas";
  if (k === "text") return t.image === NO_IMAGE ? "" : t.text ? "Com texto por cima" : "Sem texto por cima";
  const v = t[k];
  return v && v !== NO_IMAGE ? v : "";
};

export interface TagGroup {
  dim: DimKey;
  name: string;
  n: number;
  /** Peso no que se publica, de 0 a 1. */
  share: number;
  /** Mediana do grupo face à mediana de todas (1 = o habitual). */
  ratio: number;
  /** Parte das publicações do grupo acima do habitual. */
  above: number;
  /** Publicações do grupo, da que mais rendeu para a que menos. */
  posts: { post: Post; rel: number }[];
}
export interface ContentAnalysis {
  n: number;
  /** Dias da janela usada. */
  days: number;
  minN: number;
  groups: Record<DimKey, TagGroup[]>;
  /** Retrato: o grupo mais forte (ou mais fraco) de cada dimensão que passa as regras. */
  best: TagGroup[];
  weak: TagGroup[];
  /** Publicações que juntam mais etiquetas do retrato (capas). */
  bestPosts: Post[];
  weakPosts: Post[];
}

/** Etiquetas de cada publicação do painel: pelo id da publicação pública ou pela ligação (publicações do calendário já publicadas). */
export function tagLookup(data: TagsData | undefined, cposts: CompetitorPost[]) {
  const tags = data?.tags ?? {};
  const byUrl = new Map<string, PostTags>();
  for (const p of cposts) if (p.url && tags[p.id]) byUrl.set(p.url, tags[p.id]);
  return (p: Post): PostTags | undefined => tags[p.id] ?? (p.url ? byUrl.get(p.url) : undefined);
}

/** Mínimo de publicações para um grupo entrar: 2 em amostras pequenas, depois 8% da amostra. */
export const minGroup = (n: number) => Math.max(2, Math.ceil(n * 0.08));

/**
 * @param windows publicações publicadas com números, por janela, da mais curta para a mais longa;
 *   usa a primeira com 12 ou mais publicações lidas (senão a mais longa).
 */
export function contentAnalysis(windows: { days: number; posts: Post[] }[], tagOf: (p: Post) => PostTags | undefined): ContentAnalysis | null {
  const read = (l: Post[]) => l.map((post) => ({ post, t: tagOf(post) })).filter((x): x is { post: Post; t: PostTags } => !!x.t);
  let pick = windows[windows.length - 1];
  for (const w of windows) if (read(w.posts).length >= 12) { pick = w; break; }
  const tagged = read(pick.posts);
  if (tagged.length < 6) return null;

  const med = new Map<string, number>();
  for (const pf of new Set(tagged.map((x) => x.post.platforms[0]))) med.set(pf, median(tagged.filter((x) => x.post.platforms[0] === pf).map((x) => interactionsOf(x.post))));
  const rows = tagged.map((x) => { const m = med.get(x.post.platforms[0]) ?? 0; return { ...x, rel: m > 0 ? interactionsOf(x.post) / m : 0 }; });
  const n = rows.length;
  const minN = minGroup(n);
  const base = median(rows.map((r) => r.rel));

  const groups = {} as Record<DimKey, TagGroup[]>;
  for (const d of DIMS) {
    const m = new Map<string, { post: Post; rel: number }[]>();
    let counted = 0;
    for (const r of rows) { const v = valueOf(r.t, d.key); if (!v) continue; counted++; m.set(v, [...(m.get(v) ?? []), { post: r.post, rel: r.rel }]); }
    groups[d.key] = [...m.entries()].filter(([, l]) => l.length >= minN).map(([name, l]) => ({
      dim: d.key, name, n: l.length, share: l.length / (counted || 1),
      ratio: base > 0 ? median(l.map((x) => x.rel)) / base : 0,
      above: l.filter((x) => x.rel > base).length / l.length,
      posts: [...l].sort((a, b) => b.rel - a.rel),
    })).sort((a, b) => b.ratio - a.ratio || b.n - a.n);
  }

  const strong = Math.max(3, minN);
  const side = (up: boolean) => DIMS.map((d) => {
    const ok = groups[d.key].filter((g) => g.n >= strong && (up ? g.ratio >= 1.2 && g.above >= 0.6 : g.ratio <= 0.8 && g.above <= 0.4));
    return up ? ok[0] : ok[ok.length - 1];
  }).filter((g): g is TagGroup => !!g)
    // no máximo 4, os de maior diferença
    .sort((a, b) => Math.abs(Math.log(b.ratio)) - Math.abs(Math.log(a.ratio))).slice(0, 4);
  const best = side(true), weak = side(false);

  const covers = (l: TagGroup[], up: boolean) => {
    if (!l.length) return [];
    const hit = (t: PostTags) => l.filter((g) => valueOf(t, g.dim) === g.name).length;
    return rows.filter((r) => hit(r.t) > 0).sort((a, b) => hit(b.t) - hit(a.t) || (up ? b.rel - a.rel : a.rel - b.rel)).slice(0, 4).map((r) => r.post);
  };
  return { n, days: pick.days, minN, groups, best, weak, bestPosts: covers(best, true), weakPosts: covers(weak, false) };
}

/** "+80%" ou "−35%" face ao habitual. */
export const vsUsual = (ratio: number) => { const v = Math.round((ratio - 1) * 100); return v === 0 ? "igual" : `${v > 0 ? "+" : "−"}${Math.abs(v)}%`; };
export const dimLabel = (k: DimKey) => DIMS.find((d) => d.key === k)!.label;
