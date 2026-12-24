/**
 * Banco de ideias (pedido da Cat a 22/12): tudo o que se guarda em qualquer página cai aqui, com a origem.
 * Regras partilhadas pelo botão de guardar (`components/save-idea.tsx`), pelo banco no Calendário (`components/ideas.tsx`)
 * e pelo "Gerar calendário" (`plan-facts.ts`).
 *
 * Sem migração: as origens e a publicação criada ficam em `ideas.score` (jsonb da 0008), em `from` e `post`.
 * Ideias antigas não têm `from`: a página de origem deduz-se do campo `source` que já tinham.
 */
import type { Fact } from "./plan-facts";
import type { Idea, IdeaOrigin, IdeaPage, IdeaSource, Post } from "./types";

export interface IdeaDraft {
  title: string;
  page: IdeaPage;
  /** Bloco da página de onde veio (ex.: "Sinais do nicho"). */
  section: string;
  /** Ligação interna de volta ao sítio de origem. */
  href: string;
  /** O dado ou motivo que sustenta a ideia, tal como estava na página. */
  why?: string;
  /** Fonte externa (publicação, pesquisa…). */
  url?: string;
  pillar?: string;
  format?: string;
  /** Sinal do público que deu origem à ideia. */
  signal?: string;
}

const SOURCE_OF: Record<IdeaPage, IdeaSource> = {
  "Visão geral": "Publicações recomendadas", "Estratégia": "Estratégia", "Analítica": "Analítica", "Concorrentes": "Concorrência",
  "Tendências": "Tendência", "Reuniões": "Reuniões", "Brainstorm": "Brainstorm", "Equipa": "Equipa", "Cliente": "Cliente",
};
export const sourceOf = (page: IdeaPage): IdeaSource => SOURCE_OF[page];

/** Página e ligação das ideias guardadas antes de haver origem. */
const LEGACY: Partial<Record<IdeaSource, { page: IdeaPage; href: string }>> = {
  "Comentários": { page: "Estratégia", href: "/estrategia?passo=publico" },
  "Claude": { page: "Estratégia", href: "/estrategia" },
  "Estratégia": { page: "Estratégia", href: "/estrategia" },
  "Concorrência": { page: "Concorrentes", href: "/concorrentes" },
  "Tendência": { page: "Tendências", href: "/tendencias" },
  "Publicações recomendadas": { page: "Visão geral", href: "/" },
  "Analítica": { page: "Analítica", href: "/analitica" },
  "Cliente": { page: "Cliente", href: "" },
};

export function originsOf(i: Idea): IdeaOrigin[] {
  // Páginas que já não existem (Blogs, retirada a 23/12): a ideia fica, sem ligação de volta.
  if (i.score?.from?.length) return i.score.from.map((o) => (o.page in SOURCE_OF ? o : { ...o, page: "Equipa" as const, section: "", href: "" }));
  const l = LEGACY[i.source] ?? { page: "Equipa" as const, href: "" };
  return [{ page: l.page, section: "", href: l.href, why: i.notes, url: i.link, at: i.created_at }];
}

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** Duas ideias com o mesmo título (sem acentos nem pontuação) são a mesma. */
export const ideaKey = (title: string) => fold(title);
export const findIdea = (ideas: Idea[], brandId: string, title: string) => {
  const k = ideaKey(title);
  return ideas.find((i) => i.brand_id === brandId && ideaKey(i.title) === k);
};

/** A ideia com mais uma origem; o que já estava escrito nunca se perde. */
export function withOrigin(i: Idea, o: IdeaOrigin): Idea {
  return { ...i, score: { ...i.score, from: [...originsOf(i).filter((x) => !(x.page === o.page && x.section === o.section)), o] } };
}

export type IdeaState = "usar" | "calendario" | "publicada" | "parte";
export const IDEA_STATES: { v: IdeaState; label: string }[] = [
  { v: "usar", label: "Por usar" }, { v: "calendario", label: "No calendário" }, { v: "publicada", label: "Publicadas" }, { v: "parte", label: "De parte" },
];

/** Publicação criada a partir da ideia (as antigas, sem ligação guardada, reconhecem-se pelo título). */
export function postOf(i: Idea, posts: Post[]): Post | undefined {
  if (i.score?.post) return posts.find((p) => p.id === i.score!.post);
  return i.used ? posts.find((p) => p.brand_id === i.brand_id && ideaKey(p.title) === ideaKey(i.title)) : undefined;
}
export function stateOf(i: Idea, posts: Post[]): IdeaState {
  if (i.used) return postOf(i, posts)?.status === "Publicado" ? "publicada" : "calendario";
  return i.stage === "parte" ? "parte" : "usar";
}
/** Por usar de verdade: nem no calendário, nem posta de parte. */
export const isOpen = (i: Idea) => !i.used && i.stage !== "parte";

export const usedBy = (i: Idea, postId: string): Idea => ({ ...i, used: true, score: { ...i.score, post: postId } });
export const reopened = (i: Idea): Idea => ({ ...i, used: false, stage: "ideia", score: { ...i.score, post: "" } });

/** Texto do briefing: as notas e o que cada origem mostrou, sem repetir. */
export function briefOf(i: Idea): string {
  const lines = originsOf(i).filter((o) => o.why || o.url).map((o) => [`${o.page}${o.section ? `, ${o.section}` : ""}: ${o.why}`.trim(), o.url].filter(Boolean).join("\n"));
  const extra = i.notes && !originsOf(i).some((o) => (o.why ?? "").includes(i.notes)) ? [i.notes] : [];
  return [...extra, ...lines].join("\n\n");
}

/* ---------- O que o painel diz sobre o tema ---------- */
const STOP = new Set("para como com sem uma umas uns dos das que qual quais quando quanto onde porque sobre mais menos muito pelo pela pelos pelas este esta isto esse essa seus suas nosso nossa marca publicacao publicacoes conteudo conteudos responder pesquisa pergunta pico procura versao propria nova novo fazer melhor bom boa".split(" "));
/** Raiz simples (sem plural) para "presunto" e "presuntos" contarem como a mesma palavra. */
const stem = (w: string) => w.replace(/(oes|aes)$/, "ao").replace(/s$/, "");
const words = (s: string, skip: Set<string>) => new Set(fold(s).split(" ").filter((w) => w.length >= 4 && !STOP.has(w)).map(stem).filter((w) => !skip.has(w)));

/**
 * Factos do painel ligados à ideia: primeiro os que falam das mesmas palavras, depois os do mesmo pilar e do mesmo formato.
 * No máximo um por página antes de repetir, para se ver a ligação entre a estratégia, a analítica, os concorrentes e as tendências.
 */
export function relatedFacts(i: Idea, facts: Fact[], brandName: string, max = 4): Fact[] {
  const skip = new Set(fold(brandName).split(" ").map(stem));
  const mine = words(i.title, skip);
  const urls = new Set(originsOf(i).map((o) => o.url).filter(Boolean));
  const fmt = fold(i.format);
  const scored = facts.filter((f) => f.source !== "Ideias" && f.source !== "Datas" && !(f.url && urls.has(f.url))).map((f) => {
    const theirs = words(f.text, skip);
    let w = 0;
    for (const x of mine) if (theirs.has(x)) w += 3;
    if (i.pillar && f.pillar === i.pillar) w += 2;
    if (fmt && f.format && fold(f.format) === fmt && f.source === "Analítica") w += 1;
    return { f, w };
  }).filter((x) => x.w > 0).sort((a, b) => b.w - a.w);
  const seen = new Set<string>();
  const first = scored.filter(({ f }) => (seen.has(f.source) ? false : (seen.add(f.source), true)));
  return [...first, ...scored.filter((x) => !first.includes(x))].slice(0, max).map((x) => x.f);
}
