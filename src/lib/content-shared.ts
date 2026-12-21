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
  /** Padrões: o grupo mais forte (ou mais fraco) de cada dimensão que passa as regras, explicado. */
  best: Pattern[];
  weak: Pattern[];
  /** Combinações de duas dimensões que rendem mais (ou menos) do que cada uma sozinha. */
  combos: { up: Pattern[]; down: Pattern[] };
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

/** Pares de dimensões testados em conjunto (o que é, o que se vê, como abre, de que fala). */
const PAIRS: [DimKey, DimKey][] = [["type", "image"], ["subject", "type"], ["focus", "image"], ["type", "hook"], ["subject", "image"], ["focus", "hook"]];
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
  const strong = Math.max(3, minN);
  const passes = (ratio: number, above: number, up: boolean) => (up ? ratio >= 1.2 && above >= 0.6 : ratio <= 0.8 && above <= 0.4);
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

  const explain = (parts: { dim: DimKey; name: string }[], l: Row[], up: boolean): Pattern => {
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
    const examples = ord.filter((r, i) => ord.findIndex((o) => firstLine(o.post.caption) === firstLine(r.post.caption)) === i).slice(0, 2).map((r) => ({ post: r.post, rel: r.rel, hook: firstLine(r.post.caption), angle: r.t.angle ?? "", visual: r.t.visual ?? "" }));
    return { key: parts.map((p) => `${p.dim}:${p.name}`).join("+"), parts, n: l.length, ...stat(l), traits, inside, examples };
  };

  const taken: Record<"up" | "down", Set<string>[]> = { up: [], down: [] };
  const fresh = (ids: Set<string>, up: boolean) => {
    const l = taken[up ? "up" : "down"];
    if (l.some((t) => [...ids].filter((i) => t.has(i)).length / ids.size >= 0.7)) return false;
    l.push(ids);
    return true;
  };
  const rowsOf = (parts: { dim: DimKey; name: string }[]) => rows.filter((r) => parts.every((p) => valueOf(r.t, p.dim) === p.name));
  const side = (up: boolean) => DIMS.map((d) => {
    const ok = groups[d.key].filter((g) => g.n >= strong && passes(g.ratio, g.above, up));
    return up ? ok[0] : ok[ok.length - 1];
  }).filter((g): g is TagGroup => !!g)
    // os de maior diferença; um grupo com quase as mesmas publicações de outro já escolhido não se repete
    // (o valor dele aparece como traço em comum do primeiro); no máximo 4
    .sort((a, b) => Math.abs(Math.log(b.ratio)) - Math.abs(Math.log(a.ratio)) || b.n - a.n)
    .filter((g) => fresh(new Set(g.posts.map((x) => x.post.id)), up)).slice(0, 4)
    .map((g) => explain([{ dim: g.dim, name: g.name }], rowsOf([{ dim: g.dim, name: g.name }]), up));

  // combinações: só contam quando vão mais longe do que cada parte sozinha (10% além da melhor das duas)
  const single = (dim: DimKey, name: string) => groups[dim].find((g) => g.name === name)?.ratio ?? 1;
  const combos = (up: boolean) => {
    const out: Pattern[] = [];
    for (const [a, b] of PAIRS) {
      const m = new Map<string, Row[]>();
      for (const r of rows) { const va = valueOf(r.t, a), vb = valueOf(r.t, b); if (va && vb) m.set(`${va}|${vb}`, [...(m.get(`${va}|${vb}`) ?? []), r]); }
      for (const [kv, l] of m) {
        if (l.length < strong) continue;
        const [va, vb] = kv.split("|");
        const s = stat(l);
        if (!passes(s.ratio, s.above, up)) continue;
        const edge = up ? Math.max(single(a, va), single(b, vb)) * 1.1 : Math.min(single(a, va), single(b, vb)) * 0.9;
        if (up ? s.ratio < edge : s.ratio > edge) continue;
        out.push(explain([{ dim: a, name: va }, { dim: b, name: vb }], l, up));
      }
    }
    // sem repetir as mesmas publicações de um padrão já mostrado: fica o mais forte
    return out.sort((x, y) => Math.abs(Math.log(y.ratio)) - Math.abs(Math.log(x.ratio)) || y.n - x.n)
      .filter((p) => fresh(new Set(rowsOf(p.parts).map((r) => r.post.id)), up)).slice(0, 3);
  };

  const best = side(true), weak = side(false);
  return { n, days: pick.days, minN, base, rows, groups, best, weak, combos: { up: combos(true), down: combos(false) } };
}

/** Tabela cruzada de duas dimensões: interações face ao habitual em cada célula (só com 2 ou mais publicações). */
export function crossTab(c: ContentAnalysis, rd: DimKey, cd: DimKey) {
  const rowsN = c.groups[rd].map((g) => g.name), cols = c.groups[cd].map((g) => g.name);
  const cells = rowsN.map((rn) => cols.map((cn) => {
    const l = c.rows.filter((r) => valueOf(r.t, rd) === rn && valueOf(r.t, cd) === cn);
    return { n: l.length, ratio: l.length >= 2 && c.base > 0 ? median(l.map((x) => x.rel)) / c.base : null, post: [...l].sort((a, b) => b.rel - a.rel)[0]?.post };
  }));
  return { rows: rowsN, cols, cells };
}

/** "+80%" ou "−35%" face ao habitual. */
export const vsUsual = (ratio: number) => { const v = Math.round((ratio - 1) * 100); return v === 0 ? "igual" : `${v > 0 ? "+" : "−"}${Math.abs(v)}%`; };
export const dimLabel = (k: DimKey) => DIMS.find((d) => d.key === k)!.label;

/** Frase de um traço, igual para qualquer marca: "Imagem: Produto em uso ou contexto". */
export const traitText = (t: { dim: DimKey; name: string }) => {
  if (t.dim === "people" || t.dim === "text") return t.name.toLowerCase();
  const pre: Record<DimKey, string> = { subject: "falam de", type: "são", focus: "põem à frente", hook: "abrem com", image: "mostram", people: "", text: "" };
  return `${pre[t.dim]} ${t.dim === "subject" ? t.name : t.name.charAt(0).toLowerCase() + t.name.slice(1)}`;
};
