/**
 * Contas da página Estratégia: tudo calculado a partir dos dados guardados no painel
 * (contas públicas da marca e dos concorrentes, publicações com resultados, calendário, sinais do público).
 * Sem dados, devolve vazio ou null: nunca se inventa um número.
 */
import type { Brand, Competitor, CompetitorPost, Post, StrategyState, StratTheme } from "./types";
import { isShown } from "./handles";
import { interactions, scorePosts, type Scored } from "./outliers";
import { hasResults, num } from "./metrics";

export const median = (xs: number[]) => {
  const s = xs.filter((x) => isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const isVideoType = (t: string) => /video|reel|clip|igtv|tiktok/i.test(t || "");

export interface StratDb { competitors: Competitor[]; competitor_posts: CompetitorPost[]; posts: Post[] }

export const stratOf = (b: Brand): StrategyState => b.strat ?? {};

/* ---------------- Contas públicas: a marca e os concorrentes lado a lado ---------------- */

export interface AccountStats {
  id: string; name: string; kind: "marca" | "concorrente";
  posts: number; perWeek: number | null; video: number | null; medianInter: number | null;
  followers: number | null; perThousand: number | null; platforms: Record<string, number>; topType: string;
}

export function accountStats(db: StratDb, brandId: string): AccountStats[] {
  const accounts = db.competitors.filter((c) => c.brand_id === brandId && isShown(c));
  return accounts.map((c) => {
    const list = db.competitor_posts.filter((p) => p.competitor_id === c.id);
    const dates = list.map((p) => p.posted_at).filter(Boolean).sort();
    const spanDays = dates.length > 1 ? (new Date(dates[dates.length - 1]).getTime() - new Date(dates[0]).getTime()) / 86400000 : 0;
    const platforms: Record<string, number> = {};
    const types: Record<string, number> = {};
    for (const p of list) { platforms[p.platform] = (platforms[p.platform] ?? 0) + 1; types[p.media_type || "?"] = (types[p.media_type || "?"] ?? 0) + 1; }
    const med = list.length ? median(list.map(interactions)) : null;
    const followers = c.followers ?? null;
    return {
      id: c.id, name: c.name, kind: c.kind === "marca" ? "marca" : "concorrente",
      posts: list.length,
      perWeek: list.length >= 3 && spanDays >= 7 ? (list.length / spanDays) * 7 : null,
      video: list.length ? list.filter((p) => isVideoType(p.media_type) || p.platform === "TikTok").length / list.length : null,
      medianInter: med,
      followers,
      perThousand: med !== null && followers ? (med / followers) * 1000 : null,
      platforms,
      topType: Object.entries(types).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "",
    };
  });
}

/** Média dos concorrentes para cada medida (só os que têm valor). */
export function rivalAverage(stats: AccountStats[]) {
  const r = stats.filter((s) => s.kind === "concorrente");
  const avg = (k: keyof AccountStats) => { const v = r.map((s) => s[k]).filter((x): x is number => typeof x === "number"); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  return { perWeek: avg("perWeek"), video: avg("video"), medianInter: avg("medianInter"), perThousand: avg("perThousand"), n: r.length };
}

/* ---------------- Temas: mapa de oportunidades ---------------- */

export interface ThemePoint {
  theme: StratTheme;
  /** Peso do tema no que a marca publicou (0 a 1). */
  mine: number;
  /** Peso do tema no que os concorrentes publicaram (0 a 1). */
  rivals: number;
  /** Resposta: mediana das vezes a mediana da conta, nas publicações do tema (1 = normal). */
  response: number | null;
  mineResponse: number | null;
  rivalsResponse: number | null;
  /** Sinais do público ligados ao tema (comentários). */
  demand: number;
  count: number;
  quadrant: "oportunidade" | "disputado" | "ignorar" | "evitar" | "sem-dados";
}

export function themePoints(db: StratDb, brand: Brand): ThemePoint[] {
  const themes = stratOf(brand).themes ?? [];
  if (!themes.length) return [];
  const scored = new Map(scorePosts(db.competitor_posts.filter((p) => p.brand_id === brand.id)).map((s) => [s.post.id, s]));
  const kindOf = new Map(db.competitors.filter((c) => c.brand_id === brand.id).map((c) => [c.id, c.kind]));
  const own = [...scored.values()].filter((s) => kindOf.get(s.post.competitor_id) === "marca").length;
  const riv = [...scored.values()].filter((s) => kindOf.get(s.post.competitor_id) === "concorrente").length;
  const pts = themes.map((t) => {
    const list = t.posts.map((id) => scored.get(id)).filter((s): s is Scored => !!s);
    const m = list.filter((s) => kindOf.get(s.post.competitor_id) === "marca");
    const r = list.filter((s) => kindOf.get(s.post.competitor_id) === "concorrente");
    const resp = (xs: Scored[]) => { const v = xs.filter((s) => s.ratio > 0).map((s) => s.ratio); return v.length ? median(v) : null; };
    return {
      theme: t, mine: own ? m.length / own : 0, rivals: riv ? r.length / riv : 0,
      response: resp(list), mineResponse: resp(m), rivalsResponse: resp(r),
      demand: t.signals.length, count: list.length, quadrant: "sem-dados" as ThemePoint["quadrant"],
    };
  });
  const maxRiv = Math.max(...pts.map((p) => p.rivals), 0.0001);
  for (const p of pts) {
    if (p.response === null && !p.demand) continue;
    const hot = (p.response ?? 0) >= 1 || p.demand >= 3;
    const crowded = p.rivals / maxRiv >= 0.5;
    p.quadrant = hot ? (crowded ? "disputado" : "oportunidade") : crowded ? "evitar" : "ignorar";
  }
  return pts;
}

export const QUADRANT: Record<ThemePoint["quadrant"], { label: string; tone: string; advice: string }> = {
  oportunidade: { label: "Oportunidade", tone: "t-sage", advice: "O público responde e os concorrentes quase não fazem." },
  disputado: { label: "Disputado", tone: "t-sand", advice: "Funciona, mas todos fazem. Só com um ângulo próprio." },
  ignorar: { label: "Ignorar por agora", tone: "t-neutral", advice: "Pouca resposta e pouca concorrência." },
  evitar: { label: "Evitar", tone: "t-rose", advice: "Saturado e com pouca resposta." },
  "sem-dados": { label: "Sem dados", tone: "t-neutral", advice: "Ainda sem publicações suficientes para comparar." },
};

/* ---------------- Pilares: plano, meta e resultado ---------------- */

export interface PillarHealth {
  name: string; target: number | null;
  planned: number; plannedShare: number | null;
  published: number; result: number | null;
  state: "subir" | "baixar" | "ok" | "cortar" | "reforcar" | "sem-dados";
}

/** Plano = próximos 30 dias do calendário; resultado = publicações com números nos últimos 90 dias (vezes a mediana da marca). */
export function pillarHealth(brand: Brand, posts: Post[], today = new Date()): PillarHealth[] {
  const mine = posts.filter((p) => p.brand_id === brand.id);
  const from = iso(today), to = iso(addDays(today, 30)), since = iso(addDays(today, -90));
  const planned = mine.filter((p) => p.date >= from && p.date <= to && p.status !== "Rejeitado");
  const done = mine.filter((p) => p.date >= since && p.date <= from && hasResults(p));
  const inter = (p: Post) => num(p.likes) + num(p.comments) + num(p.saves) + num(p.shares);
  const med = median(done.map(inter));
  const names = brand.pillars.length ? brand.pillars : [];
  return names.map((name) => {
    const target = brand.pillar_details.find((d) => d.name === name)?.share ?? null;
    const pl = planned.filter((p) => p.pillar === name).length;
    const pub = done.filter((p) => p.pillar === name);
    const result = pub.length >= 2 && med > 0 ? median(pub.map(inter)) / med : null;
    const plannedShare = planned.length ? (pl / planned.length) * 100 : null;
    let state: PillarHealth["state"] = "sem-dados";
    if (result !== null && result <= 0.6) state = "cortar";
    else if (result !== null && result >= 1.4 && target !== null && plannedShare !== null && plannedShare < target + 5) state = "reforcar";
    else if (target !== null && plannedShare !== null) state = plannedShare < target - 8 ? "subir" : plannedShare > target + 8 ? "baixar" : "ok";
    return { name, target, planned: pl, plannedShare, published: pub.length, result, state };
  });
}

export const HEALTH: Record<PillarHealth["state"], { label: string; tone: string }> = {
  subir: { label: "Pouco no plano", tone: "t-peach" },
  baixar: { label: "A mais no plano", tone: "t-peach" },
  ok: { label: "Em linha", tone: "t-sage" },
  cortar: { label: "Rende pouco", tone: "t-rose" },
  reforcar: { label: "Rende muito", tone: "t-sky" },
  "sem-dados": { label: "Sem dados", tone: "t-neutral" },
};

/* ---------------- Ritmo: constância semana a semana ---------------- */

/** Semanas seguidas (até esta) em que se publicou pelo menos o que o ritmo pede. */
export function streak(brand: Brand, posts: Post[], today = new Date()): { weeks: number; perWeek: number } {
  const perWeek = (brand.rhythm ?? []).length || (brand.channels ?? []).reduce((a, c) => a + (c.role === "fora" ? 0 : num(c.perWeek)), 0);
  if (!perWeek) return { weeks: 0, perWeek: 0 };
  const mine = posts.filter((p) => p.brand_id === brand.id && (p.status === "Publicado" || p.status === "Agendado" || p.status === "Aprovado"));
  let weeks = 0;
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  for (let w = 1; w <= 52; w++) {
    const a = iso(addDays(monday, -7 * w)), b = iso(addDays(monday, -7 * w + 6));
    if (mine.filter((p) => p.date >= a && p.date <= b).length >= perWeek) weeks++;
    else break;
  }
  return { weeks, perWeek };
}

/* ---------------- Sinais do passo Adaptar ---------------- */

export type SignalAction =
  | { kind: "share"; pillar: string; value: number }
  | { kind: "test"; title: string; a: string; b: string; pillar: string }
  | { kind: "idea"; title: string; pillar: string; link: string }
  | { kind: "go"; href: string };

export interface StratSignal {
  id: string; source: "Analítica" | "Concorrentes" | "Calendário" | "Público" | "Análise";
  title: string; evidence: string; proposal: string; impact: string; action: SignalAction;
}

const pctTxt = (n: number) => `${Math.round(n)}%`;

export function strategySignals(brand: Brand, db: StratDb & { ideas?: { title: string }[] }, today = new Date()): StratSignal[] {
  const out: StratSignal[] = [];
  const health = pillarHealth(brand, db.posts, today);
  for (const h of health) {
    if (h.state === "reforcar" && h.target !== null)
      out.push({ id: `reforcar-${h.name}`, source: "Analítica", title: `${h.name} rende ${h.result!.toFixed(1).replace(".", ",")} vezes a mediana`, evidence: `${h.published} publicações com resultados nos últimos 90 dias. No plano dos próximos 30 dias está a ${pctTxt(h.plannedShare ?? 0)}; a meta é ${h.target}%.`, proposal: `Subir ${h.name} para ${Math.min(h.target + 10, 60)}%.`, impact: "Pilares, Gerar calendário", action: { kind: "share", pillar: h.name, value: Math.min(h.target + 10, 60) } });
    if (h.state === "cortar" && h.target !== null)
      out.push({ id: `cortar-${h.name}`, source: "Analítica", title: `${h.name} fica abaixo do normal`, evidence: `Mediana de ${h.result!.toFixed(1).replace(".", ",")} vezes a da marca em ${h.published} publicações.`, proposal: `Baixar ${h.name} para ${Math.max(h.target - 10, 5)}% e testar outro formato no próximo.`, impact: "Pilares, Gerar calendário", action: { kind: "share", pillar: h.name, value: Math.max(h.target - 10, 5) } });
    if ((h.state === "subir" || h.state === "baixar") && h.target !== null && h.plannedShare !== null)
      out.push({ id: `plano-${h.name}-${h.state}`, source: "Calendário", title: h.state === "subir" ? `${h.name} está a faltar no plano` : `${h.name} ocupa demasiado do plano`, evidence: `Próximos 30 dias: ${pctTxt(h.plannedShare)} do calendário; a meta é ${h.target}%.`, proposal: h.state === "subir" ? `Planear mais ${h.name} no "Gerar calendário".` : `Trocar uma publicação de ${h.name} por outro pilar.`, impact: "Calendário", action: { kind: "go", href: "/calendario/gerar" } });
  }
  const mine = db.posts.filter((p) => p.brand_id === brand.id);
  const from = iso(today), to = iso(addDays(today, 30));
  const next = mine.filter((p) => p.date >= from && p.date <= to);
  const promo = next.filter((p) => p.intent === "promover").length;
  if (next.length >= 4 && promo / next.length > 0.25)
    out.push({ id: `promo-${from.slice(0, 7)}`, source: "Calendário", title: "Promoção a mais nos próximos 30 dias", evidence: `${promo} de ${next.length} publicações são para promover (${pctTxt((promo / next.length) * 100)}). O saudável é até 20 a 25%.`, proposal: "Trocar uma promoção por uma publicação de valor ou de ligação.", impact: "Calendário", action: { kind: "go", href: "/calendario" } });

  const kindOf = new Map(db.competitors.filter((c) => c.brand_id === brand.id).map((c) => [c.id, c]));
  const recent = iso(addDays(today, -21));
  const themes = stratOf(brand).themes ?? [];
  const themeOf = new Map<string, string>(); for (const t of themes) for (const id of t.posts) themeOf.set(id, t.name);
  const rivalHits = scorePosts(db.competitor_posts.filter((p) => p.brand_id === brand.id)).filter((s) => s.ratio >= 2.5 && s.post.posted_at.slice(0, 10) >= recent && kindOf.get(s.post.competitor_id)?.kind === "concorrente").sort((a, b) => b.ratio - a.ratio).slice(0, 3);
  for (const s of rivalHits) {
    const c = kindOf.get(s.post.competitor_id)!;
    const theme = themeOf.get(s.post.id);
    out.push({ id: `rival-${s.post.id}`, source: "Concorrentes", title: `${c.name} teve uma publicação ${s.ratio.toFixed(1).replace(".", ",")} vezes acima do normal`, evidence: `${s.post.posted_at.slice(0, 10)} · ${s.post.platform} ${s.post.media_type}${theme ? ` · tema ${theme}` : ""}: "${(s.post.caption || "").slice(0, 120)}"`, proposal: theme ? `Testar o tema ${theme} com o ângulo da marca.` : "Ver porque funcionou e testar uma versão própria.", impact: "Calendário, Banco de ideias", action: { kind: "test", title: theme ? `Teste: ${theme}` : `Teste a partir de ${c.name}`, a: "Gancho com pergunta", b: "Gancho com afirmação", pillar: brand.pillars[0] ?? "" } });
  }

  const covered = new Set(brand.pillars.map((p) => p.toLowerCase()));
  const sig = brand.signals ?? [];
  for (const t of themes) {
    if (t.signals.length >= 3 && ![...covered].some((p) => t.name.toLowerCase().includes(p) || p.includes(t.name.toLowerCase())))
      out.push({ id: `procura-${t.name}`, source: "Público", title: `O público pede "${t.name}" e nenhum pilar responde`, evidence: `${t.signals.length} sinais nos comentários. Exemplo: "${sig.find((s) => t.signals.includes(s.id))?.text ?? ""}"`, proposal: `Juntar uma ideia sobre ${t.name} ao banco de ideias.`, impact: "Banco de ideias", action: { kind: "idea", title: t.name, pillar: brand.pillars[0] ?? "", link: "" } });
  }

  const st = streak(brand, db.posts, today);
  if (st.perWeek && st.weeks === 0 && mine.some((p) => p.status === "Publicado"))
    out.push({ id: `ritmo-${iso(today).slice(0, 10)}`, source: "Calendário", title: "A semana passada ficou abaixo do ritmo", evidence: `O ritmo pede ${st.perWeek} publicações por semana.`, proposal: "Ver os espaços por preencher no calendário.", impact: "Calendário", action: { kind: "go", href: "/calendario" } });

  const handled = stratOf(brand).handled ?? {};
  return out.filter((s) => !handled[s.id]);
}

/* ---------------- Objetivos ---------------- */

export const AMBITION = [
  { v: 0.1, label: "Conservador", note: "+10%" },
  { v: 0.25, label: "Realista", note: "+25%" },
  { v: 0.5, label: "Ambicioso", note: "+50%" },
];
