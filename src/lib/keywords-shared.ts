/**
 * Palavras-chave da marca (pedido da Cat a 16/12): 40 a 50 palavras específicas do nicho, tiradas do site e das redes
 * da própria marca e da procura real no Google. Base da procura de concorrentes e das Tendências.
 * Nunca o nome da marca nem palavras genéricas ("prato", "sabor", "qualidade"). Partilhado entre servidor e cliente.
 */
import type { Brand } from "./types";

/** núcleo = produtos e categoria (só estas procuram concorrentes); nicho = processo, origem, variações; contexto = ocasiões e usos. */
export type KwTier = "nucleo" | "nicho" | "contexto";
export type KwWhere = "site" | "redes" | "pesquisa";
export interface BrandKeyword {
  k: string;
  tier: KwTier;
  group: string;
  /** Vezes que aparece no texto da marca (site + redes). 0 nas que vêm só da pesquisa. */
  n: number;
  where: KwWhere[];
  on: boolean;
  /** Acrescentada pela equipa. */
  own?: boolean;
}
export interface BrandKeywords { list: BrandKeyword[]; at: string; sources?: string[] }

export const TIER_LABEL: Record<KwTier, string> = { nucleo: "Núcleo", nicho: "Nicho", contexto: "Contexto" };
export const TIER_HELP: Record<KwTier, string> = {
  nucleo: "Produtos e categoria. São estas que procuram e confirmam os concorrentes.",
  nicho: "Processo, origem e variações. Servem o Google Trends, as perguntas do público e as hashtags.",
  contexto: "Ocasiões e usos. Servem as ideias de conteúdo.",
};

export const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
const CONNECT = new Set(["de", "do", "da", "dos", "das", "e", "com", "em"]);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Expressão regular tolerante a plural e a "de/do/da" entre palavras ("tabua enchidos" casa "tábuas de enchidos"). */
export function kwRegex(k: string): RegExp {
  const toks = norm(k).split(" ").filter((t) => t && !CONNECT.has(t)).map((t) => esc(t.length > 4 ? t.replace(/(es|s)$/, "") : t) + "[a-z]{0,3}");
  return new RegExp(`\\b${toks.join("(?:\\s+(?:de|do|da|dos|das|e|com|em)){0,2}\\s+")}\\b`, "g");
}
export const countIn = (k: string, normText: string) => (normText.match(kwRegex(k)) ?? []).length;

export const keywordsOf = (b: Pick<Brand, "strat">): BrandKeyword[] => ((b.strat as { keywords?: BrandKeywords } | undefined)?.keywords?.list ?? []);

/** Palavras ativas por nível, as próprias primeiro e depois pelas mais frequentes. */
export function activeKw(b: Pick<Brand, "strat">, tiers: KwTier[] = ["nucleo"], max = 50): string[] {
  return keywordsOf(b).filter((x) => x.on && tiers.includes(x.tier)).sort((a, z) => Number(!!z.own) - Number(!!a.own) || z.n - a.n || a.k.length - z.k.length).map((x) => x.k).slice(0, max);
}

/** Palavras monitorizadas nas Tendências: até 8 do núcleo e 4 do nicho (Cat, 21/12: 6 eram poucas). */
export const monitoredKw = (b: Pick<Brand, "strat">): string[] => [...new Set([...activeKw(b, ["nucleo"], 8), ...activeKw(b, ["nicho"], 4)])];

/** Palavras do núcleo que um texto partilha com a marca (bio, legendas, nome, site de um concorrente). */
export function sharedKw(core: string[], text: string): string[] {
  const t = norm(text);
  return core.filter((k) => countIn(k, t) > 0);
}

/** Junta uma lista nova com a anterior: as escolhas da equipa (desligadas e acrescentadas) ficam. */
export function mergeKeywords(prev: BrandKeyword[], next: BrandKeyword[]): BrandKeyword[] {
  const old = new Map(prev.map((x) => [norm(x.k), x]));
  const out = next.map((x) => { const o = old.get(norm(x.k)); return o ? { ...x, on: o.on, tier: o.own ? o.tier : x.tier } : x; });
  for (const o of prev) if (o.own && !out.some((x) => norm(x.k) === norm(o.k))) out.push(o);
  return out;
}

/** Palavra-chave como hashtag (#enchidos, #presuntocurado). */
export const asTag = (k: string) => norm(k).replace(/[\s-]+/g, "");
