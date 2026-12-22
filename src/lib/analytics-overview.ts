/**
 * Analítica em visão geral: as métricas que as ferramentas de referência mostram primeiro
 * (Buffer Analyze, Meta Business Suite, Socialinsider) e que existem sem acesso às contas.
 * Tudo calculado a partir das publicações e seguidores recolhidos. Nada é inventado aqui.
 *
 * Sem login nas redes não há alcance, impressões, guardados do Instagram, cliques nem visitas ao perfil:
 * a taxa de interação é, como nas ferramentas de benchmark, interações ÷ seguidores da rede.
 */
import { addDays, parseDate } from "./format";
import { followersAt, num } from "./metrics";
import { interactionsOf, DOW_LONG, SLOTS, type Analysis } from "./analytics";
import type { Competitor, CompetitorPost, Post, Stat } from "./types";

export const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const isVideoFormat = (f: string) => /reel|v[íi]deo|tiktok/i.test(f);

/** Taxa de interação de uma publicação: interações ÷ seguidores da rede nesse dia, em percentagem. */
export function rateFn(stats: Stat[]) {
  const cache = new Map<string, number>();
  return (p: Post): number | null => {
    const pf = p.platforms[0];
    const k = `${pf}|${p.date}`;
    if (!cache.has(k)) {
      const st = stats.filter((s) => s.platform === pf);
      cache.set(k, followersAt(st, p.date) || followersAt(st, addDays(p.date, 30)));
    }
    const f = cache.get(k)!;
    return f ? (interactionsOf(p) / f) * 100 : null;
  };
}

export interface Kpis {
  followers: number; followersGrowth: number | null; followersPct: number | null;
  interactions: number; interactionsPrev: number;
  rate: number | null; ratePrev: number | null;
  views: number; viewsPrev: number; videos: number;
  posts: number; postsPrev: number; perWeek: number;
  perPost: number; perPostPrev: number;
  comments: number; commentsPrev: number;
  shares: number; sharesPrev: number;
}

const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

export function kpis(a: Analysis, stats: Stat[]): Kpis {
  const rate = rateFn(stats);
  const f0 = a.followers.now - (a.followers.growth ?? 0);
  return {
    followers: a.followers.now, followersGrowth: a.followers.growth, followersPct: a.followers.growth !== null && f0 ? (a.followers.growth / f0) * 100 : null,
    interactions: a.now.interactions, interactionsPrev: a.before.interactions,
    rate: avg(a.cur.map(rate)), ratePrev: avg(a.prev.map(rate)),
    views: a.now.views, viewsPrev: a.before.views, videos: a.cur.filter((p) => isVideoFormat(p.format) && p.views !== null).length,
    posts: a.now.posts, postsPrev: a.before.posts, perWeek: (a.now.posts / a.len) * 7,
    perPost: median(a.cur.map(interactionsOf)), perPostPrev: median(a.prev.map(interactionsOf)),
    comments: a.now.comments, commentsPrev: a.before.comments,
    shares: a.now.shares, sharesPrev: a.before.shares,
  };
}

/** Série do período e do período anterior, nos mesmos blocos (dia a dia até 14 dias; depois semana a semana). */
export type SeriesKey = "interactions" | "views" | "posts" | "followers";
export function periodSeries(a: Analysis, stats: Stat[], key: SeriesKey) {
  // até um mês, dia a dia (como no Meta Business Suite); acima, semanas completas contadas a partir de hoje
  const step = a.len <= 31 ? 1 : 7;
  const n = Math.floor(a.len / step);
  const val = (l: Post[]) => key === "interactions" ? l.reduce((s, p) => s + interactionsOf(p), 0) : key === "views" ? l.reduce((s, p) => s + num(p.views), 0) : l.length;
  const make = (end: string, list: Post[]) => Array.from({ length: n }, (_, i) => {
    const t = addDays(end, -(n - 1 - i) * step), f = addDays(t, -step + 1);
    if (key === "followers") return followersAt(stats, t);
    return val(list.filter((p) => p.date >= f && p.date <= t));
  });
  const labels = Array.from({ length: n }, (_, i) => addDays(a.to, -(n - 1 - i) * step - step + 1));
  // interações, visualizações e publicações em acumulado: lê-se o ritmo sem os picos de cada dia
  const acc = (l: number[]) => key === "followers" ? l : l.reduce<number[]>((o, v) => [...o, (o[o.length - 1] ?? 0) + v], []);
  return { labels, step, cur: acc(make(a.to, a.cur)), prev: acc(make(a.prevTo, a.prev)) };
}

/** Desempenho por formato: interações medianas por publicação e peso no total publicado. */
export interface FormatRow { name: string; n: number; share: number; perPost: number; views: number | null }
export function byFormat(cur: Post[]): FormatRow[] {
  const m = new Map<string, Post[]>();
  for (const p of cur) m.set(p.format || "Outro", [...(m.get(p.format || "Outro") ?? []), p]);
  return [...m.entries()].map(([name, l]) => {
    const v = l.filter((p) => p.views !== null).map((p) => num(p.views));
    return { name, n: l.length, share: (l.length / cur.length) * 100, perPost: median(l.map(interactionsOf)), views: v.length ? median(v) : null };
  }).sort((x, y) => y.perPost - x.perPost);
}

/** Comparação com os concorrentes acompanhados, no mesmo período e nas mesmas redes. */
export interface BenchRow { id: string; name: string; self: boolean; posts: number; perWeek: number; perPost: number; rate: number | null; videoViews: number | null; videoShare: number }
export function benchmark(competitors: Competitor[], cposts: CompetitorPost[], brandId: string, from: string, to: string, platform?: string): BenchRow[] {
  const len = Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / 86400000) + 1;
  const rows: BenchRow[] = [];
  for (const c of competitors) {
    if (c.brand_id !== brandId || (c.kind !== "marca" && c.kind !== "concorrente")) continue;
    const l = cposts.filter((p) => p.competitor_id === c.id && p.posted_at && p.posted_at.slice(0, 10) >= from && p.posted_at.slice(0, 10) <= to && (!platform || p.platform === platform));
    if (!l.length) continue;
    const inter = (p: CompetitorPost) => num(p.likes) + num(p.comments) + num(p.shares);
    const fol = (p: CompetitorPost) => p.platform === "Instagram" ? num(c.followers) : p.platform === "TikTok" ? num(c.tiktok_followers) : 0;
    const rates = l.filter((p) => fol(p) > 0).map((p) => (inter(p) / fol(p)) * 100);
    const vids = l.filter((p) => /reel|v[íi]deo/i.test(p.media_type) || p.platform === "TikTok");
    const vv = vids.filter((p) => p.views !== null).map((p) => num(p.views));
    rows.push({
      id: c.id, name: c.name, self: c.kind === "marca", posts: l.length, perWeek: (l.length / len) * 7,
      perPost: median(l.map(inter)), rate: rates.length ? rates.reduce((s, x) => s + x, 0) / rates.length : null,
      videoViews: vv.length ? median(vv) : null, videoShare: (vids.length / l.length) * 100,
    });
  }
  return rows.sort((x, y) => Number(y.self) - Number(x.self) || (y.rate ?? 0) - (x.rate ?? 0) || y.perPost - x.perPost);
}

const n1 = (n: number) => n.toLocaleString("pt-PT", { maximumFractionDigits: 1 });
const n0 = (n: number) => Math.round(n).toLocaleString("pt-PT");
const x1 = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;

/** Recomendação: o que fazer, o número em que se baseia e para onde leva. */
export interface Rec { title: string; basis: string; tone: "up" | "down"; href?: string; action?: string }

/**
 * Recomendações a partir dos números do período, por ordem de impacto.
 * Só entram diferenças grandes (pelo menos 30%) e grupos com pelo menos 3 publicações.
 */
export function recommendations(a: Analysis, k: Kpis, formats: FormatRow[], bench: BenchRow[]): Rec[] {
  const out: (Rec & { w: number })[] = [];
  const me = bench.find((b) => b.self);
  const rivals = bench.filter((b) => !b.self);

  // 1. Formato que rende mais por publicação face ao que mais se publica
  const solid = formats.filter((f) => f.n >= 3);
  if (solid.length >= 2) {
    const best = solid[0], most = [...solid].sort((x, y) => y.n - x.n)[0];
    const worst = solid[solid.length - 1];
    if (best.name !== most.name && most.perPost > 0 && best.perPost / most.perPost >= 1.3)
      out.push({ w: best.perPost / most.perPost, tone: "up", title: `Dar mais espaço a ${best.name.toLowerCase()}`, basis: `${best.name} soma ${n0(best.perPost)} interações por publicação, ${x1(best.perPost / most.perPost)} ${most.name.toLowerCase()}, que é ${n0(most.share)}% do que se publica (${best.n} e ${most.n} publicações).`, href: "/calendario/gerar", action: "Gerar calendário" });
    else if (best.name === most.name && solid[1].perPost > 0 && best.perPost / solid[1].perPost >= 1.3)
      out.push({ w: best.perPost / solid[1].perPost, tone: "up", title: `Manter ${best.name.toLowerCase()} como base`, basis: `É o formato mais publicado (${n0(best.share)}%) e o que mais rende: ${n0(best.perPost)} interações por publicação, ${x1(best.perPost / solid[1].perPost)} ${solid[1].name.toLowerCase()}.` });
    else if (worst.perPost > 0 && best.perPost / worst.perPost >= 1.5)
      out.push({ w: best.perPost / worst.perPost, tone: "down", title: `Rever ${worst.name.toLowerCase()}`, basis: `${worst.name} fica em ${n0(worst.perPost)} interações por publicação, contra ${n0(best.perPost)} em ${best.name.toLowerCase()} (${worst.n} e ${best.n} publicações).`, href: "/calendario/gerar", action: "Gerar calendário" });
  }

  // 2. Ritmo face aos concorrentes
  if (me && rivals.length >= 2) {
    const r = median(rivals.map((x) => x.perWeek));
    if (r > 0 && me.perWeek / r <= 0.75)
      out.push({ w: r / Math.max(0.1, me.perWeek), tone: "down", title: "Publicar com mais regularidade", basis: `A marca publica ${n1(me.perWeek)} vezes por semana; a mediana dos ${rivals.length} concorrentes é ${n1(r)}.`, href: "/calendario/gerar", action: "Gerar calendário" });
  }

  // 3. Taxa de interação face aos concorrentes
  if (me?.rate != null) {
    const rr = rivals.map((x) => x.rate).filter((x): x is number => x !== null);
    if (rr.length >= 2) {
      const r = median(rr);
      if (r > 0 && me.rate / r <= 0.75)
        out.push({ w: r / Math.max(0.01, me.rate), tone: "down", title: "Recuperar a interação face ao setor", basis: `Taxa de interação de ${n1(me.rate)}% contra ${n1(r)}% de mediana nos concorrentes. Ver em Concorrentes o que as publicações deles têm em comum.`, href: "/concorrentes", action: "Ver concorrentes" });
      else if (r > 0 && me.rate / r >= 1.25)
        out.push({ w: me.rate / r, tone: "up", title: "Manter a linha atual", basis: `Taxa de interação de ${n1(me.rate)}%, ${x1(me.rate / r)} a mediana dos concorrentes (${n1(r)}%).` });
    }
    // interações por publicação e visualizações dos vídeos face ao setor
    const pp = median(rivals.map((x) => x.perPost));
    if (pp > 0 && me.perPost / pp <= 0.75)
      out.push({ w: pp / Math.max(1, me.perPost), tone: "down", title: "Subir as interações por publicação", basis: `${n0(me.perPost)} interações por publicação contra ${n0(pp)} de mediana nos concorrentes. As publicações deles que mais resultaram estão em Concorrentes.`, href: "/concorrentes", action: "Ver concorrentes" });
    const vv = rivals.map((x) => x.videoViews).filter((x): x is number => x !== null);
    if (me.videoViews !== null && vv.length >= 2) {
      const r = median(vv);
      if (r > 0 && me.videoViews / r <= 0.75)
        out.push({ w: r / Math.max(1, me.videoViews), tone: "down", title: "Prender mais nos primeiros segundos dos vídeos", basis: `Os vídeos da marca têm ${n0(me.videoViews)} visualizações medianas; os dos concorrentes, ${n0(r)}. A diferença está em quem chega ao vídeo, por isso o gancho e a capa pesam mais.` });
      else if (r > 0 && me.videoViews / r >= 1.3)
        out.push({ w: me.videoViews / r, tone: "up", title: "Apostar no vídeo, que já se destaca", basis: `${n0(me.videoViews)} visualizações medianas por vídeo, ${x1(me.videoViews / r)} a mediana dos concorrentes (${n0(r)}).`, href: "/calendario/gerar", action: "Gerar calendário" });
    }
    // vídeo
    const vr = rivals.filter((x) => x.posts >= 3);
    if (vr.length >= 2) {
      const sv = median(vr.map((x) => x.videoShare));
      if (sv - me.videoShare >= 25)
        out.push({ w: 1 + (sv - me.videoShare) / 50, tone: "down", title: "Publicar mais vídeo", basis: `${n0(me.videoShare)}% das publicações da marca são vídeo; nos concorrentes, ${n0(sv)}%.`, href: "/calendario/gerar", action: "Gerar calendário" });
    }
  }

  // 4. Conversa: comentários face aos gostos
  if (a.now.likes >= 50) {
    const ratio = (a.now.comments / a.now.likes) * 100;
    if (ratio < 2) out.push({ w: 1.2, tone: "down", title: "Puxar por comentários", basis: `Há ${n1(ratio)} comentários por cada 100 gostos no período (${n0(a.now.comments)} comentários, ${n0(a.now.likes)} gostos). Fechar com uma pergunta concreta ajuda.` });
  }

  // 5. Evolução face ao período anterior
  if (k.perPostPrev > 0 && k.posts >= 3 && a.prev.length >= 3) {
    const c = k.perPost / k.perPostPrev;
    if (c <= 0.7) out.push({ w: 1 / c, tone: "down", title: "Perceber a quebra de interação", basis: `${n0(k.perPost)} interações por publicação, contra ${n0(k.perPostPrev)} no período anterior. Comparar as melhores publicações dos dois períodos.` });
  }

  // 6. Melhor altura (histórico)
  let best: { d: number; s: number; e: number; n: number } | null = null;
  a.heat.forEach((row, d) => row.forEach((c, s) => { if (c.n >= 3 && c.eng !== null && (!best || c.eng > best.e)) best = { d, s, e: c.eng, n: c.n }; }));
  const cells = a.heat.flat().filter((c) => c.n >= 3 && c.eng !== null).map((c) => c.eng!);
  if (best && cells.length >= 3) {
    const b = best as { d: number; s: number; e: number; n: number };
    const m = median(cells);
    if (m > 0 && b.e / m >= 1.3) out.push({ w: b.e / m, tone: "up", title: `Concentrar ${b.d > 4 ? "ao" : "à"} ${DOW_LONG[b.d]}, ${SLOTS[b.s].label.toLowerCase()}`, basis: `É o momento com melhor taxa de interação no histórico da marca: ${x1(b.e / m)} a mediana dos restantes (${b.n} publicações).` });
  }

  // 7. Semanas sem publicar
  if (a.tests.emptyWeeks) out.push({ w: 1 + a.tests.emptyWeeks, tone: "down", title: "Não deixar semanas vazias", basis: `${a.tests.emptyWeeks} ${a.tests.emptyWeeks === 1 ? "semana ficou" : "semanas ficaram"} sem publicações no período.`, href: "/calendario", action: "Abrir calendário" });

  return out.sort((x, y) => y.w - x.w).slice(0, 4).map(({ w: _w, ...r }) => r);
}
