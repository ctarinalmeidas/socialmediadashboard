/**
 * Gerar calendário (pedido da Cat a 16/12): o calendário parte SÓ de dados guardados no painel.
 * Este ficheiro junta esses dados numa lista numerada de factos (F1, F2…) e calcula os lugares do mês
 * a partir da cadência da estratégia. O modelo só escreve as propostas e tem de citar os factos em que
 * cada uma se apoia; o que não cita nenhum facto de desempenho, concorrência, tendência ou público fica de fora.
 *
 * Processo inspirado no método Darthflute/social-calendar-skill (lido a 16/12, só como referência):
 * auditoria da marca + concorrentes + tendências → direção do mês (com paragem para aprovar) → calendário,
 * uma ideia por publicação, gancho que não começa pelo nome da marca, formato nativo de cada rede.
 *
 * Sem dependências do servidor: corre no navegador com os dados do `useStore`.
 */
import type { Brand, Competitor, CompetitorPost, Idea, Insight, Post, Stat, PanoramaData, RhythmSlot } from "./types";
import { radarWindow } from "./radar-shared";
import { analyse } from "./analytics";
import { publicAsPosts } from "./public-posts";
import { sectorHeat, times } from "./overview";
import { themePoints } from "./strategy";
import { keywordsOf } from "./keywords-shared";
import { keyDatesBetween } from "./key-dates";
import { addDays, parseDate, toISODate } from "./format";
import { isRival } from "./handles";
import { PLATFORMS } from "./constants";
import { isOpen, originsOf } from "./idea-bank";
import { mentions, productText } from "./products-shared";

export type FactSource = "Estratégia" | "Auditoria" | "Analítica" | "Concorrentes" | "Tendências" | "Público" | "Produtos" | "Datas" | "Ideias";
/** Fontes que provam que uma proposta não é genérica (a estratégia sozinha não chega). */
export const EVIDENCE_SOURCES: FactSource[] = ["Auditoria", "Analítica", "Concorrentes", "Tendências", "Público", "Ideias"];

export interface Fact {
  id: string;
  source: FactSource;
  /** Rótulo curto para a pílula (ex.: "Reels 2,1× a mediana"). */
  label: string;
  /** O facto completo, com os números calculados aqui. */
  text: string;
  url?: string;
  img?: string;
  /** Ligação interna (Analítica, Concorrentes, Tendências…). */
  href?: string;
  /** Pilar ou formato a que o facto diz respeito, para a interface agrupar. */
  pillar?: string;
  format?: string;
  /** Ideia do banco: se a proposta entrar no calendário, a ideia fica usada. */
  idea?: string;
}

export interface Slot {
  id: string;
  date: string;
  platform: string;
  /** Formato fixado pelo ritmo semanal; vazio = o modelo escolhe e justifica. */
  format: string;
  /** Pilar atribuído pela divisão da estratégia; vazio = a marca ainda não tem pilares. */
  pillar: string;
  series: string;
  reactive: boolean;
}

export interface PlanDb {
  posts: Post[]; stats: Stat[]; competitors: Competitor[]; competitor_posts: CompetitorPost[]; insights: Insight[]; ideas: Idea[];
}

const DAY = 86400000;
const n0 = (n: number) => Math.round(n).toLocaleString("pt-PT");
const pct = (n: number) => `${Math.round(n)}%`;
const clip = (s: string, n = 140) => { const t = (s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).trim() + "…" : t; };
const firstLine = (s: string) => clip((s || "").split("\n").find((l) => l.trim()) ?? "", 110);
const VERDICT: Record<string, string> = { confirmado: "diferença confirmada", provavel: "diferença provável", acaso: "pode ser acaso" };
const DOW = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];
const dow = (iso: string) => (parseDate(iso).getDay() + 6) % 7;
const latest = <T,>(db: PlanDb, brandId: string, kind: string) =>
  db.insights.filter((i) => i.brand_id === brandId && i.kind === kind).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.data as T | undefined;

/** Redes da marca: as da estratégia (foco/manter) ou, sem estratégia de redes, as que têm link na ficha. */
export function brandNetworks(brand: Brand, own: CompetitorPost[] = []): string[] {
  const fromStrat = (brand.channels ?? []).filter((c) => c.role !== "fora").map((c) => c.platform);
  if (fromStrat.length) return fromStrat;
  const L = brand.links ?? {};
  const map: [keyof typeof L, string][] = [["instagram", "Instagram"], ["facebook", "Facebook"], ["tiktok", "TikTok"], ["linkedin", "LinkedIn"], ["x", "X"], ["youtube", "YouTube"]];
  const linked = map.filter(([k]) => L[k]).map(([, v]) => v);
  // Sem links na ficha: as redes onde a marca já publica (publicações públicas recolhidas).
  const posted = PLATFORMS.filter((pf) => own.some((p) => (p.platform || "").toLowerCase() === pf.toLowerCase()));
  return [...new Set([...linked, ...posted])];
}

/** Publicações por semana em cada rede: a da estratégia; senão o ritmo real da marca nos últimos 60 dias (dado público). */
export function cadenceOf(brand: Brand, db: PlanDb, today: string): { platform: string; perWeek: number; from: "estrategia" | "ritmo" | "minimo"; observed: number | null }[] {
  const own = db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}` && p.posted_at >= new Date(Date.parse(`${today}T12:00:00Z`) - 60 * DAY).toISOString());
  const observed = (pf: string) => { const n = own.filter((p) => (p.platform || "").toLowerCase() === pf.toLowerCase()).length; return n ? Math.round((n / 60) * 7 * 10) / 10 : null; };
  const rhythm = brand.rhythm ?? [];
  return brandNetworks(brand, db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}`)).filter((pf) => PLATFORMS.includes(pf)).map((pf) => {
    const ch = (brand.channels ?? []).find((c) => c.platform === pf);
    const inRhythm = rhythm.filter((s) => s.platform === pf).length;
    const obs = observed(pf);
    if (inRhythm) return { platform: pf, perWeek: inRhythm, from: "estrategia" as const, observed: obs };
    if (ch?.perWeek) return { platform: pf, perWeek: ch.perWeek, from: "estrategia" as const, observed: obs };
    if (obs) return { platform: pf, perWeek: Math.max(1, Math.min(7, Math.round(obs))), from: "ritmo" as const, observed: obs };
    return { platform: pf, perWeek: 2, from: "minimo" as const, observed: null };
  });
}

/** Dias da semana espalhados para N publicações (0 = segunda). */
const SPREAD: Record<number, number[]> = { 1: [2], 2: [1, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };

/** Divide os lugares pelos pilares segundo a percentagem da estratégia (maior resto), sem pôr o mesmo pilar seguido quando dá. */
function pillarQueue(brand: Brand, count: number): string[] {
  const pillars = brand.pillars ?? [];
  if (!pillars.length || !count) return Array(count).fill("");
  const shares = pillars.map((p) => brand.pillar_details?.find((d) => d.name === p)?.share ?? null);
  const known = shares.every((s) => typeof s === "number" && s > 0);
  const w = known ? (shares as number[]) : pillars.map(() => 1);
  const total = w.reduce((a, b) => a + b, 0);
  const exact = w.map((x) => (x / total) * count);
  const base = exact.map(Math.floor);
  let left = count - base.reduce((a, b) => a + b, 0);
  exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { base[i]++; left--; } });
  const out: string[] = [];
  const rest = [...base];
  for (let k = 0; k < count; k++) {
    const order = rest.map((r, i) => [r, i] as const).filter(([r]) => r > 0).sort((a, b) => b[0] - a[0]);
    const pick = order.find(([, i]) => pillars[i] !== out[out.length - 1]) ?? order[0];
    if (!pick) break;
    out.push(pillars[pick[1]]); rest[pick[1]]--;
  }
  return out;
}

/**
 * Lugares do período: o ritmo semanal da Estratégia (dia, rede, formato, pilar) quando existe; senão a cadência por rede
 * espalhada pela semana. Salta dias que já têm publicação na mesma rede. Uma parte fica reativa (percentagem da estratégia).
 */
export function planSlots(brand: Brand, db: PlanDb, from: string, to: string, perWeek: Record<string, number>): Slot[] {
  const taken = new Set(db.posts.filter((p) => p.brand_id === brand.id && p.date >= from && p.date <= to).flatMap((p) => p.platforms.map((pf) => `${p.date}|${pf}`)));
  const rhythm: RhythmSlot[] = brand.rhythm ?? [];
  const raw: Omit<Slot, "id" | "reactive">[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const wd = dow(d);
    const rows = rhythm.filter((s) => s.day === wd && (perWeek[s.platform] ?? 0) > 0);
    for (const s of rows) raw.push({ date: d, platform: s.platform, format: s.format || "", pillar: s.pillar || "", series: s.series || "" });
    for (const [pf, n] of Object.entries(perWeek)) {
      if (rhythm.some((s) => s.platform === pf) || n <= 0) continue;
      if ((SPREAD[Math.min(7, Math.round(n))] ?? []).includes(wd)) raw.push({ date: d, platform: pf, format: "", pillar: "", series: "" });
    }
  }
  const free = raw.filter((s) => !taken.has(`${s.date}|${s.platform}`));
  const queue = pillarQueue(brand, free.filter((s) => !s.pillar).length);
  let q = 0;
  const reactiveEvery = (brand.reactive ?? 20) > 0 ? Math.max(2, Math.round(100 / (brand.reactive ?? 20))) : 0;
  return free.map((s, i) => ({
    ...s,
    id: `S${i + 1}`,
    pillar: s.pillar || queue[q++] || "",
    reactive: reactiveEvery > 0 && (i + 1) % reactiveEvery === 0,
  }));
}

/** Os factos do painel para esta marca, numerados. Só entram dados que existem; cada número é calculado aqui. */
export function planFacts(brand: Brand, db: PlanDb, from: string, to: string, today: string): Fact[] {
  const out: Fact[] = [];
  const add = (f: Omit<Fact, "id">) => { out.push({ ...f, id: `F${out.length + 1}` }); };
  const strat = brand.strat ?? {};

  /* Estratégia */
  if (brand.objective) add({ source: "Estratégia", label: `Objetivo: ${brand.objective}`, text: `Objetivo principal da estratégia: ${brand.objective}${brand.objective2 ? `; secundário: ${brand.objective2}` : ""}.`, href: "/estrategia?passo=objetivos" });
  if (brand.wedge) add({ source: "Estratégia", label: "Ângulo para ganhar", text: `Ângulo para ganhar: ${clip(brand.wedge, 220)}`, href: "/estrategia" });
  for (const p of brand.pillars ?? []) {
    const d = brand.pillar_details?.find((x) => x.name === p);
    add({ source: "Estratégia", label: `Pilar ${p}${d?.share ? ` · ${d.share}%` : ""}`, text: `Pilar de conteúdo “${p}”${d?.share ? ` com ${d.share}% do calendário` : ""}${d?.description ? `: ${clip(d.description, 200)}` : ""}.`, href: "/estrategia?passo=pilares", pillar: p });
  }
  const lanes = (l: typeof strat.mix, k: string) => (l ?? []).filter((x) => x.lane === k).map((x) => x.name).join(", ");
  if (lanes(strat.mix, "mais") || lanes(strat.mix, "menos")) add({ source: "Estratégia", label: "Tipo de conteúdo", text: `Tipo de conteúdo decidido: ${[lanes(strat.mix, "mais") && `fazer mais ${lanes(strat.mix, "mais")}`, lanes(strat.mix, "menos") && `fazer menos ${lanes(strat.mix, "menos")}`].filter(Boolean).join("; ")}.`, href: "/estrategia?passo=tipo" });
  if (strat.visual?.length) add({ source: "Estratégia", label: "Linha gráfica", text: `Imagens: ${[lanes(strat.visual, "usar") && `usar ${lanes(strat.visual, "usar")}`, lanes(strat.visual, "testar") && `testar ${lanes(strat.visual, "testar")}`, lanes(strat.visual, "evitar") && `evitar ${lanes(strat.visual, "evitar")}`].filter(Boolean).join("; ")}.`, href: "/estrategia?passo=visual" });
  for (const t of strat.traits ?? []) add({ source: "Estratégia", label: `Voz: ${t.trait}`, text: `Tom de voz: é ${t.trait}, não é ${t.not}${t.example ? ` (exemplo: “${clip(t.example, 120)}”)` : ""}.`, href: "/estrategia?passo=voz" });

  /* Auditoria: mudanças aceites (ou as de maior impacto) e o que falha em cada área */
  const audit = strat.audit;
  if (audit) {
    const accepted = audit.changes.filter((c) => strat.changes?.[c.id] === "aceite");
    const changes = (accepted.length ? accepted : audit.changes.filter((c) => c.impact === "alto" && strat.changes?.[c.id] !== "feito")).slice(0, 5);
    for (const c of changes) add({ source: "Auditoria", label: clip(c.change, 60), text: `Mudança ${strat.changes?.[c.id] === "aceite" ? "aceite" : "proposta"} na auditoria (${c.area}): ${clip(c.change, 180)}. Porquê: ${clip(c.why, 200)}`, href: "/marca#diagnostico" });
    for (const a of audit.areas.filter((x) => x.score <= 3)) for (const f of a.fails.slice(0, 2)) add({ source: "Auditoria", label: `A corrigir: ${clip(f, 50)}`, text: `Auditoria, área ${a.area} (nota ${a.score} em 5), o que falha: ${clip(f, 200)}`, href: "/marca#diagnostico" });
  }

  /* Analítica: os mesmos testes estatísticos da página Analítica, nos últimos 90 dias */
  const all = [...db.posts, ...publicAsPosts(db.competitor_posts, brand.id, db.posts)];
  const aFrom = toISODate(new Date(Date.parse(`${today}T12:00:00Z`) - 89 * DAY));
  const a = analyse(all, db.stats, { brandId: brand.id, from: aFrom, to: today });
  for (const t of a.tests.formats.filter((x) => x.n >= 2 && (x.ratio >= 1.15 || x.ratio <= 0.85)))
    add({ source: "Analítica", label: `${t.name} ${times(t.ratio)} a mediana`, text: `Analítica, últimos 90 dias: ${t.name} rendeu ${times(t.ratio)} a mediana das restantes publicações da marca (${t.n} publicações, ${VERDICT[t.verdict]}).`, href: "/analitica", format: t.name });
  for (const t of a.tests.pillars.filter((x) => x.n >= 2 && x.name !== "Sem pilar" && (x.ratio >= 1.15 || x.ratio <= 0.85)))
    add({ source: "Analítica", label: `Pilar ${t.name} ${times(t.ratio)}`, text: `Analítica, últimos 90 dias: o pilar “${t.name}” rendeu ${times(t.ratio)} a mediana (${t.n} publicações, ${VERDICT[t.verdict]}).`, href: "/analitica", pillar: t.name });
  if (a.tests.trend && a.tests.trend.verdict !== "acaso")
    add({ source: "Analítica", label: `Interações ${a.tests.trend.weekly >= 0 ? "a subir" : "a descer"}`, text: `Interações por publicação ${a.tests.trend.weekly >= 0 ? "a subir" : "a descer"} ${Math.abs(Math.round(a.tests.trend.weekly))}% por semana (${a.tests.trend.n} publicações, ${VERDICT[a.tests.trend.verdict]}).`, href: "/analitica" });
  const inter = (p: Post) => (p.likes ?? 0) + (p.comments ?? 0) + (p.saves ?? 0) + (p.shares ?? 0);
  const vals = a.cur.map(inter).sort((x, y) => x - y);
  const med = vals.length ? vals[Math.floor((vals.length - 1) / 2)] : 0;
  if (med > 0 && a.cur.length >= 4) {
    for (const p of [...a.cur].sort((x, y) => inter(y) - inter(x)).slice(0, 4).filter((p) => inter(p) >= med * 1.3)) {
      const why = strat.why?.[p.id.replace(/^pub-/, "")];
      add({ source: "Analítica", label: `Acima do habitual: “${clip(p.title || firstLine(p.caption), 60)}”`, text: `Publicação da marca acima do habitual: ${p.format}, ${p.date}, ${n0(inter(p))} interações, ${times(inter(p) / med)} a mediana do período (${n0(med)}). Primeira linha: “${firstLine(p.caption) || p.title}”.${why ? ` Porque resultou: ${clip(why.pattern, 140)}` : ""}`, url: p.url || undefined, img: p.refs?.[0]?.url || undefined, href: "/analitica", format: p.format, pillar: p.pillar || undefined });
    }
  }
  let best: { d: number; s: number; e: number; n: number } | null = null;
  a.heat.forEach((row, d) => row.forEach((c, s) => { if (c.n >= 3 && c.eng !== null && (!best || c.eng > best.e)) best = { d, s, e: c.eng, n: c.n }; }));
  if (best) { const b = best as { d: number; s: number; n: number }; add({ source: "Analítica", label: `Melhor altura: ${DOW[b.d]}`, text: `A melhor taxa de interação da marca foi à ${DOW[b.d]} no bloco ${["manhã", "almoço", "tarde", "noite"][b.s] ?? ""} (${b.n} publicações).`, href: "/analitica" }); }

  /* Temas medidos nas publicações (marca e concorrentes) */
  for (const t of themePoints(db, brand).filter((t) => t.count >= 3 && (t.mineResponse !== null || t.rivalsResponse !== null)).slice(0, 6)) {
    const stance = strat.stance?.[t.theme.name];
    if (stance === "evitar") continue;
    const parts = [t.mineResponse !== null ? `na marca ${times(t.mineResponse)} a mediana` : "", t.rivalsResponse !== null ? `nos concorrentes ${times(t.rivalsResponse)}` : ""].filter(Boolean).join(", ");
    add({ source: t.mineResponse !== null ? "Analítica" : "Concorrentes", label: `Tema ${t.theme.name}`, text: `Tema “${t.theme.name}” (${t.count} publicações): ${parts}; peso no que a marca publica ${pct(t.mine * 100)}, nos concorrentes ${pct(t.rivals * 100)}.${stance === "atacar" ? " A estratégia decidiu atacar este tema." : ""}`, href: "/estrategia?passo=pilares" });
  }

  /* Concorrentes: as publicações mais populares do setor (mesmo cálculo do Benchmark) e o que resulta por formato */
  const heat = sectorHeat(db.competitors, db.competitor_posts, brand.id);
  const pano = latest<PanoramaData>(db, brand.id, "panorama");
  const names = new Map(db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)).map((c) => [c.id, c.name]));
  for (const s of heat.top) {
    const read = pano?.rivals?.find((r) => r.post_id === s.post.id);
    add({
      source: "Concorrentes", label: `${names.get(s.post.competitor_id) ?? s.post.handle} · ${s.post.media_type}`,
      text: `${names.get(s.post.competitor_id) ?? s.post.handle} (${s.post.platform}, ${s.post.media_type}, ${s.post.posted_at.slice(0, 10)}): ${n0(s.total)} interações${s.ratio ? `, ${times(s.ratio)} o habitual da conta` : ""}. Gancho: “${firstLine(s.post.caption)}”.${read ? ` Porque resultou: ${clip(read.why, 160)} Como adaptar: ${clip(read.adapt, 160)}` : ""}`,
      url: s.post.url, img: s.post.media_url || undefined, href: `/concorrentes?conta=${s.post.competitor_id}&publicacao=${s.post.id}`, format: s.post.media_type,
    });
  }
  for (const f of heat.formats.filter((x) => x.ratio >= 1.2)) add({ source: "Concorrentes", label: `${f.name} no setor ${times(f.ratio)}`, text: `No setor (últimos ${heat.days} dias, ${heat.accounts} contas), ${f.name} rendeu ${times(f.ratio)} o habitual de cada conta (${f.n} publicações).`, href: "/concorrentes", format: f.name });

  /* Tendências e pesquisas do nicho: as recolhas dos últimos 30 dias */
  const radar = radarWindow(db.insights.filter((i) => i.brand_id === brand.id && i.kind === "radar"));
  if (radar) {
    for (const i of (radar.ideas ?? []).slice(0, 12)) add({ source: "Tendências", label: `${i.source}: ${clip(i.trend, 40)}`, text: `Tendência (${i.source}, últimos 30 dias): ${clip(i.trend, 120)}. ${clip(i.why, 200)}`, href: "/tendencias" });
    for (const k of (radar.networks ?? []).slice(0, 6)) {
      const qs = (k.google?.questions ?? []).slice(0, 3);
      if (qs.length) add({ source: "Tendências", label: `Perguntas: ${k.k}`, text: `O que se pergunta no Google sobre “${k.k}”: ${qs.map((q) => `“${q}”`).join("; ")}.`, href: "/tendencias" });
      if (k.instagram?.posts) add({ source: "Tendências", label: `#${k.tag} no Instagram`, text: `#${k.tag} tem ${n0(k.instagram.posts)} publicações no Instagram${k.instagram.related.length ? `; relacionadas: ${k.instagram.related.slice(0, 4).map((t) => `#${t}`).join(", ")}` : ""}.`, href: "/tendencias" });
    }
    for (const t of (radar.tiktok?.keyword ?? []).slice(0, 3)) {
      const v = [...t.videos].sort((x, y) => (y.views ?? 0) - (x.views ?? 0))[0];
      if (v?.views) add({ source: "Tendências", label: `TikTok #${t.tag}`, text: `Vídeo de topo em #${t.tag} no TikTok: ${n0(v.views)} visualizações (${v.author}): “${clip(v.caption, 100)}”.`, url: v.url, img: v.cover || undefined, href: "/tendencias", format: "Reel" });
    }
  }
  const kw = keywordsOf(brand).filter((k) => k.on !== false && k.tier === "nucleo").slice(0, 8).map((k) => k.k);
  if (kw.length) add({ source: "Tendências", label: "Palavras-chave do nicho", text: `Palavras-chave do núcleo da marca (para ganchos e legendas pesquisáveis): ${kw.join(", ")}.`, href: "/tendencias" });

  /* Público: o que as pessoas dizem nos comentários e mensagens (frases reais) */
  for (const s of [...(brand.signals ?? [])].sort((x, y) => (y.count ?? 1) - (x.count ?? 1)).slice(0, 6))
    add({ source: "Público", label: `${s.kind}: ${clip(s.text, 40)}`, text: `Sinal do público (${s.kind}${s.count > 1 ? `, ${s.count} vezes` : ""}, ${s.source}): “${clip(s.text, 160)}”.`, href: "/estrategia?passo=publico" });
  for (const q of (audit?.audience ?? []).filter((x) => x.confirmed).slice(0, 3))
    add({ source: "Público", label: `Público: ${clip(q.segment, 40)}`, text: `Segmento confirmado na auditoria: ${q.segment}. Prova: ${clip(q.evidence, 160)} (${q.source}).`, href: "/estrategia?passo=publico" });

  /* Produtos: o que o site diz de cada um e há quanto tempo a marca não fala dele */
  const cat = strat.catalog;
  if (cat) {
    const since = new Date(Date.parse(`${today}T12:00:00Z`) - 60 * DAY).toISOString().slice(0, 10);
    const recent = all.filter((p) => p.brand_id === brand.id && p.status === "Publicado" && p.date >= since);
    for (const p of cat.items.slice(0, 20)) {
      const said = recent.filter((x) => mentions(p.name, `${x.title} ${x.caption}`, brand.name)).length;
      // Só se fala de ausência com publicações suficientes para comparar.
      const gap = recent.length >= 6 ? (said ? ` Nos últimos 60 dias: ${said} ${said === 1 ? "publicação fala" : "publicações falam"} dele.` : " Nos últimos 60 dias nenhuma publicação o refere pelo nome.") : "";
      add({ source: "Produtos", label: clip(p.name, 50), text: `${p.kind === "servico" ? "Serviço" : "Produto"} da marca${p.group ? ` (${p.group})` : ""}: ${clip(productText(p, cat.at, today), 380)}.${gap}`, href: `/marca?tab=produtos&produto=${p.id}` });
    }
  }

  /* Datas-chave do período e ideias por usar */
  for (const k of keyDatesBetween(from, to)) add({ source: "Datas", label: k.name, text: `Data-chave em Portugal: ${k.name}, ${k.date} (${k.kind}).` });
  for (const i of db.ideas.filter((x) => x.brand_id === brand.id && isOpen(x)).sort((x, y) => y.created_at.localeCompare(x.created_at)).slice(0, 12))
    add({ source: "Ideias", label: clip(i.title, 50), text: `Ideia guardada no banco (${originsOf(i).map((o) => o.page).join(" e ")}${i.pillar ? `, pilar ${i.pillar}` : ""}${i.format ? `, ${i.format}` : ""}): ${clip(i.title, 120)}${i.notes ? `. ${clip(i.notes, 140)}` : ""}`, pillar: i.pillar || undefined, idea: i.id });

  return out;
}

/** Texto dos factos para o modelo: uma linha por facto, com o id à frente. */
export const factsText = (facts: Fact[]) => facts.map((f) => `${f.id} [${f.source}] ${f.text}`).join("\n");

/** Período por defeito: o resto do mês atual, ou o mês seguinte depois do dia 20. */
export function defaultPeriod(today: string): { from: string; to: string } {
  const t = parseDate(today);
  const m = t.getDate() > 20 ? new Date(t.getFullYear(), t.getMonth() + 1, 1) : new Date(t.getFullYear(), t.getMonth(), 1);
  const start = toISODate(m), end = toISODate(new Date(m.getFullYear(), m.getMonth() + 1, 0));
  return { from: start < today ? addDays(today, 1) : start, to: end };
}
