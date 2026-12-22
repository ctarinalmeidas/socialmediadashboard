/**
 * Produtos e serviços da marca (pedido da Cat a 22/12, plano aprovado no mesmo dia): o que a marca vende, lido do site,
 * produto a produto. Tipos e regras partilhados pelo servidor (`products.ts`), pela página Marca e pelos pedidos ao modelo.
 *
 * A ficha completa fica em `insights` id `products-<marca>` (`kind = 'products'`, sem migração). As escolhas da equipa
 * (retirados e acrescentados por link) ficam em `brands.strat.products`, para a recolha nunca as apagar. Um resumo fica em
 * `brands.strat.catalog`: é ele que entra em todos os pedidos ao modelo (`brandContext`).
 */
import type { Brand } from "./types";
import { norm } from "./keywords-shared";

export const PRODUCTS_ID = (brandId: string) => `products-${brandId}`;

export const COMPOSITION = ["Ingredientes", "Materiais", "Composição", "O que inclui"] as const;
export interface ProductDetail {
  /** Só quando o site não tem um bloco de descrição: frases copiadas da página, confirmadas letra a letra. */
  description: string;
  /** Argumentos de venda que o site usa. */
  args: string[];
  /** Ingredientes, materiais ou o que inclui; `label` diz qual. */
  composition: string;
  label: (typeof COMPOSITION)[number];
  /** Como se usa ou consome, para que ocasião. */
  use: string;
  audience: string;
  /** Peso, duração, medidas, alergénios, nutrição… tal como o site indica. */
  features: { k: string; v: string }[];
}

export interface Product {
  id: string;
  url: string;
  name: string;
  group: string;
  kind: "produto" | "servico";
  price: number | null;
  /** Preço sem promoção; igual a `price` ou null quando não há promoção. */
  regular: number | null;
  currency: string;
  /** Último dia da promoção (AAAA-MM-DD), quando a página o diz. */
  until?: string;
  /** Preço que não é um número só ("desde 25 €", "sob orçamento"). */
  priceText?: string;
  images: string[];
  sku?: string;
  /** Texto do catálogo, antes de a página ser lida. */
  short: string;
  /** Descrição tal e qual está no site, palavra por palavra e com as mesmas linhas. É a que se mostra; nunca passa pelo modelo. */
  text?: string;
  options: { k: string; v: string }[];
  detail?: ProductDetail;
  read_at?: string;
  /** Muda quando o nome, o texto ou o preço mudam na loja: a página volta a ser lida. */
  sig: string;
  /** Impressão do texto da página, para não voltar a pedir a leitura ao modelo quando nada mudou. */
  hash?: string;
  tries?: number;
  own?: boolean;
  /** Já não aparece no site. */
  gone?: boolean;
  /** De onde veio: catálogo da loja, mapa do site ou uma página com vários serviços. */
  from: "loja" | "mapa" | "pagina" | "link";
}

export interface ProductsData {
  /** Última leitura do catálogo e dos preços. */
  at: string;
  items: Product[];
  sources: string[];
}
/** "tudo": volta a ler o catálogo. "links": lê só os acrescentados pela equipa. */
export type ProductsUpdate = "tudo" | "links";

export interface ProductPrefs { off?: string[]; own?: string[] }
export const productPrefs = (b: Pick<Brand, "strat">): ProductPrefs => b.strat?.products ?? {};

/** Resumo de um produto para os pedidos ao modelo. */
export interface CatalogItem {
  id: string; name: string; group: string; kind: Product["kind"];
  price: number | null; regular: number | null; currency: string; until?: string; priceText?: string;
  description: string; args: string[]; composition: string; use: string; features: string;
}
export interface Catalog { at: string; total: number; items: CatalogItem[] }

/** Até quando um preço lido serve para propostas; depois disso só com nova atualização. */
export const PRICE_DAYS = 30;
const PROMO_DAYS = 7;
const DAY = 86_400_000;
const clip = (s: string, n: number) => { const t = (s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).trim()}…` : t; };

export const money = (n: number, currency: string) => {
  try { return new Intl.NumberFormat("pt-PT", { style: "currency", currency: currency || "EUR" }).format(n); } catch { return `${n.toFixed(2).replace(".", ",")} ${currency}`; }
};

type Priced = Pick<Product, "price" | "regular" | "currency" | "until" | "priceText">;
/** Uma promoção só conta com fim marcado e ainda por chegar ou, sem data, se o preço foi lido há menos de uma semana. */
export function onSale(p: Priced, at: string, today: string): boolean {
  if (p.price === null || p.regular === null || p.regular <= p.price) return false;
  return p.until ? p.until >= today : Date.parse(today) - Date.parse(at.slice(0, 10)) <= PROMO_DAYS * DAY;
}
/** Preço em vigor: numa promoção terminada volta o preço normal. */
export const currentPrice = (p: Priced, at: string, today: string) => (p.regular !== null && p.price !== null && p.regular > p.price && !onSale(p, at, today) ? p.regular : p.price);
const dayPt = (iso: string) => iso.split("-").reverse().join("/");
/** Preço em texto para o modelo; vazio quando a leitura já é antiga. */
export function priceLine(p: Priced, at: string, today: string): string {
  if (Date.parse(today) - Date.parse(at.slice(0, 10)) > PRICE_DAYS * DAY) return "";
  const now = currentPrice(p, at, today);
  if (now === null) return p.priceText ?? "";
  if (!onSale(p, at, today)) return money(now, p.currency);
  return `${money(now, p.currency)} em promoção${p.until ? ` até ${dayPt(p.until)}` : ""} (normal ${money(p.regular!, p.currency)})`;
}

/** Os que se mostram e contam: sem os retirados pela equipa. */
export function shownProducts(d: ProductsData | undefined, prefs: ProductPrefs): Product[] {
  const off = new Set(prefs.off ?? []);
  return (d?.items ?? []).filter((p) => !off.has(p.id) && p.name);
}
/** Por ler: sem ficha, ou com o catálogo diferente do que foi lido. Depois de 2 falhas fica com os dados do catálogo. */
export const pendingProducts = (d: ProductsData | undefined, prefs: ProductPrefs) => {
  const off = new Set(prefs.off ?? []);
  return (d?.items ?? []).filter((p) => !off.has(p.id) && !p.gone && !p.read_at && (p.tries ?? 0) < 2);
};

/** Um de cada gama de cada vez, para nenhuma ocupar a lista. */
export function spreadGroups<T extends { group: string }>(list: T[], max: number): T[] {
  const by = new Map<string, T[]>();
  for (const p of list) by.set(p.group, [...(by.get(p.group) ?? []), p]);
  const out: T[] = [];
  for (let i = 0; out.length < max && [...by.values()].some((g) => g[i]); i++) for (const g of by.values()) if (g[i] && out.length < max) out.push(g[i]);
  return out;
}

export function buildCatalog(d: ProductsData, prefs: ProductPrefs): Catalog {
  const live = shownProducts(d, prefs).filter((p) => !p.gone);
  return {
    at: d.at, total: live.length,
    items: spreadGroups(live, 80).map((p) => ({
      id: p.id, name: p.name, group: p.group, kind: p.kind, price: p.price, regular: p.regular, currency: p.currency, until: p.until, priceText: p.priceText,
      description: clip(p.text || p.detail?.description || p.short, 180), args: (p.detail?.args ?? []).slice(0, 4).map((a) => clip(a, 90)),
      composition: p.detail?.composition ? `${p.detail.label}: ${clip(p.detail.composition, 180)}` : "", use: clip(p.detail?.use ?? "", 120),
      features: clip((p.detail?.features ?? []).slice(0, 6).map((f) => `${f.k}: ${f.v}`).join("; "), 200),
    })),
  };
}

/** Um produto numa linha, com o que o site diz dele. */
export function productText(p: CatalogItem, at: string, today: string): string {
  const price = priceLine(p, at, today);
  return [`${p.name}${price ? ` (${price})` : ""}`, p.description, p.args.length ? `Argumentos: ${p.args.join("; ")}` : "", p.composition, p.use ? `Utilização: ${p.use}` : "", p.features].filter(Boolean).map((s) => s.replace(/\.$/, "")).join(". ");
}

/** O que a marca vende, para o contexto de todos os pedidos: 30 em detalhe (de todas as gamas) e os restantes pelo nome. */
export function catalogContext(b: Partial<Brand>, today = new Date().toISOString().slice(0, 10)): string[] {
  const c = b.strat?.catalog;
  if (!c?.items.length) return [];
  const full = c.items.slice(0, 30), rest = c.items.slice(30);
  return [
    `Produtos e serviços que a marca vende (${c.total}, lidos no site a ${dayPt(c.at.slice(0, 10))}; usa só estas características e preços, nunca outros):\n` +
    full.map((p) => `- [${p.group || "Sem gama"}] ${clip(productText(p, c.at, today), 420)}`).join("\n") +
    (rest.length ? `\n- Também vende: ${rest.map((p) => p.name).join(", ")}` : ""),
  ];
}

const SKIP = new Set(["de", "do", "da", "dos", "das", "e", "a", "o", "com", "em", "para", "por", "ao", "pack", "conjunto", "oferta", "un", "unidades", "kg", "gr", "g", "ml", "cl", "l"]);
/** Palavras que identificam o produto numa legenda (sem pesos, sem o nome da marca). */
export function productKey(name: string, brandName = ""): string[] {
  const brand = new Set(norm(brandName).split(" "));
  return [...new Set(norm(name).replace(/-/g, " ").split(" ").filter((w) => w && !SKIP.has(w) && !brand.has(w) && !/^\d+x?\d*(g|gr|kg|ml|cl|l|un)$/.test(w)))].slice(0, 5);
}
/** A legenda fala deste produto: tem todas as palavras que o identificam. */
export function mentions(name: string, text: string, brandName = ""): boolean {
  const key = productKey(name, brandName);
  if (!key.length || (key.length === 1 && key[0].length < 5)) return false;
  const words = new Set(norm(text).replace(/-/g, " ").split(" "));
  return key.every((w) => words.has(w) || words.has(`${w}s`) || (w.endsWith("s") && words.has(w.slice(0, -1))));
}
