/**
 * Relatório mensal privado de cada marca (pedido da Cat a 22/12: só para ela, nunca para o cliente, e guardado).
 * Uma fotografia do mês: os números ficam gravados e não mudam quando os dados do painel mudam.
 * Guardado em `insights` (`kind = 'report'`, id `report-<marca>-<AAAA-MM>`), sem migração. `insights` nunca sai nos links partilhados.
 * - Dia 1: criado com o mês anterior (cron das 7h00; ao abrir a página, se faltar). Até ao dia 8 os números atualizam. Depois fica fechado.
 * - Tudo é calculado a partir dos dados recolhidos, com as mesmas contas da Analítica. Sem modelo e sem texto inventado.
 */
import { analyse, DOW_LONG, interactionsOf } from "./analytics";
import { benchmark, byFormat, kpis, median, rateFn, recommendations } from "./analytics-overview";
import { contentAnalysis, dimLabel, firstLine, MAP_DIMS, TAGS_ID, tagLookup, type TagsData } from "./content-shared";
import { addDays, dayMonth, monthName, parseDate } from "./format";
import { notesOf, isBlank, noteTitle } from "./notes";
import { followersAt, hasResults } from "./metrics";
import { coverOf } from "./posts";
import { publicAsPosts } from "./public-posts";
import type { RadarData } from "./radar-shared";
import { radarSignals, spreadSignals } from "./trend-signals";
import type { DB, Insight, Post } from "./types";

export const CLOSE_DAY = 8;
export const REPORT_ID = (brandId: string, month: string) => `report-${brandId}-${month}`;

export interface ReportKpi { key: string; label: string; value: number | null; prev: number | null; unit: "" | "%"; /** Como se lê a variação. */ delta: "pct" | "abs" | "pts" }
export interface ReportPost { id: string; title: string; cover: string; kind: "image" | "video" | "file"; platform: string; format: string; date: string; url: string; interactions: number; ratio: number | null }
export interface ReportDay { date: string; id: string; title: string; cover: string; kind: "image" | "video" | "file"; done: boolean }
export interface MonthlyReport {
  v: 1;
  month: string;
  updated_at: string;
  closed: boolean;
  /** Há publicações do mês anterior recolhidas desde o primeiro dia: só assim há comparação. */
  compared: boolean;
  summary: string;
  kpis: ReportKpi[];
  /** Interações acumuladas por dia, no mês e no mês anterior. */
  growth: { cur: number[]; prev: number[] };
  /** Total de seguidores em cada dia do mês. */
  community: { date: string; value: number }[];
  mix: { likes: number; comments: number; shares: number };
  calendar: { planned: number; published: number; missed: number; days: ReportDay[] };
  top: ReportPost[];
  low: ReportPost[];
  median: number;
  /** Todas as publicações com resultados, da que teve mais interações para a que teve menos. */
  posts: { id: string; title: string; platform: string; format: string; date: string; url: string; likes: number | null; comments: number | null; shares: number | null; views: number | null; interactions: number; rate: number | null }[];
  weekdays: { name: string; n: number; perPost: number }[];
  networks: { platform: string; followers: number; growth: number | null; posts: number; interactions: number; views: number }[];
  formats: { name: string; n: number; perPost: number }[];
  content: { ask: string; name: string; n: number; ratio: number }[];
  bench: { name: string; self: boolean; rate: number | null; perWeek: number; perPost: number }[];
  trends: { label: string; source: string; metric: string; change: number }[];
  notes: { title: string; state: "concluida" | "aberta" | "info" }[];
  next: { title: string; basis: string }[];
}

export type ReportInput = Pick<DB, "posts" | "versions" | "stats" | "competitors" | "competitor_posts" | "insights"> & { brand: DB["brands"][number] };

/* ---------- Meses ---------- */
const two = (n: number) => String(n).padStart(2, "0");
/** Dia em Lisboa de um instante (o servidor corre em UTC). */
export const lisbonDay = (iso: string | Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Lisbon" }).format(new Date(iso));
const lisbonHour = (iso: string) => new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
export const shiftMonth = (m: string, n: number) => { const [y, mm] = m.split("-").map(Number); const i = y * 12 + mm - 1 + n; return `${Math.floor(i / 12)}-${two((i % 12) + 1)}`; };
export const monthRange = (m: string) => { const [y, mm] = m.split("-").map(Number); return { from: `${m}-01`, to: `${m}-${two(new Date(y, mm, 0).getDate())}` }; };
export const monthOnly = (m: string) => monthName(Number(m.slice(5)) - 1);
export const monthTitle = (m: string) => { const n = monthOnly(m); return `${n[0].toUpperCase()}${n.slice(1)} de ${m.slice(0, 4)}`; };
export const isMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
/** Dia em que o relatório de um mês deixa de mudar. */
export const closeDate = (m: string) => `${shiftMonth(m, 1)}-${two(CLOSE_DAY)}`;

export const reportOf = (i: Pick<Insight, "data">) => i.data as unknown as MonthlyReport;
type Rows = Pick<Insight, "id" | "brand_id" | "kind" | "data">[];
export const reportsOf = (insights: Rows, brandId: string): MonthlyReport[] =>
  insights.filter((i) => i.kind === "report" && i.brand_id === brandId).map(reportOf).sort((a, b) => b.month.localeCompare(a.month));

/**
 * Meses por gravar: os já terminados desde que a marca entrou no painel (até 12) que faltam ou ainda não fecharam.
 * Um mês fechado nunca volta a ser escrito.
 */
export function dueMonths(createdAt: string, have: Map<string, boolean>, today: string): string[] {
  const now = today.slice(0, 7), first = lisbonDay(createdAt).slice(0, 7);
  const out: string[] = [];
  for (let n = 1; n <= 12; n++) {
    const m = shiftMonth(now, -n);
    if (m < first) break;
    if (have.get(m) !== true) out.push(m);
  }
  return out;
}

/* ---------- Contas ---------- */
const nf = (n: number, d = 0) => n.toLocaleString("pt-PT", { maximumFractionDigits: d });
const rel = (a: number, b: number) => Math.round(((a - b) / Math.abs(b)) * 100);

export function buildReport(db: ReportInput, month: string, today: string): MonthlyReport {
  const { brand } = db;
  const { from, to: end } = monthRange(month);
  // Mês em curso: contam só os dias que já passaram, e não se compara com um mês inteiro.
  const running = today <= end, to = running ? today : end;
  const before = shiftMonth(month, -1);
  const pr = monthRange(before);
  const since = addDays(pr.from, -60);

  const stats = db.stats.filter((s) => s.brand_id === brand.id);
  const calendar = db.posts.filter((p) => p.brand_id === brand.id);
  const cposts = db.competitor_posts.filter((p) => p.brand_id === brand.id && p.posted_at && lisbonDay(p.posted_at) >= since);
  const when = new Map(cposts.map((p) => [p.id, p.posted_at]));
  const pub = publicAsPosts(cposts, brand.id, calendar).map((p) => { const at = when.get(p.id)!; return { ...p, date: lisbonDay(at), time: lisbonHour(at) }; });
  // Nada depois do fim do mês: um relatório feito mais tarde tem de dar o mesmo resultado.
  const posts = [...calendar.filter((p) => p.date >= since), ...pub].filter((p) => p.date <= to);

  const cur = analyse(posts, stats, { brandId: brand.id, from, to });
  const old = analyse(posts, stats, { brandId: brand.id, from: pr.from, to: pr.to });
  // As contas da Analítica comparam com o mesmo número de dias; aqui compara-se com o mês de calendário anterior.
  const a = { ...cur, prev: old.cur, before: old.now, prevFrom: pr.from, prevTo: pr.to };
  // Só há comparação se cada rede deste mês já tinha publicações recolhidas desde o início do mês anterior.
  const nets = [...new Set(cur.cur.map((p) => p.platforms[0]))];
  const compared = old.cur.length > 0 && nets.every((n) => posts.some((p) => p.status === "Publicado" && hasResults(p) && p.platforms[0] === n && p.date <= pr.from));
  const k = kpis(a, stats);

  // Seguidores: só somam para a variação as redes com registo antes do mês começar.
  const growthOf = (rows: { growth: number | null }[]) => { const g = rows.map((r) => r.growth).filter((x): x is number => x !== null); return g.length ? g.reduce((x, y) => x + y, 0) : null; };
  const growth = growthOf(a.byPlatform);

  const out = (l: Post[], f: string, t: string) => l.filter((p) => p.status === "Publicado" && p.date >= f && p.date <= t);
  const done = out(posts, from, to), doneBefore = out(posts, pr.from, pr.to);
  const missed = calendar.filter((p) => p.date >= from && p.date <= to && p.date < today && !["Publicado", "Ideia", "Rejeitado"].includes(p.status));
  const face = (p: Post) => { const c = coverOf(p, db.versions); return { cover: c?.url ?? "", kind: c?.kind ?? ("image" as const) }; };
  const days: ReportDay[] = [...done.map((p) => ({ p, done: true })), ...missed.map((p) => ({ p, done: false }))]
    .map(({ p, done }) => ({ date: p.date, id: p.id, title: p.title, ...face(p), done }))
    .sort((x, y) => x.date.localeCompare(y.date) || Number(y.done) - Number(x.done));

  // Publicações face à mediana da sua rede no mês (redes diferentes têm escalas diferentes).
  const med = new Map(nets.map((n) => [n, median(cur.cur.filter((p) => p.platforms[0] === n).map(interactionsOf))]));
  const ratio = (p: Post) => { const m = med.get(p.platforms[0]) ?? 0; return m > 0 && cur.cur.filter((x) => x.platforms[0] === p.platforms[0]).length >= 3 ? interactionsOf(p) / m : null; };
  const card = (p: Post): ReportPost => ({ id: p.id, title: firstLine(p.caption) || p.title, ...face(p), platform: p.platforms[0] ?? "", format: p.format, date: p.date, url: p.url, interactions: interactionsOf(p), ratio: ratio(p) });
  const ranked = [...cur.cur].sort((x, y) => interactionsOf(y) - interactionsOf(x));
  const top = ranked.slice(0, 3), low = ranked.length >= 6 ? ranked.slice(-2) : [];

  const daily = (l: Post[], f: string, t: string) => {
    const r: number[] = []; let s = 0;
    for (let d = f; d <= t && d <= today; d = addDays(d, 1)) { s += l.filter((p) => p.date === d).reduce((x, p) => x + interactionsOf(p), 0); r.push(s); }
    return r;
  };

  const formats = byFormat(cur.cur);
  // Um concorrente só entra se já era acompanhado desde o início do mês, senão o ritmo dele parecia menor.
  const full = new Set(db.competitors.filter((c) => c.kind === "marca" || cposts.some((p) => p.competitor_id === c.id && lisbonDay(p.posted_at) <= from)).map((c) => c.id));
  const bench = benchmark(db.competitors.filter((c) => full.has(c.id)), cposts, brand.id, from, to)
    // A mesma taxa que aparece nos indicadores (seguidores do dia de cada publicação).
    .map((b) => (b.self && k.rate !== null ? { ...b, rate: k.rate } : b));

  const tags = db.insights.find((i) => i.id === TAGS_ID(brand.id))?.data as unknown as TagsData | undefined;
  const ca = contentAnalysis([{ days: cur.len, posts: cur.cur }], tagLookup(tags, cposts));
  const content = ca ? MAP_DIMS.flatMap((d) => { const g = ca.groups[d].find((x) => x.ratio >= 1.2); return g ? [{ ask: dimLabel(d), name: g.name, n: g.n, ratio: g.ratio }] : []; }) : [];

  const inMonth = (iso: string) => { const d = lisbonDay(iso); return d >= from && d <= to; };
  const kindIn = (kind: string) => db.insights.filter((i) => i.brand_id === brand.id && i.kind === kind && inMonth(i.created_at)).sort((x, y) => x.created_at.localeCompare(y.created_at));
  const radars = kindIn("radar"), last = radars[radars.length - 1];
  const first = last ? radars.find((r) => Date.parse(last.created_at) - Date.parse(r.created_at) >= 7 * 86400000) : undefined;
  const gt = kindIn("trends").pop()?.data as unknown as { trends?: { term: string; timeline: { value: number }[] }[] } | undefined;
  const moved = radarSignals((last?.data ?? {}) as unknown as RadarData, first?.data as unknown as RadarData | undefined, { trends: gt?.trends ?? [] })
    .filter((s) => !s.sensitive && s.change !== null && Math.abs(s.change) >= 15)
    .sort((x, y) => Math.abs(y.change!) - Math.abs(x.change!));
  const trends = spreadSignals(moved.slice(0, 12)).slice(0, 5).map((s) => ({ label: s.label, source: s.source, metric: s.metric, change: s.change! }));

  // Estado de cada nota no fim do mês: o que se concluiu depois ainda estava em aberto.
  const notes = notesOf(db.insights, brand.id).filter((n) => !isBlank(n) && lisbonDay(n.created_at) <= to).flatMap((n): MonthlyReport["notes"] => {
    const title = noteTitle(n);
    if (n.status === "info") return inMonth(n.created_at) ? [{ title, state: "info" }] : [];
    if (n.status !== "concluida") return [{ title, state: "aberta" }];
    const d = lisbonDay(n.updated_at);
    return d > to ? [{ title, state: "aberta" }] : d >= from ? [{ title, state: "concluida" }] : [];
  });

  // Seguidores dia a dia, a partir do dia em que todas as redes já têm registo (senão uma rede nova parecia crescimento).
  const starts = [...new Set(stats.map((s) => s.platform))].map((n) => stats.filter((s) => s.platform === n).reduce((m, s) => (s.date < m ? s.date : m), "9999"));
  const firstDay = [from, ...starts].sort().pop()!;
  const community: MonthlyReport["community"] = [];
  if (starts.length) for (let d = firstDay; d <= to; d = addDays(d, 1)) community.push({ date: d, value: followersAt(stats, d) });

  const rate = rateFn(stats);
  const table = ranked.map((p) => ({
    id: p.id, title: firstLine(p.caption) || p.title, platform: p.platforms[0] ?? "", format: p.format, date: p.date, url: p.url,
    likes: p.likes, comments: p.comments, shares: p.shares, views: p.views, interactions: interactionsOf(p), rate: rate(p),
  }));
  const weekdays = DOW_LONG.map((name, d) => { const l = cur.cur.filter((p) => (parseDate(p.date).getDay() + 6) % 7 === d); return { name, n: l.length, perPost: median(l.map(interactionsOf)) }; });

  const prev = <T,>(v: T) => (compared && !running ? v : null);
  const K: ReportKpi[] = [
    { key: "followers", label: "Seguidores", value: k.followers || null, prev: growth !== null ? k.followers - growth : null, unit: "", delta: "abs" },
    { key: "interactions", label: "Interações", value: cur.cur.length ? k.interactions : null, prev: prev(k.interactionsPrev), unit: "", delta: "pct" },
    { key: "views", label: "Visualizações", value: cur.cur.some((p) => p.views !== null) ? k.views : null, prev: prev(k.viewsPrev), unit: "", delta: "pct" },
    { key: "posts", label: "Publicações", value: done.length, prev: prev(doneBefore.length), unit: "", delta: "abs" },
    { key: "rate", label: "Taxa de interação", value: k.rate, prev: prev(k.ratePrev), unit: "%", delta: "pts" },
    { key: "perPost", label: "Por publicação", value: cur.cur.length ? Math.round(k.perPost) : null, prev: prev(Math.round(k.perPostPrev)), unit: "", delta: "pct" },
  ];

  const next = recommendations(a, compared ? k : { ...k, perPostPrev: 0 }, formats, bench).map((r) => ({ title: r.title, basis: r.basis })).slice(0, 3);
  if (missed.length) next.push({
    title: missed.length === 1 ? "Rever a publicação que não saiu" : `Rever as ${missed.length} publicações que não saíram`,
    basis: missed.length === 1 ? `“${missed[0].title}” estava prevista para ${dayMonth(missed[0].date)}.` : `Estavam previstas para ${missed.length > 3 ? `${missed.slice(0, 3).map((p) => dayMonth(p.date)).join(", ")} e outras datas` : missed.map((p) => dayMonth(p.date)).join(", ").replace(/, ([^,]*)$/, " e $1")}.`,
  });

  return {
    v: 1, month, updated_at: new Date().toISOString(), closed: today >= closeDate(month), compared,
    summary: summaryOf(K, formats, monthOnly(before), growth),
    kpis: K, community, posts: table, weekdays,
    growth: { cur: daily(cur.cur, from, to), prev: compared ? daily(old.cur, pr.from, pr.to) : [] },
    mix: { likes: cur.now.likes, comments: cur.now.comments, shares: cur.now.shares },
    calendar: { planned: done.filter((p) => calendar.includes(p)).length + missed.length, published: done.length, missed: missed.length, days },
    top: top.map(card), low: low.map(card), median: k.perPost,
    networks: cur.byPlatform.map(({ platform, followers, growth, posts, interactions, views }) => ({ platform, followers, growth, posts, interactions, views })),
    formats: formats.map(({ name, n, perPost }) => ({ name, n, perPost })),
    content,
    bench: bench.map(({ name, self, rate, perWeek, perPost }) => ({ name, self, rate, perWeek, perPost })),
    trends, notes, next,
  };
}

/** Três frases no máximo, só com números do relatório. */
function summaryOf(K: ReportKpi[], formats: { name: string; n: number; perPost: number }[], before: string, growth: number | null): string {
  const v = (key: string) => K.find((x) => x.key === key)!;
  const i = v("interactions"), p = v("posts"), w = v("views");
  const pubs = (n: number) => `${nf(n)} ${n === 1 ? "publicação" : "publicações"}`;
  if (!p.value) return "Não houve publicações neste mês.";
  if (i.value === null) return `Saíram ${pubs(p.value)}, ainda sem resultados recolhidos.`;
  const s: string[] = [];
  const c = i.prev ? rel(i.value, i.prev) : null;
  if (c === null) s.push(`${pubs(p.value)} ${p.value === 1 ? "somou" : "somaram"} ${nf(i.value)} interações.`);
  else {
    const d = p.value - (p.prev ?? 0);
    const pace = d === 0 ? "com o mesmo número de publicações" : `com ${d > 0 ? "mais" : "menos"} ${pubs(Math.abs(d))}`;
    s.push(`${Math.abs(c) < 3 ? `As interações ficaram ao nível de ${before}` : `As interações ${c > 0 ? "subiram" : "desceram"} ${Math.abs(c)}% face a ${before}`}, ${pace}.`);
  }
  const solid = formats.filter((f) => f.n >= 2);
  if (solid.length >= 2 && solid[0].perPost >= solid[1].perPost * 1.2) s.push(`${solid[0].name} foi o formato com melhor resultado, com ${nf(solid[0].perPost)} interações por publicação.`);
  const cv = w.value !== null && w.prev ? rel(w.value, w.prev) : null;
  if (cv !== null && Math.abs(cv) >= 5) s.push(`As visualizações ${cv > 0 ? "subiram" : "desceram"} ${Math.abs(cv)}%.`);
  else if (growth) s.push(`A comunidade ${growth > 0 ? "ganhou" : "perdeu"} ${nf(Math.abs(growth))} ${Math.abs(growth) === 1 ? "seguidor" : "seguidores"}.`);
  return s.join(" ");
}

export function reportRow(brandId: string, r: MonthlyReport): Insight {
  return { id: REPORT_ID(brandId, r.month), brand_id: brandId, kind: "report", data: r as unknown as Insight["data"], sources: [], created_at: r.updated_at };
}
