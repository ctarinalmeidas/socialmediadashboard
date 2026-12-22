/**
 * Brainstorm de conteúdo (pedido da Cat a 22/12): junta pontos da Analítica, das Tendências, dos Concorrentes, do banco de ideias,
 * das necessidades da marca e o que se escreve ou cola, e propõe publicações completas (briefing, copy, hashtags, inspiração).
 * A lógica é replicar o que já resultou noutra marca com o produto da marca, para resolver o que a Analítica mostra.
 *
 * Aqui ficam os tipos, os pontos, o pedido ao modelo e a validação: sem servidor nem React. O modelo só corre em `brainstorm.ts`.
 * Guardado em `insights` id `brainstorm-<marca>` (`kind = 'brainstorm'`, sem migração), com a memória do que já foi visto,
 * guardado, usado ou dispensado, para nada se repetir. A adequação à marca nunca aparece no ecrã: é uma regra de cada ideia.
 */
import type { Brand, Idea, Insight, Post } from "./types";
import { EVIDENCE_SOURCES, planFacts, type Fact, type PlanDb } from "./plan-facts";
import { analyse } from "./analytics";
import { publicAsPosts } from "./public-posts";
import { contentAnalysis, firstLine, tagLookup, TAGS_ID, type PostTags, type TagsData } from "./content-shared";
import { scorePosts, type Scored } from "./outliers";
import { hashtagStats } from "./competitive";
import { isRival } from "./handles";
import { activeKw, asTag, norm } from "./keywords-shared";
import { nicheStems, isNicheTag, radarWindow, tagInteractions, type RadarData } from "./radar-shared";
import { ageDays, baselineRadar, isSensitive, radarSignals, rivalTagSignals, spreadSignals, type Signal } from "./trend-signals";
import { isOpen, originsOf } from "./idea-bank";
import { mentions, spreadGroups, type ProductsData, PRODUCTS_ID } from "./products-shared";
import { keyDatesBetween } from "./key-dates";
import { addDays } from "./format";
import { times } from "./overview";
import { FORMATS, PLATFORMS, RATIOS, defaultRatio } from "./constants";
import { CAPTION_RULES } from "./caption-check";
import { captionRange, copyProfile, ownPosts, profileText, tagsIn, withoutTags, type CopyProfile } from "./copy-profile";
import { IDEA_METHOD, noDashes, writingFaults } from "./idea-method";
import { creativeKind, INSPIRATION, patchSlide } from "./posts";
import { emptyPost } from "./seed";
import { GENERIC } from "./post-recs";

export const BRAINSTORM_ID = (brandId: string) => `brainstorm-${brandId}`;
export const MAX_POINTS = 4;

export type PointSource = "Analítica" | "Tendências" | "Concorrentes" | "Banco de ideias" | "Necessidade da marca" | "Texto ou link";
export const POINT_SOURCES: PointSource[] = ["Analítica", "Tendências", "Concorrentes", "Banco de ideias", "Necessidade da marca", "Texto ou link"];

export interface Point {
  id: string;
  source: PointSource;
  title: string;
  /** O dado que o sustenta, numa linha. */
  note: string;
  /** Tudo o que se sabe do ponto, para o modelo. */
  detail: string;
  img?: string;
  url?: string;
  href?: string;
  /** Ideia do banco. */
  idea?: string;
  /** Acrescentado pela equipa (não calculado a partir dos dados). */
  own?: boolean;
}

export interface InspImage { url: string; who: string; note: string; link: string; from: PointSource | "Produtos" | "Equipa" }
export interface BsSlide { title: string; text: string; visual: string; voice: string; time: string }
export type TagOrigin = "marca" | "nicho" | "concorrentes";
export const TAG_LABEL: Record<TagOrigin, string> = { marca: "Melhor desempenho na marca", nicho: "Em destaque no nicho", concorrentes: "Utilizadas pelos concorrentes" };
export interface BsTag { tag: string; from: TagOrigin }

export interface BsIdea {
  id: string;
  title: string;
  format: string;
  platform: string;
  pillar: string;
  /** A ideia numa ou duas frases, para o designer. */
  brief: string;
  objective: string;
  audio: string;
  slides: BsSlide[];
  caption: string;
  tags: BsTag[];
  /** Pontos que combina (cópia, para a fundamentação não mudar quando os dados mudam). */
  points: Point[];
  evidence: { source: string; label: string; href?: string; url?: string }[];
  confirm: string[];
  /** Mostram-se as primeiras `SHOWN_IMAGES`; as restantes servem para substituir. */
  images: InspImage[];
  at: string;
  state?: "guardada" | "usada" | "dispensada";
  post?: string;
}
export interface BrainstormData {
  /** Pontos acrescentados pela equipa ou vindos de outras páginas. */
  inputs: Point[];
  /** Pontos escolhidos; null = ainda ninguém escolheu (mostra-se um de cada fonte). */
  selected: Point[] | null;
  ideas: BsIdea[];
  /** Títulos já propostos que saíram da lista, para não se repetirem. */
  past: string[];
  at: string;
}
export const EMPTY: BrainstormData = { inputs: [], selected: null, ideas: [], past: [], at: "" };
export const brainstormOf = (insights: Insight[], brandId: string): BrainstormData =>
  ({ ...EMPTY, ...((insights.find((i) => i.id === BRAINSTORM_ID(brandId))?.data as unknown as Partial<BrainstormData>) ?? {}) });

const DAY = 86400000;
const clip = (s: string, n: number) => { const t = (s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, "").trim()}…` : t; };
const n0 = (n: number) => Math.round(n).toLocaleString("pt-PT");
const quoted = (s: string) => `“${s}”`;
export const pointId = (source: PointSource, title: string) => `${norm(source).slice(0, 3)}-${norm(title).replace(/\s+/g, "-").slice(0, 70)}`;
const latest = <T,>(db: PlanDb, id: string) => db.insights.find((i) => i.id === id)?.data as unknown as T | undefined;

/* ---------- Pontos ---------- */

const HOOK_DO: Record<string, string> = {
  "Pergunta": "Iniciar as legendas com uma pergunta", "Número ou lista": "Abrir com um número ou uma lista", "Promessa de benefício": "Abrir com o que a pessoa ganha",
  "Início de história": "Abrir as legendas com uma história", "Convite ou ordem": "Abrir com um convite à ação", "Afirmação": "Abrir com uma afirmação direta",
};
const PLURAL: Record<string, string> = { Reel: "reels", Carrossel: "carrosséis", "Imagem única": "imagens estáticas", Stories: "stories", "Vídeo": "vídeos" };

function analyticsPoints(brand: Brand, db: PlanDb, today: string): Point[] {
  const all = [...db.posts, ...publicAsPosts(db.competitor_posts, brand.id, db.posts)];
  const cur = (days: number) => analyse(all, db.stats, { brandId: brand.id, from: addDays(today, -days + 1), to: today });
  const a90 = cur(90);
  const out: (Point & { w: number })[] = [];
  const ca = contentAnalysis([{ days: 90, posts: a90.cur }, { days: 180, posts: cur(180).cur }], tagLookup(latest<TagsData>(db, TAGS_ID(brand.id)), db.competitor_posts));
  if (ca) for (const dim of ["subject", "image", "hook", "goal"] as const) {
    for (const g of ca.groups[dim].filter((x) => x.ratio >= 1.2 && x.name !== "Promoção ou passatempo" && x.name !== "Assinalar uma data")) {
      const low = g.share < 0.35;
      const title = dim === "subject" ? `${low ? "Publicar mais sobre" : "Manter o foco em"} ${g.name}` : dim === "image" ? `Usar mais imagens do tipo ${quoted(g.name)}` : dim === "hook" ? HOOK_DO[g.name] ?? g.name : `Publicar mais conteúdo do tipo ${quoted(g.name)}`;
      const p = ca.detail[`${dim}:${g.name}`];
      const n = `${g.n} de ${ca.n} publicações`;
      out.push({
        w: (g.ratio - 1) * (1.2 - g.share), id: pointId("Analítica", `${dim} ${g.name}`), source: "Analítica", title, href: "/analitica",
        note: `Interações: ${times(g.ratio)} a mediana da conta · ${n}`,
        detail: `Analítica, últimos ${ca.days} dias: as publicações com ${dim === "subject" ? "o tema" : dim === "image" ? "a imagem" : dim === "hook" ? "a abertura" : "o objetivo"} ${quoted(g.name)} rendem ${times(g.ratio)} a mediana da conta e são só ${n}. ${low ? "Problema a resolver: a marca publica pouco do que mais resulta." : "É a base que resulta: manter com abordagens novas."}${p?.examples.length ? ` Exemplos da marca: ${p.examples.slice(0, 2).map((e) => `${quoted(clip(e.hook, 90))}${e.angle ? ` (${clip(e.angle, 120)})` : ""}`).join("; ")}.` : ""}${p?.traits.length ? ` Em comum: ${p.traits.map((t) => t.name).join(", ")}.` : ""}`,
        img: g.posts[0]?.post.refs?.[0]?.url || undefined, url: g.posts[0]?.post.url || undefined,
      });
    }
  }
  const total = a90.cur.length;
  for (const t of a90.tests.formats.filter((x) => x.n >= 2 && x.ratio >= 1.2)) {
    const best = [...a90.cur].filter((p) => p.format === t.name).sort((x, y) => (y.likes ?? 0) + (y.comments ?? 0) - (x.likes ?? 0) - (x.comments ?? 0))[0];
    out.push({
      w: (t.ratio - 1) * (1.2 - t.n / Math.max(1, total)), id: pointId("Analítica", `formato ${t.name}`), source: "Analítica", href: "/analitica",
      title: `Aumentar a frequência de ${PLURAL[t.name] ?? t.name.toLowerCase()}`, note: `Interações: ${times(t.ratio)} a mediana da conta · ${t.n} de ${total} publicações`,
      detail: `Analítica, últimos 90 dias: ${t.name} rende ${times(t.ratio)} a mediana das outras publicações da marca (${t.n} de ${total} publicações).${best ? ` A melhor: ${quoted(clip(firstLine(best.caption) || best.title, 110))}.` : ""}`,
      img: best?.refs?.[0]?.url || undefined, url: best?.url || undefined,
    });
  }
  // Um de cada tipo primeiro (tema, imagem, abertura, objetivo, formato), para os pontos não dizerem todos o mesmo.
  const kind = (p: Point) => p.id.split("-")[1];
  const by = out.sort((x, y) => y.w - x.w);
  const first = by.filter((p, i) => by.findIndex((q) => kind(q) === kind(p)) === i);
  return [...first, ...by.filter((p) => !first.includes(p))].slice(0, 7).map(({ w: _w, ...p }) => p);
}

const signalTitle = (s: Signal) => {
  const up = s.stage === "emergente" ? "Novo" : "Em crescimento";
  if (s.label.startsWith("#")) return `${s.label} ${s.stage === "emergente" ? "a aparecer" : "em crescimento"} no ${s.source}`;
  if (s.source === "Google") return `${/\?$|^(como|qual|quais|quando|quanto|onde|porqu|o que)/i.test(s.label) ? "Pergunta" : "Pesquisa"} em destaque: ${quoted(s.label)}`;
  if (s.source === "Imprensa") return `Notícia: ${clip(s.label, 80)}`;
  return `${up} no ${s.source}: ${quoted(s.label)}`;
};

function trendPoints(brand: Brand, db: PlanDb, radar: RadarData | undefined): Point[] {
  const rows = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "radar");
  const out: Point[] = [];
  const add = (p: Omit<Point, "id" | "source" | "href">) => out.push({ ...p, id: pointId("Tendências", p.title), source: "Tendências", href: "/tendencias" });
  // Áudios repetidos nos vídeos do nicho dos últimos 30 dias (sem os sons originais de cada conta).
  const music = new Map<string, { n: number; views: number; v: { cover: string; url: string; caption: string } }>();
  for (const t of radar?.tiktok?.keyword ?? []) for (const v of t.videos) if (v.music && !/original/i.test(v.music) && (ageDays(v.date) ?? 99) <= 30) { const o = music.get(v.music); music.set(v.music, { n: (o?.n ?? 0) + 1, views: (o?.views ?? 0) + (v.views ?? 0), v: o?.v ?? v }); }
  for (const [name, m] of [...music].filter(([name, m]) => m.n >= 2 && !isSensitive(name)).sort((a, b) => b[1].n - a[1].n).slice(0, 2))
    add({ title: `Áudio em uso no nicho: ${quoted(clip(name, 50))}`, note: `TikTok · ${m.n} vídeos do nicho em 30 dias`, detail: `Áudio ${quoted(name)} usado em ${m.n} vídeos do nicho no TikTok nos últimos 30 dias (${n0(m.views)} visualizações somadas). Um deles: ${quoted(clip(m.v.caption, 140))}.`, img: m.v.cover || undefined, url: m.v.url });
  const trends = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "trends").sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.data as unknown as { trends?: { term: string; timeline: { value: number }[]; rising?: { query: string; value: string }[] }[] } | undefined;
  const rivals = new Set(db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)).map((c) => c.id));
  const signals = radar ? radarSignals(radar, baselineRadar(rows), {
    rising: (trends?.trends ?? []).flatMap((t) => (t.rising ?? []).slice(0, 4).map((r) => ({ ...r, term: t.term }))).slice(0, 8), trends: trends?.trends,
    tags: rivalTagSignals(db.competitor_posts.filter((p) => rivals.has(p.competitor_id)), nicheStems(activeKw(brand, ["nucleo", "nicho"])), brand.name),
  }) : [];
  for (const s of spreadSignals(signals.filter((x) => !x.sensitive && (x.stage === "emergente" || x.stage === "crescimento") && x.source !== "Facebook")).slice(0, 6))
    add({ title: signalTitle(s), note: `${s.source} · ${s.change != null ? `+${s.change}%` : s.stage === "emergente" ? "novo" : "em crescimento"} · últimos 30 dias`, detail: `Tendência do nicho nos últimos 30 dias: ${s.label} (${s.source}). ${s.metric}${s.value != null ? `: ${n0(s.value)}` : ""}${s.change != null ? `, ${s.change > 0 ? "+" : ""}${s.change}%` : ""}.`, url: s.url });
  for (const i of (radar?.ideas ?? []).filter((x) => !isSensitive(x.trend)).slice(0, 4))
    if (!out.some((p) => norm(p.title).includes(norm(i.trend)))) add({ title: clip(i.trend, 80), note: `${i.source} · últimos 30 dias`, detail: `Tendência (${i.source}, últimos 30 dias): ${clip(i.trend, 160)}. ${clip(i.why, 240)}` });
  const vids = (radar?.tiktok?.keyword ?? []).flatMap((t) => t.videos.map((v) => ({ ...v, tag: t.tag }))).filter((v) => v.views && (ageDays(v.date) ?? 99) <= 30 && v.caption && !isSensitive(v.caption)).sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
  for (const v of vids.slice(0, 2)) add({ title: `Vídeo com mais visualizações em #${v.tag}`, note: `TikTok · ${n0(v.views!)} visualizações`, detail: `Vídeo de topo do nicho no TikTok nos últimos 30 dias (#${v.tag}, ${n0(v.views!)} visualizações): ${quoted(clip(v.caption, 240))}.`, img: v.cover || undefined, url: v.url });
  const seen = new Set<string>();
  return out.filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, 8);
}

/** Publicações dos concorrentes nos últimos 30 dias (90 sem dados suficientes), face ao habitual de cada conta. */
function rivalScored(brand: Brand, db: PlanDb, today: string): { list: Scored[]; days: number } {
  const ids = new Set(db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)).map((c) => c.id));
  const all = scorePosts(db.competitor_posts.filter((p) => ids.has(p.competitor_id))).filter((x) => x.total > 0);
  const within = (d: number) => all.filter((x) => x.post.posted_at >= new Date(Date.parse(`${today}T23:59:59Z`) - d * DAY).toISOString());
  const m = within(30);
  return m.length >= 6 ? { list: m, days: 30 } : { list: within(90), days: 90 };
}

function rivalPoints(brand: Brand, db: PlanDb, today: string): Point[] {
  const { list, days } = rivalScored(brand, db, today);
  const names = new Map(db.competitors.map((c) => [c.id, c.name]));
  const tags = (latest<TagsData>(db, `tags-rivals-${brand.id}`)?.tags ?? {}) as Record<string, PostTags>;
  const per = new Map<string, number>(), out: Point[] = [];
  for (const x of [...list].filter((s) => s.post.caption && !GENERIC.test(s.post.caption) && !isSensitive(s.post.caption)).sort((a, b) => b.ratio - a.ratio || b.total - a.total)) {
    if (out.length >= 7) break;
    if ((per.get(x.post.competitor_id) ?? 0) >= 2 || (x.ratio > 0 && x.ratio < 1.1)) continue;
    const t = tags[x.post.id], name = names.get(x.post.competitor_id) ?? x.post.handle;
    const title = clip(t?.angle || firstLine(x.post.caption), 72);
    if (!title || out.some((p) => p.title === title)) continue;
    per.set(x.post.competitor_id, (per.get(x.post.competitor_id) ?? 0) + 1);
    const num = x.ratio > 0 ? `${times(x.ratio)} a mediana da conta` : `${n0(x.total)} interações`;
    out.push({
      id: `con-${x.post.id}`, source: "Concorrentes", title, note: `${name} · ${x.post.media_type} · ${num}`, img: x.post.media_url || undefined, url: x.post.url,
      href: `/concorrentes?conta=${encodeURIComponent(x.post.competitor_id)}&publicacao=${encodeURIComponent(x.post.id)}`,
      detail: `Publicação de um concorrente que resultou nos últimos ${days} dias: ${name}, ${x.post.platform}, ${x.post.media_type}, ${n0(x.total)} interações${x.ratio > 0 ? `, ${num}` : ""}.${t?.angle ? ` O que mostra: ${t.angle}.` : ""}${t?.visual ? ` O que se vê: ${t.visual}.` : ""} Legenda: ${quoted(clip(withoutTags(x.post.caption), 600))}`,
    });
  }
  return out;
}

export const ideaPoint = (i: Idea): Point => {
  const o = originsOf(i)[0];
  return { id: `ide-${i.id}`, source: "Banco de ideias", title: clip(i.title, 90), note: `Guardada a partir de ${o.page}${i.format ? ` · ${i.format}` : ""}`, detail: `Ideia guardada pela equipa no banco: ${i.title}. ${clip([i.notes, ...originsOf(i).map((x) => x.why)].filter((x, k, l) => x && l.indexOf(x) === k).join(" "), 600)}`, url: i.link || o.url || undefined, href: `/calendario?ideia=${encodeURIComponent(i.id)}#ideias`, idea: i.id };
};

function needPoints(brand: Brand, db: PlanDb, today: string): Point[] {
  const out: Point[] = [];
  const cat = brand.strat?.catalog;
  const recent = ownPosts(brand.id, db.posts, db.competitor_posts).filter((p) => p.date >= addDays(today, -60));
  if (cat && recent.length >= 6) for (const p of spreadGroups(cat.items.filter((x) => !recent.some((r) => mentions(x.name, `${r.title} ${r.caption}`, brand.name))), 2))
    out.push({ id: `nec-${p.id}`, source: "Necessidade da marca", title: `Dar destaque a ${clip(p.name, 60)}`, note: `${p.kind === "servico" ? "Serviço" : "Produto"} sem publicações nos últimos 60 dias`, detail: `${p.kind === "servico" ? "Serviço" : "Produto"} da marca que nenhuma publicação dos últimos 60 dias refere: ${p.name}. ${p.description}`, href: `/marca?tab=produtos&produto=${p.id}` });
  for (const c of (brand.strat?.audit?.changes ?? []).filter((x) => brand.strat?.changes?.[x.id] === "aceite").slice(0, 2))
    out.push({ id: `nec-${c.id}`, source: "Necessidade da marca", title: clip(c.change, 80), note: "Mudança aceite na auditoria", detail: `Mudança aceite na auditoria (${c.area}): ${c.change}. Porquê: ${clip(c.why, 260)}`, href: "/estrategia?passo=auditoria" });
  for (const k of keyDatesBetween(addDays(today, 5), addDays(today, 35)).slice(0, 1))
    out.push({ id: `nec-${k.date}-${norm(k.name).replace(/\s+/g, "-")}`, source: "Necessidade da marca", title: `Preparar ${k.name}`, note: `${k.date.split("-").reverse().join("/")} · ${k.kind}`, detail: `Data próxima em Portugal: ${k.name}, ${k.date}. Só interessa com um ângulo ligado ao produto da marca.`, href: "/calendario" });
  return out;
}

/** Todos os pontos que os dados da marca dão agora, por fonte. */
export function pointsFor(brand: Brand, db: PlanDb, today: string): Point[] {
  const radar = radarWindow(db.insights.filter((i) => i.brand_id === brand.id && i.kind === "radar"));
  const bank = db.ideas.filter((i) => i.brand_id === brand.id && isOpen(i) && !originsOf(i).some((o) => o.page === "Brainstorm")).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6).map(ideaPoint);
  return [...analyticsPoints(brand, db, today), ...trendPoints(brand, db, radar), ...rivalPoints(brand, db, today), ...bank, ...needPoints(brand, db, today)];
}

/** Um de cada fonte de cada vez, para as sugestões não serem todas da mesma página. */
export function spreadPoints(list: Point[]): Point[] {
  const by = POINT_SOURCES.map((s) => list.filter((p) => p.source === s));
  const out: Point[] = [];
  for (let i = 0; by.some((l) => l[i]); i++) for (const l of by) if (l[i]) out.push(l[i]);
  return out;
}
/** Sem escolha feita: o primeiro da Analítica, das Tendências e dos Concorrentes. */
export const defaultPoints = (list: Point[]) => (["Analítica", "Tendências", "Concorrentes"] as PointSource[]).map((s) => list.find((p) => p.source === s)).filter((p): p is Point => !!p);

/* ---------- Pedido ---------- */

export interface AskPoint extends Point { key: string }
export interface BrainstormAsk {
  brand: Brand;
  points: AskPoint[];
  facts: Fact[];
  profile: CopyProfile | null;
  tags: BsTag[];
  /** O que já foi proposto, guardado, publicado ou dispensado. */
  avoid: string[];
  liked: string[];
  dropped: string[];
  /** Quantas ideias faltam em cada secção: need[k] = ideias que combinam exatamente k + 1 pontos. */
  need: number[];
}

/** Hashtags que a proposta pode usar: as da marca pelo desempenho, as do nicho e as que resultam nos concorrentes. */
export function tagPool(brand: Brand, db: PlanDb, today: string): BsTag[] {
  const own = scorePosts(db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}`));
  const mine = hashtagStats(own, []).filter((t) => t.n >= 2).sort((a, b) => b.ratio - a.ratio || b.n - a.n);
  const declared = tagsIn(brand.hashtags || "");
  const stems = nicheStems(activeKw(brand, ["nucleo", "nicho"]));
  const radar = radarWindow(db.insights.filter((i) => i.brand_id === brand.id && i.kind === "radar"));
  const niche = [...(radar?.networks ?? []).filter((n) => n.instagram?.posts).sort((a, b) => (b.instagram!.posts ?? 0) - (a.instagram!.posts ?? 0)).map((n) => `#${n.tag}`), ...activeKw(brand, ["nucleo"], 8).map((k) => `#${asTag(k)}`)];
  const rival = hashtagStats(rivalScored(brand, db, today).list, []).filter((t) => t.n >= 2 && t.ratio >= 1 && (!stems.length || isNicheTag(t.tag.slice(1), stems, brand.name))).sort((a, b) => b.ratio - a.ratio);
  const rivalNames = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)).map((c) => asTag(c.name)).filter((x) => x.length >= 4);
  const out = new Map<string, BsTag>();
  const add = (l: string[], from: TagOrigin, max: number) => { for (const t of l.filter((x) => x.length > 3 && !rivalNames.some((r) => asTag(x.slice(1)).includes(r))).slice(0, max)) if (!out.has(t)) out.set(t, { tag: t, from }); };
  add([...mine.map((t) => t.tag), ...declared], "marca", 14);
  add(niche, "nicho", 10);
  add(rival.map((t) => t.tag), "concorrentes", 10);
  return [...out.values()];
}

/** Cada secção (um insight, dois, três…) tem sempre pelo menos estas ideias (pedido da Cat, 22/12). */
export const PER_SECTION = 4;
/** O que falta a cada secção com as ideias que já se mostram. */
export const missing = (shown: BsIdea[], n: number): number[] => Array.from({ length: n }, (_, k) => Math.max(0, PER_SECTION - shown.filter((i) => i.points.length === k + 1).length));

export function buildAsk(brand: Brand, db: PlanDb, points: Point[], data: BrainstormData, today: string, need: number[] = missing([], points.length)): BrainstormAsk {
  const facts = planFacts(brand, db, today, addDays(today, 30), today).filter((f) => f.source !== "Datas" && f.source !== "Ideias");
  const recent = db.posts.filter((p) => p.brand_id === brand.id && (p.date === "" || p.date >= addDays(today, -60))).map((p) => p.title);
  const bank = db.ideas.filter((i) => i.brand_id === brand.id && !points.some((p) => p.idea === i.id)).map((i) => i.title);
  return {
    brand, facts, need, points: points.map((p, i) => ({ ...p, key: `P${i + 1}` })), profile: copyProfile(brand, db.posts, db.competitor_posts, today), tags: tagPool(brand, db, today),
    avoid: [...new Set([...data.ideas.map((i) => i.title), ...recent, ...bank, ...data.past].filter(Boolean))].slice(0, 90),
    liked: data.ideas.filter((i) => i.state === "guardada" || i.state === "usada").slice(0, 8).map((i) => `${i.title} (${i.format})`),
    dropped: data.ideas.filter((i) => i.state === "dispensada").slice(0, 10).map((i) => `${i.title} (${i.format})`),
  };
}

const S = { type: "string" }, L = { type: "array", items: S };
const obj = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
/** As secções a preencher: quantos pontos combinam e quantas ideias faltam. */
export const sectionsOf = (a: BrainstormAsk) => (a.need ?? missing([], a.points.length)).slice(0, a.points.length).map((want, k) => ({ size: k + 1, want: Math.min(want, PER_SECTION) })).filter((s) => s.want > 0);
const sizeText = (size: number, n: number) => (size === n ? (n === 1 ? "o ponto escolhido" : `os ${n} pontos ao mesmo tempo`) : size === 1 ? "um só ponto" : `exatamente ${size} pontos`);

export const optionsSchema = obj({ options: { type: "array", items: obj({ title: S, insights: L, facts: L, question: S, learns: S, how: S, format: S }) } });
export interface Option { title: string; insights: string[]; facts: string[]; question: string; learns: string; how: string; format: string }

const slideSchema = obj({ title: S, text: S, visual: S, voice: S, time: S });
const ideaSchema = obj({ key: S, title: S, format: S, platform: S, pillar: S, brief: S, objective: S, audio: S, slides: { type: "array", items: slideSchema }, caption: S, hashtags: L, insights: L, facts: L, confirm: L });
export const ideasSchema = obj({ ideas: { type: "array", items: ideaSchema } });
export interface RawIdea { key: string; title: string; format: string; platform: string; pillar: string; brief: string; objective: string; audio: string; slides: BsSlide[]; caption: string; hashtags: string[]; insights: string[]; facts: string[]; confirm: string[] }

const pointsText = (a: BrainstormAsk) => a.points.map((p) => `${p.key} [${p.source}] ${p.title}. ${p.detail}`).join("\n");
const dataText = (a: BrainstormAsk, context: string) =>
  `PONTOS ESCOLHIDOS PELA EQUIPA\n${pointsText(a)}\n\nDADOS DA MARCA (Analítica, concorrentes, tendências dos últimos 30 dias, público, auditoria, estratégia, produtos)\n${a.facts.map((f) => `${f.id} [${f.source}] ${f.text}`).join("\n").slice(0, 36000)}\n\nFICHA DA MARCA\n${context.slice(0, 24000)}`;

/** Passo 1: muitas opções curtas, para escolher depois. */
export function optionsPrompt(a: BrainstormAsk, context: string): string {
  const n = a.points.length, plan = sectionsOf(a).map((s) => ({ ...s, ask: s.want + 2 }));
  return (
    `És a social media manager sénior da marca ${a.brand.name}. Faz um brainstorm de ${plan.reduce((t, s) => t + s.ask, 0)} ideias de publicação a partir dos pontos escolhidos.\n\n${IDEA_METHOD}\n\n${dataText(a, context)}\n\n` +
    "REGRAS\n" +
    `- ${n > 1 ? `Quantas ideias e quantos pontos cada uma usa: ${plan.map((s) => `${s.ask} usam ${sizeText(s.size, n)}`).join("; ")}. Varia os pontos escolhidos de ideia para ideia. Combinar é o produto ou tema de um ponto, dito com o mecanismo de outro, no formato ou áudio de outro.` : "Todas partem do ponto escolhido, com abordagens diferentes entre si."} insights = as chaves P usadas a sério na ideia.\n` +
    "- Cada ideia é sobre um produto, serviço ou tema desta marca e responde ao que a Analítica mostra. facts = os F que a sustentam (pelo menos um de Analítica, Concorrentes, Tendências, Público ou Auditoria). Nunca escolhas um formato que os dados mostram abaixo do habitual da marca.\n" +
    "- question = a dúvida ou tarefa real da pessoa, nas palavras dela. learns = o que fica a saber no fim, já com a informação concreta (não a promessa). how = o que se mostra, passo a passo, numa frase.\n" +
    `- format: um de ${FORMATS.join(", ")}.\n` +
    "- Varia os mecanismos (receita, erros e solução, comparação, plano, resposta a uma pergunta, escolha, processo) e os formatos. title até 9 palavras e diz do que se trata.\n" +
    "- Sem passatempos, sorteios nem “marque um amigo”.\n" +
    (a.avoid.length ? `- Já existem, não repitas nem reformules: ${a.avoid.map((t) => quoted(clip(t, 80))).join("; ")}.\n` : "") +
    (a.liked.length ? `- A equipa aproveitou estas, sinal do que lhe serve: ${a.liked.map(quoted).join("; ")}.\n` : "") +
    (a.dropped.length ? `- A equipa dispensou estas, evita o mesmo caminho: ${a.dropped.map(quoted).join("; ")}.\n` : "")
  );
}

const FIELD_RULES = (a: BrainstormAsk) => {
  const [min, max] = captionRange(a.profile);
  const tagN = tagTarget(a.profile, "Instagram");
  return (
    `- brief: a ideia para o designer numa ou duas frases: o que a publicação mostra e para que serve.\n` +
    "- slides: o conteúdo completo, pronto a desenhar. Carrossel: 4 a 7 slides (capa, um passo ou resposta por slide, fecho). Reel, Vídeo ou TikTok: 3 a 5 planos com time (“0 a 2 s”) e voice quando há voz off. Stories: 2 a 4 frames. Imagem única: 1. title = o texto grande que se lê na peça, até 9 palavras. text = a informação desse slide, escrita por inteiro, em 1 ou 2 frases (a quantidade, o erro e a solução, o critério); só a capa pode ficar sem text. visual = o que se vê, concreto e fácil de produzir (enquadramento, objeto, fundo, luz).\n" +
    `- caption: a legenda completa, ${min} a ${max} caracteres, sem hashtags, na voz da marca. Abre como as legendas que mais renderam; a meio dá a informação útil, mesmo a quem não abre a imagem; fecha com uma só chamada à ação, do género das que a marca já usa. Nunca começa pelo nome da marca.\n` +
    `- hashtags: ${tagN} da lista permitida, as mais próximas do tema.\n` +
    "- objective: o que se quer (guardados, partilhas, comentários, visitas) e porque esta publicação o consegue, numa frase curta.\n" +
    "- audio: só quando um ponto traz um áudio e o formato é vídeo ou imagem com som; senão vazio.\n" +
    `- pillar: ${a.brand.pillars?.length ? `um de ${a.brand.pillars.join(", ")}` : "vazio"}. platform: uma das redes da marca. format: um de ${FORMATS.join(", ")}.\n` +
    "- insights e facts: as chaves P e F que sustentam a ideia. confirm: o que falta confirmar com a marca antes de publicar (vazio quando não falta nada).\n"
  );
};
const allowedTags = (a: BrainstormAsk) => a.tags.map((t) => t.tag).join(" ") || "(sem lista: deixa vazio)";

/** Passo 2: escolher as melhores e desenvolvê-las por completo. */
export function developPrompt(a: BrainstormAsk, options: Option[], context: string, section: { size: number; want: number }): string {
  const n = section.want + 1, uses = sizeText(section.size, a.points.length);
  return (
    `És a social media manager sénior da marca ${a.brand.name}. Escolhe as ${n} melhores opções abaixo e desenvolve cada uma até ficar pronta a entregar ao designer.\n\n${IDEA_METHOD}\n\n${dataText(a, context)}\n\n` +
    `COMO A MARCA ESCREVE\n${profileText(a.profile)}\n\nHASHTAGS PERMITIDAS\n${allowedTags(a)}\n\n` +
    `OPÇÕES\n${options.map((o, i) => `O${i + 1} (${o.format}; ${(o.insights ?? []).join(", ")}; ${(o.facts ?? []).join(", ")}) ${o.title}. Dúvida: ${o.question} Fica a saber: ${o.learns} Mostra: ${o.how}`).join("\n")}\n\n` +
    "ESCOLHA: fica com as que resolvem uma dúvida real com informação concreta, têm mais apoio nos dados e só esta marca (ou este tipo de produto) podia publicar. Rejeita as genéricas, as rebuscadas e as que se parecem entre si. Mantém variedade de formatos. Se as opções não chegarem, cria outras com o mesmo critério.\n" +
    `Devolve ${n} ideias e todas usam ${uses}: insights leva ${section.size === 1 ? "uma só chave P" : `${section.size} chaves P`}, e cada ponto indicado tem de se notar na publicação.\n\n` +
    `CADA IDEIA\n- key: I1, I2…\n- title: até 9 palavras, diz do que se trata.\n${FIELD_RULES(a)}`
  );
}

/** Uma só correção, com o motivo de cada recusa. */
export function repairPrompt(a: BrainstormAsk, bad: { idea: RawIdea; faults: string[] }[], context: string): string {
  return (
    `Corrige estas propostas de publicação da marca ${a.brand.name}. Mantém a ideia e a key de cada uma; muda o que falhou e devolve-as completas.\n\n${IDEA_METHOD}\n\n${dataText(a, context)}\n\nCOMO A MARCA ESCREVE\n${profileText(a.profile)}\n\nHASHTAGS PERMITIDAS\n${allowedTags(a)}\n\n` +
    bad.map(({ idea, faults }) => `PROPOSTA ${idea.key}\nA corrigir: ${faults.join("; ")}\n${JSON.stringify(idea)}`).join("\n\n") + `\n\nCAMPOS\n${FIELD_RULES(a)}`
  );
}

/* ---------- Validação ---------- */

const ALIAS: Record<string, string> = { imagem: "Imagem única", "imagem estatica": "Imagem única", "imagem estatica com audio": "Imagem única", story: "Stories", reels: "Reel", video: "Vídeo", carousel: "Carrossel" };
const fixFormat = (f: string) => FORMATS.find((x) => norm(x) === norm(f || "")) ?? ALIAS[norm(f || "")] ?? "";
export function tagTarget(p: CopyProfile | null, platform: string): number {
  const max = CAPTION_RULES[platform]?.tags[1] ?? 5;
  return Math.min(max, p ? p.tags : 3);
}
const STOP = new Set("para como com sem uma umas uns dos das que qual quais quando quanto onde porque sobre mais menos muito pelo pela este esta isto cada seus suas nosso nossa marca publicacao fazer todos todas depois antes entre".split(" "));
const stem = (w: string) => w.replace(/(oes|aes)$/, "ao").replace(/s$/, "").slice(0, 8);
export const stemsOf = (s: string) => new Set(norm(s).replace(/-/g, " ").split(" ").filter((w) => w.length >= 4 && !STOP.has(w)).map(stem));
/** Dois títulos com quase as mesmas palavras são a mesma ideia. */
export function sameIdea(a: string, b: string): boolean {
  const x = stemsOf(a), y = stemsOf(b);
  if (norm(a) === norm(b)) return true;
  if (x.size < 2 || y.size < 2) return false;
  const both = [...x].filter((w) => y.has(w)).length;
  return both / Math.min(x.size, y.size) >= 0.8 && both >= 2;
}

/** Endireita o que é só forma (travessões, hashtags dentro da legenda, emojis que a marca não usa, nomes dos campos). */
export function tidy(raw: RawIdea, a: BrainstormAsk): RawIdea {
  const noEmoji = !!a.profile && a.profile.emoji < 0.05;
  const t = (s: unknown) => { const x = noDashes(typeof s === "string" ? s : "").replace(/\*\*/g, ""); return (noEmoji ? x.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "") : x).replace(/[ \t]{2,}/g, " ").trim(); };
  const nets = (a.brand.channels ?? []).filter((c) => c.role !== "fora").map((c) => c.platform);
  const platform = PLATFORMS.find((x) => norm(x) === norm(raw.platform || "")) ?? nets[0] ?? "Instagram";
  return {
    ...raw, title: t(raw.title).replace(/\.$/, "").replace(/^["“]|["”]$/g, ""), brief: t(raw.brief), objective: t(raw.objective), audio: t(raw.audio), caption: withoutTags(t(raw.caption)), format: fixFormat(raw.format), platform,
    pillar: (a.brand.pillars ?? []).find((p) => norm(p) === norm(raw.pillar || "")) ?? "",
    slides: (raw.slides ?? []).map((s) => ({ title: t(s.title), text: t(s.text), visual: t(s.visual), voice: t(s.voice), time: t(s.time) })).filter((s) => s.title || s.text || s.visual),
    confirm: (raw.confirm ?? []).map(t).filter(Boolean).slice(0, 4),
  };
}

const ids = (l: string[] | undefined) => [...new Set((l ?? []).map((x) => String(x).trim().toUpperCase()))];
const DATA_SOURCES: PointSource[] = ["Analítica", "Concorrentes", "Tendências"];

/** O que falha numa ideia já endireitada. `strict = false` (depois da correção) aceita pequenas diferenças de comprimento. */
export function faultsOf(i: RawIdea, a: BrainstormAsk, strict = true, size = 0): string[] {
  const out: string[] = [];
  const pts = a.points.filter((p) => ids(i.insights).includes(p.key)), fs = a.facts.filter((f) => ids(i.facts).includes(f.id));
  if (!i.title || !i.caption || !i.slides.length || !i.brief) return ["faltam campos"];
  if (!i.format) out.push("o formato não é um dos permitidos");
  if (!pts.length) out.push("não usa nenhum dos pontos escolhidos (insights)");
  else if (strict && size && pts.length !== size) out.push(`usa ${pts.length} dos pontos escolhidos; tem de usar ${sizeText(size, a.points.length)} (insights)`);
  if (!pts.some((p) => DATA_SOURCES.includes(p.source)) && !fs.some((f) => EVIDENCE_SOURCES.includes(f.source))) out.push("falta um dado de Analítica, Concorrentes, Tendências, Público ou Auditoria que a sustente (facts)");
  if (a.avoid.some((t) => sameIdea(t, i.title))) out.push("repete uma ideia que já existe");
  if (GENERIC.test(`${i.title} ${i.caption}`)) out.push("usa uma mecânica genérica (passatempo, marcar amigos, data comemorativa)");
  const kind = creativeKind(i.format), n = i.slides.length;
  const [lo, hi] = kind === "carousel" ? [3, 8] : kind === "video" ? [2, 7] : kind === "story" ? [1, 5] : [1, 1];
  if (n < lo || n > hi) out.push(`tem ${n} slides ou planos; precisa de ${lo === hi ? lo : `${lo} a ${hi}`}`);
  if (kind === "carousel") {
    const thin = i.slides.slice(1, -1).filter((s) => [...s.text].length < 20).length;
    if (thin) out.push(`${thin} ${thin === 1 ? "slide do meio só tem" : "slides do meio só têm"} o título: falta a informação concreta em text`);
  }
  if (i.slides.some((s) => !s.visual)) out.push("há slides sem indicação do que se vê (visual)");
  const [min, max] = captionRange(a.profile), len = [...i.caption].length, slack = strict ? 1 : 1.3;
  if (len < min / slack || len > max * slack) out.push(`a legenda tem ${len} caracteres; o hábito da marca é ${min} a ${max}`);
  if (a.brand.name && norm(i.caption).startsWith(norm(a.brand.name))) out.push("a legenda começa pelo nome da marca");
  for (const w of (a.brand.words_avoid ?? "").split(/[,;\n]/).map((x) => x.trim()).filter((x) => x.length > 3)) if (norm(` ${i.title} ${i.caption} `).includes(norm(w))) out.push(`usa uma palavra que a marca evita (${w})`);
  const known = [...a.points.map((p) => `${p.title} ${p.detail}`), ...a.facts.map((f) => f.text), JSON.stringify(a.brand.strat?.catalog?.items ?? "").replace(/"price":(\d+)\.(\d+)/g, "$1,$2")].join("\n");
  out.push(...writingFaults(i.title, [i.caption, i.brief, ...i.slides.map((s) => `${s.title}. ${s.text} ${s.voice}`)].join("\n"), known));
  return out;
}

/** Ideia final: hashtags só da lista (completadas pelas da marca), pontos e dados citados com o texto do painel. */
export function finish(i: RawIdea, a: BrainstormAsk, id: string, at: string): BsIdea {
  const want = tagTarget(a.profile, i.platform);
  const pool = new Map(a.tags.map((t) => [t.tag, t]));
  const text = stemsOf(`${i.title} ${i.brief} ${i.caption} ${i.slides.map((s) => `${s.title} ${s.text}`).join(" ")}`);
  const near = (t: BsTag) => [...text].some((w) => w.length >= 5 && norm(t.tag.slice(1)).includes(w));
  const picked = [...new Set((i.hashtags ?? []).map((h) => `#${String(h).replace(/^#+/, "").toLowerCase()}`))].map((h) => pool.get(h)).filter((t): t is BsTag => !!t).slice(0, want);
  for (const t of [...a.tags.filter(near), ...a.tags.filter((x) => x.from === "marca")]) if (picked.length < Math.min(want, 3) && !picked.includes(t)) picked.push(t);
  const points = a.points.filter((p) => ids(i.insights).includes(p.key)).map(({ key: _k, ...p }) => p);
  const cited = a.facts.filter((f) => ids(i.facts).includes(f.id) && f.source !== "Estratégia" && f.source !== "Produtos" && f.source !== "Datas" && !points.some((p) => p.url && p.url === f.url));
  // O dado do formato escolhido, quando existe, mostra-se sempre primeiro.
  const fmt = a.facts.find((f) => f.source === "Analítica" && f.format === i.format && / a mediana$/.test(f.label) && /rendeu [\d,]+× /.test(f.text) && Number((f.label.match(/([\d,]+)×/)?.[1] ?? "0").replace(",", ".")) >= 1.1);
  const ev = [...(fmt ? [fmt] : []), ...cited.filter((f) => f !== fmt)].slice(0, 4);
  return {
    id, title: i.title, format: i.format, platform: i.platform, pillar: i.pillar, brief: i.brief, objective: i.objective, audio: i.audio, slides: i.slides, caption: i.caption, tags: picked, points,
    evidence: ev.map((f) => ({ source: f.source, label: f.label, href: f.href, url: f.url })), confirm: i.confirm, images: [], at,
  };
}

/* ---------- Imagens de inspiração ---------- */

interface Candidate extends InspImage { text: string; format: string; ratio: number }

/** Imagens reais já guardadas no painel: publicações da marca e dos concorrentes, tendências do nicho e produtos. */
export function imagePool(brand: Brand, db: PlanDb, today: string): Candidate[] {
  const out: Candidate[] = [];
  const names = new Map(db.competitors.map((c) => [c.id, c.name]));
  const own = (latest<TagsData>(db, TAGS_ID(brand.id))?.tags ?? {}) as Record<string, PostTags>, riv = (latest<TagsData>(db, `tags-rivals-${brand.id}`)?.tags ?? {}) as Record<string, PostTags>;
  const from = new Date(Date.parse(`${today}T12:00:00Z`) - 180 * DAY).toISOString();
  const rivals = new Set(db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)).map((c) => c.id));
  for (const x of scorePosts(db.competitor_posts.filter((p) => p.brand_id === brand.id && (p.competitor_id === `self-${brand.id}` || rivals.has(p.competitor_id))))) {
    const p = x.post, mine = p.competitor_id === `self-${brand.id}`, t = (mine ? own : riv)[p.id];
    if (!p.media_url || p.posted_at < from) continue;
    out.push({ url: p.media_url, who: mine ? brand.name : names.get(p.competitor_id) ?? p.handle, note: x.ratio > 0 ? `${p.platform} · ${times(x.ratio)} a mediana da conta` : p.platform, link: p.url, from: mine ? "Analítica" : "Concorrentes", text: `${t?.subject ?? ""} ${t?.visual ?? ""} ${t?.angle ?? ""} ${p.caption}`, format: p.media_type, ratio: x.ratio });
  }
  const radar = radarWindow(db.insights.filter((i) => i.brand_id === brand.id && i.kind === "radar"));
  for (const t of radar?.tiktok?.keyword ?? []) for (const v of t.videos) if (v.cover) out.push({ url: v.cover, who: v.author ? `@${v.author.replace(/^@/, "")}` : `#${t.tag}`, note: `TikTok${v.views ? ` · ${n0(v.views)} visualizações` : ""}`, link: v.url, from: "Tendências", text: `${t.tag} ${v.caption}`, format: "Reel", ratio: 1.2 });
  for (const t of radar?.instagram?.tags ?? []) for (const p of t.posts) if (p.image) out.push({ url: p.image, who: p.owner ? `@${p.owner}` : `#${t.tag}`, note: `Instagram · ${n0(tagInteractions(p))} interações`, link: p.url, from: "Tendências", text: `${t.tag} ${p.caption}`, format: p.type, ratio: 1.1 });
  for (const p of latest<ProductsData>(db, PRODUCTS_ID(brand.id))?.items ?? []) if (p.images?.[0] && !p.gone) out.push({ url: p.images[0], who: p.name, note: "Produto da marca", link: p.url, from: "Produtos", text: `${p.name} ${p.name} ${p.short}`, format: "Imagem", ratio: 1 });
  return out;
}

/** As imagens mais próximas da ideia, das melhores para as piores; as dos pontos escolhidos primeiro. Sem ligação ao tema, nenhuma. */
export function pickImages(i: Pick<BsIdea, "title" | "brief" | "slides" | "points" | "format">, pool: Candidate[], used: Set<string> = new Set(), max = 9): InspImage[] {
  const main = stemsOf(i.title), more = stemsOf(`${i.brief} ${i.slides.map((s) => `${s.title} ${s.visual}`).join(" ")}`);
  const video = creativeKind(i.format) === "video";
  const scored = pool.map((c) => {
    const t = stemsOf(c.text);
    const hit = [...main].filter((w) => t.has(w)).length * 3 + [...more].filter((w) => !main.has(w) && t.has(w)).length;
    const point = i.points.some((p) => (p.url && p.url === c.link) || p.img === c.url);
    const sameKind = video === /reel|v[ií]deo|tiktok/i.test(c.format);
    return { c, w: hit < 2 && !point ? 0 : Math.min(hit, 10) + (point ? 8 : 0) + (sameKind ? 1 : 0) + Math.min(c.ratio, 3) * 0.6 - (used.has(c.url) ? 4 : 0) };
  }).filter((x) => x.w > 0).sort((a, b) => b.w - a.w);
  const out: Candidate[] = [];
  // Fontes diferentes nas primeiras três, depois a ordem de proximidade.
  for (const { c } of scored) if (out.length < 3 && !out.some((o) => o.url === c.url || o.from === c.from)) out.push(c);
  for (const { c } of scored) if (out.length < max && !out.some((o) => o.url === c.url)) out.push(c);
  return out.map(({ text: _t, format: _f, ratio: _r, ...x }) => x);
}

/** Junta as imagens a cada ideia sem repetir a mesma capa em todas. */
export function withImages(list: BsIdea[], pool: Candidate[], shown: BsIdea[] = []): BsIdea[] {
  const used = new Set(shown.map((i) => i.images[0]?.url).filter(Boolean));
  return list.map((i) => { const images = pickImages(i, pool, used); if (images[0]) used.add(images[0].url); return { ...i, images }; });
}
export const SHOWN_IMAGES = 3;

/* ---------- Memória e calendário ---------- */

/** Guarda uma leva nova: as guardadas e usadas ficam; as anteriores ficam enquanto couberem; o resto passa à lista do que não se repete. `fill` só acrescenta às que estão no ecrã. */
export function addBatch(d: BrainstormData, batch: BsIdea[], points: Point[], fill = false, max = 64): BrainstormData {
  const keep = d.ideas.filter((i) => i.state === "guardada" || i.state === "usada");
  const rest = d.ideas.filter((i) => !keep.includes(i));
  const same = (i: BsIdea) => groupKey(i.points) !== "" && i.points.every((p) => points.some((q) => q.id === p.id));
  // Com os mesmos pontos, a leva nova substitui a anterior no ecrã; a completar, as do ecrã são as primeiras a ficar.
  const out = rest.filter((i) => i.state === "dispensada" || (!fill && same(i)));
  const stay = rest.filter((i) => !out.includes(i)).sort((a, b) => Number(same(b)) - Number(same(a))).slice(0, Math.max(0, max - keep.length - batch.length));
  const dropped = out.filter((i) => i.state === "dispensada").slice(0, 12);
  const gone = rest.filter((i) => !stay.includes(i) && !dropped.includes(i));
  return { ...d, ideas: [...batch, ...keep, ...stay, ...dropped], past: [...new Set([...gone.map((i) => i.title), ...d.past])].slice(0, 160), at: batch[0]?.at ?? d.at };
}
const groupKey = (l: Point[]) => l.map((p) => p.id).sort().join("|");

/** As ideias que se mostram com os pontos escolhidos, das que combinam mais para as que combinam menos. */
export function ideasFor(d: BrainstormData, selected: Point[]): BsIdea[] {
  const on = new Set(selected.map((p) => p.id));
  return d.ideas.filter((i) => i.state !== "dispensada" && i.points.length > 0 && i.points.every((p) => on.has(p.id))).sort((a, b) => b.points.length - a.points.length || b.at.localeCompare(a.at));
}

export const sizeOf = (platform: string, format: string) => { const r = RATIOS.find((x) => x.v === defaultRatio(platform, format)); return r ? { ratio: r.v, px: r.size.replace("×", " × ") } : null; };

/** A publicação completa para o calendário, sem data: briefing, slides, legenda, hashtags e referências. */
export function postOfIdea(i: BsIdea, brandId: string, id: string, newId: (p: string) => string): Post {
  const size = sizeOf(i.platform, i.format);
  return {
    ...emptyPost(id, brandId, ""), title: i.title, format: i.format, platforms: [i.platform], pillar: i.pillar, objective: i.objective, concept: [i.brief, i.audio ? `Áudio: ${i.audio}` : "", i.confirm.length ? `A confirmar com a marca: ${i.confirm.join("; ")}` : ""].filter(Boolean).join("\n"),
    spec: [`${i.format}${i.slides.length > 1 ? `, ${i.slides.length} ${creativeKind(i.format) === "video" ? "planos" : creativeKind(i.format) === "story" ? "frames" : "slides"}` : ""}`, size ? `${size.ratio} (${size.px})` : ""].filter(Boolean).join(", "),
    slides: i.slides.map((s) => patchSlide({ id: newId("s_"), text: "" }, { title: s.title, body: s.text, visual: s.visual, voice: s.voice, time: s.time })),
    caption: i.caption, hashtags: i.tags.map((t) => t.tag).join(" "),
    refs: i.images.slice(0, SHOWN_IMAGES).map((m) => ({ id: newId("r_"), url: m.url, note: `${INSPIRATION}${m.who}, ${m.note}` })),
  };
}
/** Resumo para o banco de ideias. */
export const noteOfIdea = (i: BsIdea) => [i.brief, `Legenda: ${i.caption.split("\n")[0]}`, `Combina: ${i.points.map((p) => p.title).join(" + ")}`].join("\n");
/** A ideia completa por trás de uma ideia do banco. */
export const bsIdeaOf = (insights: Insight[], brandId: string, title: string) => brainstormOf(insights, brandId).ideas.find((i) => norm(i.title) === norm(title));

/** As ideias de uma leva que cabem no que falta a cada secção, sem títulos repetidos. */
export function fitSections<T extends { title: string }>(list: T[], size: (i: T) => number, need: number[]): T[] {
  const left = [...need], out: T[] = [];
  for (const i of list) { const k = size(i) - 1; if ((left[k] ?? 0) > 0 && !out.some((o) => sameIdea(o.title, i.title))) { left[k]--; out.push(i); } }
  return out;
}
