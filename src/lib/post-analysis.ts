/**
 * Análise das publicações da concorrência (Cat, 20/12: "não existe uma análise profunda das publicações").
 * Lê cada publicação recolhida e mede, face ao habitual da PRÓPRIA conta (para uma conta grande não pesar mais),
 * o que faz render no setor: formato, gancho da primeira linha, tamanho da legenda, chamada à ação, hashtags,
 * se mostra o produto, dia e hora. Cada grupo é comparado com as restantes publicações (Mann-Whitney, `stats.ts`),
 * com o número de publicações e o grau de confiança. Ao lado, quanto a marca usa o mesmo, para dizer onde está a diferença.
 * Só dados recolhidos; sem amostra suficiente, nada aparece.
 */
import { scorePosts, type Scored } from "./outliers";
import { compareGroups, type Verdict } from "./stats";
import { nicheStems } from "./radar-shared";
import type { CompetitorPost } from "./types";

export type Dim = "Formato" | "Gancho" | "Legenda" | "Chamada à ação" | "Hashtags" | "Produto" | "Dia" | "Hora";
export const DIMS: Dim[] = ["Formato", "Gancho", "Legenda", "Chamada à ação", "Produto", "Hashtags", "Dia", "Hora"];

export interface Finding {
  dim: Dim; group: string;
  /** Mediana das publicações do grupo face ao habitual de cada conta, a dividir pela mediana de todas. */
  ratio: number; n: number; verdict: Verdict;
  /** Percentagem das publicações dos concorrentes e da marca neste grupo. */
  shareRivals: number; shareBrand: number | null;
  /** Até 3 publicações dos concorrentes deste grupo, as que mais renderam. */
  examples: Scored[];
}

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const FORMAT: Record<string, string> = { Video: "Vídeo ou Reel", Reel: "Vídeo ou Reel", Image: "Imagem", Sidecar: "Carrossel", Carousel: "Carrossel" };
const DAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const first = (c: string) => (c.split("\n").find((l) => l.trim()) ?? "").trim();

export function hookOf(caption: string): string {
  const l = first(caption);
  const f = fold(l);
  if (!l) return "Sem texto";
  if (/\b(passatempo|sorteio|giveaway|ganha[r]?|habilita-te)\b/.test(f)) return "Passatempo";
  if (/(\d+ ?%|desconto|promo|oferta|portes gratis|black friday|saldos)/.test(f)) return "Promoção";
  if (/\b(novo|nova|novidade|lancamento|chegou|chegaram|ja disponivel|acabad[oa] de)\b/.test(f)) return "Novidade";
  if (l.includes("?")) return "Pergunta";
  if (/^\p{Extended_Pictographic}/u.test(l)) return "Começa com emoji";
  if (/\b\d+\b/.test(f)) return "Com número";
  if (/^(descobre|conhece|experimenta|prova|aproveita|faz|junta|vem|celebra|partilha|guarda|sabias)/.test(f)) return "Convite direto";
  return "Afirmação";
}
export const lengthOf = (c: string) => { const n = c.trim().length; return n < 125 ? "Curta (até 125 caracteres)" : n <= 400 ? "Média (125 a 400)" : "Longa (mais de 400)"; };
export const ctaOf = (c: string) => /\b(comenta|comentem|deixa (nos|aqui)|partilha|guarda|marca (um|uma|quem|o teu|a tua)|link na bio|clica|encomenda|compra|visita|reserva|responde|diz-nos|conta-nos)\b/.test(fold(c)) ? "Com chamada à ação" : "Sem chamada à ação";
const tagsOf = (c: string) => { const n = (c.match(/#[\p{L}\p{N}_]+/gu) ?? []).length; return n === 0 ? "Sem hashtags" : n <= 3 ? "1 a 3 hashtags" : n <= 10 ? "4 a 10 hashtags" : "Mais de 10"; };
export const hourOf = (iso: string) => { const h = Number(new Date(iso).toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/Lisbon" })); return h < 6 ? "Madrugada" : h < 12 ? "Manhã" : h < 15 ? "Almoço (12h-15h)" : h < 19 ? "Tarde" : "Noite"; };
export const dayOf = (iso: string) => DAYS[new Date(new Date(iso).toLocaleString("en-US", { timeZone: "Europe/Lisbon" })).getDay()];

function groupOf(dim: Dim, p: CompetitorPost, stems: string[]): string {
  switch (dim) {
    case "Formato": return FORMAT[p.media_type] ?? (p.media_type || "Outro");
    case "Gancho": return hookOf(p.caption);
    case "Legenda": return lengthOf(p.caption);
    case "Chamada à ação": return ctaOf(p.caption);
    case "Hashtags": return tagsOf(p.caption);
    case "Produto": { if (!stems.length) return ""; const t = fold(p.caption).replace(/[^a-z0-9]/g, ""); return stems.some((s) => t.includes(s)) ? "Fala do produto" : "Não fala do produto"; }
    case "Dia": return dayOf(p.posted_at);
    case "Hora": return hourOf(p.posted_at);
  }
}

export interface PostAnalysis {
  findings: Finding[];
  /** O que rende acima do habitual com confiança (provável ou confirmado), do mais forte para o mais fraco. */
  works: Finding[];
  /** O que rende abaixo do habitual com confiança. */
  weak: Finding[];
  /** Publicações dos concorrentes com base de comparação (conta com 6 ou mais publicações). */
  n: number;
}

/**
 * @param rivals publicações dos concorrentes no período (com histórico para a mediana de cada conta)
 * @param brand publicações da marca no mesmo período (só para dizer quanto a marca usa cada grupo)
 * @param keywords núcleo e nicho das palavras-chave da marca (para "Fala do produto")
 */
export function analysePosts(rivals: CompetitorPost[], brand: CompetitorPost[], keywords: string[], inRange: (p: CompetitorPost) => boolean = () => true): PostAnalysis {
  const stems = nicheStems(keywords);
  const scored = scorePosts(rivals).filter((s) => s.ratio > 0 && inRange(s.post));
  const mine = brand.filter(inRange);
  const findings: Finding[] = [];
  for (const dim of DIMS) {
    const items = scored.map((s) => ({ key: groupOf(dim, s.post, stems), value: s.ratio, s })).filter((x) => x.key);
    if (!items.length) continue;
    for (const g of compareGroups(items)) {
      const inG = items.filter((x) => x.key === g.name);
      const brandIn = mine.filter((p) => groupOf(dim, p, stems) === g.name).length;
      findings.push({
        dim, group: g.name, ratio: g.ratio, n: g.n, verdict: g.verdict,
        shareRivals: inG.length / items.length, shareBrand: mine.length ? brandIn / mine.length : null,
        examples: inG.map((x) => x.s).sort((a, b) => b.ratio - a.ratio).slice(0, 3),
      });
    }
  }
  const sure = (f: Finding) => f.verdict !== "acaso" && f.n >= 4;
  const works = findings.filter((f) => sure(f) && f.ratio >= 1.15).sort((a, b) => b.ratio - a.ratio);
  const weak = findings.filter((f) => sure(f) && f.ratio <= 0.85).sort((a, b) => a.ratio - b.ratio);
  return { findings, works, weak, n: scored.length };
}

/** Frase com o que a marca faz face ao grupo (só com dados da marca). */
export function brandGap(f: Finding, brandName: string): string {
  if (f.shareBrand == null) return "";
  const b = Math.round(f.shareBrand * 100), r = Math.round(f.shareRivals * 100);
  if (f.ratio >= 1 && b + 10 < r) return `A ${brandName} usa em ${b}% das publicações; os concorrentes em ${r}%.`;
  if (f.ratio < 1 && b > r + 10) return `A ${brandName} usa em ${b}% das publicações, mais do que os concorrentes (${r}%).`;
  return `A ${brandName}: ${b}% das publicações · concorrentes: ${r}%.`;
}
