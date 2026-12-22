/**
 * Blogs do setor (pedido da Cat a 22/12, plano aprovado no mesmo dia): artigos de blogs e publicações do nicho,
 * cada um adaptado a uma publicação da marca. Tipos e regras partilhados pelo servidor (`blogs.ts`) e pela página.
 *
 * Guardado em `insights` id `blogs-<marca>` (`kind = 'blogs'`, sem migração). As escolhas da equipa (blogs que não quer
 * seguir e blogs acrescentados) ficam em `brands.strat.blogs`, para a recolha nunca as apagar.
 */
import { keyDatesBetween } from "./key-dates";
import { addDays, parseDate } from "./format";
import type { Brand } from "./types";

export const BLOGS_ID = (brandId: string) => `blogs-${brandId}`;

export const ARTICLE_TYPES = ["Guia", "Receita", "História", "Reportagem", "Entrevista", "Lista", "Explicativo"] as const;
export type ArticleType = (typeof ARTICLE_TYPES)[number];
export const TYPE_PLURAL: Record<ArticleType, string> = { Guia: "Guias", Receita: "Receitas", "História": "Histórias", Reportagem: "Reportagens", Entrevista: "Entrevistas", Lista: "Listas", Explicativo: "Explicativos" };
export const BLOG_FORMATS = ["Carrossel", "Reel", "Imagem única", "Stories", "Texto / LinkedIn"] as const;

/** A publicação proposta a partir de um artigo. */
export interface Adaptation {
  title: string;
  /** Primeira frase da legenda ou do ecrã. */
  hook: string;
  format: string;
  pillar: string;
  visual: string;
  structure: string[];
  /** O que só a marca sabe e tem de confirmar antes de publicar. */
  confirm: string[];
  /** Frases copiadas do artigo que sustentam a adaptação (verificadas no texto). */
  quotes: string[];
}

export interface BlogArticle {
  id: string;
  url: string;
  title: string;
  /** Domínio da fonte (chave de `BlogSource`). */
  domain: string;
  /** Data de publicação (ISO); vazio quando o artigo não a indica. */
  date: string;
  /** Palavra-chave da marca que o encontrou. */
  k: string;
  type?: ArticleType;
  /** Língua, só quando não é português ("inglês"). */
  lang?: string;
  adapt?: Adaptation;
  /** Tentativas de leitura falhadas. */
  tries?: number;
  found_at: string;
}

export interface BlogSource {
  domain: string;
  name: string;
  /** Palavras-chave da marca pelas quais apareceu. */
  k: string[];
  /** Feed RSS; "" = não tem; por preencher = ainda não verificado. */
  feed?: string;
  /** O feed é de um site WordPress: aceita pesquisa por palavra-chave. */
  wp?: boolean;
  /** Acrescentada pela equipa. */
  own?: boolean;
  checked_at?: string;
}

export interface BlogsData {
  at: string;
  /** Última pesquisa de blogs novos. */
  searched_at: string;
  /** Ângulos de pesquisa da próxima atualização. */
  round?: number;
  sources: BlogSource[];
  articles: BlogArticle[];
  /** Artigos já vistos e postos de lado (fora do nicho, sem texto legível). */
  seen: string[];
}

/** "tudo": procura blogs e artigos novos. "fontes": lê só os blogs já conhecidos. */
export type BlogsUpdate = "tudo" | "fontes";

export interface BlogPrefs { off?: string[]; own?: string[] }
export const blogPrefs = (b: Pick<Brand, "strat">): BlogPrefs => b.strat?.blogs ?? {};

export const flat = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Domínio limpo a partir de um endereço escrito; "" se não for um site público. */
export function domainOf(input: string): string {
  try {
    const u = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
    const h = u.hostname.replace(/^www\./, "").toLowerCase();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) || /\.(local|internal|localhost|test)$/.test(h)) return "";
    return h;
  } catch { return ""; }
}

/** O mesmo artigo com e sem www, barra final ou parâmetros é um só. */
export function articleKey(url: string): string {
  try { const u = new URL(url); return `${u.hostname.replace(/^www\./, "").toLowerCase()}${decodeURIComponent(u.pathname).replace(/\/+$/, "")}`; } catch { return url; }
}

export const nums = (s: string) => s.replace(/(\d)[.\s\u00a0\u202f](\d{3})(?!\d)/g, "$1$2").match(/\d+(?:[.,]\d+)?/g)?.map((n) => n.replace(".", ",")) ?? [];

/**
 * Validação da adaptação: as citações têm de existir no artigo (pelo menos uma), nenhum número pode faltar no artigo,
 * a abertura não leva o nome da marca e o título não pode ser o do artigo.
 */
export function checkAdaptation(x: Adaptation, o: { text: string; articleTitle: string; brandName: string; pillars: string[] }): Adaptation | null {
  if (!x?.title?.trim() || !x.hook?.trim() || !x.visual?.trim()) return null;
  const body = ` ${flat(`${o.articleTitle} ${o.text}`)} `;
  const quotes = (x.quotes ?? []).map((q) => q.trim()).filter((q) => flat(q).split(" ").length >= 4 && body.includes(` ${flat(q)} `)).slice(0, 4);
  if (!quotes.length) return null;
  if (o.brandName && flat(x.hook).includes(flat(o.brandName))) return null;
  if (flat(x.title) === flat(o.articleTitle)) return null;
  const known = new Set(nums(`${o.articleTitle} ${o.text}`));
  const clean = (s: string) => nums(s).every((n) => known.has(n));
  if (![x.title, x.hook, x.visual].every(clean)) return null;
  // "Slide 2: …" é só a ordem da parte, que a lista numerada já mostra.
  const structure = (x.structure ?? []).map((s) => s.replace(/^\s*(?:(?:slide|plano|cena|parte|story|frame)\s*)?\d+\s*[:.)-]\s*/i, "").trim()).filter((s) => s && clean(s)).slice(0, 7);
  if (structure.length < 2) return null;
  return {
    title: x.title.trim(), hook: x.hook.trim(), visual: x.visual.trim(), structure, quotes,
    format: (BLOG_FORMATS as readonly string[]).includes(x.format) ? x.format : "Carrossel",
    pillar: o.pillars.find((p) => flat(p) === flat(x.pillar ?? "")) ?? "",
    confirm: (x.confirm ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 3),
  };
}

const ALIAS: Record<string, string[]> = { "Passagem de ano": ["passagem de ano", "fim de ano", "reveillon"], "Ano Novo": ["ano novo"], "Dia dos Namorados": ["namorados"], "Natal": ["natal"], "Véspera de Natal": ["consoada"] };

/** Data-chave dos próximos 30 dias de que o artigo fala ("Passagem de ano daqui a 9 dias"). */
export function timely(a: BlogArticle, today: string): string {
  const t = ` ${flat(`${a.title} ${a.adapt?.title ?? ""}`)} `;
  const d = keyDatesBetween(today, addDays(today, 30)).find((x) => (ALIAS[x.name] ?? [x.name]).some((n) => t.includes(` ${flat(n)} `)));
  if (!d) return "";
  const days = Math.round((parseDate(d.date).getTime() - parseDate(today).getTime()) / 86400000);
  return `${d.name} ${days === 0 ? "hoje" : days === 1 ? "amanhã" : `daqui a ${days} dias`}`;
}

/** Artigos prontos a mostrar: com adaptação, de fontes seguidas; primeiro os que têm data próxima, depois os mais recentes. */
export function shownArticles(d: BlogsData | undefined, prefs: BlogPrefs, today: string): BlogArticle[] {
  const off = new Set(prefs.off ?? []);
  return (d?.articles ?? []).filter((a) => a.adapt && !off.has(a.domain))
    .sort((a, b) => Number(!!timely(b, today)) - Number(!!timely(a, today)) || (b.date || "").localeCompare(a.date || ""));
}

export const pendingArticles = (d: BlogsData | undefined, prefs: BlogPrefs) => {
  const off = new Set(prefs.off ?? []);
  return (d?.articles ?? []).filter((a) => !a.adapt && !off.has(a.domain));
};
