/**
 * Análise de um período: tudo calculado a partir dos resultados registados.
 * Usado pelo Desempenho e pelo Relatório (PDF). Nada é inventado aqui.
 */
import { addDays, dayMonth, parseDate, toISODate, weekStart } from "./format";
import { engagement, followersAt, hasResults, num } from "./metrics";
import type { Brand, Post, Stat } from "./types";
import { compareGroups, emptyWeeks, trend, unusual, type GroupTest, type Verdict } from "./stats";

export type MetricKey = "reach" | "views" | "likes" | "comments" | "saves" | "shares" | "clicks";
export const INTERACTIONS: { key: MetricKey; label: string; color: string }[] = [
  { key: "likes", label: "Gostos", color: "#257de0" },
  { key: "comments", label: "Comentários", color: "#f47230" },
  { key: "saves", label: "Guardados", color: "#00b894" },
  { key: "shares", label: "Partilhas", color: "#f2a600" },
];
export const SLOTS = [
  { label: "Manhã", from: 0, to: 11 },
  { label: "Almoço", from: 11, to: 15 },
  { label: "Tarde", from: 15, to: 19 },
  { label: "Noite", from: 19, to: 24 },
];
export const DOW = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
export const DOW_LONG = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

export interface Bucket { key: string; label: string; from: string; to: string }
export interface Group { name: string; n: number; reach: number; avgReach: number; eng: number | null }
export interface PlatformRow { platform: string; followers: number; growth: number | null; posts: number; reach: number; views: number; interactions: number; eng: number | null }

const sum = (l: Post[], k: MetricKey) => l.reduce((a, p) => a + num(p[k]), 0);
export const interactionsOf = (p: Post) => num(p.likes) + num(p.comments) + num(p.saves) + num(p.shares);
const days = (from: string, to: string) => Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / 86400000) + 1;
/** Pontuação para "melhores publicações": interação ponderada pelo alcance. */
export const score = (p: Post) => (engagement(p) ?? 0) * Math.sqrt(num(p.reach) || num(p.views) || 1);

/** Interações ÷ alcance; sem alcance nem visualizações (dados públicos), divide pelos seguidores da rede nessa altura. */
function avgEngBase(l: Post[], fol?: (p: Post) => number): number | null {
  let den = 0, inter = 0;
  for (const p of l) {
    const d = num(p.reach) || num(p.views) || (fol ? fol(p) : 0);
    if (!d) continue; // sem base de comparação, a publicação fica de fora da taxa
    den += d; inter += interactionsOf(p);
  }
  return den ? (inter / den) * 100 : null;
}

export function buckets(from: string, to: string): Bucket[] {
  const n = days(from, to);
  const out: Bucket[] = [];
  if (n <= 14) {
    for (let d = from; d <= to; d = addDays(d, 1)) out.push({ key: d, label: DOW[(parseDate(d).getDay() + 6) % 7] + " " + parseDate(d).getDate(), from: d, to: d });
  } else {
    for (let w = weekStart(from); w <= to; w = addDays(w, 7)) {
      const f = w < from ? from : w, t = addDays(w, 6) > to ? to : addDays(w, 6);
      out.push({ key: w, label: `${parseDate(f).getDate()} ${dayMonth(f).split(" de ")[1]?.slice(0, 3) ?? ""}`, from: f, to: t });
    }
  }
  return out;
}

export function analyse(allPosts: Post[], allStats: Stat[], o: { brandId: string; from: string; to: string; platform?: string }) {
  const inBrand = (b: string) => o.brandId === "all" || b === o.brandId;
  const onPlat = (p: Post) => !o.platform || p.platforms.includes(o.platform);
  const len = days(o.from, o.to);
  const pTo = addDays(o.from, -1), pFrom = addDays(o.from, -len);
  const res = allPosts.filter((p) => inBrand(p.brand_id) && p.status === "Publicado" && hasResults(p) && onPlat(p));
  const cur = res.filter((p) => p.date >= o.from && p.date <= o.to);
  const prev = res.filter((p) => p.date >= pFrom && p.date <= pTo);
  const stats = allStats.filter((s) => inBrand(s.brand_id) && (!o.platform || s.platform === o.platform));
  const folCache = new Map<string, number>();
  const fol = (p: Post) => {
    const k = `${p.platforms[0]}|${p.date}`;
    if (!folCache.has(k)) folCache.set(k, followersAt(stats.filter((s) => s.platform === p.platforms[0] && (o.brandId === "all" ? s.brand_id === p.brand_id : true)), p.date) || followersAt(stats.filter((s) => s.platform === p.platforms[0]), o.to));
    return folCache.get(k)!;
  };
  const avgEng = (l: Post[]) => avgEngBase(l, fol);

  const total = (l: Post[]) => ({
    posts: l.length, reach: sum(l, "reach"), views: sum(l, "views"), likes: sum(l, "likes"), comments: sum(l, "comments"),
    saves: sum(l, "saves"), shares: sum(l, "shares"), clicks: sum(l, "clicks"), interactions: l.reduce((a, p) => a + interactionsOf(p), 0), eng: avgEng(l),
  });
  const now = total(cur), before = total(prev);
  const fNow = followersAt(stats, o.to), fStart = followersAt(stats, pTo), fPrevStart = followersAt(stats, addDays(pFrom, -1));
  const followers = { now: fNow, growth: fNow && fStart ? fNow - fStart : null, prevGrowth: fStart && fPrevStart ? fStart - fPrevStart : null, has: stats.length > 0 };

  const bs = buckets(o.from, o.to);
  const series = (fn: (l: Post[]) => number) => bs.map((b) => fn(cur.filter((p) => p.date >= b.from && p.date <= b.to)));
  const spark = {
    reach: series((l) => sum(l, "reach")), views: series((l) => sum(l, "views")), interactions: series((l) => l.reduce((a, p) => a + interactionsOf(p), 0)),
    eng: series((l) => avgEng(l) ?? 0), clicks: series((l) => sum(l, "clicks")), posts: series((l) => l.length),
    followers: bs.map((b) => followersAt(stats, b.to)),
  };
  const newFollowers = bs.map((b, i) => (i === 0 ? followersAt(stats, b.to) - followersAt(stats, addDays(b.from, -1)) : spark.followers[i] - spark.followers[i - 1]));

  const group = (key: (p: Post) => string): Group[] => {
    const m = new Map<string, Post[]>();
    for (const p of cur) { const k = key(p) || "Sem pilar"; m.set(k, [...(m.get(k) ?? []), p]); }
    return [...m.entries()].map(([name, l]) => ({ name, n: l.length, reach: sum(l, "reach"), avgReach: sum(l, "reach") / l.length, eng: avgEng(l) })).sort((a, b) => (b.eng ?? 0) - (a.eng ?? 0));
  };

  const platforms = [...new Set([...cur.flatMap((p) => p.platforms), ...stats.map((s) => s.platform)])].filter((p) => !o.platform || p === o.platform);
  const byPlatform: PlatformRow[] = platforms.map((pf) => {
    const l = cur.filter((p) => p.platforms.includes(pf));
    const st = stats.filter((s) => s.platform === pf);
    const f = followersAt(st, o.to), f0 = followersAt(st, pTo);
    return { platform: pf, followers: f, growth: f && f0 ? f - f0 : null, posts: l.length, reach: sum(l, "reach"), views: sum(l, "views"), interactions: l.reduce((a, p) => a + interactionsOf(p), 0), eng: avgEng(l) };
  }).sort((a, b) => b.followers - a.followers || b.reach - a.reach);

  // melhores horas: histórico inteiro da marca (mais publicações = leitura mais fiável)
  const heat = DOW.map((_, d) => SLOTS.map((s) => {
    const l = res.filter((p) => p.time && (parseDate(p.date).getDay() + 6) % 7 === d && +p.time.slice(0, 2) >= s.from && +p.time.slice(0, 2) < s.to);
    return { n: l.length, eng: avgEng(l) };
  }));

  const followerSeries = platforms.map((pf) => ({
    name: pf,
    points: [...new Set(stats.filter((s) => s.platform === pf && s.date <= o.to && s.date >= addDays(o.from, -7)).map((s) => s.date))].sort().map((d) => ({ x: d, y: followersAt(stats.filter((s) => s.platform === pf), d) })),
  })).filter((s) => s.points.length > 0);

  // Testes estatísticos (stats.ts). Cada publicação conta face à mediana da sua rede no período,
  // para o Facebook e o Instagram não se misturarem em escalas diferentes.
  const platMed = new Map<string, number>();
  for (const pf of new Set(cur.map((p) => p.platforms[0]))) {
    const v = cur.filter((p) => p.platforms[0] === pf).map(interactionsOf).sort((x, y) => x - y);
    platMed.set(pf, v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : 0);
  }
  const rel = (p: Post) => { const m = platMed.get(p.platforms[0]) ?? 0; return m > 0 ? interactionsOf(p) / m : 0; };
  const t0 = parseDate(o.from).getTime();
  const tests = {
    formats: compareGroups(cur.map((p) => ({ key: p.format || "Outro", value: rel(p) }))),
    pillars: compareGroups(cur.filter((p) => p.pillar).map((p) => ({ key: p.pillar, value: rel(p) }))),
    trend: trend(cur.map((p) => ({ day: Math.round((parseDate(p.date).getTime() - t0) / 86400000), value: interactionsOf(p) }))),
    unusual: unusual(cur, rel).map((u) => ({ post: u.item, ratio: u.ratio, high: u.z > 0 })),
    emptyWeeks: emptyWeeks(cur.map((p) => p.date), o.from, o.to),
    excluded: allPosts.filter((p) => inBrand(p.brand_id) && p.status === "Publicado" && onPlat(p) && p.date >= o.from && p.date <= o.to && !hasResults(p)).length,
  };

  const ranked = [...cur].sort((a, b) => score(b) - score(a));
  return {
    tests,
    from: o.from, to: o.to, prevFrom: pFrom, prevTo: pTo, len,
    cur, prev, now, before, followers, buckets: bs, spark, newFollowers,
    byFormat: group((p) => p.format), byPillar: group((p) => p.pillar), byPlatform, heat, followerSeries,
    top: ranked.slice(0, 6), bottom: ranked.length > 6 ? ranked.slice(-3).reverse() : [],
    hasData: cur.length > 0 || stats.length > 0,
  };
}
export type Analysis = ReturnType<typeof analyse>;

export function change(a: number | null, b: number | null): number | null {
  if (a === null || b === null || !b) return null;
  return ((a - b) / Math.abs(b)) * 100;
}

const VERDICT_PHRASE: Record<Verdict, string> = { confirmado: "diferença confirmada", provavel: "diferença provável", acaso: "pode ser acaso" };
const times = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;
const p0 = (n: number) => `${n.toLocaleString("pt-PT", { maximumFractionDigits: 1 })}%`;
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toLocaleString("pt-PT", { maximumFractionDigits: 0 })}%`;

/** Leitura automática do período (factos, sem números inventados). */
export function insights(a: Analysis, brand?: Brand | null) {
  const well: string[] = [], bad: string[] = [], next: string[] = [];
  if (!a.cur.length) return { summary: "Não há resultados registados neste período.", well, bad, next: ["Registar os resultados das publicações (ou ligar as contas em Integrações) para o próximo relatório."] };
  const cmp: [string, number, number, string, string][] = [
    ["O alcance", a.now.reach, a.before.reach, "subiu", "desceu"],
    ["As visualizações", a.now.views, a.before.views, "subiram", "desceram"],
    ["As interações", a.now.interactions, a.before.interactions, "subiram", "desceram"],
  ];
  for (const [label, x, y, up, down] of cmp) {
    const c = change(x, y);
    if (c === null || Math.abs(c) < 3) continue;
    (c > 0 ? well : bad).push(`${label} ${c > 0 ? up : down} ${Math.abs(c).toLocaleString("pt-PT", { maximumFractionDigits: 0 })}% face ao período anterior.`);
  }
  if (a.followers.growth !== null) {
    const g = a.followers.growth;
    (g >= 0 ? well : bad).push(`${g >= 0 ? "Ganharam-se" : "Perderam-se"} ${Math.abs(g).toLocaleString("pt-PT")} seguidores${a.followers.prevGrowth ? ` (no período anterior: ${a.followers.prevGrowth >= 0 ? "+" : ""}${a.followers.prevGrowth.toLocaleString("pt-PT")})` : ""}.`);
  }
  const t = a.tests;
  if (t.trend && t.trend.verdict !== "acaso" && Math.abs(t.trend.weekly) >= 2) {
    const up = t.trend.weekly > 0;
    (up ? well : bad).push(`As interações por publicação estão a ${up ? "subir" : "descer"} ${Math.abs(t.trend.weekly).toLocaleString("pt-PT", { maximumFractionDigits: 0 })}% por semana (${t.trend.n} publicações, tendência ${t.trend.verdict === "confirmado" ? "confirmada" : "provável"}).`);
  }
  const groupLines = (tests: GroupTest[], what: (n: string) => string) => {
    const hi = tests.filter((x) => x.ratio >= 1.2)[0], lo = [...tests].reverse().filter((x) => x.ratio <= 0.8)[0];
    if (hi) well.push(`${what(hi.name)} rendeu ${times(hi.ratio)} a mediana (${hi.n} publicações, ${VERDICT_PHRASE[hi.verdict]}).`);
    if (lo) bad.push(`${what(lo.name)} ficou em ${times(lo.ratio)} a mediana (${lo.n} publicações, ${VERDICT_PHRASE[lo.verdict]}).`);
    return { hi, lo };
  };
  const fg = groupLines(t.formats, (n) => n);
  if (fg.hi && fg.hi.verdict !== "acaso") next.push(`Reforçar ${fg.hi.name.toLowerCase()} no próximo período.`);
  if (fg.lo && fg.lo.verdict !== "acaso") next.push(`Rever ou reduzir ${fg.lo.name.toLowerCase()}.`);
  const pg = groupLines(t.pillars.filter((x) => x.name !== "Sem pilar"), (n) => `O pilar “${n}”`);
  if (pg.lo && pg.lo.verdict !== "acaso") next.push(`Rever a abordagem do pilar “${pg.lo.name}”.`);
  for (const u of t.unusual.slice(0, 2)) (u.high ? well : bad).push(`“${u.post.title}” ficou fora do habitual: ${times(u.ratio)} a mediana da rede.`);
  if (t.emptyWeeks) { bad.push(`${t.emptyWeeks} ${t.emptyWeeks === 1 ? "semana" : "semanas"} sem publicações no período.`); next.push("Manter pelo menos uma publicação por semana."); }
  const f = t.formats.length ? [] : a.byFormat.filter((x) => x.eng !== null);
  if (f.length > 1) {
    well.push(`${f[0].name} foi o formato com melhor interação (${p0(f[0].eng!)}, ${f[0].n} ${f[0].n === 1 ? "publicação" : "publicações"}; poucas publicações para confirmar).`);
    bad.push(`${f[f.length - 1].name} ficou abaixo da média (${p0(f[f.length - 1].eng!)}; poucas publicações para confirmar).`);
  }
  const pl = t.pillars.length ? [] : a.byPillar.filter((x) => x.eng !== null && x.name !== "Sem pilar");
  if (pl.length > 1) {
    well.push(`O pilar “${pl[0].name}” foi o que mais envolveu.`);
    next.push(`Rever a abordagem do pilar “${pl[pl.length - 1].name}” (interação mais baixa).`);
  }
  const missing = (brand?.pillars ?? []).filter((p) => !a.cur.some((x) => x.pillar === p));
  if (brand && missing.length) { bad.push(`Pilares da estratégia sem publicações: ${missing.join(", ")}.`); next.push(`Planear conteúdo para ${missing.join(" e ")}.`); }
  const target = Number((brand?.frequency ?? "").match(/\d+/)?.[0] ?? 0);
  if (target) {
    const perWeek = (a.cur.length / a.len) * 7;
    if (perWeek < target * 0.8) bad.push(`Frequência abaixo do plano: ${perWeek.toLocaleString("pt-PT", { maximumFractionDigits: 1 })} publicações por semana para ${target} previstas.`);
    else well.push(`Frequência dentro do plano (${perWeek.toLocaleString("pt-PT", { maximumFractionDigits: 1 })} por semana para ${target} previstas).`);
  }
  if (a.now.likes && a.now.comments / a.now.likes < 0.03) { bad.push("Pouca conversa: há muito menos comentários do que gostos."); next.push("Fechar mais publicações com uma pergunta direta."); }
  let best: { d: number; s: number; e: number } | null = null;
  a.heat.forEach((row, d) => row.forEach((c, s) => { if (c.n >= 2 && c.eng !== null && (!best || c.eng > best.e)) best = { d, s, e: c.eng }; }));
  if (best) { const b = best as { d: number; s: number }; next.push(`Publicar mais à ${DOW_LONG[b.d]} (${SLOTS[b.s].label.toLowerCase()}), o momento com melhor interação.`); }
  if (a.top[0]) well.push(`Melhor publicação: “${a.top[0].title}”.`);

  const cR = change(a.now.reach, a.before.reach);
  const cI = change(a.now.interactions, a.before.interactions);
  const summary =
    (a.now.reach
      ? `${a.now.posts} ${a.now.posts === 1 ? "publicação chegou" : "publicações chegaram"} a ${a.now.reach.toLocaleString("pt-PT")} pessoas` +
        (cR !== null && Math.abs(cR) >= 1 ? ` (${signed(cR)} face ao período anterior)` : cR !== null ? " (o mesmo que no período anterior)" : "")
      : // sem acesso às contas não há alcance: fala-se das interações públicas
        `${a.now.posts} ${a.now.posts === 1 ? "publicação somou" : "publicações somaram"} ${a.now.interactions.toLocaleString("pt-PT")} interações` +
        (cI !== null && Math.abs(cI) >= 1 ? ` (${signed(cI)} face ao período anterior)` : "")) +
    (a.now.eng !== null ? `, com uma taxa de interação de ${p0(a.now.eng)}` : "") + "." +
    (a.followers.growth !== null ? ` A comunidade ${a.followers.growth >= 0 ? "cresceu" : "diminuiu"} ${Math.abs(a.followers.growth).toLocaleString("pt-PT")} seguidores.` : "");
  return { summary, well, bad, next };
}

export const isoToday = () => toISODate(new Date());
