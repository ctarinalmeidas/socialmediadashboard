/**
 * Regra de seleção de concorrentes (Cat, 20/12): um concorrente vende produtos semelhantes no mesmo mercado
 * e as publicações dele falam desses produtos. Usada na procura (antes do juízo do modelo) e na revisão
 * dos concorrentes que já estão na lista, com as publicações recolhidas.
 *
 * 1. Fora do mercado: sindicatos, partidos, movimentos e protestos, autarquias, jornais, rádios, escolas, eventos,
 *    receitas e blogues nunca são concorrentes, mesmo que usem as palavras do nicho.
 * 2. Conteúdo sobre o produto: das últimas publicações, pelo menos 30% têm de falar dos produtos da marca
 *    (raízes do núcleo e do nicho das palavras-chave). Uma empresa grande que vende o mesmo mas publica sobre
 *    outra coisa (ex.: um grupo com várias marcas) não serve para comparar conteúdo.
 */
import { nicheStems } from "./radar-shared";

/** Quota mínima de publicações sobre os produtos da marca. */
export const PRODUCT_SHARE = 0.3;
/** Publicações precisas para decidir pela quota; com menos, basta uma sobre o produto. */
export const MIN_POSTS = 4;

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Contas que nunca vendem o mesmo. As regras fortes (protesto, política, entidades públicas) leem também a bio;
 * as outras só o nome e a categoria, porque uma marca pode dizer na bio que esteve numa feira ou numa revista.
 */
const OFF_MARKET: [RegExp, string, "tudo" | "nome"][] = [
  [/\b(sindicat\w*|greves?|grevist\w*|manifesta[cç][aã]o|manifesta[cç][oõ]es|protestos?|plenario|piquete|reivindica\w*|trabalhadores em luta|comissao de trabalhadores|cgtp|ugt)\b/, "sindicato, greve ou protesto", "tudo"],
  [/\b(partido (socialista|comunista|social democrata)|juventude (socialista|popular|comunista|social democrata)|bloco de esquerda|iniciativa liberal|campanha eleitoral|autarquicas|legislativas|deputad[oa]s?|assembleia da republica)\b/, "política", "tudo"],
  [/\b(camara municipal|municipio de|junta de freguesia|uniao de freguesias|ministerio|direcao[- ]geral)\b/, "entidade pública", "tudo"],
  [/\b(jornal|noticias|radio|televisao|revista|magazine|podcast|media)\b/, "comunicação social", "nome"],
  [/\b(escola|agrupamento|universidade|faculdade|politecnico|colegio|associacao de estudantes)\b/, "ensino", "nome"],
  [/\b(paroquia|igreja|diocese|irmandade|santa casa)\b/, "instituição religiosa ou social", "nome"],
  [/\b(festival|feira|romaria|festas)\b/, "evento", "nome"],
  [/\b(receitas?|blog(ue|ger)?|food ?blog\w*|influencer|criador[a]? de conteudo|content creator|personal blog|journalist|news ?(&|and)? ?media)\b/, "receitas, blogue, media ou criador de conteúdo", "nome"],
];

/** Diz porque é que uma conta está fora do mercado (ou "" se pode ser concorrente). `id` = nome, @ e categoria; `bio` = bio. */
export function offMarket(id: string, bio = ""): string {
  const a = fold(id), b = fold(bio);
  for (const [re, why, scope] of OFF_MARKET) if (re.test(a) || (scope === "tudo" && re.test(b))) return why;
  return "";
}

export interface ProductFit { n: number; about: number; share: number; ok: boolean; sample: string[] }

/** Quantas das publicações falam dos produtos da marca (raízes das palavras-chave do núcleo e do nicho). */
export function productFit(captions: string[], keywords: string[]): ProductFit {
  const stems = nicheStems(keywords);
  const list = captions.map((c) => c.trim()).filter(Boolean);
  if (!stems.length) return { n: list.length, about: 0, share: 0, ok: true, sample: [] };
  const hit = list.filter((c) => { const t = fold(c).replace(/[^a-z0-9]/g, ""); return stems.some((s) => t.includes(s)); });
  const share = list.length ? hit.length / list.length : 0;
  const ok = list.length >= MIN_POSTS ? share >= PRODUCT_SHARE : hit.length >= 1;
  return { n: list.length, about: hit.length, share, ok, sample: hit.slice(0, 2) };
}

/** Frase curta para as provas e para o motivo de exclusão. */
export const fitLine = (f: ProductFit) => `${f.about} de ${f.n} publicações falam dos mesmos produtos`;
