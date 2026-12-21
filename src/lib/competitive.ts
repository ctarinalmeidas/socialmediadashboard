/**
 * Concorrentes: comparação do conjunto, oportunidades e sugestões de contas a acompanhar (Cat, 21/12).
 * Método das referências de análise competitiva (Sprout Social, Socialinsider, Later, Hootsuite):
 * 1. Escolher o conjunto (concorrentes diretos do mesmo mercado) e rever quem falta.
 * 2. Comparar eficiência, não tamanho: publicações por semana, taxa de interação, interações por publicação
 *    e quota de interações do conjunto (o "share of engagement", a parte medível da quota de voz sem escuta social).
 * 3. Ler o que funciona nas publicações (formato, gancho, tema) face ao habitual de cada conta.
 * 4. Encontrar o espaço livre: o que rende nos concorrentes e a marca não faz, temas que ninguém trabalha,
 *    formatos e redes pouco usados no setor.
 * Só dados públicos recolhidos; sem dados, nada aparece. Nada de notas, pontuações nem graus de confiança.
 */
import { benchmark } from "./analytics-overview";
import { offMarket } from "./rival-fit";
import { igHandle, ttHandle } from "./handles";
import { interactions, type Scored } from "./outliers";
import type { Finding } from "./post-analysis";
import type { RadarData } from "./radar-shared";
import type { Competitor, CompetitorPost, StratTheme } from "./types";
import { DEF, minGroup, tagValue, type PostTags } from "./content-shared";

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); if (!s.length) return 0; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const pc = (x: number) => `${Math.round(x * 100)}%`;
const times = (r: number) => `×${r.toLocaleString("pt-PT", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}`;
const n1 = (n: number) => n.toLocaleString("pt-PT", { maximumFractionDigits: 1 });
export const FORMAT_PT: Record<string, string> = { Video: "Vídeo", Reel: "Vídeo", Image: "Imagem", Sidecar: "Carrossel", Carousel: "Carrossel" };
const formatOf = (p: CompetitorPost) => (p.platform === "TikTok" ? "Vídeo" : FORMAT_PT[p.media_type] ?? (p.media_type || "Outro"));

/** Uma conta do conjunto no período: a marca (referência) ou um concorrente. */
export interface SetRow {
  c: Competitor; self: boolean; n: number; perWeek: number; perPost: number;
  /** Interações ÷ seguidores da rede, por publicação (média, como na Analítica). */
  rate: number | null;
  /** Parte das interações do conjunto (marca + concorrentes) no período. */
  share: number;
  format: { name: string; pct: number } | null;
  /** Parte das publicações que falam dos produtos da marca (raízes do núcleo e do nicho). */
  product: number | null;
  best: CompetitorPost | null;
  /** Última publicação recolhida (qualquer data). */
  last: string | null;
  nets: string[];
}

export function setRows(accounts: Competitor[], posts: CompetitorPost[], brandId: string, since: number, until: number, stems: string[]): SetRow[] {
  const from = new Date(since).toISOString().slice(0, 10), to = new Date(Math.min(until, Date.now())).toISOString().slice(0, 10);
  const bench = new Map(benchmark(accounts, posts, brandId, from, to).map((r) => [r.id, r]));
  const inRange = (p: CompetitorPost) => { const t = Date.parse(p.posted_at); return t >= since && t <= until; };
  const rows = accounts.map((c) => {
    const all = posts.filter((p) => p.competitor_id === c.id);
    const cur = all.filter(inRange);
    const b = bench.get(c.id);
    const fm = new Map<string, number>();
    cur.forEach((p) => fm.set(formatOf(p), (fm.get(formatOf(p)) ?? 0) + 1));
    const top = [...fm.entries()].sort((x, y) => y[1] - x[1])[0];
    const about = stems.length ? cur.filter((p) => { const t = fold(p.caption).replace(/[^a-z0-9]/g, ""); return stems.some((s) => t.includes(s)); }).length : 0;
    return {
      c, self: c.kind === "marca", n: cur.length, perWeek: b?.perWeek ?? 0, perPost: b?.perPost ?? 0, rate: b?.rate ?? null, share: 0,
      sum: cur.reduce((s, p) => s + interactions(p), 0),
      format: top ? { name: top[0], pct: top[1] / cur.length } : null,
      product: stems.length && cur.length ? about / cur.length : null,
      best: [...cur].sort((x, y) => interactions(y) - interactions(x))[0] ?? null,
      last: all.map((p) => p.posted_at).sort().pop() ?? null,
      nets: [...new Set(all.map((p) => p.platform))],
    };
  });
  const total = rows.reduce((s, r) => s + r.sum, 0);
  return rows.map(({ sum, ...r }) => ({ ...r, share: total ? sum / total : 0 }))
    .sort((a, b) => Number(b.self) - Number(a.self) || b.share - a.share);
}

/** Mediana dos concorrentes (sem a marca) para os indicadores do Resumo. */
export function setMedians(rows: SetRow[]) {
  const r = rows.filter((x) => !x.self && x.n > 0);
  const rates = r.map((x) => x.rate).filter((x): x is number => x != null);
  return { perWeek: r.length ? median(r.map((x) => x.perWeek)) : null, rate: rates.length ? median(rates) : null, perPost: r.length ? median(r.map((x) => x.perPost)) : null, share: r.length ? median(r.map((x) => x.share)) : null };
}

export type OppKind = "padrao" | "tema" | "territorio" | "formato" | "rede" | "ritmo";
export interface Opportunity { kind: OppKind; title: string; basis: string; examples: Scored[]; idea?: { title: string; format: string; pillar: string } }
export const OPP_LABEL: Record<OppKind, string> = { padrao: "Padrão que rende", tema: "Tema por explorar", territorio: "Território próprio", formato: "Formato", rede: "Rede", ritmo: "Ritmo" };

/**
 * Oportunidades para a marca, cada uma com os números em que se baseia. No máximo 6, pela ordem de impacto.
 * Nunca passatempos nem sorteios (regra da Cat para recomendações).
 */
export function opportunities(o: {
  brandName: string; works: Finding[]; rows: SetRow[]; themes: StratTheme[];
  rivalScored: Scored[]; selfScored: Scored[]; days: number;
}): Opportunity[] {
  const out: Opportunity[] = [];
  const { brandName: bn } = o;
  const self = o.rows.find((r) => r.self);
  const rivals = o.rows.filter((r) => !r.self && r.n > 0);
  const hasSelf = !!self && self.n > 0;

  // 1. O que rende nos concorrentes e a marca faz menos.
  if (hasSelf) {
    for (const f of o.works) {
      if (/passatempo|sorteio/i.test(f.group) || f.shareBrand == null) continue;
      if (f.shareBrand + 0.15 > f.shareRivals) continue;
      out.push({
        kind: "padrao",
        title: `${f.dim}: ${f.group}`,
        basis: `Nos concorrentes rende ${times(f.ratio)} o habitual da conta (${f.n} publicações). Está em ${pc(f.shareRivals)} das publicações deles e em ${pc(f.shareBrand)} das da ${bn}.`,
        examples: f.examples,
        idea: { title: `${f.dim}: ${f.group}`, format: f.dim === "Formato" ? f.group : "", pillar: "" },
      });
    }
  }

  // 2. Temas: os que rendem nos concorrentes e a marca não trabalha; os que só a marca trabalha.
  const rivalByTheme = new Map<string, Scored[]>(), selfByTheme = new Map<string, Scored[]>();
  const themeOf = new Map<string, string>();
  o.themes.forEach((t) => t.posts.forEach((id) => themeOf.set(id, t.name)));
  for (const s of o.rivalScored) { const t = themeOf.get(s.post.id); if (t) rivalByTheme.set(t, [...(rivalByTheme.get(t) ?? []), s]); }
  for (const s of o.selfScored) { const t = themeOf.get(s.post.id); if (t) selfByTheme.set(t, [...(selfByTheme.get(t) ?? []), s]); }
  const rivalTotal = o.rivalScored.length, selfTotal = o.selfScored.length;
  for (const t of o.themes) {
    const r = rivalByTheme.get(t.name) ?? [], m = selfByTheme.get(t.name) ?? [];
    const rated = r.filter((x) => x.ratio > 0);
    const ratio = rated.length ? median(rated.map((x) => x.ratio)) : 0;
    const rs = rivalTotal ? r.length / rivalTotal : 0, ms = selfTotal ? m.length / selfTotal : 0;
    if (hasSelf && rated.length >= 3 && ratio >= 1.2 && ms < rs / 2 && !/passatempo|sorteio/i.test(t.name)) {
      const accts = new Set(r.map((x) => x.post.competitor_id)).size;
      out.push({
        kind: "tema", title: t.name,
        basis: `${r.length} publicações de ${accts} ${accts === 1 ? "concorrente" : "concorrentes"}, ${times(ratio)} o habitual de cada conta. ${m.length ? `A ${bn} publicou ${m.length} (${pc(ms)} das publicações).` : `A ${bn} não publicou sobre o tema no período.`}`,
        examples: [...r].sort((a, b) => b.ratio - a.ratio).slice(0, 3), idea: { title: t.name, format: "", pillar: t.name },
      });
    }
    if (hasSelf && m.length >= 3 && r.length === 0 && rivals.length >= 2) {
      const mr = m.filter((x) => x.ratio > 0);
      const sr = mr.length ? median(mr.map((x) => x.ratio)) : 0;
      out.push({
        kind: "territorio", title: t.name,
        basis: `Só a ${bn} publica sobre o tema: ${m.length} publicações no período, nenhuma dos ${rivals.length} concorrentes.${sr ? ` Rende ${times(sr)} o habitual da ${bn}.` : ""}`,
        examples: [], idea: { title: t.name, format: "", pillar: t.name },
      });
    }
  }

  // 3. Formato pouco usado no setor que rende na própria marca.
  if (hasSelf && rivalTotal >= 12) {
    const byF = new Map<string, Scored[]>();
    o.selfScored.filter((x) => x.ratio > 0).forEach((x) => byF.set(formatOf(x.post), [...(byF.get(formatOf(x.post)) ?? []), x]));
    for (const [f, list] of byF) {
      const rShare = o.rivalScored.filter((x) => formatOf(x.post) === f).length / rivalTotal;
      const r = median(list.map((x) => x.ratio));
      if (list.length >= 3 && r >= 1.2 && rShare < 0.15) out.push({
        kind: "formato", title: f,
        basis: `${f} é ${pc(rShare)} das publicações dos concorrentes. Na ${bn} rende ${times(r)} o habitual (${list.length} publicações).`,
        examples: [], idea: { title: f, format: f, pillar: "" },
      });
    }
  }

  // 4. Rede onde a maioria dos concorrentes publica e a marca não tem publicações recolhidas.
  if (self && rivals.length >= 2) {
    const nets = new Map<string, number>();
    rivals.forEach((r) => r.nets.forEach((n) => nets.set(n, (nets.get(n) ?? 0) + 1)));
    for (const [net, k] of nets) if (k / rivals.length >= 0.5 && !self.nets.includes(net)) out.push({
      kind: "rede", title: net,
      basis: `${k} de ${rivals.length} concorrentes publicam no ${net}. A ${bn} não tem publicações recolhidas nesta rede.`, examples: [],
    });
  }

  // 5. Ritmo bem abaixo do conjunto.
  const med = setMedians(o.rows);
  if (hasSelf && med.perWeek != null && med.perWeek >= 2 && self!.perWeek < med.perWeek / 2) out.push({
    kind: "ritmo", title: "Publicar com mais regularidade",
    basis: `A ${bn} publicou ${n1(self!.perWeek)} vezes por semana nos últimos ${o.days} dias; a mediana dos concorrentes foi ${n1(med.perWeek)}.`, examples: [],
  });

  const order: OppKind[] = ["padrao", "tema", "territorio", "formato", "rede", "ritmo"];
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).slice(0, 6);
}

/** Conta encontrada nos dados recolhidos do nicho que ainda não é acompanhada. */
export interface Suggestion { key: string; name: string; net: "Instagram" | "TikTok" | "Facebook"; handle: string; proofs: string[]; weight: number }

/**
 * Sugestões de concorrentes a partir do que já foi recolhido nas Tendências (sem custo):
 * donos de publicações de topo nas hashtags do nicho (Instagram), autores dos vídeos de topo das palavras do nicho (TikTok)
 * e páginas com anúncios ativos nas palavras do núcleo (Meta Ad Library). Ficam de fora as contas já acompanhadas,
 * as retiradas pela equipa, a própria marca e quem está fora do mercado (media, criadores, eventos…).
 */
export function suggestions(radar: RadarData | undefined, competitors: Competitor[], removed: string[], brandName: string): Suggestion[] {
  if (!radar) return [];
  const known = new Set<string>([brandName, ...removed].map(fold));
  for (const c of competitors) {
    [c.name, igHandle(c.instagram), ttHandle(c.tiktok), c.facebook].filter(Boolean).forEach((x) => known.add(fold(x)));
  }
  const map = new Map<string, Suggestion>();
  const add = (net: Suggestion["net"], raw: string, proof: string, w: number) => {
    const handle = net === "Facebook" ? raw.trim() : raw.replace(/^@/, "").trim().toLowerCase();
    if (!handle || known.has(fold(handle)) || offMarket(handle)) return;
    const key = `${net}|${fold(handle)}`;
    const cur = map.get(key) ?? { key, name: handle, net, handle, proofs: [], weight: 0 };
    if (!cur.proofs.includes(proof)) cur.proofs.push(proof);
    cur.weight += w;
    map.set(key, cur);
  };
  for (const t of radar.instagram?.tags ?? []) {
    const by = new Map<string, number>();
    t.posts.forEach((p) => p.owner && by.set(p.owner, (by.get(p.owner) ?? 0) + 1));
    for (const [owner, k] of by) add("Instagram", owner, `${k} ${k === 1 ? "publicação" : "publicações"} de topo em #${t.tag}`, k);
  }
  for (const kw of radar.tiktok?.keyword ?? []) {
    const by = new Map<string, number>();
    kw.videos.forEach((v) => v.author && by.set(v.author, (by.get(v.author) ?? 0) + 1));
    for (const [a, k] of by) add("TikTok", a, `${k} ${k === 1 ? "vídeo" : "vídeos"} de topo em #${kw.tag}`, k);
  }
  for (const n of radar.networks ?? []) {
    const pages = new Set([...(n.facebook?.pages ?? []), ...(n.facebook?.samples ?? []).map((s) => s.page)]);
    pages.forEach((p) => add("Facebook", p, `anúncios ativos com "${n.k}"`, 2));
  }
  // Uma só publicação numa hashtag não chega: precisa de 2 sinais ou de anúncios.
  return [...map.values()].filter((s) => s.weight >= 2).sort((a, b) => b.weight - a.weight || b.proofs.length - a.proofs.length).slice(0, 8);
}

/* ---------- Estrutura completa (Cat, 21/12 13:12): Hootsuite, Sprout Social, Minter.io e Social Blade ---------- */

/** Seguidores por dia de cada conta: `insights` id `followers-<marca>` (`kind = 'followers'`), gravado por `syncBrand`. O histórico começa no dia em que a conta passa a ser acompanhada. */
export type FollowerDays = Record<string, Record<string, { ig?: number; tt?: number; fb?: number }>>;
const total = (v?: { ig?: number; tt?: number; fb?: number }) => (v ? (v.ig ?? 0) + (v.tt ?? 0) + (v.fb ?? 0) || null : null);

export interface FollowerSeries { id: string; points: { day: string; n: number }[]; now: number | null; d7: number | null; d30: number | null }
/** Série de seguidores (todas as redes somadas) e variação a 7 e 30 dias, só com dias registados. */
export function followerSeries(days: FollowerDays | undefined, ids: string[], since: number, until: number): FollowerSeries[] {
  const keys = Object.keys(days ?? {}).sort();
  const at = (id: string, day: string) => total(days?.[day]?.[id]);
  const before = (id: string, ms: number) => { const lim = new Date(ms).toISOString().slice(0, 10); for (let i = keys.length - 1; i >= 0; i--) if (keys[i] <= lim && at(id, keys[i]) != null) return at(id, keys[i]); return null; };
  const from = new Date(since).toISOString().slice(0, 10), to = new Date(until).toISOString().slice(0, 10);
  return ids.map((id) => {
    const all = keys.map((day) => ({ day, n: at(id, day) })).filter((p): p is { day: string; n: number } => p.n != null);
    const now = all.length ? all[all.length - 1].n : null;
    const first = all[0]?.day;
    const diff = (d: number) => { if (now == null || !first) return null; const lim = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10); if (first > lim) return null; const b = before(id, Date.now() - d * 86400000); return b == null ? null : now - b; };
    return { id, points: all.filter((p) => p.day >= from && p.day <= to), now, d7: diff(7), d30: diff(30) };
  });
}

/** Hashtags dos concorrentes no período: quantas publicações, contas e interações face ao habitual de cada conta (mediana). */
export interface TagRow { tag: string; n: number; accounts: number; ratio: number; brandUses: boolean }
const tagsOf = (caption: string) => [...new Set((caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((t) => t.toLowerCase()))];
export function hashtagStats(rivals: Scored[], brandPosts: CompetitorPost[]): TagRow[] {
  const mine = new Set(brandPosts.flatMap((p) => tagsOf(p.caption)));
  const by = new Map<string, Scored[]>();
  for (const s of rivals) for (const t of tagsOf(s.post.caption)) by.set(t, [...(by.get(t) ?? []), s]);
  return [...by.entries()].map(([tag, xs]) => ({ tag, n: xs.length, accounts: new Set(xs.map((x) => x.post.competitor_id)).size, ratio: median(xs.map((x) => x.ratio)), brandUses: mine.has(tag) }));
}

/** Melhor altura no setor: dia da semana × bloco de 3 horas, mediana das vezes o habitual de cada conta (só células com 2 ou mais publicações). */
export const HOUR_BLOCKS = [[6, 9], [9, 12], [12, 15], [15, 18], [18, 21], [21, 24]] as const;
export const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
export function bestTime(xs: Scored[]): { cells: ({ n: number; ratio: number } | null)[][]; best: { day: number; block: number; ratio: number; n: number } | null; outside: number } {
  const grid: Scored[][][] = WEEKDAYS.map(() => HOUR_BLOCKS.map(() => []));
  let outside = 0;
  for (const s of xs) {
    const d = new Date(s.post.posted_at), h = d.getHours(), wd = (d.getDay() + 6) % 7;
    const b = HOUR_BLOCKS.findIndex(([a, z]) => h >= a && h < z);
    if (b < 0) { outside++; continue; }
    grid[wd][b].push(s);
  }
  let best: { day: number; block: number; ratio: number; n: number } | null = null;
  const cells = grid.map((row, day) => row.map((g, block) => {
    if (g.length < 2) return g.length ? { n: g.length, ratio: NaN } : null;
    const ratio = median(g.map((x) => x.ratio));
    if (g.length >= 3 && (!best || ratio > best.ratio)) best = { day, block, ratio, n: g.length };
    return { n: g.length, ratio };
  }));
  return { cells, best, outside };
}

/** Tabela diária de uma conta (estilo Social Blade): seguidores registados, variação, publicações e interações do dia. */
export interface DayRow { day: string; followers: number | null; change: number | null; posts: number; inter: number }
export function dailyRows(days: FollowerDays | undefined, id: string, posts: CompetitorPost[], since: number, until: number): DayRow[] {
  const from = new Date(since).toISOString().slice(0, 10), to = new Date(Math.min(until, Date.now())).toISOString().slice(0, 10);
  const all = new Set<string>([...Object.keys(days ?? {}).filter((d) => total(days?.[d]?.[id]) != null), ...posts.map((p) => p.posted_at.slice(0, 10))]);
  const sorted = [...all].filter((d) => d >= from && d <= to).sort();
  const fdays = Object.keys(days ?? {}).filter((d) => total(days?.[d]?.[id]) != null).sort();
  return sorted.map((day) => {
    const f = total(days?.[day]?.[id]);
    const prev = fdays.filter((d) => d < day).pop();
    const pf = prev ? total(days?.[prev]?.[id]) : null;
    const ps = posts.filter((p) => p.posted_at.slice(0, 10) === day);
    return { day, followers: f, change: f != null && pf != null ? f - pf : null, posts: ps.length, inter: ps.reduce((s, p) => s + interactions(p), 0) };
  }).reverse();
}

/** Interações por tipo (média por publicação): gostos, comentários e partilhas. */
export function interactionTypes(posts: CompetitorPost[]) {
  const n = posts.length || 1;
  const likes = posts.reduce((s, p) => s + (p.likes ?? 0), 0) / n, comments = posts.reduce((s, p) => s + (p.comments ?? 0), 0) / n, shares = posts.reduce((s, p) => s + (p.shares ?? 0), 0) / n;
  return { likes, comments, shares, total: likes + comments + shares };
}

/** Mistura de formatos de uma conta (parte de cada formato). */
export function formatMix(posts: CompetitorPost[]) {
  const m = new Map<string, number>();
  posts.forEach((p) => m.set(formatOf(p), (m.get(formatOf(p)) ?? 0) + 1));
  return [...m.entries()].map(([name, n]) => ({ name, n, pct: posts.length ? n / posts.length : 0 })).sort((a, b) => b.n - a.n);
}

/* ---------- Recomendações de conteúdo (Cat, 21/12 14:33) ----------
 * Um resumo simples e formal que junta as análises dos concorrentes com o estado atual da página da marca,
 * e as recomendações de conteúdo a seguir na gestão da página. Cada frase usa só números calculados.
 */
export interface ContentRec { action: string; why: string; how: string; examples: Scored[]; idea?: { title: string; format: string; pillar: string } }
export interface ContentPlan { now: string | null; rivals: string | null; strengths: string | null; recs: ContentRec[] }

/** Dimensões da análise das publicações que dizem respeito ao conteúdo (não ao formato, à hora nem às hashtags). */
const CONTENT_DIMS: string[] = ["Gancho", "Legenda", "Chamada à ação", "Produto"];
const vezes = (r: number) => `${r.toLocaleString("pt-PT", { maximumFractionDigits: 1 })} vezes`;
const WHEN_DAY: Record<string, string> = { Segunda: "às segundas", Terça: "às terças", Quarta: "às quartas", Quinta: "às quintas", Sexta: "às sextas", Sábado: "aos sábados", Domingo: "aos domingos" };
const WHEN_HOUR: Record<string, string> = { Madrugada: "de madrugada", Manhã: "de manhã", "Almoço (12h-15h)": "à hora de almoço", Tarde: "à tarde", Noite: "à noite" };
const FULL_DAY = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"];

/** Frase simples para cada padrão da análise das publicações: o nome do padrão, a ação e como aplicar. */
function plainFinding(f: Finding): { noun: string; action: string; how: string } | null {
  const g = f.group, low = g.toLowerCase();
  switch (f.dim) {
    case "Formato": return { noun: `publicações em ${low}`, action: `Dar mais espaço ao formato ${low}`, how: g === "Carrossel" ? "Transformar parte das publicações de imagem única em carrosséis de 3 a 6 imagens, com a mensagem principal na primeira." : g.startsWith("Vídeo") ? "Gravar vídeos curtos, na vertical, com o produto visível nos primeiros segundos." : "Usar uma imagem única e clara do produto, com pouco texto." };
    case "Gancho": {
      const m: Record<string, [string, string, string]> = {
        Pergunta: ["legendas que abrem com uma pergunta", "Abrir mais legendas com uma pergunta", "Começar a primeira linha com uma pergunta sobre o produto ou sobre a forma de o usar."],
        Novidade: ["publicações que anunciam novidades", "Destacar novidades logo na primeira linha", "Anunciar lançamentos, produtos da época ou chegadas à loja no início da legenda."],
        Promoção: ["publicações com uma oferta na primeira linha", "Comunicar ofertas de forma direta", "Indicar a oferta ou o preço logo na primeira linha, sem rodeios."],
        "Com número": ["legendas que abrem com um número", "Abrir com um número concreto", "Começar com quantidades, passos ou prazos, por exemplo \"3 formas de servir\"."],
        "Convite direto": ["legendas que abrem com um convite", "Abrir com um convite direto", "Começar com um verbo que convida a agir, como \"descobre\", \"prova\" ou \"experimenta\"."],
        "Começa com emoji": ["legendas que começam com um emoji", "Começar a legenda com um emoji", "Usar um emoji ligado ao produto antes da primeira frase."],
        Afirmação: ["legendas que abrem com uma afirmação", "Abrir com uma afirmação clara", "Começar com uma frase curta e segura sobre o produto."],
      };
      const x = m[g]; return x ? { noun: x[0], action: x[1], how: x[2] } : null;
    }
    case "Legenda": {
      const k = g.startsWith("Curta") ? "curtas" : g.startsWith("Média") ? "de tamanho médio" : "longas";
      return { noun: `legendas ${k}`, action: `Escrever legendas ${k}`, how: k === "curtas" ? "Dizer o essencial em até 125 caracteres, com a mensagem principal na primeira linha." : k === "longas" ? "Contar a história do produto com mais detalhe, mantendo a primeira linha curta." : "Escrever entre 125 e 400 caracteres: uma frase de abertura, o detalhe e o fecho." };
    }
    case "Chamada à ação": return g.startsWith("Com") ? { noun: "publicações que terminam com uma chamada à ação", action: "Terminar as legendas com uma chamada à ação", how: "Pedir um comentário, uma partilha ou uma encomenda no fim da legenda." } : null;
    case "Produto": return g === "Fala do produto" ? { noun: "publicações sobre o produto", action: "Falar mais do produto", how: "Mostrar e nomear o produto em cada publicação, com a forma de o usar ou servir." } : null;
    case "Hashtags": return { noun: `publicações com ${low}`, action: g === "Sem hashtags" ? "Reduzir as hashtags" : `Usar ${low} por publicação`, how: g === "Sem hashtags" ? "Publicar sem hashtags ou com poucas, focadas no produto." : "Escolher hashtags do produto e do nicho, em vez de hashtags genéricas." };
    case "Dia": return WHEN_DAY[g] ? { noun: `publicações ${WHEN_DAY[g]}`, action: `Publicar mais ${WHEN_DAY[g]}`, how: `Marcar no calendário uma publicação forte ${WHEN_DAY[g]}.` } : null;
    case "Hora": return WHEN_HOUR[g] ? { noun: `publicações ${WHEN_HOUR[g]}`, action: `Publicar mais ${WHEN_HOUR[g]}`, how: `Agendar as publicações principais ${WHEN_HOUR[g]}.` } : null;
  }
  return null;
}

/** Resumo e recomendações de conteúdo para a página da marca, a partir das análises dos concorrentes. No máximo 6. */
export function contentPlan(o: {
  brandName: string; days: number; rows: SetRow[]; works: Finding[]; opps: Opportunity[];
  rivalScored: Scored[]; tags: TagRow[];
}): ContentPlan {
  const bn = o.brandName;
  const self = o.rows.find((r) => r.self && r.n > 0);
  const rivals = o.rows.filter((r) => !r.self && r.n > 0);
  const med = setMedians(o.rows);
  if (!rivals.length) return { now: null, rivals: null, strengths: null, recs: [] };

  // A marca hoje.
  let now: string | null = null;
  if (self) {
    const all = [...o.rows.filter((r) => r.n > 0)].sort((a, b) => b.share - a.share);
    const rank = all.findIndex((r) => r.self) + 1;
    const rate = self.rate != null && med.rate != null ? ` A taxa de interação foi de ${self.rate.toLocaleString("pt-PT", { maximumFractionDigits: 2 })}%, ${self.rate >= med.rate ? "acima" : "abaixo"} da mediana dos concorrentes (${med.rate.toLocaleString("pt-PT", { maximumFractionDigits: 2 })}%).` : "";
    now = `Nos últimos ${o.days} dias, a ${bn} publicou ${n1(self.perWeek)} vezes por semana, face a ${n1(med.perWeek ?? 0)} na mediana dos concorrentes.${rate} Ficou com ${pc(self.share)} das interações do conjunto, em ${rank}.º lugar entre ${all.length} contas.${self.format ? ` O formato mais usado foi ${self.format.name.toLowerCase()} (${pc(self.format.pct)} das publicações).` : ""}`;
  } else now = `A ${bn} não tem publicações recolhidas nos últimos ${o.days} dias, por isso a comparação usa só os concorrentes.`;

  // O que resulta nos concorrentes.
  const top = o.works.filter((f) => CONTENT_DIMS.includes(f.dim) && !/passatempo|sorteio/i.test(f.group)).map((f) => ({ f, p: plainFinding(f) })).filter((x) => x.p).slice(0, 3);
  const bt = bestTime(o.rivalScored).best;
  const when = bt && bt.ratio >= 1.3 ? ` As publicações ${bt.day >= 5 ? "ao" : "à"} ${FULL_DAY[bt.day]}, entre as ${HOUR_BLOCKS[bt.block][0]}h e as ${HOUR_BLOCKS[bt.block][1]}h, tiveram ${vezes(bt.ratio)} as interações habituais.` : "";
  void when;
  const rivalsTxt = top.length ? `Nos ${rivals.length} concorrentes, o que mais resulta são ${top.map((x, i) => `${i && i === top.length - 1 ? "e " : ""}${x.p!.noun} (${vezes(x.f.ratio)} as interações habituais da conta)`).join(top.length > 2 ? ", " : " ")}.` : null;

  // O que já funciona na marca.
  const own = o.opps.filter((x) => x.kind === "territorio");
  const strengths = own.length ? own.map((x) => x.kind === "territorio" ? `A ${bn} é a única a publicar sobre ${x.title.toLowerCase()}, o que a distingue dos concorrentes.` : `O formato ${x.title.toLowerCase()} resulta bem na ${bn} e é pouco usado no setor.`).join(" ") : null;

  // Recomendações, pela ordem de impacto.
  const recs: ContentRec[] = [];
  for (const x of o.opps) {
    if (x.kind === "padrao") {
      const f = o.works.find((w) => `${w.dim}: ${w.group}` === x.title); const p = f && plainFinding(f);
      if (!f || !p || !CONTENT_DIMS.includes(f.dim)) continue;
      recs.push({ action: p.action, why: `Nos concorrentes, ${p.noun} tiveram ${vezes(f.ratio)} as interações habituais da conta (${f.n} publicações). Estão em ${pc(f.shareRivals)} das publicações deles e em ${pc(f.shareBrand ?? 0)} das da ${bn}.`, how: p.how, examples: f.examples, idea: { title: p.action, format: f.dim === "Formato" ? f.group : "", pillar: "" } });
    } else if (x.kind === "tema") recs.push({ action: `Publicar sobre ${x.title.toLowerCase()}`, why: x.basis.replace(/×([\d,]+) o habitual/, (_, r) => `${r} vezes as interações habituais`), how: "Incluir pelo menos uma publicação por semana sobre este tema, no tom da marca.", examples: x.examples, idea: x.idea });
    else if (x.kind === "territorio") recs.push({ action: `Manter ${x.title.toLowerCase()} como tema próprio`, why: x.basis.replace(/×([\d,]+) o habitual/, (_, r) => `${r} vezes as interações habituais`), how: "Continuar a publicar sobre este tema com regularidade: nenhum concorrente o ocupa.", examples: [], idea: x.idea });
  }
  return { now, rivals: rivalsTxt, strengths, recs: recs.slice(0, 6) };
}

/* ---------- Recomendações pelo conteúdo das publicações (Cat, 21/12 14:55) ----------
 * As mesmas quatro perguntas do "Conteúdo que funciona" (Objetivo, Tema, Abertura, Imagem), lidas pelo modelo nas
 * publicações da marca (`tags-<marca>`) e dos concorrentes (`tags-rivals-<marca>`). Cada resposta é comparada:
 * quanto rende nos concorrentes (face ao habitual de cada conta), quanto pesa nos concorrentes e na marca.
 * Recomenda fazer mais do que rende nos concorrentes e a marca faz menos, manter o que já resulta na marca e
 * reduzir o que pesa muito na marca e rende pouco nos dois lados. Exemplos sempre reais, com o que cada publicação mostra.
 */
export type TagDim = "goal" | "subject" | "hook" | "image";
export const TAG_DIMS: TagDim[] = ["goal", "subject", "hook", "image"];
export const TAG_DIM_LABEL: Record<TagDim, string> = { goal: "Objetivo", subject: "Tema", hook: "Abertura", image: "Imagem" };
type TagOf = (id: string) => PostTags | undefined;

/** "publicações que …" para cada resposta. */
const THAT: Record<string, string> = {
  "Mostrar o produto": "mostram o produto", "Ensinar": "ensinam (receitas, modos de usar, dicas)", "Contar a história da marca": "contam a história da marca",
  "Mostrar clientes": "mostram clientes", "Anunciar novidade ou evento": "anunciam uma novidade ou um evento", "Promoção ou passatempo": "comunicam promoções",
  "Assinalar uma data": "assinalam uma data do calendário", "Conversar e entreter": "conversam com a comunidade ou entretêm",
  "Pergunta": "abrem com uma pergunta", "Número ou lista": "abrem com um número ou uma lista", "Promessa de benefício": "abrem com o benefício para quem lê",
  "Início de história": "abrem a contar uma história", "Convite ou ordem": "abrem com um convite", "Afirmação": "abrem com uma afirmação",
  "Produto sozinho": "mostram só o produto", "Produto em contexto": "mostram o produto em contexto, sem pessoas", "Pessoas com o produto": "mostram pessoas com o produto",
  "Pessoas sem o produto": "mostram pessoas, sem o produto", "Produção e lugares": "mostram a produção ou os lugares da marca", "Grafismo ou ilustração": "usam grafismo ou ilustração",
};
const DO_MORE: Record<string, string> = {
  "Mostrar o produto": "Mostrar mais o produto", "Ensinar": "Publicar mais conteúdos que ensinam", "Contar a história da marca": "Contar mais a história da marca",
  "Mostrar clientes": "Mostrar mais clientes", "Anunciar novidade ou evento": "Anunciar mais novidades", "Assinalar uma data": "Aproveitar mais as datas do calendário",
  "Conversar e entreter": "Conversar mais com a comunidade",
  "Pergunta": "Abrir mais legendas com uma pergunta", "Número ou lista": "Abrir mais legendas com um número ou uma lista", "Promessa de benefício": "Abrir as legendas com o benefício para quem lê",
  "Início de história": "Abrir mais legendas a contar uma história", "Convite ou ordem": "Abrir mais legendas com um convite", "Afirmação": "Abrir mais legendas com uma afirmação direta",
  "Produto sozinho": "Usar mais imagens só do produto", "Produto em contexto": "Mostrar mais o produto em contexto", "Pessoas com o produto": "Mostrar mais pessoas com o produto",
  "Pessoas sem o produto": "Mostrar mais pessoas", "Produção e lugares": "Mostrar mais a produção e os lugares", "Grafismo ou ilustração": "Usar mais grafismos",
};
const that = (d: TagDim, v: string) => (d === "subject" ? `falam de ${v.toLowerCase()}` : THAT[v] ?? v.toLowerCase());

export interface ValStat { dim: TagDim; value: string; rn: number; rShare: number; rRatio: number; bn: number; bShare: number; bRatio: number; rEx: Scored[]; bEx: Scored[] }
export interface TagRec { kind: "mais" | "manter" | "reduzir"; dim: TagDim; value: string; action: string; why: string; how: string; examples: Scored[]; mine: Scored[] }
export interface TagPlan { n: { rivals: number; brand: number; days: number }; now: string | null; rivals: string | null; strengths: string | null; recipe: { dim: TagDim; value: string; pct: number }[]; recs: TagRec[] }

const statsFor = (rivals: Scored[], self: Scored[], rt: TagOf, st: TagOf): ValStat[] => {
  const out: ValStat[] = [];
  for (const dim of TAG_DIMS) {
    const vals = new Set<string>();
    const val = (t?: PostTags) => (t ? tagValue(t, dim) : "");
    rivals.forEach((x) => { const v = val(rt(x.post.id)); if (v) vals.add(v); });
    self.forEach((x) => { const v = val(st(x.post.id)); if (v) vals.add(v); });
    const rAll = rivals.filter((x) => val(rt(x.post.id))), bAll = self.filter((x) => val(st(x.post.id)));
    for (const value of vals) {
      const r = rAll.filter((x) => val(rt(x.post.id)) === value), b = bAll.filter((x) => val(st(x.post.id)) === value);
      const med = (xs: Scored[]) => { const ok = xs.filter((x) => x.ratio > 0); return ok.length ? median(ok.map((x) => x.ratio)) : 0; };
      out.push({ dim, value, rn: r.length, rShare: rAll.length ? r.length / rAll.length : 0, rRatio: med(r), bn: b.length, bShare: bAll.length ? b.length / bAll.length : 0, bRatio: med(b),
        rEx: [...r].sort((a, c) => c.ratio - a.ratio).slice(0, 10), bEx: [...b].sort((a, c) => c.ratio - a.ratio).slice(0, 2) });
    }
  }
  return out;
};

/** Recomendações pelo conteúdo. Devolve null quando há menos de 12 publicações dos concorrentes lidas (o painel usa então a leitura das legendas). */
export function tagPlan(o: { brandName: string; days: number; rivals: Scored[]; self: Scored[]; rivalTag: TagOf; selfTag: TagOf }): TagPlan | null {
  const bn = o.brandName;
  const rivals = o.rivals.filter((x) => o.rivalTag(x.post.id)), self = o.self.filter((x) => o.selfTag(x.post.id));
  if (rivals.length < 12) return null;
  const min = Math.max(3, minGroup(rivals.length));
  const st = statsFor(rivals, self, o.rivalTag, o.selfTag);
  // Exemplos diferentes em cada recomendação: as publicações já mostradas passam para o fim.
  const shown = new Set<string>();
  const pickEx = (x: ValStat) => {
    const ex = [...x.rEx.filter((e) => !shown.has(e.post.id)), ...x.rEx.filter((e) => shown.has(e.post.id))].slice(0, 3);
    ex.forEach((e) => shown.add(e.post.id));
    return ex;
  };
  const how = (x: ValStat, ex: Scored[]) => {
    const angles = [...new Set(ex.map((e) => o.rivalTag(e.post.id)?.angle?.replace(/[.]+$/, "")).filter((a): a is string => !!a))].slice(0, 2);
    const def = x.dim === "subject" ? "" : DEF[x.value] ?? "";
    return `${def}${def && angles.length ? " " : ""}${angles.length ? `Nos concorrentes resultou, por exemplo: ${angles.map((a) => a.replace(/[.]+$/, "")).join("; ")}.` : ""}`.trim();
  };

  const more = st.filter((x) => x.rn >= min && x.rRatio >= 1.2 && x.bShare < x.rShare && x.value !== "Promoção ou passatempo")
    .sort((a, b) => (b.rRatio - 1) * Math.sqrt(b.rn) - (a.rRatio - 1) * Math.sqrt(a.rn));
  const recs: TagRec[] = [];
  const perDim = new Map<TagDim, number>();
  for (const x of more) {
    if ((perDim.get(x.dim) ?? 0) >= 2) continue;
    perDim.set(x.dim, (perDim.get(x.dim) ?? 0) + 1);
    const ex = pickEx(x);
    recs.push({ kind: "mais", dim: x.dim, value: x.value, action: x.dim === "subject" ? `Falar mais de ${x.value.toLowerCase()}` : DO_MORE[x.value] ?? x.value,
      why: `Nos concorrentes, as publicações que ${that(x.dim, x.value)} tiveram ${vezes(x.rRatio)} as interações habituais da conta (${x.rn} publicações). São ${pc(x.rShare)} das publicações deles e ${pc(x.bShare)} das da ${bn}.`,
      how: how(x, ex), examples: ex, mine: [] });
    if (recs.length >= 4) break;
  }
  const keep = st.filter((x) => x.bn >= 3 && x.bRatio >= 1.2 && x.value !== "Promoção ou passatempo").sort((a, b) => b.bRatio - a.bRatio)[0];
  if (keep) recs.push({ kind: "manter", dim: keep.dim, value: keep.value, action: `Manter as publicações que ${that(keep.dim, keep.value)}`,
    why: `Na ${bn}, estas publicações tiveram ${vezes(keep.bRatio)} as interações habituais (${keep.bn} publicações)${keep.rn ? `; nos concorrentes são ${pc(keep.rShare)} das publicações` : "; os concorrentes não as fazem"}.`,
    how: "Continuar a usá-las com regularidade e variar o produto ou o momento mostrado.", examples: [], mine: keep.bEx });
  const cut = st.filter((x) => x.bShare >= 0.25 && x.bn >= 3 && x.bRatio > 0 && x.bRatio <= 0.85 && x.rn >= min && x.rRatio <= 0.95).sort((a, b) => b.bShare - a.bShare)[0];
  if (cut) recs.push({ kind: "reduzir", dim: cut.dim, value: cut.value, action: `Reduzir as publicações que ${that(cut.dim, cut.value)}`,
    why: `São ${pc(cut.bShare)} das publicações da ${bn} e tiveram ${vezes(cut.bRatio)} as interações habituais. Nos concorrentes também rendem pouco (${vezes(cut.rRatio)}, ${cut.rn} publicações).`,
    how: "Trocar parte destas publicações pelas recomendações acima.", examples: [], mine: [] });

  // A estrutura das publicações de melhor resultado nos concorrentes.
  const top = rivals.filter((x) => x.ratio >= 1.2).sort((a, b) => b.ratio - a.ratio).slice(0, Math.max(6, Math.ceil(rivals.length / 4)));
  const recipe = top.length >= 4 ? (["goal", "image", "hook"] as TagDim[]).map((dim) => {
    const c = new Map<string, number>();
    top.forEach((x) => { const v = tagValue(o.rivalTag(x.post.id)!, dim); if (v) c.set(v, (c.get(v) ?? 0) + 1); });
    const [value, k] = [...c.entries()].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
    return { dim, value, pct: k / top.length };
  }).filter((r) => r.value && r.pct >= 0.4) : [];

  const lead = (dim: TagDim, list: Scored[], tag: TagOf) => {
    const c = new Map<string, number>(); let n = 0;
    list.forEach((x) => { const v = tagValue(tag(x.post.id)!, dim); if (v) { c.set(v, (c.get(v) ?? 0) + 1); n++; } });
    const [v, k] = [...c.entries()].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
    return v ? { v, pct: k / n } : null;
  };
  let now: string | null = null;
  if (self.length >= 4) {
    const g = lead("goal", self, o.selfTag), im = lead("image", self, o.selfTag), h = lead("hook", self, o.selfTag), sb = lead("subject", self, o.selfTag);
    now = `Nos últimos ${o.days} dias, a maior parte das publicações da ${bn} ${g ? `${that("goal", g.v)} (${pc(g.pct)})` : ""}${sb ? `, sobretudo sobre ${sb.v.toLowerCase()} (${pc(sb.pct)})` : ""}.${im ? ` A imagem mais usada ${im.v === "Grafismo ou ilustração" ? "é grafismo ou ilustração" : `mostra ${im.v.toLowerCase()}`} (${pc(im.pct)})` : ""}${h ? `${im ? " e" : " As"} legendas abrem sobretudo com ${h.v === "Início de história" ? "uma história" : h.v === "Convite ou ordem" ? "um convite" : h.v === "Número ou lista" ? "um número ou uma lista" : h.v === "Promessa de benefício" ? "o benefício para quem lê" : `uma ${h.v.toLowerCase()}`} (${pc(h.pct)})` : ""}.`;
  } else now = `A ${bn} tem poucas publicações lidas neste período (${self.length}); a comparação usa sobretudo os concorrentes.`;
  const rivalsTxt = recipe.length ? `Nos concorrentes, as ${top.length} publicações com melhores resultados ${recipe.map((r, i) => `${i && i === recipe.length - 1 ? "e " : ""}${that(r.dim, r.value)} (${pc(r.pct)})`).join(recipe.length > 2 ? ", " : " ")}.` : null;
  const strengths = keep ? `O que mais resulta na ${bn} são as publicações que ${that(keep.dim, keep.value)}: ${vezes(keep.bRatio)} as interações habituais.` : null;
  return { n: { rivals: rivals.length, brand: self.length, days: o.days }, now, rivals: rivalsTxt, strengths, recipe, recs: recs.slice(0, 6) };
}
