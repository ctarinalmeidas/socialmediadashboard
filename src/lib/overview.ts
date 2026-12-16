/**
 * Contas da Visão geral, calculadas só com dados guardados (calendário e publicações públicas
 * recolhidas na auditoria da manhã). Sem dados suficientes devolvem listas vazias: nunca se inventa um número.
 * Usado no cliente (Visão geral) e no servidor (leitura da manhã, para o modelo partir dos mesmos números).
 */
import type { Brand, Competitor, CompetitorPost, Post } from "./types";
import { isRival } from "./handles";
import { scorePosts, type Scored } from "./outliers";
import { median, themePoints } from "./strategy";
import { analyse, change, insights } from "./analytics";
import { publicAsPosts } from "./public-posts";
import type { Stat } from "./types";

const DAY = 86400000;
const since = (days: number) => new Date(Date.now() - days * DAY).toISOString();

/* ---------------- Ponto de situação ---------------- */

export const DONE: Post["status"][] = ["Aprovado", "Agendado", "Publicado"];
export const IN_PROD: Post["status"][] = ["Briefing", "Em produção", "Revisão interna", "Alterações pedidas"];

export function isLate(p: Post, today: string) {
  const open = !DONE.includes(p.status) && p.status !== "Rejeitado";
  if (!open) return false;
  if (p.due && p.due < today && ["Ideia", "Briefing", "Em produção", "Revisão interna", "Alterações pedidas"].includes(p.status)) return true;
  if (p.approve_by && p.approve_by < today && p.status === "Para aprovação") return true;
  return !!p.date && p.date < today && p.status !== "Ideia";
}

export function situation(posts: Post[], today: string) {
  const month = today.slice(0, 7);
  const inMonth = posts.filter((p) => p.date?.startsWith(month) && p.status !== "Ideia" && p.status !== "Rejeitado");
  return {
    planned: inMonth.length,
    done: inMonth.filter((p) => DONE.includes(p.status)),
    waiting: posts.filter((p) => p.status === "Para aprovação"),
    production: posts.filter((p) => IN_PROD.includes(p.status)),
    late: posts.filter((p) => isLate(p, today)),
  };
}

/* ---------------- Ao rubro no setor (só outras marcas) ---------------- */

export interface FormatHeat { name: string; ratio: number; n: number }
export interface SectorHeat { days: number; formats: FormatHeat[]; top: Scored[]; accounts: number }

/**
 * Benchmark: as publicações MAIS POPULARES (mais interações) de outras marcas nos últimos dias (pedido da Cat a 16/12:
 * sem filtro de "acima do habitual"). Começa nos 7 dias e só alarga para 14 ou 30 quando a semana tem menos de 6.
 * No máximo 2 por conta, para não ser só uma marca. A própria marca fica sempre de fora.
 */
export function sectorHeat(competitors: Competitor[], posts: CompetitorPost[], brandId: string): SectorHeat {
  const rivals = new Set(competitors.filter((c) => c.brand_id === brandId && isRival(c)).map((c) => c.id));
  const scored = scorePosts(posts.filter((p) => p.brand_id === brandId && rivals.has(p.competitor_id) && !p.competitor_id.startsWith("self-")));
  const pick = (list: Scored[]) => {
    const per = new Map<string, number>(), out: Scored[] = [];
    for (const s of [...list].sort((a, b) => b.total - a.total)) {
      if (out.length >= 6 || (per.get(s.post.competitor_id) ?? 0) >= 2) continue;
      per.set(s.post.competitor_id, (per.get(s.post.competitor_id) ?? 0) + 1); out.push(s);
    }
    return out;
  };
  let best: SectorHeat = { days: 30, formats: [], top: [], accounts: 0 };
  for (const days of [7, 14, 30]) {
    const recent = scored.filter((s) => s.total > 0 && s.post.posted_at >= since(days));
    if (!recent.length) continue;
    const by = new Map<string, number[]>();
    for (const s of recent.filter((x) => x.ratio > 0)) by.set(s.post.media_type || "Publicação", [...(by.get(s.post.media_type || "Publicação") ?? []), s.ratio]);
    const formats = [...by.entries()].filter(([, v]) => v.length >= 2).map(([name, v]) => ({ name, ratio: median(v), n: v.length })).sort((a, b) => b.ratio - a.ratio);
    best = { days, formats, top: pick(recent), accounts: new Set(recent.map((s) => s.post.competitor_id)).size };
    if (best.top.length >= 6) break;
  }
  return best;
}

/** Porque é que o setor ainda não tem leitura: concorrentes, quantos têm redes e quantas publicações há. */
export function sectorStatus(competitors: Competitor[], posts: CompetitorPost[], brandId: string) {
  const rivals = competitors.filter((c) => c.brand_id === brandId && (c.kind === "concorrente" || c.kind === "pendente"));
  const withSocial = rivals.filter(isRival);
  const ids = new Set(rivals.map((c) => c.id));
  const recent = posts.filter((p) => ids.has(p.competitor_id) && p.posted_at >= since(30)).length;
  return { rivals: rivals.length, withSocial: withSocial.length, recent };
}

/* ---------------- Diagnóstico: os mesmos números da Analítica (30 dias face aos 30 anteriores) ---------------- */

export function diagnosis(brand: Brand, db: { posts: Post[]; competitor_posts: CompetitorPost[]; stats: Stat[] }, todayIso: string) {
  const all = [...db.posts, ...publicAsPosts(db.competitor_posts, brand.id, db.posts)];
  const from = new Date(Date.parse(`${todayIso}T12:00:00Z`) - 29 * DAY).toISOString().slice(0, 10);
  const a = analyse(all, db.stats, { brandId: brand.id, from, to: todayIso });
  const ins = insights(a, brand);
  const fPrev = a.followers.growth !== null ? a.followers.now - a.followers.growth : null;
  const kpis = [
    { label: "Interações", value: a.cur.length ? a.now.interactions : null, chg: change(a.now.interactions, a.before.interactions) },
    { label: "Taxa de interação", value: a.now.eng, pct: true, chg: change(a.now.eng, a.before.eng) },
    { label: "Publicações", value: a.cur.length ? a.now.posts : null, chg: change(a.now.posts, a.before.posts) },
    { label: "Seguidores", value: a.followers.now || null, chg: fPrev ? ((a.followers.growth ?? 0) / fPrev) * 100 : null },
  ];
  // A leitura é a mesma da Analítica (insights), para os dois ecrãs dizerem o mesmo.
  // As melhores publicações do período, face à mediana de interações do mesmo período.
  const inter = (p: Post) => (p.likes ?? 0) + (p.comments ?? 0) + (p.saves ?? 0) + (p.shares ?? 0);
  const vals = a.cur.map(inter).sort((x, y) => x - y);
  const med = vals.length ? (vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2) : 0;
  const top = [...a.cur].sort((x, y) => inter(y) - inter(x)).slice(0, 4).map((p) => ({ post: p, interactions: inter(p), ratio: med > 0 ? inter(p) / med : null }));
  // Recomendação e o que a justifica, só com números calculados aqui (mesmos testes da Analítica).
  const t = a.tests;
  const vp = (v: string) => (v === "confirmado" ? "diferença confirmada" : v === "provavel" ? "diferença provável" : "pode ser acaso");
  const hiF = t.formats.find((x) => x.ratio >= 1.2), loF = [...t.formats].reverse().find((x) => x.ratio <= 0.8);
  const hiP = t.pillars.find((x) => x.ratio >= 1.2 && x.name !== "Sem pilar"), loP = [...t.pillars].reverse().find((x) => x.ratio <= 0.8 && x.name !== "Sem pilar");
  const basis: string[] = [];
  if (hiF) basis.push(`${hiF.name}: ${times(hiF.ratio)} a mediana das restantes publicações (${hiF.n} publicações, ${vp(hiF.verdict)}).`);
  if (loF) basis.push(`${loF.name}: ${times(loF.ratio)} a mediana das restantes publicações (${loF.n} publicações, ${vp(loF.verdict)}).`);
  if (hiP) basis.push(`Pilar ${hiP.name}: ${times(hiP.ratio)} a mediana (${hiP.n} publicações, ${vp(hiP.verdict)}).`);
  if (loP) basis.push(`Pilar ${loP.name}: ${times(loP.ratio)} a mediana (${loP.n} publicações, ${vp(loP.verdict)}).`);
  if (top[0]?.ratio) basis.push(`Melhor publicação: “${top[0].post.title || top[0].post.format}”, ${fmtInt(top[0].interactions)} interações, ${times(top[0].ratio)} a mediana do período (${fmtInt(med)}).`);
  if (t.trend && t.trend.verdict !== "acaso") basis.push(`Interações por publicação ${t.trend.weekly >= 0 ? "a subir" : "a descer"} ${Math.abs(Math.round(t.trend.weekly))}% por semana (${t.trend.n} publicações, ${vp(t.trend.verdict)}).`);
  const PL: Record<string, string> = { Reel: "reels", Carrossel: "carrosséis", "Imagem única": "imagens únicas", Imagem: "imagens", Stories: "stories", Story: "stories", Vídeo: "vídeos" };
  const lc = (x: string) => PL[x] ?? x.toLowerCase();
  const recTitle = hiF && loF ? `Trocar parte de ${lc(loF.name)} por ${lc(hiF.name)}`
    : hiF ? `Dar mais espaço a ${lc(hiF.name)}`
    : hiP ? `Reforçar o pilar ${hiP.name}`
    : loF ? `Rever a abordagem de ${lc(loF.name)}`
    : ins.next[0]?.replace(/\.$/, "") ?? "";
  const formatCount: Record<string, number> = {};
  for (const p of a.cur) formatCount[p.format] = (formatCount[p.format] ?? 0) + 1;
  return { median: med, tests: a.tests, formatCount, posts: a.cur.length, kpis, has: a.cur.length > 0, summary: ins.summary, lines: { well: ins.well, bad: ins.bad, next: ins.next }, top, rec: recTitle ? { title: recTitle, basis } : null, facts: [basis.join(" "), kpis.map((k) => k.value ?? "").join(" "), String(a.cur.length)].join(" ") };
}

const fmtInt = (n: number) => Math.round(n).toLocaleString("pt-PT");

/** Só deixa passar frases cujos números existem nos dados dados (para o texto do modelo nunca trazer números inventados). */
export function verified(text: string, facts: string): string {
  const nums = (x: string) => (x.replace(/(\d)[.\s\u00a0\u202f](\d{3})/g, "$1$2").match(/\d+(?:,\d+)?/g) ?? []);
  const ok = new Set(nums(facts.replace(/(\d)\.(\d)/g, "$1,$2")));
  return text.split(/(?<=[.!?])\s+/).filter((s) => nums(s).every((n) => ok.has(n))).join(" ").trim();
}

/* ---------------- Na marca: o que funciona e o que não ---------------- */

export interface WorkRow { label: string; ratio: number; n: number }

const FORMAT_LABEL: Record<string, string> = { Reel: "Reels", Carrossel: "Carrosséis", Imagem: "Imagem única", Vídeo: "Vídeos" };

/** Publicações públicas da marca (60 dias) agrupadas por tipo de conteúdo (formato e tema; nunca hora nem dia, pedido da Cat); mediana de cada grupo face à da conta. */
export function brandWorks(brand: Brand, db: { competitors: Competitor[]; competitor_posts: CompetitorPost[]; posts: Post[] }) {
  const own = scorePosts(db.competitor_posts.filter((p) => p.brand_id === brand.id && p.competitor_id === `self-${brand.id}`))
    .filter((s) => s.ratio > 0 && s.post.posted_at >= since(60));
  const groups = new Map<string, number[]>();
  const add = (k: string, r: number) => groups.set(k, [...(groups.get(k) ?? []), r]);
  for (const s of own) {
    add(FORMAT_LABEL[s.post.media_type] ?? s.post.media_type ?? "Outras", s.ratio);
  }
  const rows: WorkRow[] = [...groups.entries()].filter(([, v]) => v.length >= 3).map(([label, v]) => ({ label, ratio: median(v), n: v.length }));
  for (const t of themePoints(db, brand)) if (t.mineResponse !== null && t.count >= 3) rows.push({ label: `Tema ${t.theme.name}`, ratio: t.mineResponse, n: t.count });
  return {
    posts: own.length,
    good: rows.filter((r) => r.ratio >= 1.2).sort((a, b) => b.ratio - a.ratio).slice(0, 3),
    bad: rows.filter((r) => r.ratio <= 0.8).sort((a, b) => a.ratio - b.ratio).slice(0, 3),
  };
}

export const times = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;


/** O formato de uma publicação recolhida no nome usado nas publicações da marca. */
export const BRAND_FORMAT: Record<string, string> = { Imagem: "Imagem única", "Imagem única": "Imagem única", Carrossel: "Carrossel", Reel: "Reel", Vídeo: "Reel", Story: "Stories", Stories: "Stories" };
