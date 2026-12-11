/**
 * Relatórios por período. Tudo o que aqui se escreve vem dos números registados:
 * nada é inventado. Sem dados, o relatório diz isso mesmo.
 */
import { addDays, dayMonth, uid } from "./format";
import { avgEngagement, engagement, fmt, followersAt, hasResults, num, pct } from "./metrics";
import type { Brand, Post, Report, ReportKpi, ReportTop, Stat } from "./types";

export const PRESETS = [
  { v: "semana", label: "Última semana", days: 7 },
  { v: "mes", label: "Último mês", days: 30 },
] as const;

function deltaOf(now: number, then: number): Pick<ReportKpi, "delta" | "up"> {
  if (!then) return { delta: "", up: null };
  const d = ((now - then) / then) * 100;
  if (Math.abs(d) < 1) return { delta: "igual", up: null };
  return { delta: `${d >= 0 ? "+" : ""}${d.toLocaleString("pt-PT", { maximumFractionDigits: 0 })}%`, up: d >= 0 };
}

const days = (from: string, to: string) => Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1;

export interface ReportNumbers {
  kpis: ReportKpi[];
  top: ReportTop[];
  cur: Post[];
  prev: Post[];
  byFormat: { name: string; n: number; eng: number | null }[];
  byPillar: { name: string; n: number; eng: number | null }[];
  followers: { now: number; then: number };
}

export function reportNumbers(brandId: string, posts: Post[], stats: Stat[], from: string, to: string): ReportNumbers {
  const len = days(from, to);
  const pTo = addDays(from, -1), pFrom = addDays(from, -len);
  const mine = posts.filter((p) => p.brand_id === brandId && hasResults(p));
  const cur = mine.filter((p) => p.date >= from && p.date <= to);
  const prev = mine.filter((p) => p.date >= pFrom && p.date <= pTo);
  const st = stats.filter((s) => s.brand_id === brandId);
  const sum = (l: Post[], k: keyof Post) => l.reduce((a, p) => a + num(p[k]), 0);
  const eNow = avgEngagement(cur), ePrev = avgEngagement(prev);
  const fNow = followersAt(st, to), fThen = followersAt(st, pTo), fPrev = followersAt(st, addDays(pFrom, -1));
  const kpis: ReportKpi[] = [
    { label: "Publicações", value: String(cur.length), ...deltaOf(cur.length, prev.length) },
    { label: "Alcance", value: fmt(sum(cur, "reach")), ...deltaOf(sum(cur, "reach"), sum(prev, "reach")) },
    { label: "Visualizações", value: fmt(sum(cur, "views")), ...deltaOf(sum(cur, "views"), sum(prev, "views")) },
    { label: "Interação média", value: eNow === null ? "–" : pct(eNow), ...(eNow !== null && ePrev !== null ? deltaOf(eNow, ePrev) : { delta: "", up: null }) },
  ];
  if (fNow) kpis.push({ label: "Novos seguidores", value: fThen ? `${fNow - fThen >= 0 ? "+" : ""}${fmt(fNow - fThen)}` : fmt(fNow), ...(fThen && fPrev ? deltaOf(fNow - fThen, fThen - fPrev) : { delta: "", up: null }) });
  const top: ReportTop[] = [...cur]
    .sort((a, b) => (engagement(b) ?? 0) * Math.sqrt(num(b.reach) || 1) - (engagement(a) ?? 0) * Math.sqrt(num(a.reach) || 1))
    .slice(0, 3)
    .map((p) => ({ title: p.title, date: p.date, format: p.format, reach: p.reach, engagement: engagement(p) }));
  const group = (key: (p: Post) => string) => {
    const m = new Map<string, Post[]>();
    for (const p of cur) { const k = key(p) || "Sem pilar"; m.set(k, [...(m.get(k) ?? []), p]); }
    return [...m.entries()].map(([name, l]) => ({ name, n: l.length, eng: avgEngagement(l) })).sort((a, b) => (b.eng ?? 0) - (a.eng ?? 0));
  };
  return { kpis, top, cur, prev, byFormat: group((p) => p.format), byPillar: group((p) => p.pillar), followers: { now: fNow, then: fThen } };
}

/** Primeira leitura automática, só com factos. A equipa revê e escreve por cima (ou pede ao Claude). */
export function draftText(brand: Brand | undefined, n: ReportNumbers): Pick<Report, "going_well" | "going_badly" | "next_steps"> {
  if (n.cur.length === 0)
    return { going_well: "", going_badly: "Não há resultados registados neste período.", next_steps: "Registar os resultados das publicações para o próximo relatório." };
  const well: string[] = [], bad: string[] = [], next: string[] = [];
  for (const k of n.kpis) {
    if (k.up === true) well.push(`${k.label}: ${k.value} (${k.delta} face ao período anterior).`);
    if (k.up === false) bad.push(`${k.label}: ${k.value} (${k.delta} face ao período anterior).`);
  }
  const fmts = n.byFormat.filter((f) => f.eng !== null);
  if (fmts.length > 1) {
    const b = fmts[0], w = fmts[fmts.length - 1];
    well.push(`${b.name} foi o formato com mais interação (${pct(b.eng!)} em média, ${b.n} ${b.n === 1 ? "publicação" : "publicações"}).`);
    bad.push(`${w.name} ficou abaixo (${pct(w.eng!)} em média).`);
    next.push(`Dar mais espaço a ${b.name.toLowerCase()} no próximo período.`);
  }
  const pil = n.byPillar.filter((f) => f.eng !== null && f.name !== "Sem pilar");
  if (pil.length > 1) {
    well.push(`O pilar “${pil[0].name}” foi o que mais resultou.`);
    bad.push(`O pilar “${pil[pil.length - 1].name}” teve a interação mais baixa.`);
    next.push(`Rever a abordagem do pilar “${pil[pil.length - 1].name}”.`);
  }
  const planned = brand?.pillars ?? [];
  const missing = planned.filter((p) => !n.cur.some((x) => x.pillar === p));
  if (missing.length) bad.push(`Pilares da estratégia sem publicações neste período: ${missing.join(", ")}.`);
  if (n.top[0]) well.push(`Melhor publicação: “${n.top[0].title}” (${dayMonth(n.top[0].date)}).`);
  const comments = n.cur.reduce((a, p) => a + num(p.comments), 0);
  const likes = n.cur.reduce((a, p) => a + num(p.likes), 0);
  if (likes && comments / likes < 0.03) { bad.push("Pouca conversa: há muito menos comentários do que gostos."); next.push("Fechar mais publicações com uma pergunta direta ao seguidor."); }
  return { going_well: well.join("\n"), going_badly: bad.join("\n"), next_steps: next.join("\n") };
}

export function newReport(brand: Brand | undefined, brandId: string, posts: Post[], stats: Stat[], from: string, to: string): Report {
  const n = reportNumbers(brandId, posts, stats, from, to);
  const now = new Date().toISOString();
  return {
    id: uid("rel_"), brand_id: brandId, title: `Relatório ${dayMonth(from)} a ${dayMonth(to)}`, period_from: from, period_to: to,
    kpis: n.kpis, top: n.top, ...draftText(brand, n), published: false, created_at: now, updated_at: now,
  };
}

export function reportText(r: Report, brand?: Brand | null, url?: string): string {
  const lines = (s: string) => s.split("\n").filter(Boolean).map((l) => `• ${l}`).join("\n");
  return [
    `${brand?.name ?? ""} · ${r.title}`,
    "",
    r.kpis.map((k) => `${k.label}: ${k.value}${k.delta ? ` (${k.delta})` : ""}`).join("\n"),
    r.going_well && `\nO que está a correr bem\n${lines(r.going_well)}`,
    r.going_badly && `\nO que está a correr menos bem\n${lines(r.going_badly)}`,
    r.next_steps && `\nPróximos passos\n${lines(r.next_steps)}`,
    url ? `\nRelatório completo: ${url}` : "",
  ].filter((x) => x !== "").join("\n");
}
