/**
 * Tendências: estado de cada sinal, temas sensíveis e sazonalidade (pedido da Cat a 21/12: auditar e melhorar a deteção).
 * Regras iguais para todas as marcas, só com dados recolhidos:
 * - Estado (ciclo de vida): compara a recolha de hoje com a anterior com pelo menos 3 dias. Sem recolha anterior não há estado.
 *   Os números semanais só se comparam entre recolhas diferentes (`at`), nunca com a repetição do mesmo número.
 *   Dois sinais têm estado sem esperar por histórico (Cat, 22/12): as pesquisas do Google Trends (últimas 4 semanas face às 4
 *   anteriores) e as hashtags do nicho nas publicações dos concorrentes (últimos 30 dias face aos 30 anteriores).
 *   Novo face à anterior = Emergente; variação de +15% ou mais = Em crescimento; -15% ou menos = Em declínio; entre os dois = Estável.
 * - Temas sensíveis (tragédias, crimes, saúde pública, recolhas de produtos, política, conflitos laborais): ficam visíveis para
 *   acompanhamento mas nunca entram nas oportunidades recomendadas (método das três verificações: adequação, segurança, momento).
 * - Sazonalidade: a curva de 12 meses do Google Trends dá o mês de maior procura e quanto falta para ele.
 */
import type { KwNet, RadarData } from "./radar-shared";
import { isNicheTag } from "./radar-shared";
import { kwFamilies } from "./keywords-shared";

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
  /** Palavra-chave que deu origem ao sinal, para equilibrar os produtos na lista. */
  k?: string;
}

const DAY = 86400000;
/**
 * Base de comparação: a recolha mais recente com pelo menos 3 dias de diferença, completada com recolhas mais antigas nas
 * partes que essa não tem (uma palavra nova, notícias) ou que são a repetição do número de hoje.
 */
export function baselineRadar(rows: { created_at: string; data: unknown }[]): RadarData | undefined {
  const [cur, ...rest] = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!cur) return undefined;
  const older = rest.filter((r) => Date.parse(cur.created_at) - Date.parse(r.created_at) >= 3 * DAY).slice(0, 30).map((r) => r.data as RadarData);
  if (!older.length) return undefined;
  const now = cur.data as RadarData;
  const networks = (now.networks ?? []).map((n): KwNet => {
    const past = older.map((d) => d.networks?.find((x) => x.k === n.k)).filter((x): x is KwNet => !!x);
    const pick = <F extends "instagram" | "tiktok" | "facebook">(f: F) => past.find((x) => x[f]?.at && x[f]!.at !== n[f]?.at)?.[f];
    return { k: n.k, tag: n.tag, pinterest: [], youtube: [], instagram: pick("instagram"), tiktok: pick("tiktok"), facebook: pick("facebook"), google: past.find((x) => x.google)?.google };
  });
  return { ...older[0], networks, news: older.find((d) => d.news)?.news };
}

/** Interesse no Google Trends: média das últimas 4 semanas face às 4 anteriores. Com pouca procura não há variação fiável. */
export function demandChange(timeline: { value: number }[]): { now: number; before: number } | null {
  if (timeline.length < 20) return null;
  const avg = (l: { value: number }[]) => l.reduce((a, p) => a + p.value, 0) / l.length;
  const now = Math.round(avg(timeline.slice(-4))), before = Math.round(avg(timeline.slice(-8, -4)));
  return Math.max(now, before) >= 5 ? { now, before } : null;
}

/**
 * Hashtags do nicho nas publicações dos concorrentes: peso nos últimos 30 dias face aos 30 anteriores. Conta-se a parte das
 * publicações que usa a hashtag, e só de contas com publicações nos dois períodos, para uma conta nova não parecer crescimento.
 */
export function rivalTagSignals(posts: { competitor_id: string; caption: string; posted_at: string }[], stems: string[], brandName: string): Signal[] {
  if (!stems.length) return [];
  const age = (p: { posted_at: string }) => ageDays(p.posted_at) ?? 999;
  const inA = posts.filter((p) => age(p) < 30), inB = posts.filter((p) => age(p) >= 30 && age(p) < 60);
  const both = new Set(inA.map((p) => p.competitor_id).filter((id) => inB.some((p) => p.competitor_id === id)));
  const A = inA.filter((p) => both.has(p.competitor_id)), B = inB.filter((p) => both.has(p.competitor_id));
  if (A.length < 10 || B.length < 10) return [];
  const count = (l: typeof posts) => { const m = new Map<string, number>(); for (const p of l) for (const h of new Set((p.caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((x) => x.slice(1).toLowerCase()))) if (isNicheTag(h, stems, brandName)) m.set(h, (m.get(h) ?? 0) + 1); return m; };
  const ca = count(A), cb = count(B);
  return [...new Set([...ca.keys(), ...cb.keys()])].filter((h) => (ca.get(h) ?? 0) + (cb.get(h) ?? 0) >= 4).map((h): Signal => {
    const a = ca.get(h) ?? 0, b = cb.get(h) ?? 0;
    const change = b ? Math.round(((a / A.length) / (b / B.length) - 1) * 100) : null;
    return { id: `rt-${h}`, label: `#${h}`, source: "Instagram", metric: `Publicações dos concorrentes em 30 dias (${b} nos 30 anteriores)`, value: a, prev: b, change, stage: b === 0 ? "emergente" : change! >= 15 ? "crescimento" : change! <= -15 ? "declinio" : "estavel", url: `https://www.instagram.com/explore/tags/${encodeURIComponent(h)}/`, sensitive: isSensitive(h), k: h };
  });
}

export interface SignalExtra { rising?: { query: string; value: string; term: string }[]; trends?: { term: string; timeline: { value: number }[] }[]; tags?: Signal[] }
/**
 * Sinais do nicho com número e estado: hashtags, vídeos do TikTok, anúncios ativos, procura no Google Trends,
 * hashtags dos concorrentes, pesquisas do Google (novas face à recolha anterior) e notícias.
 */
export function radarSignals(cur: RadarData, prev?: RadarData, { rising = [], trends = [], tags = [] }: SignalExtra = {}): Signal[] {
  const out: Signal[] = [];
  const old = new Map((prev?.networks ?? []).map((n) => [n.k, n]));
  for (const t of trends) {
    const d = demandChange(t.timeline);
    if (d) out.push({ id: `gd-${t.term}`, label: t.term, source: "Google", metric: "Interesse de pesquisa (0 a 100), últimas 4 semanas face às 4 anteriores", value: d.now, prev: d.before, change: changeOf(d.now, d.before), stage: stageOf(d.now, d.before), sensitive: isSensitive(t.term), k: t.term });
  }
  out.push(...tags);
  // Só se comparam números de recolhas diferentes: os semanais repetem-se nos outros dias.
  const cmp = <T extends { at?: string }>(c: T, p: T | undefined): T | undefined => (p && c.at && p.at && c.at !== p.at ? p : undefined);
  for (const n of cur.networks ?? []) {
    const p = old.get(n.k);
    if (n.instagram?.posts != null) out.push(sig(`ig-${n.tag}`, `#${n.tag}`, "Instagram", "Publicações com a hashtag", n.instagram.posts, cmp(n.instagram, p?.instagram)?.posts, n.instagram.url, n.k));
    if (n.tiktok?.topViews != null) out.push(sig(`tt-${n.tag}`, `#${n.tag}`, "TikTok", "Visualizações do vídeo principal", n.tiktok.topViews, cmp(n.tiktok, p?.tiktok)?.topViews, n.tiktok.url, n.k));
    if (n.facebook) { const o = cmp(n.facebook, p?.facebook); out.push(sig(`fb-${n.k}`, n.k, "Facebook", "Anúncios ativos com a palavra", n.facebook.capped ? 10 : n.facebook.ads, o ? (o.capped ? 10 : o.ads) : null, n.facebook.url, n.k)); }
    const before = new Set([...(p?.google?.questions ?? []), ...(p?.google?.searches ?? [])].map(fold));
    for (const q of [...(n.google?.questions ?? []).slice(0, 3), ...(n.google?.searches ?? []).slice(0, 3)]) {
      out.push({ id: `g-${q}`, label: q, source: "Google", metric: `Pesquisa sugerida com "${n.k}"`, value: null, prev: null, change: null, stage: p?.google ? (before.has(fold(q)) ? "estavel" : "emergente") : null, sensitive: isSensitive(q), k: n.k });
    }
  }
  for (const r of rising) {
    const v = /^\d+$/.test(r.value) ? Number(r.value) : null;
    // O Google Trends dá o crescimento da pesquisa no período (ou "Breakout", mais de 5000%): é o estado, não a variação face à recolha.
    out.push({ id: `gt-${r.query}`, label: r.query, source: "Google", metric: `Em ascensão no Google Trends com "${r.term}", ${v == null ? "crescimento acentuado" : `+${v.toLocaleString("pt-PT")}%`}`, value: null, prev: null, change: null, stage: v == null ? "emergente" : v >= 15 ? "crescimento" : "estavel", sensitive: isSensitive(r.query), k: r.term });
  }
  const seen = new Set((prev?.news ?? []).map((x) => x.url));
  for (const x of cur.news ?? []) out.push({ id: `n-${x.url}`, label: x.title, source: "Imprensa", metric: x.source ? `${x.source}, ${ageLabel(x.date).toLowerCase()}` : ageLabel(x.date), value: null, prev: null, change: null, stage: prev?.news ? (seen.has(x.url) ? "estavel" : "emergente") : null, url: x.url, sensitive: x.sensitive || isSensitive(x.title), k: x.k });
  // Sem duplicados (a mesma pesquisa pode vir de duas palavras-chave).
  return out.filter((s, i, a) => a.findIndex((y) => y.id === s.id) === i);
}
function sig(id: string, label: string, source: string, metric: string, value: number | null, prev: number | null | undefined, url: string | undefined, k: string): Signal {
  return { id, label, source, metric, value, prev: prev ?? null, change: changeOf(value, prev), stage: stageOf(value, prev), url, sensitive: isSensitive(label), k };
}

/** Alterna produtos e fontes: escolhe sempre o próximo sinal do produto e da fonte menos mostrados até aí; em empate, a ordem recebida. */
export function spreadSignals(list: Signal[]): Signal[] {
  const fam = new Map<string, string>();
  kwFamilies([...new Set(list.map((s) => s.k ?? "").filter(Boolean))]).forEach((f) => f.forEach((k) => fam.set(k, f[0])));
  const used = new Map<string, number>(), left = [...list], out: Signal[] = [];
  const cost = (s: Signal) => (used.get(`k:${fam.get(s.k ?? "") ?? ""}`) ?? 0) * 2 + (used.get(`s:${s.source}`) ?? 0);
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (cost(left[i]) < cost(left[best])) best = i;
    const [s] = left.splice(best, 1);
    for (const key of [`k:${fam.get(s.k ?? "") ?? ""}`, `s:${s.source}`]) used.set(key, (used.get(key) ?? 0) + 1);
    out.push(s);
  }
  return out;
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
