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
 * - Cada grupo do mapa é explicado: traços em comum (mais de metade do grupo e 1,3× mais frequentes do que na conta),
 *   o que separa a metade de melhor resultado da de pior dentro do grupo e até 4 publicações reais.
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
/** Como a publicação abre (primeira linha da legenda ou texto da capa). */
export const HOOKS = [
  "Pergunta", "Número ou lista", "Benefício ou promessa", "Novidade ou anúncio",
  "História ou emoção", "Chamada direta", "Afirmação simples",
] as const;

export interface PostTags {
  subject: string;
  type: string;
  focus: string;
  /** O que a imagem (ou a capa do vídeo) mostra; `NO_IMAGE` quando o modelo não a viu. */
  image: string;
  people: boolean;
  text: boolean;
  /** Como abre (`HOOKS`); vazio sem legenda. Opcional: leituras antigas não o têm. */
  hook?: string;
  /** O que a publicação concretamente mostra ou diz, numa frase curta. */
  angle?: string;
  /** O que se vê na imagem, concreto (plano, objeto, pessoas, cenário). */
  visual?: string;
}
export interface TagsData { tags: Record<string, PostTags>; subjects: string[]; at: string }

export const TAGS_ID = (brandId: string) => `tags-${brandId}`;

export type DimKey = "subject" | "type" | "focus" | "hook" | "image" | "people" | "text";
export const DIMS: { key: DimKey; label: string; short: string }[] = [
  { key: "subject", label: "Assunto", short: "Assunto" },
  { key: "type", label: "Tipo de publicação", short: "Tipo" },
  { key: "focus", label: "Foco da mensagem", short: "Foco" },
  { key: "hook", label: "Gancho", short: "Gancho" },
  { key: "image", label: "Imagem", short: "Imagem" },
  { key: "people", label: "Pessoas", short: "Pessoas" },
  { key: "text", label: "Texto na imagem", short: "Texto" },
];
/** Dimensões do mapa; pessoas e texto só entram no retrato. */
export const MAP_DIMS: DimKey[] = ["subject", "type", "focus", "image", "hook"];

const valueOf = (t: PostTags, k: DimKey): string => {
  if (k === "people") return t.image === NO_IMAGE ? "" : t.people ? "Com pessoas" : "Sem pessoas";
  if (k === "text") return t.image === NO_IMAGE ? "" : t.text ? "Com texto por cima" : "Sem texto por cima";
  const v = t[k];
  return v && v !== NO_IMAGE ? v : "";
};
export const tagValue = valueOf;
/** Leitura completa (com gancho, ângulo e o que a imagem mostra). As antigas voltam a ser lidas uma vez. */
export const fullTag = (t: PostTags | undefined) => !!t && typeof t.angle === "string";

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
/** Um valor de outra dimensão que aparece no grupo (k de n publicações). */
export interface Trait { dim: DimKey; name: string; k: number; n: number }
export interface Example { post: Post; rel: number; hook: string; angle: string; visual: string }
/**
 * Um padrão explicado: um valor (ou a combinação de dois) com o que as publicações têm em comum,
 * o que distingue as melhores das piores dentro do grupo e exemplos reais.
 */
export interface Pattern {
  key: string;
  parts: { dim: DimKey; name: string }[];
  n: number;
  ratio: number;
  above: number;
  /** O que mais se repete no grupo e é mais frequente aqui do que no resto da conta. */
  traits: Trait[];
  /** Dentro do grupo: o que as metades de cima (ou de baixo) têm e as outras não. */
  inside: { dim: DimKey; name: string; top: number; half: number }[];
  examples: Example[];
}
export interface Row { post: Post; t: PostTags; rel: number }
export interface ContentAnalysis {
  n: number;
  /** Dias da janela usada. */
  days: number;
  minN: number;
  base: number;
  rows: Row[];
  groups: Record<DimKey, TagGroup[]>;
  /** Detalhe de cada grupo do mapa, pela chave `dim:nome`. */
  detail: Record<string, Pattern>;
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

/** Primeira linha da legenda, tal e qual (o gancho real). */
export const firstLine = (caption: string | undefined) => {
  const l = (caption ?? "").split("\n").map((x) => x.trim()).find((x) => x.replace(/[#@\p{Emoji}\s]/gu, "").length > 3) ?? "";
  return l.length > 110 ? `${l.slice(0, 107).trimEnd()}…` : l;
};

const OTHER: DimKey[] = ["subject", "type", "focus", "hook", "image", "people", "text"];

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
  const rows: Row[] = tagged.map((x) => { const m = med.get(x.post.platforms[0]) ?? 0; return { ...x, rel: m > 0 ? interactionsOf(x.post) / m : 0 }; });
  const n = rows.length;
  const minN = minGroup(n);
  const base = median(rows.map((r) => r.rel));
  const stat = (l: Row[]) => ({ ratio: base > 0 ? median(l.map((x) => x.rel)) / base : 0, above: l.filter((x) => x.rel > base).length / l.length });

  const groups = {} as Record<DimKey, TagGroup[]>;
  for (const d of DIMS) {
    const m = new Map<string, Row[]>();
    let counted = 0;
    for (const r of rows) { const v = valueOf(r.t, d.key); if (!v) continue; counted++; m.set(v, [...(m.get(v) ?? []), r]); }
    groups[d.key] = [...m.entries()].filter(([, l]) => l.length >= minN).map(([name, l]) => ({
      dim: d.key, name, n: l.length, share: l.length / (counted || 1), ...stat(l),
      posts: [...l].sort((a, b) => b.rel - a.rel).map((x) => ({ post: x.post, rel: x.rel })),
    })).sort((a, b) => b.ratio - a.ratio || b.n - a.n);
  }

  // frequência de cada valor na conta toda, para medir o que é próprio de um grupo
  const overall = new Map<string, number>();
  for (const r of rows) for (const k of OTHER) { const v = valueOf(r.t, k); if (v) overall.set(`${k}|${v}`, (overall.get(`${k}|${v}`) ?? 0) + 1); }

  const explain = (parts: { dim: DimKey; name: string }[], l: Row[], up: boolean, ex = 2): Pattern => {
    const own = new Set(parts.map((p) => p.dim));
    const cnt = (list: Row[]) => {
      const c = new Map<string, number>();
      for (const r of list) for (const k of OTHER) { if (own.has(k)) continue; const v = valueOf(r.t, k); if (v) c.set(`${k}|${v}`, (c.get(`${k}|${v}`) ?? 0) + 1); }
      return c;
    };
    // em comum: pelo menos metade do grupo e 1,3 vezes mais frequente do que na conta
    const traits = [...cnt(l).entries()].map(([kv, k]) => {
      const [dim, name] = kv.split("|") as [DimKey, string];
      return { dim, name, k, n: l.length, lift: k / l.length / ((overall.get(kv) ?? 1) / n) };
    }).filter((x) => x.k / l.length >= 0.5 && x.lift >= 1.3 && x.k >= 2)
      .sort((a, b) => b.k - a.k || b.lift - a.lift).slice(0, 3).map(({ dim, name, k, n }) => ({ dim, name, k, n }));
    // dentro do grupo: metade de cima face à metade de baixo (4 ou mais publicações)
    const inside: Pattern["inside"] = [];
    if (l.length >= 4) {
      const sorted = [...l].sort((a, b) => b.rel - a.rel), h = Math.floor(l.length / 2);
      const lead = up ? sorted.slice(0, h) : sorted.slice(-h), rest = up ? sorted.slice(-h) : sorted.slice(0, h);
      const a = cnt(lead), b = cnt(rest);
      for (const [kv, k] of a) {
        const [dim, name] = kv.split("|") as [DimKey, string];
        if (k >= 2 && k / h - (b.get(kv) ?? 0) / h >= 0.5 && !traits.some((t) => t.dim === dim && t.name === name)) inside.push({ dim, name, top: k, half: h });
      }
      inside.sort((x, y) => y.top - x.top);
      inside.splice(2);
    }
    const ord = [...l].sort((a, b) => (up ? b.rel - a.rel : a.rel - b.rel));
    // exemplos com ganchos diferentes (a mesma legenda repetida não explica nada de novo)
    const examples = ord.filter((r, i) => ord.findIndex((o) => firstLine(o.post.caption) === firstLine(r.post.caption)) === i).slice(0, ex).map((r) => ({ post: r.post, rel: r.rel, hook: firstLine(r.post.caption), angle: r.t.angle ?? "", visual: r.t.visual ?? "" }));
    return { key: parts.map((p) => `${p.dim}:${p.name}`).join("+"), parts, n: l.length, ...stat(l), traits, inside, examples };
  };

  const rowsOf = (parts: { dim: DimKey; name: string }[]) => rows.filter((r) => parts.every((p) => valueOf(r.t, p.dim) === p.name));
  // detalhe de cada grupo do mapa: explicação e até 4 publicações de exemplo (as que mais rendem, ou as que menos, abaixo do habitual)
  const detail: Record<string, Pattern> = {};
  for (const k of MAP_DIMS) for (const g of groups[k]) detail[`${k}:${g.name}`] = explain([{ dim: k, name: g.name }], rowsOf([{ dim: k, name: g.name }]), g.ratio >= 1, 4);
  return { n, days: pick.days, minN, base, rows, groups, detail };
}

/** "+80%" ou "−35%" face ao habitual. */
export const vsUsual = (ratio: number) => { const v = Math.round((ratio - 1) * 100); return v === 0 ? "igual" : `${v > 0 ? "+" : "−"}${Math.abs(v)}%`; };
export const dimLabel = (k: DimKey) => DIMS.find((d) => d.key === k)!.label;
