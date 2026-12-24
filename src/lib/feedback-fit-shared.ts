/**
 * Que comentários e avaliações dizem alguma coisa do público de uma marca (Cat, 24/12: um camionista a dar indicações da estrada não é o público
 * de uma marca de presunto). Cada um é avaliado depois de se conhecer a marca, o que vende, o site e as redes (`feedback-fit.ts`).
 * Guardado em `insights` id `fit-<marca>` (`kind = 'fit'`, sem migração); o texto recolhido nunca se altera nem se apaga. Sem servidor nem React.
 */
import { catalogContext } from "./products-shared";
import { commentsOf, saysSomething, type PublicComment } from "./feedback-shared";
import { activeKw } from "./keywords-shared";
import type { Brand, Insight } from "./types";

/** `serve`: descreve quem compra, usa ou segue a marca. `vago`: elogio solto, sem nada de concreto. `fora`: não é de um cliente nem fala da oferta. */
export type Fit = "serve" | "vago" | "fora";
/** `bit`: a passagem que interessa, copiada do texto. */
export interface FitMark { fit: Fit; bit?: string }
export interface FitData { marks: Record<string, FitMark>; at: string; /** Primeira avaliação com esta regra: o que se escreveu antes não a teve em conta. */ since: string; rule: number }
/** Muda quando o critério muda: tudo volta a ser avaliado. */
export const FIT_RULE = 1;
export const FIT_ID = (brandId: string) => `fit-${brandId}`;

const norm = (s: string) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** Chave curta de um texto: a mesma frase na mesma origem tem sempre a mesma. */
export function fitKey(source: string, text: string): string {
  const s = `${source}|${norm(text) || text.trim()}`;
  let a = 5381, b = 52711;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** Um texto a avaliar e de onde vem. */
export interface FitItem { source: string; text: string }
type Rows = Pick<Insight, "id" | "brand_id" | "kind" | "data" | "created_at">[];
export const fitData = (insights: Pick<Insight, "id" | "data">[], brandId: string): FitData | undefined => {
  const d = insights.find((i) => i.id === FIT_ID(brandId))?.data as unknown as FitData | undefined;
  return d?.rule === FIT_RULE ? d : undefined;
};

/** O que se sabe da marca antes de ler o que as pessoas escreveram. O campo Público fica de fora: pode ter vindo de uma leitura sem este critério. */
export function brandPicture(brand: Brand, captions: string[] = []): string {
  const st = brand.strat ?? {}, site = st.siteKnowledge?.facts ?? [], kw = activeKw(brand, ["nucleo", "nicho"], 40);
  return [
    `Marca: ${brand.name}`, brand.sector && `Setor: ${brand.sector}`, brand.positioning && `Posicionamento: ${brand.positioning}`,
    st.audit?.oneLiner && `Como se apresenta: ${st.audit.oneLiner}`,
    ...catalogContext(brand),
    site.length ? `O que o site diz:\n${site.slice(0, 40).map((f) => `- ${f.area}: ${f.text}`).join("\n")}` : "",
    kw.length ? `Palavras-chave: ${kw.join(", ")}` : "",
    captions.length ? `Legendas recentes nas redes:\n${captions.slice(0, 12).map((c) => `- ${c.replace(/\s+/g, " ").slice(0, 220)}`).join("\n")}` : "",
  ].filter(Boolean).join("\n");
}
/** Sem site, produtos, palavras-chave nem publicações ainda não se conhece a marca, e nada se avalia. */
export const knowsBrand = (brand: Brand, captions: string[] = []) => !!(brand.strat?.siteKnowledge?.facts?.length || brand.strat?.catalog?.items.length || activeKw(brand).length || captions.length >= 3);

const HAUL = /\b(camiao|camioes|caminhao|caminhoes|camionistas?|caminhoneir\w+|transportador(es)?|reboques?|galera|descargas?|descarregar|carregamentos?|cais)\b/g;
const ROAD = /\b(saida \d+|estrada (nacional )?\d+|en ?\d+|estrada (e |muito )*estreita|(vire|virar|vira|siga|segue|seguir) (a|na|em|pela)|rotunda|semaforos?|gps|como chegar)\b/g;
const ORDER = /\b(encomend\w+|entreg\w+|comprei|compramos|compra)\b/;
/**
 * Transporte de mercadorias e indicações da estrada, quando nada disso faz parte do que a marca é (numa transportadora faz). Não depende do
 * modelo. Uma indicação dentro de uma avaliação que fala do que a marca vende não a exclui.
 */
export function offRoad(text: string, picture: string, kw: string[], /** Uma frase escrita sobre o público: falar também de compras não a salva. */ strict = false): boolean {
  const t = norm(text), p = ` ${norm(picture)} `;
  if (p.match(HAUL)) return false;
  const buys = !strict && ORDER.test(t), road = (t.match(ROAD) ?? []).some((w) => !p.includes(` ${w} `));
  const offer = kw.some((k) => ` ${t} `.includes(` ${norm(k)}`));
  return !buys && (!!t.match(HAUL) || (road && !offer));
}

/** Uma passagem só conta se existir no texto. */
export const bitOf = (text: string, bit: string | undefined) => { const b = (bit ?? "").trim().replace(/^["“”']+|["“”']+$/g, "").trim(); return b.length >= 8 && text.includes(b) ? b : undefined; };

const plain = (brand: Brand) => ({ picture: brandPicture(brand), kw: activeKw(brand, ["nucleo", "nicho"], 40) });
export type JudgedComment = PublicComment & { fit?: Fit; bit?: string };
/** Os comentários e avaliações com a avaliação de cada um; `fit` vazio = ainda por avaliar. */
export function judgedComments(insights: Rows, brand: Brand): JudgedComment[] {
  const marks = fitData(insights, brand.id)?.marks ?? {}, { picture, kw } = plain(brand);
  return (commentsOf(insights, brand.id)?.comments ?? []).map((c) => { const m = marks[fitKey(c.platform, c.text)]; return offRoad(c.text, picture, kw) ? { ...c, fit: "fora" } : m ? { ...c, ...m } : c; });
}
/** Os que se podem mostrar e contar: tudo menos o que não diz respeito aos clientes da marca. */
export const aboutBrand = (insights: Rows, brand: Brand) => judgedComments(insights, brand).filter((c) => c.fit !== "fora");
/** Os que servem de prova sobre o público: só os que passaram a avaliação. */
export const audienceComments = (insights: Rows, brand: Brand) => judgedComments(insights, brand).filter((c) => c.fit === "serve" && saysSomething(c.text));
