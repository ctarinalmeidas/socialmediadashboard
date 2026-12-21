/**
 * Análise das publicações por CONTEÚDO (Cat, 21/12: "que tipos de posts sobre que assuntos funcionam melhor,
 * focados em quê, com imagens de quê"). Cada publicação pública da marca é lida uma vez pelo modelo (imagem e legenda)
 * e fica com etiquetas: tema, objetivo, abertura, o que a imagem mostra, pessoas e texto na imagem
 * (`content-tags.ts`, guardadas em `insights` id `tags-<marca>`, `kind = 'tags'`).
 *
 * Regras iguais para todas as marcas (Cat, 21/12: "lógicas e bem aplicadas a qualquer marca"):
 * - Categorias genéricas (servem a comida, moda, serviços…); só o tema é próprio de cada marca.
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

/**
 * Quatro perguntas, cada uma com respostas que não se repetem entre si (Cat, 21/12: "assunto, tipo, foco e gancho
 * parecem confusos, generalistas e repetitivos"):
 * - Tema: de que fala (lista própria de cada marca: produtos, gamas, ingredientes, serviços).
 * - Objetivo: para que serve a publicação a quem a vê.
 * - Abertura: como começa a legenda (só a forma da frase, não o assunto).
 * - Imagem: o que se vê (só o enquadramento, não o objetivo).
 * Cada resposta tem uma definição curta (`DEF`), mostrada no painel do grupo.
 */
export const GOALS = [
  "Mostrar o produto", "Ensinar", "Contar a história da marca", "Mostrar clientes",
  "Anunciar novidade ou evento", "Promoção ou passatempo", "Assinalar uma data", "Conversar e entreter",
] as const;
export const HOOKS = [
  "Pergunta", "Número ou lista", "Promessa de benefício", "Início de história", "Convite ou ordem", "Afirmação",
] as const;
export const IMAGES = [
  "Produto sozinho", "Produto em contexto", "Pessoas com o produto", "Pessoas sem o produto",
  "Produção e lugares", "Grafismo ou ilustração",
] as const;
export const NO_IMAGE = "Sem imagem";

/** Definição de cada resposta, com exemplos, igual para qualquer marca. */
export const DEF: Record<string, string> = {
  "Mostrar o produto": "Apresenta o produto ou serviço e o que o torna bom: qualidade, características, variedades.",
  "Ensinar": "Dá ao seguidor algo útil: receita, modo de usar, dica ou curiosidade.",
  "Contar a história da marca": "Origem, produção, bastidores, a equipa e os valores da marca.",
  "Mostrar clientes": "Testemunhos, avaliações e publicações de clientes partilhadas pela marca.",
  "Anunciar novidade ou evento": "Lançamento, produto novo, loja, feira ou evento.",
  "Promoção ou passatempo": "Desconto, preço especial, oferta ou passatempo.",
  "Assinalar uma data": "Natal, Páscoa, Dia do Pai, feriados e épocas do ano.",
  "Conversar e entreter": "Pergunta à comunidade, humor, tendência ou meme, sem vender.",
  "Pergunta": "A primeira linha é uma pergunta. Ex.: \"Já provou com mel?\"",
  "Número ou lista": "Abre com um número ou uma lista. Ex.: \"3 formas de servir…\"",
  "Promessa de benefício": "Abre com o que o seguidor ganha. Ex.: \"O segredo para um presunto sempre fresco.\"",
  "Início de história": "Abre a contar algo. Ex.: \"Há 50 anos, na serra…\"",
  "Convite ou ordem": "Abre a pedir uma ação. Ex.: \"Experimente hoje\", \"Marque quem…\"",
  "Afirmação": "Abre a dizer ou anunciar algo, sem pergunta, número nem história.",
  "Produto sozinho": "Só o produto, em fundo limpo ou de perto.",
  "Produto em contexto": "O produto à mesa, num prato, numa cena, sem pessoas.",
  "Pessoas com o produto": "Pessoas (ou mãos) a usar, provar ou preparar o produto.",
  "Pessoas sem o produto": "Pessoas sem o produto à vista: equipa, clientes, retratos.",
  "Produção e lugares": "Fábrica, cozinha, loja, paisagem ou espaço da marca.",
  "Grafismo ou ilustração": "Design com texto, montagem ou ilustração, mais do que fotografia.",
};

/** Leituras antigas (tipo, foco e imagem com outras listas): passam às listas novas sem voltar a chamar o modelo. */
const OLD_GOAL: Record<string, string> = {
  "Produto ou serviço em destaque": "Mostrar o produto", "Novidade ou lançamento": "Anunciar novidade ou evento",
  "Como usar, receita ou tutorial": "Ensinar", "Dica ou curiosidade": "Ensinar", "Bastidores e produção": "Contar a história da marca",
  "História e valores da marca": "Contar a história da marca", "Pessoas da marca": "Contar a história da marca",
  "Clientes e testemunhos": "Mostrar clientes", "Promoção ou passatempo": "Promoção ou passatempo", "Data ou época do ano": "Assinalar uma data",
  "Evento ou espaço físico": "Anunciar novidade ou evento", "Humor ou tendência": "Conversar e entreter",
};
const OLD_HOOK: Record<string, string> = {
  "Benefício ou promessa": "Promessa de benefício", "Novidade ou anúncio": "Afirmação", "História ou emoção": "Início de história",
  "Chamada direta": "Convite ou ordem", "Afirmação simples": "Afirmação",
};
const OLD_IMAGE: Record<string, string> = {
  "Produto isolado": "Produto sozinho", "Produto em uso ou contexto": "Produto em contexto", "Produto com pessoas": "Pessoas com o produto",
  "Pessoas sem produto": "Pessoas sem o produto", "Processo ou bastidores": "Produção e lugares", "Espaço físico": "Produção e lugares",
  "Paisagem ou lugar": "Produção e lugares", "Grafismo com texto": "Grafismo ou ilustração", "Montagem ou ilustração": "Grafismo ou ilustração",
};

export interface PostTags {
  /** Tema: de que fala (lista própria da marca). */
  subject: string;
  /** Objetivo (`GOALS`). Leituras antigas não o têm: vem de `type`. */
  goal?: string;
  /** Leituras antigas. */
  type?: string;
  focus?: string;
  /** O que a imagem (ou a capa do vídeo) mostra; `NO_IMAGE` quando o modelo não a viu. */
  image: string;
  people: boolean;
  text: boolean;
  /** Abertura (`HOOKS`); vazio sem legenda. */
  hook?: string;
  /** O que a publicação concretamente mostra ou diz, numa frase curta. */
  angle?: string;
  /** O que se vê na imagem, concreto (plano, objeto, pessoas, cenário). */
  visual?: string;
  /** 2 = leitura com as quatro perguntas. */
  v?: number;
}
export interface TagsData { tags: Record<string, PostTags>; subjects: string[]; at: string }

/** Etiquetas nas listas atuais, venham de uma leitura nova ou antiga. */
export function normTag(t: PostTags): PostTags {
  if (t.v === 2) return t;
  const goal = t.goal ?? OLD_GOAL[t.type ?? ""] ?? "";
  const hook = t.hook ? (HOOKS as readonly string[]).includes(t.hook) ? t.hook : OLD_HOOK[t.hook] ?? "" : "";
  const image = t.image === NO_IMAGE ? NO_IMAGE : (IMAGES as readonly string[]).includes(t.image) ? t.image : OLD_IMAGE[t.image] ?? NO_IMAGE;
  return { ...t, goal, hook, image };
}

export const TAGS_ID = (brandId: string) => `tags-${brandId}`;

export type DimKey = "subject" | "goal" | "hook" | "image" | "people" | "text";
export const DIMS: { key: DimKey; label: string; short: string; ask: string }[] = [
  { key: "goal", label: "Objetivo", short: "Objetivo", ask: "Para que serve a publicação a quem a vê." },
  { key: "subject", label: "Tema", short: "Tema", ask: "De que fala: os produtos, gamas e temas da própria marca." },
  { key: "hook", label: "Abertura", short: "Abertura", ask: "Como começa a legenda: a forma da primeira frase." },
  { key: "image", label: "Imagem", short: "Imagem", ask: "O que se vê na imagem ou na capa do vídeo." },
  { key: "people", label: "Pessoas", short: "Pessoas", ask: "" },
  { key: "text", label: "Texto na imagem", short: "Texto", ask: "" },
];
/** Dimensões do mapa; pessoas e texto só entram nos traços em comum. */
export const MAP_DIMS: DimKey[] = ["goal", "subject", "hook", "image"];

const valueOf = (raw: PostTags, k: DimKey): string => {
  const t = normTag(raw);
  if (k === "people") return t.image === NO_IMAGE ? "" : t.people ? "Com pessoas" : "Sem pessoas";
  if (k === "text") return t.image === NO_IMAGE ? "" : t.text ? "Com texto por cima" : "Sem texto por cima";
  const v = t[k];
  return v && v !== NO_IMAGE ? v : "";
};
export const tagValue = valueOf;
/** Leitura com as quatro perguntas. As antigas contam já (via `normTag`) e voltam a ser lidas uma vez, para o tema ficar só com produtos e temas. */
export const fullTag = (t: PostTags | undefined) => !!t && t.v === 2;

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

const OTHER: DimKey[] = ["subject", "goal", "hook", "image", "people", "text"];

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
    const ord = [...l].sort((a, b) => (up ? b.rel - a.rel : a.rel - b.rel));
    // exemplos com ganchos diferentes (a mesma legenda repetida não explica nada de novo)
    const examples = ord.filter((r, i) => ord.findIndex((o) => firstLine(o.post.caption) === firstLine(r.post.caption)) === i).slice(0, ex).map((r) => ({ post: r.post, rel: r.rel, hook: firstLine(r.post.caption), angle: r.t.angle ?? "", visual: r.t.visual ?? "" }));
    return { key: parts.map((p) => `${p.dim}:${p.name}`).join("+"), parts, n: l.length, ...stat(l), traits, examples };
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
