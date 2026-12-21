/**
 * Tendências: estado de cada sinal, temas sensíveis e sazonalidade (pedido da Cat a 21/12: auditar e melhorar a deteção).
 * Regras iguais para todas as marcas, só com dados recolhidos:
 * - Estado (ciclo de vida): compara a recolha de hoje com a anterior com pelo menos 3 dias. Sem recolha anterior não há estado.
 *   Novo face à anterior = Emergente; variação de +15% ou mais = Em crescimento; -15% ou menos = Em declínio; entre os dois = Estável.
 * - Temas sensíveis (tragédias, crimes, saúde pública, recolhas de produtos, política, conflitos laborais): ficam visíveis para
 *   acompanhamento mas nunca entram nas oportunidades recomendadas (método das três verificações: adequação, segurança, momento).
 * - Sazonalidade: a curva de 12 meses do Google Trends dá o mês de maior procura e quanto falta para ele.
 */
import type { RadarData } from "./radar-shared";

export type Stage = "emergente" | "crescimento" | "estavel" | "declinio";
export const STAGE_LABEL: Record<Stage, string> = { emergente: "Emergente", crescimento: "Em crescimento", estavel: "Estável", declinio: "Em declínio" };
/** Ordem de prioridade para a equipa: primeiro o que está a começar, por fim o que está a perder força. */
export const STAGE_ORDER: Stage[] = ["emergente", "crescimento", "estavel", "declinio"];

export function stageOf(cur: number | null | undefined, prev: number | null | undefined): Stage | null {
  if (cur == null) return null;
  if (prev == null) return null;
  if (prev <= 0) return cur > 0 ? "crescimento" : "estavel";
  const ch = (cur - prev) / prev;
  return ch >= 0.15 ? "crescimento" : ch <= -0.15 ? "declinio" : "estavel";
}
export const changeOf = (cur: number | null | undefined, prev: number | null | undefined): number | null =>
  cur == null || prev == null || prev <= 0 ? null : Math.round(((cur - prev) / prev) * 100);

/* ---------- Temas sensíveis ---------- */
const SENSITIVE = [
  "morte", "morre", "morreu", "morreram", "mort[ao]s?", "obito", "falec", "luto", "vitima", "tragedia", "acidente", "incendio", "cheia", "inundac", "sismo", "tempestade",
  "crime", "assalto", "homicid", "violenc", "detid", "julgament", "tribunal", "fraude", "burla", "policia",
  "surto", "intoxica", "listeria", "salmonel", "botulism", "contamina", "recolha", "retirad[oa]s? do mercado", "asae", "apreend", "doenca", "hospital", "cancro",
  "guerra", "ataque", "atentado", "conflito", "eleic", "partido", "governo", "ministr", "parlament", "greve", "manifestac", "protesto", "sindicat", "despedim", "insolven", "falencia",
];
const SENSITIVE_RE = new RegExp(`(^|[^a-z])(${SENSITIVE.join("|")})`, "i");
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Tema que uma marca não deve aproveitar para conteúdo (acompanha-se, não se publica sobre ele). */
export const isSensitive = (text: string) => SENSITIVE_RE.test(fold(text));

/* ---------- Frescura ---------- */
export function ageDays(date?: string): number | null {
  if (!date) return null;
  const t = /^\d{9,10}$/.test(date) ? Number(date) * 1000 : Date.parse(date);
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((Date.now() - t) / 86400000));
}
export function ageLabel(date?: string): string {
  const d = ageDays(date);
  if (d == null) return "";
  if (d === 0) return "Hoje";
  if (d === 1) return "Há 1 dia";
  if (d < 7) return `Há ${d} dias`;
  if (d < 14) return "Há 1 semana";
  if (d < 60) return `Há ${Math.floor(d / 7)} semanas`;
  return `Há ${Math.floor(d / 30)} meses`;
}

/* ---------- Sinais do nicho ---------- */
export interface Signal {
  id: string;
  label: string;
  /** Rede ou fonte: Instagram, TikTok, Facebook, Google, Imprensa. */
  source: string;
  /** O que o número mede. */
  metric: string;
  value: number | null;
  prev: number | null;
  change: number | null;
  stage: Stage | null;
  url?: string;
  sensitive: boolean;
}

/** Recolha anterior para comparar: a mais recente com pelo menos 3 dias de diferença. Sem ela, os sinais ficam sem estado. */
export function baseline<T extends { created_at: string }>(rows: T[]): T | undefined {
  if (rows.length < 2) return undefined;
  const [cur, ...rest] = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const t = Date.parse(cur.created_at);
  return rest.find((r) => t - Date.parse(r.created_at) >= 3 * 86400000);
}

/**
 * Sinais do nicho com número e estado: volume das hashtags no Instagram, visualizações do vídeo de topo no TikTok,
 * anúncios ativos com a palavra, pesquisas do Google (novas face à recolha anterior) e notícias.
 */
export function radarSignals(cur: RadarData, prev?: RadarData, rising: { query: string; value: string; term: string }[] = []): Signal[] {
  const out: Signal[] = [];
  const old = new Map((prev?.networks ?? []).map((n) => [n.k, n]));
  for (const n of cur.networks ?? []) {
    const p = old.get(n.k);
    if (n.instagram?.posts != null) out.push(sig(`ig-${n.tag}`, `#${n.tag}`, "Instagram", "Publicações com a hashtag", n.instagram.posts, p?.instagram?.posts, n.instagram.url));
    if (n.tiktok?.topViews != null) out.push(sig(`tt-${n.tag}`, `#${n.tag}`, "TikTok", "Visualizações do vídeo principal", n.tiktok.topViews, p?.tiktok?.topViews, n.tiktok.url));
    if (n.facebook) out.push(sig(`fb-${n.k}`, n.k, "Facebook", "Anúncios ativos com a palavra", n.facebook.capped ? 10 : n.facebook.ads, p?.facebook ? (p.facebook.capped ? 10 : p.facebook.ads) : null, n.facebook.url));
    const before = new Set([...(p?.google?.questions ?? []), ...(p?.google?.searches ?? [])].map(fold));
    for (const q of [...(n.google?.questions ?? []), ...(n.google?.searches ?? [])].slice(0, 6)) {
      const s: Signal = { id: `g-${q}`, label: q, source: "Google", metric: `Pesquisa sugerida com "${n.k}"`, value: null, prev: null, change: null, stage: p?.google ? (before.has(fold(q)) ? "estavel" : "emergente") : null, sensitive: isSensitive(q) };
      out.push(s);
    }
  }
  for (const r of rising) {
    const v = /^\d+$/.test(r.value) ? Number(r.value) : null;
    // O Google Trends dá o crescimento da pesquisa no período (ou "Breakout", mais de 5000%): é o estado, não a variação face à recolha.
    out.push({ id: `gt-${r.query}`, label: r.query, source: "Google", metric: `Em ascensão no Google Trends com "${r.term}", ${v == null ? "crescimento acentuado" : `+${v.toLocaleString("pt-PT")}%`}`, value: null, prev: null, change: null, stage: v == null ? "emergente" : v >= 15 ? "crescimento" : "estavel", sensitive: isSensitive(r.query) });
  }
  const seen = new Set((prev?.news ?? []).map((x) => x.url));
  for (const x of cur.news ?? []) out.push({ id: `n-${x.url}`, label: x.title, source: "Imprensa", metric: x.source ? `${x.source}, ${ageLabel(x.date).toLowerCase()}` : ageLabel(x.date), value: null, prev: null, change: null, stage: prev?.news ? (seen.has(x.url) ? "estavel" : "emergente") : null, url: x.url, sensitive: x.sensitive || isSensitive(x.title) });
  // Sem duplicados (a mesma pesquisa pode vir de duas palavras-chave).
  return out.filter((s, i, a) => a.findIndex((y) => y.id === s.id) === i);
}
function sig(id: string, label: string, source: string, metric: string, value: number | null, prev: number | null | undefined, url?: string): Signal {
  return { id, label, source, metric, value, prev: prev ?? null, change: changeOf(value, prev), stage: stageOf(value, prev), url, sensitive: isSensitive(label) };
}

/* ---------- Sazonalidade (Google Trends, 12 meses) ---------- */
export const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export interface Season {
  term: string;
  /** Média por mês (0 a 100), de janeiro a dezembro; null sem pontos nesse mês. */
  months: (number | null)[];
  peak: number;
  low: number;
  /** Semanas até ao início do mês de maior procura (0 = já estamos nele). */
  weeksToPeak: number;
  /** Interesse das últimas 4 semanas face à média dos 12 meses, em %. */
  vsAvg: number | null;
  /** Data limite sugerida para ter o conteúdo pronto: 2 semanas antes do pico. */
  prepareBy: string | null;
}

export function seasonOf(term: string, timeline: { date: string; value: number }[], now = new Date()): Season | null {
  if (timeline.length < 20) return null;
  const by: number[][] = Array.from({ length: 12 }, () => []);
  for (const p of timeline) { const m = Number(p.date.slice(5, 7)) - 1; if (m >= 0 && m < 12) by[m].push(p.value); }
  const months = by.map((l) => (l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null));
  const valid = months.map((v, i) => [v ?? -1, i] as const).filter(([v]) => v >= 0);
  if (!valid.length) return null;
  const peak = valid.reduce((a, b) => (b[0] > a[0] ? b : a))[1];
  const low = valid.reduce((a, b) => (b[0] < a[0] ? b : a))[1];
  const cm = now.getMonth();
  const peakStart = new Date(now.getFullYear() + (peak < cm ? 1 : 0), peak, 1);
  const weeksToPeak = peak === cm ? 0 : Math.max(0, Math.round((peakStart.getTime() - now.getTime()) / (7 * 86400000)));
  const avg = timeline.reduce((a, p) => a + p.value, 0) / timeline.length;
  const last = timeline.slice(-4);
  const recent = last.reduce((a, p) => a + p.value, 0) / last.length;
  const prep = peak === cm ? null : new Date(peakStart.getTime() - 14 * 86400000);
  return { term, months, peak, low, weeksToPeak, vsAvg: avg > 0 ? Math.round(((recent - avg) / avg) * 100) : null, prepareBy: prep ? prep.toISOString().slice(0, 10) : null };
}
