/**
 * Conclusões do Brainstorm de Ideias (pedido da Cat a 23/12: pelo menos 15 por origem, sempre fundamentadas nos dados e refeitas
 * com a leitura das 7h00). Sem modelo e sem nada guardado: calculam-se a partir do que as outras páginas já recolheram, por isso
 * mudam assim que os dados mudam. Cada uma traz o número que a sustenta e a ligação à página de origem.
 *
 * `lean` diz para que serve: "reforcar" (o que resulta), "rever" (o que fica aquém) ou "explorar" (procura, temas e produtos por usar).
 * Uma origem com menos de 15 mostra as que existem e o motivo (`shortReason`); nunca se completa com conclusões inventadas.
 */
import type { Audit, Brand, CompetitorPost, Idea, PanoramaData, Post } from "./types";
import type { PlanDb } from "./plan-facts";
import { analyse, interactionsOf } from "./analytics";
import { publicAsPosts } from "./public-posts";
import { contentAnalysis, firstLine, tagLookup, tagValue, TAGS_ID, type ContentAnalysis, type DimKey, type PostTags, type TagsData } from "./content-shared";
import { scorePosts, type Scored } from "./outliers";
import { hashtagStats, tagPlan } from "./competitive";
import { analysePosts } from "./post-analysis";
import { isRival } from "./handles";
import { activeKw, norm } from "./keywords-shared";
import { newAds, nicheStems, isNicheTag, radarWindow, tagInteractions, type RadarData } from "./radar-shared";
import { ageDays, baselineRadar, isSensitive, MONTHS, radarSignals, rivalTagSignals, seasonOf, spreadSignals, type Signal } from "./trend-signals";
import { isOpen, originsOf } from "./idea-bank";
import { mentions, onSale, spreadGroups } from "./products-shared";
import { keyDatesBetween } from "./key-dates";
import { addDays } from "./format";
import { times } from "./overview";
import { median, pillarHealth, themePoints } from "./strategy";
import { withoutTags, ownPosts } from "./copy-profile";
import { gscOpportunities, type GscRow } from "./gsc";
import { GENERIC } from "./post-recs";

export type PointSource = "Analítica" | "Tendências" | "Concorrentes" | "Público" | "Banco de ideias" | "Necessidade da marca" | "Texto ou link";
export const POINT_SOURCES: PointSource[] = ["Analítica", "Concorrentes", "Tendências", "Público", "Necessidade da marca", "Banco de ideias", "Texto ou link"];
/** Nome no ecrã. As chaves guardadas não mudam. */
export const SOURCE_LABEL: Record<PointSource, string> = { "Analítica": "Analítica", "Tendências": "Tendências", "Concorrentes": "Concorrentes", "Público": "Público e pesquisa", "Banco de ideias": "Banco de ideias", "Necessidade da marca": "Marca e produtos", "Texto ou link": "Da equipa" };
/** Mínimo por origem quando os dados existem. */
export const MIN_PER_SOURCE = 15;
const CAP = 30;

export type Lean = "reforcar" | "rever" | "explorar";
export const LEAN_LABEL: Record<Lean, string> = { reforcar: "Reforçar", rever: "Rever", explorar: "Explorar" };

export interface Point {
  id: string;
  source: PointSource;
  title: string;
  /** O dado que o sustenta, numa linha. */
  note: string;
  /** Tudo o que se sabe do ponto, para o modelo. */
  detail: string;
  lean?: Lean;
  /** O número principal ("1,8×", "+60%"), para se ler de relance. */
  figure?: string;
  img?: string;
  url?: string;
  href?: string;
  /** Ideia do banco. */
  idea?: string;
  /** Oportunidade de conteúdo: a chave com que se descarta (`strat.opps`). */
  opp?: string;
  /** Acrescentado pela equipa (não calculado a partir dos dados). */
  own?: boolean;
}

const DAY = 86400000;
const clip = (s: string, n: number) => { const t = (s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, "").trim()}…` : t; };
const n0 = (n: number) => Math.round(n).toLocaleString("pt-PT");
const pc = (n: number) => `${Math.round(n * 100)}%`;
const quoted = (s: string) => `“${s}”`;
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const plural = (n: number, one: string, many: string) => `${n0(n)} ${n === 1 ? one : many}`;
export const pointId = (source: PointSource, title: string) => `${norm(source).slice(0, 3)}-${norm(title).replace(/\s+/g, "-").slice(0, 70)}`;
const latestId = <T,>(db: PlanDb, id: string) => db.insights.find((i) => i.id === id)?.data as unknown as T | undefined;
const latestKind = (db: PlanDb, brandId: string, kind: string) => db.insights.filter((i) => i.brand_id === brandId && i.kind === kind).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
const dataOf = <T,>(db: PlanDb, brandId: string, kind: string) => latestKind(db, brandId, kind)?.data as unknown as T | undefined;

type Weighted = Point & { w: number; kind: string };
/** Um de cada tipo de cada vez, do mais forte para o mais fraco, para as primeiras conclusões não dizerem todas o mesmo. */
function spreadKinds(list: Weighted[], max = CAP): Point[] {
  const seen = new Set<string>(), by = new Map<string, Weighted[]>();
  for (const x of [...list].sort((a, b) => b.w - a.w)) {
    const p = { ...x, title: cap(x.title) };
    const key = norm(p.title);
    if (!p.title || seen.has(p.id) || seen.has(key)) continue;
    seen.add(p.id); seen.add(key);
    by.set(p.kind, [...(by.get(p.kind) ?? []), p]);
  }
  const out: Point[] = [], groups = [...by.values()];
  for (let i = 0; out.length < max && groups.some((g) => g[i]); i++) for (const g of groups) if (g[i] && out.length < max) { const { w: _w, kind: _k, ...p } = g[i]; out.push(p); }
  return out;
}

/* ---------- Analítica ---------- */

const HOOK_DO: Record<string, string> = {
  "Pergunta": "Iniciar as legendas com uma pergunta", "Número ou lista": "Abrir com um número ou uma lista", "Promessa de benefício": "Abrir com o que a pessoa ganha",
  "Início de história": "Abrir as legendas com uma história", "Convite ou ordem": "Abrir com um convite à ação", "Afirmação": "Abrir com uma afirmação direta",
};
const PLURAL: Record<string, string> = { Reel: "reels", Carrossel: "carrosséis", "Imagem única": "imagens estáticas", Stories: "stories", "Vídeo": "vídeos" };
const many = (f: string) => PLURAL[f] ?? f.toLowerCase();
const DIM_TEXT: Partial<Record<DimKey, string>> = { subject: "o tema", image: "a imagem", hook: "a abertura", goal: "o objetivo" };
/** Mecânicas que não são uma ideia de conteúdo: nunca viram conclusão a reforçar. */
const SKIP = new Set(["Promoção ou passatempo", "Assinalar uma data"]);

function analyticsPoints(brand: Brand, db: PlanDb, today: string): Point[] {
  const all = [...db.posts, ...publicAsPosts(db.competitor_posts, brand.id, db.posts)];
  const cur = (days: number) => analyse(all, db.stats, { brandId: brand.id, from: addDays(today, -days + 1), to: today });
  const a90 = cur(90);
  const out: Weighted[] = [];
  const add = (kind: string, w: number, p: Omit<Point, "id" | "source" | "href">, key = p.title) => out.push({ ...p, kind, w, id: pointId("Analítica", key), source: "Analítica", href: "/analitica" });

  const tagOf = tagLookup(latestId<TagsData>(db, TAGS_ID(brand.id)), db.competitor_posts);
  const ca = contentAnalysis([{ days: 90, posts: a90.cur }, { days: 180, posts: cur(180).cur }], tagOf);
  if (ca) {
    for (const dim of ["subject", "image", "hook", "goal"] as const) for (const g of ca.groups[dim]) {
      const p = ca.detail[`${dim}:${g.name}`], n = `${g.n} de ${ca.n} publicações`;
      const more = `${p?.examples.length ? ` Exemplos da marca: ${p.examples.slice(0, 2).map((e) => `${quoted(clip(e.hook, 90))}${e.angle ? ` (${clip(e.angle, 120)})` : ""}`).join("; ")}.` : ""}${p?.traits.length ? ` Em comum: ${p.traits.map((t) => t.name).join(", ")}.` : ""}`;
      const base = { figure: times(g.ratio), note: `Interações: ${times(g.ratio)} a mediana da conta · ${n}`, img: g.posts[0]?.post.refs?.[0]?.url || undefined, url: g.posts[0]?.post.url || undefined };
      if (g.ratio >= 1.15 && !SKIP.has(g.name)) {
        const low = g.share < 0.35;
        add(dim, (g.ratio - 1) * (1.2 - g.share), {
          ...base, lean: "reforcar",
          title: dim === "subject" ? `${low ? "Publicar mais sobre" : "Continuar a publicar sobre"} ${g.name}` : dim === "image" ? `Usar mais imagens do tipo ${quoted(g.name)}` : dim === "hook" ? HOOK_DO[g.name] ?? g.name : `Publicar mais conteúdo do tipo ${quoted(g.name)}`,
          detail: `Analítica, últimos ${ca.days} dias: as publicações com ${DIM_TEXT[dim]} ${quoted(g.name)} rendem ${times(g.ratio)} a mediana da conta e são ${low ? "só " : ""}${n}. ${low ? "Problema a resolver: a marca publica pouco do que mais resulta." : "É a base que resulta: manter com abordagens novas."}${more}`,
        }, `${dim} ${g.name}`);
      } else if (g.ratio > 0 && g.ratio <= 0.85) add(dim, (1 - g.ratio) * (0.5 + g.share), {
        ...base, lean: "rever",
        title: dim === "subject" ? `Encontrar outra abordagem para ${g.name}` : dim === "image" ? `Rever as imagens do tipo ${quoted(g.name)}` : dim === "hook" ? `Trocar a abertura do tipo ${quoted(g.name)}` : `Rever o conteúdo do tipo ${quoted(g.name)}`,
        detail: `Analítica, últimos ${ca.days} dias: as publicações com ${DIM_TEXT[dim]} ${quoted(g.name)} rendem ${times(g.ratio)} a mediana da conta (${n}). Problema a resolver: ${dim === "subject" ? "o tema interessa à marca, mas a forma como é apresentado não resulta" : "este caminho fica abaixo do habitual"}.${more}`,
      }, `${dim} ${g.name}`);
    }
    // Combinações de dois traços (tema com formato, objetivo, abertura ou imagem): dizem o que fazer com muito mais detalhe do que um traço só.
    const keyOf = (r: ContentAnalysis["rows"][number], k: string) => (k === "format" ? r.post.format : tagValue(r.t, k as DimKey));
    const phrase: Record<string, (v: string) => string> = { format: (v) => `em ${many(v)}`, goal: (v) => `com o objetivo ${quoted(v)}`, hook: (v) => `com abertura do tipo ${quoted(v)}`, image: (v) => `com imagem do tipo ${quoted(v)}` };
    for (const other of ["format", "goal", "hook", "image"]) {
      const m = new Map<string, typeof ca.rows>();
      for (const r of ca.rows) { const s = keyOf(r, "subject"), v = keyOf(r, other); if (s && v && !SKIP.has(v)) m.set(`${s}|${v}`, [...(m.get(`${s}|${v}`) ?? []), r]); }
      for (const [k, l] of m) {
        const [s, v] = k.split("|"), ratio = ca.base > 0 ? median(l.map((x) => x.rel)) / ca.base : 0;
        if (l.length < 2 || (ratio < 1.3 && ratio > 0.7) || !ratio) continue;
        const ex = [...l].sort((a, b) => (ratio >= 1 ? b.rel - a.rel : a.rel - b.rel)).slice(0, 2), good = ratio >= 1;
        add(`par-${other}`, (good ? ratio - 1 : 1 - ratio) * Math.min(1, l.length / 5), {
          lean: good ? "reforcar" : "rever", figure: times(ratio), title: `${good ? "Repetir" : "Evitar"} ${s} ${phrase[other](v)}`, note: `Interações: ${times(ratio)} a mediana da conta · ${l.length} publicações`,
          detail: `Analítica, últimos ${ca.days} dias: ${s} ${phrase[other](v)} rende ${times(ratio)} a mediana da conta (${l.length} publicações). Exemplos: ${ex.map((e) => `${quoted(clip(firstLine(e.post.caption) || e.post.title, 100))}${e.t.angle ? ` (${clip(e.t.angle, 120)})` : ""}`).join("; ")}.`, url: ex[0].post.url || undefined,
        }, `${other} ${s} ${v}`);
      }
    }
    // Temas que resultam e não saem há um mês.
    for (const g of ca.groups.subject.filter((x) => x.ratio >= 1.1)) {
      const last = [...g.posts].sort((a, b) => b.post.date.localeCompare(a.post.date))[0]?.post, d = last ? Math.round((Date.parse(today) - Date.parse(last.date)) / DAY) : 0;
      if (d >= 30) add("pausa", g.ratio * 0.6, { lean: "reforcar", figure: `${d} dias`, title: `Voltar a publicar sobre ${g.name}`, note: `Sem publicações há ${d} dias · rendia ${times(g.ratio)} a mediana`, detail: `Analítica: ${g.name} rende ${times(g.ratio)} a mediana da conta, mas a última publicação sobre o tema saiu há ${d} dias (${quoted(clip(firstLine(last!.caption) || last!.title, 100))}).`, url: last?.url || undefined }, `pausa ${g.name}`);
    }
  }

  const total = a90.cur.length;
  const best = (l: Post[]) => [...l].sort((x, y) => interactionsOf(y) - interactionsOf(x))[0];
  for (const t of a90.tests.formats.filter((x) => x.n >= 2 && x.ratio > 0 && (x.ratio >= 1.15 || x.ratio <= 0.85))) {
    const good = t.ratio >= 1, b = best(a90.cur.filter((p) => p.format === t.name));
    add("formato", Math.abs(t.ratio - 1) * (1.2 - t.n / Math.max(1, total)), {
      lean: good ? "reforcar" : "rever", figure: times(t.ratio), title: good ? `Aumentar a frequência de ${many(t.name)}` : `Mudar a forma de usar ${many(t.name)}`, note: `Interações: ${times(t.ratio)} a mediana da conta · ${t.n} de ${total} publicações`,
      detail: `Analítica, últimos 90 dias: ${t.name} rende ${times(t.ratio)} a mediana das outras publicações da marca (${t.n} de ${total} publicações).${b ? ` A melhor: ${quoted(clip(firstLine(b.caption) || b.title, 110))}.` : ""}`, img: b?.refs?.[0]?.url || undefined, url: b?.url || undefined,
    }, `formato ${t.name}`);
  }
  for (const t of a90.tests.pillars.filter((x) => x.n >= 2 && x.ratio > 0 && (x.ratio >= 1.15 || x.ratio <= 0.85))) {
    const good = t.ratio >= 1;
    add("pilar", Math.abs(t.ratio - 1), { lean: good ? "reforcar" : "rever", figure: times(t.ratio), title: good ? `Dar mais espaço ao pilar ${t.name}` : `Renovar o pilar ${t.name}`, note: `Interações: ${times(t.ratio)} a mediana da conta · ${plural(t.n, "publicação", "publicações")}`, detail: `Analítica, últimos 90 dias: o pilar ${t.name} rende ${times(t.ratio)} a mediana das outras publicações (${t.n} publicações).` }, `pilar ${t.name}`);
  }
  // As publicações da marca que mais renderam: cada uma mostra um caminho concreto a continuar.
  const med = new Map([...new Set(a90.cur.map((p) => p.platforms[0]))].map((pf) => [pf, median(a90.cur.filter((p) => p.platforms[0] === pf).map(interactionsOf))]));
  const rel = (p: Post) => { const m = med.get(p.platforms[0]) ?? 0; return m > 0 ? interactionsOf(p) / m : 0; };
  for (const p of [...a90.cur].filter((x) => rel(x) >= 1.3 && !GENERIC.test(x.caption)).sort((x, y) => rel(y) - rel(x)).slice(0, 8)) {
    const t = tagOf(p), what = clip(t?.angle || firstLine(p.caption) || p.title, 74);
    add("publicacao", rel(p) / 3, { lean: "reforcar", figure: times(rel(p)), title: `Dar continuidade a ${quoted(what)}`, note: `${p.platforms[0]} · ${p.format} · ${n0(interactionsOf(p))} interações, ${times(rel(p))} a mediana`, detail: `Publicação da marca que resultou (${p.date}, ${p.platforms[0]}, ${p.format}): ${n0(interactionsOf(p))} interações, ${times(rel(p))} a mediana da conta.${t?.angle ? ` O que mostra: ${t.angle}.` : ""}${t?.visual ? ` O que se vê: ${t.visual}.` : ""} Legenda: ${quoted(clip(withoutTags(p.caption), 400))}`, img: p.refs?.[0]?.url || undefined, url: p.url || undefined }, `pub ${p.id}`);
  }
  // O que gera comentários, partilhas e guardados, por formato.
  for (const [key, label] of [["comments", "comentários"], ["shares", "partilhas"], ["saves", "guardados"]] as const) {
    const avg = (l: Post[]) => l.reduce((s, p) => s + (p[key] ?? 0), 0) / Math.max(1, l.length);
    for (const f of new Set(a90.cur.map((p) => p.format))) {
      const inF = a90.cur.filter((p) => p.format === f), rest = a90.cur.filter((p) => p.format !== f);
      const r = rest.length >= 3 && inF.length >= 3 && avg(rest) > 0 ? avg(inF) / avg(rest) : 0;
      if (r >= 1.4 && avg(inF) >= 1) add("interacao", (r - 1) * 0.5, { lean: "reforcar", figure: times(r), title: `Usar ${many(f)} para gerar ${label}`, note: `${avg(inF).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} ${label} por publicação, ${times(r)} os outros formatos`, detail: `Analítica, últimos 90 dias: ${many(f)} têm em média ${avg(inF).toFixed(1).replace(".", ",")} ${label} por publicação, ${times(r)} a média dos outros formatos (${inF.length} publicações).` }, `${key} ${f}`);
    }
  }
  // Como a legenda está escrita: tamanho, pergunta e chamada à ação.
  const texts = a90.cur.filter((p) => withoutTags(p.caption).length > 15);
  const split = (kind: string, test: (p: Post) => boolean, yes: string, no: string) => {
    const a = texts.filter(test), b = texts.filter((p) => !test(p));
    if (a.length < 4 || b.length < 4) return;
    const ra = median(a.map(rel)), rb = median(b.map(rel)), up = ra >= rb, r = up ? (rb ? ra / rb : 0) : ra ? rb / ra : 0;
    if (r >= 1.2) add("legenda", (r - 1) * 0.7, { lean: "reforcar", figure: times(r), title: up ? yes : no, note: `Interações: ${times(r)} as restantes · ${up ? a.length : b.length} de ${texts.length} publicações`, detail: `Analítica, últimos 90 dias: ${up ? yes : no}. As ${up ? a.length : b.length} publicações da marca escritas assim rendem ${times(r)} a mediana das restantes ${up ? b.length : a.length}.` }, `legenda ${kind}`);
  };
  const mid = median(texts.map((p) => withoutTags(p.caption).length));
  split("tamanho", (p) => withoutTags(p.caption).length > mid, `Escrever legendas com mais de ${n0(mid)} caracteres`, `Escrever legendas até ${n0(mid)} caracteres`);
  split("pergunta", (p) => /\?/.test(firstLine(p.caption)), "Colocar uma pergunta na primeira frase", "Abrir sem pergunta na primeira frase");
  split("numero", (p) => /\d/.test(firstLine(p.caption)), "Colocar um número na primeira frase", "Abrir sem números na primeira frase");
  // A leitura da manhã: o que explica cada publicação que resultou.
  const pan = dataOf<PanoramaData>(db, brand.id, "panorama");
  for (const r of pan?.recs ?? []) if (r.rec) add("manha", 0.9, { lean: "reforcar", title: clip(r.rec, 96), note: `Leitura da manhã · ${r.aspect}`, detail: `Leitura da manhã, a partir de uma publicação da marca acima do habitual (${r.aspect}): ${r.seen} Recomendação: ${r.rec}` }, `rec ${r.post_id} ${r.aspect}`);
  return spreadKinds(out);
}

/* ---------- Tendências ---------- */

const signalTitle = (s: Signal) => {
  if (s.label.startsWith("#")) return `${s.label} ${s.stage === "emergente" ? "a aparecer" : "em crescimento"} no ${s.source}`;
  if (s.id.startsWith("gd-")) return `Procura por ${quoted(s.label)} a subir no Google`;
  if (s.source === "Google") return `${/\?$|^(como|qual|quais|quando|quanto|onde|porqu|o que)/i.test(s.label) ? "Pergunta" : "Pesquisa"} em destaque: ${quoted(s.label)}`;
  if (s.source === "Imprensa") return `Notícia: ${clip(s.label, 80)}`;
  return `${s.stage === "emergente" ? "Novo" : "Em crescimento"} no ${s.source}: ${quoted(s.label)}`;
};
export interface TrendsRow { trends?: { term: string; timeline: { date: string; value: number }[]; rising?: { query: string; value: string }[]; top?: { query: string; value: string }[] }[]; asked?: { question: string; answer: string; url: string }[]; wheels?: { term: string; groups: { prefix: string; items: string[] }[] }[]; ideas?: { title: string; hook: string; format: string; pillar: string; when: string; source: string; why: string }[] }

function trendPoints(brand: Brand, db: PlanDb, radar: RadarData | undefined, today: string): Point[] {
  const rows = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "radar");
  const out: Weighted[] = [];
  const add = (kind: string, w: number, p: Omit<Point, "id" | "source" | "href">) => out.push({ lean: "explorar", ...p, kind, w, id: pointId("Tendências", p.title), source: "Tendências", href: "/tendencias" });
  const trends = dataOf<TrendsRow>(db, brand.id, "trends");
  // Áudios repetidos nos vídeos do nicho dos últimos 30 dias (sem os sons originais de cada conta).
  const music = new Map<string, { n: number; views: number; v: { cover: string; url: string; caption: string } }>();
  for (const t of radar?.tiktok?.keyword ?? []) for (const v of t.videos) if (v.music && !/original/i.test(v.music) && (ageDays(v.date) ?? 99) <= 30) { const o = music.get(v.music); music.set(v.music, { n: (o?.n ?? 0) + 1, views: (o?.views ?? 0) + (v.views ?? 0), v: o?.v ?? v }); }
  for (const [name, m] of [...music].filter(([name, m]) => m.n >= 2 && !isSensitive(name)).sort((a, b) => b[1].n - a[1].n).slice(0, 4))
    add("audio", m.n, { figure: plural(m.n, "vídeo", "vídeos"), title: `Áudio em uso no nicho: ${quoted(clip(name, 50))}`, note: `TikTok · ${m.n} vídeos do nicho em 30 dias`, detail: `Áudio ${quoted(name)} usado em ${m.n} vídeos do nicho no TikTok nos últimos 30 dias (${n0(m.views)} visualizações somadas). Um deles: ${quoted(clip(m.v.caption, 140))}.`, img: m.v.cover || undefined, url: m.v.url });
  const rivals = new Set(db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)).map((c) => c.id));
  const signals = radar ? radarSignals(radar, baselineRadar(rows), {
    rising: (trends?.trends ?? []).flatMap((t) => (t.rising ?? []).slice(0, 6).map((r) => ({ ...r, term: t.term }))).slice(0, 16), trends: trends?.trends,
    tags: rivalTagSignals(db.competitor_posts.filter((p) => rivals.has(p.competitor_id)), nicheStems(activeKw(brand, ["nucleo", "nicho"])), brand.name),
  }) : [];
  const ok = spreadSignals(signals.filter((x) => !x.sensitive && (x.stage === "emergente" || x.stage === "crescimento") && x.source !== "Facebook")).slice(0, 18);
  ok.forEach((s, i) => add("sinal", 20 - i, { figure: s.change != null ? `+${s.change}%` : s.stage === "emergente" ? "Novo" : undefined, title: signalTitle(s), note: `${s.source} · ${s.change != null ? `+${s.change}%` : s.stage === "emergente" ? "novo" : "em crescimento"} · últimos 30 dias`, detail: `Tendência do nicho nos últimos 30 dias: ${s.label} (${s.source}). ${s.metric}${s.value != null ? `: ${n0(s.value)}` : ""}${s.change != null ? `, ${s.change > 0 ? "+" : ""}${s.change}%` : ""}.`, url: s.url }));
  (radar?.ideas ?? []).filter((x) => !isSensitive(x.trend)).slice(0, 8).forEach((i, k) => add("oportunidade", 9 - k, { title: clip(i.trend, 80), note: `${i.source} · últimos 30 dias`, detail: `Tendência (${i.source}, últimos 30 dias): ${clip(i.trend, 160)}. ${clip(i.why, 240)}` }));
  // As antigas "Propostas de conteúdo" do Google Trends.
  (trends?.ideas ?? []).filter((x) => x.title && !isSensitive(`${x.title} ${x.why}`)).slice(0, 8).forEach((i, k) => add("proposta", 8 - k, { title: clip(i.title, 90), note: `${i.source || "Google Trends"}${i.when ? ` · ${clip(i.when, 40)}` : ""}`, detail: `Procura no Google (${i.source || "Google Trends"}): ${i.title}. ${i.hook ? `Abertura sugerida: ${quoted(i.hook)}. ` : ""}${clip(i.why, 260)}` }));
  for (const t of trends?.trends ?? []) {
    const s = seasonOf(t.term, t.timeline ?? [], new Date(`${today}T12:00:00Z`));
    if (s && s.weeksToPeak <= 10 && (s.months[s.peak] ?? 0) > (s.months[s.low] ?? 0) * 1.25) add("epoca", 11 - s.weeksToPeak, { figure: MONTHS[s.peak].slice(0, 3), title: `Preparar conteúdo sobre ${quoted(t.term)} para ${MONTHS[s.peak]}`, note: s.weeksToPeak ? `Pico de procura no Google daqui a ${plural(s.weeksToPeak, "semana", "semanas")}` : "Mês de maior procura no Google", detail: `Google Trends, 12 meses: ${quoted(t.term)} tem o pico de procura em ${MONTHS[s.peak]} (índice ${s.months[s.peak]} de 100) e o mínimo em ${MONTHS[s.low]} (${s.months[s.low]}).${s.prepareBy ? ` Conteúdo pronto até ${s.prepareBy}.` : ""}` });
  }
  const vids = (radar?.tiktok?.keyword ?? []).flatMap((t) => t.videos.map((v) => ({ ...v, tag: t.tag }))).filter((v) => v.views && (ageDays(v.date) ?? 99) <= 30 && v.caption && !isSensitive(v.caption)).sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
  vids.slice(0, 6).forEach((v, k) => add("video", 6 - k, { figure: n0(v.views!), title: `TikTok do nicho: ${quoted(clip(withoutTags(v.caption) || `#${v.tag}`, 64))}`, note: `#${v.tag} · ${n0(v.views!)} visualizações`, detail: `Vídeo de topo do nicho no TikTok nos últimos 30 dias (#${v.tag}, ${n0(v.views!)} visualizações): ${quoted(clip(v.caption, 240))}.`, img: v.cover || undefined, url: v.url }));
  const ig = (radar?.instagram?.tags ?? []).flatMap((t) => t.posts.map((p) => ({ ...p, tag: t.tag }))).filter((p) => p.caption && !isSensitive(p.caption) && !GENERIC.test(p.caption) && tagInteractions(p) > 0).sort((a, b) => tagInteractions(b) - tagInteractions(a));
  ig.slice(0, 6).forEach((p, k) => add("instagram", 6 - k, { figure: n0(tagInteractions(p)), title: `Instagram do nicho: ${quoted(clip(firstLine(p.caption) || `#${p.tag}`, 64))}`, note: `#${p.tag} · ${n0(tagInteractions(p))} interações`, detail: `Publicação de topo em #${p.tag} no Instagram (${n0(tagInteractions(p))} interações): ${quoted(clip(p.caption, 260))}.`, img: p.image || undefined, url: p.url }));
  return spreadKinds(out);
}

/* ---------- Concorrentes ---------- */

/** Publicações dos concorrentes nos últimos 30 dias (90 sem dados suficientes), face ao habitual de cada conta. */
export function rivalScored(brand: Brand, db: PlanDb, today: string, min = 6): { list: Scored[]; days: number } {
  const ids = new Set(db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)).map((c) => c.id));
  const all = scorePosts(db.competitor_posts.filter((p) => ids.has(p.competitor_id))).filter((x) => x.total > 0);
  const within = (d: number) => all.filter((x) => x.post.posted_at >= new Date(Date.parse(`${today}T23:59:59Z`) - d * DAY).toISOString());
  const m = within(30);
  return m.length >= min ? { list: m, days: 30 } : { list: within(90), days: 90 };
}

function rivalPoints(brand: Brand, db: PlanDb, today: string): Point[] {
  const { list, days } = rivalScored(brand, db, today, 24);
  const names = new Map(db.competitors.map((c) => [c.id, c.name]));
  const tags = (latestId<TagsData>(db, `tags-rivals-${brand.id}`)?.tags ?? {}) as Record<string, PostTags>, mine = (latestId<TagsData>(db, TAGS_ID(brand.id))?.tags ?? {}) as Record<string, PostTags>;
  const out: Weighted[] = [];
  const add = (kind: string, w: number, p: Omit<Point, "id" | "source">, id = pointId("Concorrentes", p.title)) => out.push({ ...p, kind, w, id, source: "Concorrentes" });
  const perAccount = Math.max(3, Math.ceil(12 / Math.max(1, new Set(list.map((x) => x.post.competitor_id)).size)));
  const per = new Map<string, number>();
  let shown = 0;
  for (const x of [...list].filter((s) => s.post.caption && !GENERIC.test(s.post.caption) && !isSensitive(s.post.caption)).sort((a, b) => b.ratio - a.ratio || b.total - a.total)) {
    if (shown >= 14) break;
    if ((per.get(x.post.competitor_id) ?? 0) >= perAccount || (x.ratio > 0 && x.ratio < 1.1)) continue;
    const t = tags[x.post.id], name = names.get(x.post.competitor_id) ?? x.post.handle;
    const title = clip(t?.angle || firstLine(x.post.caption), 84);
    if (!title) continue;
    per.set(x.post.competitor_id, (per.get(x.post.competitor_id) ?? 0) + 1); shown++;
    const num = x.ratio > 0 ? `${times(x.ratio)} a mediana da conta` : `${n0(x.total)} interações`;
    add("publicacao", x.ratio || 1, {
      lean: "explorar", figure: x.ratio > 0 ? times(x.ratio) : n0(x.total), title, note: `${name} · ${x.post.media_type} · ${num}`, img: x.post.media_url || undefined, url: x.post.url,
      href: `/concorrentes?conta=${encodeURIComponent(x.post.competitor_id)}&publicacao=${encodeURIComponent(x.post.id)}`,
      detail: `Publicação de um concorrente que resultou nos últimos ${days} dias: ${name}, ${x.post.platform}, ${x.post.media_type}, ${n0(x.total)} interações${x.ratio > 0 ? `, ${num}` : ""}.${t?.angle ? ` O que mostra: ${t.angle}.` : ""}${t?.visual ? ` O que se vê: ${t.visual}.` : ""} Legenda: ${quoted(clip(withoutTags(x.post.caption), 600))}`,
    }, `con-${x.post.id}`);
  }
  const self = db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}`);
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 60 * DAY).toISOString();
  const rivalIds = new Set(db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)).map((c) => c.id));
  const rivalAll = db.competitor_posts.filter((p) => rivalIds.has(p.competitor_id));
  const inR = (p: CompetitorPost) => p.posted_at >= since;
  const page = "/concorrentes?separador=conteudo";
  const plan = tagPlan({ brandName: brand.name, days: 60, rivals: scorePosts(rivalAll).filter((x) => inR(x.post)), self: scorePosts(self).filter((x) => inR(x.post)), rivalTag: (id) => tags[id], selfTag: (id) => mine[id] });
  for (const r of plan?.recs ?? []) add("comparacao", 3, { lean: r.kind === "reduzir" ? "rever" : "reforcar", title: r.action, note: `Comparação de ${plan!.n.rivals} publicações em 60 dias`, detail: `${r.why} ${r.how}`, href: "/concorrentes?separador=oportunidades" });
  // Combinações que resultam nos concorrentes (tema com formato, objetivo ou abertura) e o ponto forte de cada conta.
  const tagged = scorePosts(rivalAll).filter((x) => inR(x.post) && x.ratio > 0 && tags[x.post.id]).map((x) => ({ x, t: tags[x.post.id] }));
  const val = (r: (typeof tagged)[number], k: string) => (k === "format" ? r.x.post.media_type : tagValue(r.t, k as DimKey));
  const say: Record<string, (v: string) => string> = { format: (v) => `em ${many(v)}`, goal: (v) => `com o objetivo ${quoted(v)}`, hook: (v) => `com abertura do tipo ${quoted(v)}` };
  const ownTagged = self.filter((p) => inR(p) && mine[p.id]);
  for (const other of ["format", "goal", "hook"]) {
    const m = new Map<string, typeof tagged>();
    for (const r of tagged) { const a = val(r, "subject"), b = val(r, other); if (a && b && !SKIP.has(b)) m.set(`${a}|${b}`, [...(m.get(`${a}|${b}`) ?? []), r]); }
    for (const [k, l] of m) {
      const [a, b] = k.split("|"), ratio = median(l.map((r) => r.x.ratio)), acc = new Set(l.map((r) => r.x.post.competitor_id)).size;
      if (l.length < 3 || ratio < 1.2) continue;
      const usedBy = ownTagged.filter((p) => tagValue(mine[p.id], "subject") === a && (other === "format" ? p.media_type : tagValue(mine[p.id], other as DimKey)) === b).length, ex = [...l].sort((q, w) => w.x.ratio - q.x.ratio)[0];
      add(`par-${other}`, ratio, { lean: usedBy ? "reforcar" : "explorar", figure: times(ratio), title: `${a} ${say[other](b)} resulta nos concorrentes`, note: `${times(ratio)} o habitual · ${plural(l.length, "publicação", "publicações")} de ${plural(acc, "conta", "contas")}`, detail: `Nos concorrentes (60 dias), ${a} ${say[other](b)} rende ${times(ratio)} o habitual de cada conta (${l.length} publicações de ${plural(acc, "conta", "contas")}). A ${brand.name} fez ${usedBy} no mesmo período.${ex.t.angle ? ` A melhor, de ${names.get(ex.x.post.competitor_id) ?? ex.x.post.handle}: ${ex.t.angle}.` : ""}`, url: ex.x.post.url, href: page }, pointId("Concorrentes", `${other} ${a} ${b}`));
    }
  }
  for (const acc of new Set(tagged.map((r) => r.x.post.competitor_id))) {
    const l = tagged.filter((r) => r.x.post.competitor_id === acc), name = names.get(acc) ?? "";
    const top = (["goal", "subject"] as const).flatMap((dim) => [...new Set(l.map((r) => val(r, dim)))].filter((v) => v && !SKIP.has(v)).map((v) => { const g = l.filter((r) => val(r, dim) === v); return { dim, v, n: g.length, ratio: median(g.map((r) => r.x.ratio)), g }; })).filter((g) => g.n >= 3 && g.ratio >= 1.2).sort((a, b) => b.ratio - a.ratio)[0];
    if (top) add("conta", top.ratio, { lean: "explorar", figure: times(top.ratio), title: `O ponto forte de ${name}: ${top.dim === "goal" ? quoted(top.v) : top.v}`, note: `${times(top.ratio)} o habitual da conta · ${top.n} publicações`, detail: `Em ${name} (60 dias), as publicações com ${top.dim === "goal" ? "o objetivo" : "o tema"} ${quoted(top.v)} rendem ${times(top.ratio)} o habitual da conta (${top.n} publicações). Exemplo: ${quoted(clip(firstLine(top.g.sort((a, b) => b.x.ratio - a.x.ratio)[0].x.post.caption), 110))}.`, href: `/concorrentes?conta=${encodeURIComponent(acc)}` });
  }
  // Formato, abertura, tamanho da legenda, chamada à ação e produto (nunca dia nem hora).
  const an = analysePosts(rivalAll, self, activeKw(brand, ["nucleo", "nicho"]), inR);
  const names2: Record<string, string> = { Formato: "o formato", Gancho: "a abertura", Legenda: "a legenda", "Chamada à ação": "a opção", Produto: "a opção", Hashtags: "a opção" };
  for (const f of an.findings.filter((x) => x.dim !== "Dia" && x.dim !== "Hora" && x.n >= 4 && (x.ratio >= 1.15 || x.ratio <= 0.85))) {
    const good = f.ratio >= 1;
    add(`grupo-${f.dim}`, Math.abs(f.ratio - 1) * 2 * (f.verdict === "acaso" ? 0.5 : 1), {
      lean: good ? "reforcar" : "rever", figure: times(f.ratio), title: `${good ? "Resulta nos concorrentes" : "Fica aquém nos concorrentes"}: ${names2[f.dim]} ${quoted(f.group)}`, note: `${f.dim} · ${times(f.ratio)} o habitual · ${f.n} publicações`,
      detail: `Nos concorrentes (60 dias), ${f.dim.toLowerCase()} ${quoted(f.group)}: ${times(f.ratio)} o habitual de cada conta, ${f.n} publicações. É ${pc(f.shareRivals)} do que publicam${f.shareBrand != null ? ` e ${pc(f.shareBrand)} do que a ${brand.name} publica` : ""}.${f.examples[0] ? ` Exemplo (${names.get(f.examples[0].post.competitor_id) ?? f.examples[0].post.handle}): ${quoted(clip(firstLine(f.examples[0].post.caption), 110))}.` : ""}`, href: page,
    });
  }
  const stems = nicheStems(activeKw(brand, ["nucleo", "nicho"]));
  for (const h of hashtagStats(scorePosts(rivalAll).filter((x) => inR(x.post)), self).filter((t) => t.n >= 3 && t.ratio >= 1.2 && !t.brandUses && isNicheTag(t.tag.slice(1), stems, brand.name)).sort((a, b) => b.ratio - a.ratio).slice(0, 5))
    add("hashtag", h.ratio, { lean: "explorar", figure: times(h.ratio), title: `Testar ${h.tag}, que a marca ainda não usa`, note: `${plural(h.accounts, "conta", "contas")} · ${h.n} publicações · ${times(h.ratio)} o habitual`, detail: `Hashtag do nicho ${h.tag}: ${h.n} publicações de ${plural(h.accounts, "concorrente", "concorrentes")} em 60 dias, ${times(h.ratio)} o habitual dessas contas. A marca ainda não a usa.`, href: page });
  for (const t of themePoints({ competitors: db.competitors, competitor_posts: db.competitor_posts, posts: db.posts }, brand).filter((x) => x.rivalsResponse && x.rivalsResponse >= 1.1 && x.mine < x.rivals))
    add("tema", (t.rivalsResponse ?? 1) * 1.2, { lean: "explorar", figure: times(t.rivalsResponse!), title: `Ocupar o tema ${quoted(t.theme.name)}`, note: `${pc(t.rivals)} das publicações deles, ${pc(t.mine)} das da marca`, detail: `Tema ${quoted(t.theme.name)} (${t.theme.description}): nos concorrentes rende ${times(t.rivalsResponse!)} o habitual e pesa ${pc(t.rivals)}; na ${brand.name} pesa ${pc(t.mine)}.`, href: page });
  const read = dataOf<PanoramaData>(db, brand.id, "panorama")?.rivals ?? [];
  for (const r of read) { const p = db.competitor_posts.find((x) => x.id === r.post_id); if (p && r.why && !GENERIC.test(p.caption)) add("manha", 2, { lean: "explorar", title: clip(r.adapt || r.what, 96), note: `Leitura da manhã · ${names.get(p.competitor_id) ?? p.handle}`, detail: `Leitura da manhã de uma publicação de ${names.get(p.competitor_id) ?? p.handle}: ${r.what} Porque resultou: ${r.why}${r.adapt ? ` Adaptação à marca: ${r.adapt}` : ""}`, url: p.url, href: `/concorrentes?conta=${encodeURIComponent(p.competitor_id)}&publicacao=${encodeURIComponent(p.id)}` }, `con-ler-${p.id}`); }
  const ads = dataOf<{ ads?: { started: string; pageName: string; account: string; body: string; libraryUrl: string; image: string; format: string; id: string }[] }>(db, brand.id, "ads")?.ads ?? [];
  for (const a of newAds(ads, brand.name, 30).filter((x) => x.body && !GENERIC.test(x.body)).slice(0, 5)) add("anuncio", 1, { lean: "explorar", title: `Anúncio novo de ${a.pageName || a.account}: ${quoted(clip(a.body, 60))}`, note: `Meta Ad Library · desde ${a.started.split("-").reverse().join("/")}`, detail: `Anúncio ativo de ${a.pageName || a.account} desde ${a.started}: ${quoted(clip(a.body, 320))}`, url: a.libraryUrl, img: a.image || undefined, href: "/concorrentes?vista=paid" }, `con-ad-${a.id}`);
  return spreadKinds(out);
}

/* ---------- Público e pesquisa ---------- */

export interface Opp { title: string; type: string; source: string; evidence: string; url: string; potential: "alto" | "medio" | "baixo"; pillar: string; idea: string; format: string }
/** Oportunidades de conteúdo por tratar (pesquisa semanal e Search Console), com a chave que a equipa usa para as concluir ou descartar. */
export function openOpportunities(brand: Brand, db: Pick<PlanDb, "insights">): (Opp & { key: string })[] {
  const saved = latestKind(db as PlanDb, brand.id, "oportunidades"), gsc = dataOf<{ rows?: GscRow[] }>(db as PlanDb, brand.id, "gsc")?.rows ?? [];
  const done = brand.strat?.opps ?? {};
  return [
    ...gscOpportunities(gsc).map((o) => ({ ...o, source: "Google Search Console", pillar: "", idea: "", format: "", key: `gsc:${o.title}` })),
    ...((saved?.data as unknown as { opportunities?: Opp[] })?.opportunities ?? []).map((o) => ({ ...o, key: `${saved!.id}:${o.title}` })),
  ].filter((o) => !done[o.key] && o.type !== "evitar");
}
const SIGNAL_KIND: Record<string, string> = { duvida: "Dúvida", objecao: "Objeção", pedido: "Pedido", elogio: "Elogio", queixa: "Queixa" };
const asQuestion = (q: string) => { const t = q.trim().replace(/\?+$/, ""); return `${t[0]?.toUpperCase() ?? ""}${t.slice(1)}?`; };

function audiencePoints(brand: Brand, db: PlanDb, radar: RadarData | undefined): Point[] {
  const out: Weighted[] = [];
  const add = (kind: string, w: number, p: Omit<Point, "id" | "source">, id = pointId("Público", p.title)) => out.push({ lean: "explorar", ...p, kind, w, id, source: "Público" });
  for (const s of brand.signals ?? []) if (s.text && !isSensitive(s.text)) add("comentario", s.count + (s.kind === "duvida" || s.kind === "pedido" ? 2 : 0), { lean: s.kind === "queixa" || s.kind === "objecao" ? "rever" : s.kind === "elogio" ? "reforcar" : "explorar", figure: s.count > 1 ? `${s.count}×` : undefined, title: `${SIGNAL_KIND[s.kind] ?? "Comentário"} do público: ${quoted(clip(s.text, 80))}`, note: `${s.source || "Comentários"}${s.count > 1 ? ` · ${s.count} vezes` : ""}`, detail: `${SIGNAL_KIND[s.kind] ?? "Comentário"} real do público (${s.source || "comentários"}${s.count > 1 ? `, ${s.count} vezes` : ""}): ${quoted(clip(s.text, 300))}.`, href: "/estrategia?passo=publico" }, `pub-${s.id}`);
  const pot = { alto: 3, medio: 2, baixo: 1 } as const;
  for (const o of openOpportunities(brand, db)) add("oportunidade", 3 + pot[o.potential], { opp: o.key, title: clip(o.idea || o.title, 96), note: `${o.source} · ${clip(o.evidence, 70)}`, detail: `Oportunidade de conteúdo (${o.source}): ${o.title}. ${clip(o.evidence, 300)}${o.idea ? ` Proposta: ${o.idea}` : ""}`, url: o.url || undefined, href: "/tendencias" }, `pub-op-${norm(o.key).replace(/\s+/g, "-").slice(-70)}`);
  const trends = dataOf<TrendsRow>(db, brand.id, "trends"), seen = new Set<string>();
  const ask = (kind: string, w: number, q: string, note: string, detail: string, url?: string) => { const k = norm(q); if (q.trim().length < 8 || isSensitive(q) || seen.has(k)) return; seen.add(k); add(kind, w, { title: asQuestion(clip(q, 96)), note, detail, url: url || undefined, href: "/tendencias" }); };
  (trends?.asked ?? []).forEach((a, i) => ask("perguntas", 6 - i * 0.2, a.question, "Outras perguntas do Google", `Pergunta mostrada pelo Google no país da marca: ${a.question}${a.answer ? ` Resposta atual: ${clip(a.answer, 200)}` : ""}`, a.url));
  (radar?.networks ?? []).forEach((n, k) => (n.google?.questions ?? []).slice(0, 4).forEach((q, i) => ask("pesquisa", 5 - i - k * 0.1, q, `Pesquisa no Google com ${quoted(n.k)}`, `Pergunta que as pessoas escrevem no Google sobre ${n.k}: ${q}`)));
  (trends?.wheels ?? []).forEach((w, k) => w.groups.filter((g) => g.prefix !== "vs" && g.prefix !== "melhor").forEach((g, i) => g.items.slice(0, 2).forEach((q, j) => ask("sugestoes", 3 - j - i * 0.1 - k * 0.1, q, `Sugestão do Google com ${quoted(w.term)}`, `Pesquisa sugerida pelo Google (${g.prefix}): ${q}`))));
  const comments = dataOf<{ comments?: { text: string; post_url: string; platform?: string }[] }>(db, brand.id, "comments")?.comments ?? [];
  for (const c of comments.filter((x) => /\?/.test(x.text) && x.text.length > 12 && x.text.length < 220 && !/https?:|@\w+\s*$/.test(x.text)).slice(0, 12)) ask("comentarios", 4, c.text.replace(/@[\w.]+/g, "").trim(), "Pergunta num comentário", `Pergunta real num comentário a uma publicação da marca: ${quoted(clip(c.text, 220))}`, c.post_url);
  return spreadKinds(out);
}

/* ---------- Marca e produtos ---------- */

const AREA: Record<string, string> = { perfil: "Perfil", voz: "Tom de voz", publico: "Público", pilares: "Pilares", formatos: "Formatos", conversao: "Conversão" };
function brandPoints(brand: Brand, db: PlanDb, today: string): Point[] {
  const out: Weighted[] = [];
  const add = (kind: string, w: number, p: Omit<Point, "id" | "source">, id = pointId("Necessidade da marca", p.title)) => out.push({ lean: "explorar", ...p, kind, w, id, source: "Necessidade da marca" });
  const strat = brand.strat ?? {}, cat = strat.catalog, audit: Audit | undefined = strat.audit;
  const recent = ownPosts(brand.id, db.posts, db.competitor_posts).filter((p) => p.date >= addDays(today, -60));
  const said = recent.map((r) => `${r.title} ${r.caption}`);
  if (cat) {
    const what = (k: string) => (k === "servico" ? "Serviço" : "Produto");
    if (recent.length >= 6) spreadGroups(cat.items.filter((x) => !said.some((t) => mentions(x.name, t, brand.name))), 10).forEach((p, i) => add("produto", 12 - i, { title: `Dar destaque a ${clip(p.name, 60)}`, note: `${what(p.kind)} sem publicações nos últimos 60 dias`, detail: `${what(p.kind)} da marca que nenhuma publicação dos últimos 60 dias refere: ${p.name}. ${p.description}`, href: `/marca?tab=produtos&produto=${p.id}` }, `nec-${p.id}`));
    for (const p of cat.items.filter((x) => onSale(x, cat.at, today)).slice(0, 3)) add("promocao", 6, { title: `Explicar para que serve ${clip(p.name, 56)} durante a campanha`, note: "Em campanha no site", detail: `${what(p.kind)} com preço de campanha no site: ${p.name}. ${p.description}`, href: `/marca?tab=produtos&produto=${p.id}` }, `nec-pro-${p.id}`);
  }
  const state = strat.changes ?? {};
  for (const c of (audit?.changes ?? []).filter((x) => state[x.id] !== "feito" && state[x.id] !== "depois")) add("mudanca", (state[c.id] === "aceite" ? 10 : 6) + (c.impact === "alto" ? 2 : 0), { lean: "rever", title: clip(c.change, 90), note: `${AREA[c.area] ?? "Auditoria"} · ${state[c.id] === "aceite" ? "mudança aceite na auditoria" : "proposta da auditoria"}`, detail: `Auditoria (${AREA[c.area] ?? c.area}): ${c.change}. Porquê: ${clip(c.why, 260)} Como: ${clip(c.how, 200)}`, href: "/marca" }, `nec-${c.id}`);
  for (const a of audit?.areas ?? []) {
    a.fails.slice(0, 3).forEach((f, i) => add("auditoria", 5 - i, { lean: "rever", title: clip(f, 96), note: `Auditoria · ${AREA[a.area] ?? a.area}`, detail: `A auditoria da marca aponta em ${AREA[a.area] ?? a.area}: ${f} ${clip(a.verdict, 200)}`, href: "/marca" }));
    a.works.slice(0, 2).forEach((f, i) => add("resulta", 4 - i, { lean: "reforcar", title: clip(f, 96), note: `Auditoria · ${AREA[a.area] ?? a.area}`, detail: `A auditoria da marca aponta como ponto a manter em ${AREA[a.area] ?? a.area}: ${f}`, href: "/marca" }));
  }
  // O que o site conta e as publicações dos últimos 60 dias não dizem.
  const facts = (strat.siteKnowledge?.facts ?? []).filter((f) => !/onde vende|tom do site/i.test(f.area));
  const words = (t: string) => new Set(norm(t).split(/[\s-]+/).filter((w) => w.length >= 6));
  facts.map((f) => { const w = words(f.text); const hit = Math.max(0, ...said.map((t) => { const s = norm(t); return [...w].filter((x) => s.includes(x.slice(0, 7))).length / Math.max(1, w.size); })); return { f, hit }; })
    .filter((x) => x.hit < 0.6).sort((a, b) => a.hit - b.hit).slice(0, 12)
    .forEach(({ f }, i) => add("site", 8 - i * 0.5, { title: `Contar ${quoted(clip(f.text, 84))}`, note: `${f.area} · no site, por usar nas redes`, detail: `Facto do site da marca (${f.area}) que as publicações dos últimos 60 dias não referem: ${f.text}`, url: f.url, href: "/marca" }));
  for (const h of pillarHealth(brand, db.posts, new Date(`${today}T12:00:00Z`)).filter((x) => x.state === "subir")) add("pilar", 6, { figure: `${h.target}%`, title: `Planear mais do pilar ${h.name}`, note: `${Math.round(h.plannedShare ?? 0)}% do plano, meta de ${h.target}%`, detail: `Estratégia: o pilar ${h.name} tem uma meta de ${h.target}% e pesa ${Math.round(h.plannedShare ?? 0)}% no calendário dos próximos 30 dias.`, href: "/estrategia" });
  for (const k of keyDatesBetween(addDays(today, 5), addDays(today, 40)).slice(0, 3)) add("data", 3, { figure: k.date.slice(5).split("-").reverse().join("/"), title: `Preparar ${k.name}`, note: `${k.date.split("-").reverse().join("/")} · ${k.kind}`, detail: `Data próxima em Portugal: ${k.name}, ${k.date}. Só interessa com um ângulo ligado ao produto da marca.`, href: "/calendario" }, `nec-${k.date}-${norm(k.name).replace(/\s+/g, "-")}`);
  return spreadKinds(out);
}

/* ---------- Banco de ideias e conjunto ---------- */

export const ideaPoint = (i: Idea): Point => {
  const o = originsOf(i)[0];
  return { id: `ide-${i.id}`, source: "Banco de ideias", lean: "explorar", title: clip(i.title, 90), note: `Guardada a partir de ${o.page}${i.format ? ` · ${i.format}` : ""}`, detail: `Ideia guardada pela equipa no banco: ${i.title}. ${clip([i.notes, ...originsOf(i).map((x) => x.why)].filter((x, k, l) => x && l.indexOf(x) === k).join(" "), 600)}`, url: i.link || o.url || undefined, href: `/calendario?ideia=${encodeURIComponent(i.id)}#ideias`, idea: i.id };
};

/** Todas as conclusões que os dados da marca dão agora, por origem. */
export function pointsFor(brand: Brand, db: PlanDb, today: string): Point[] {
  const radar = radarWindow(db.insights.filter((i) => i.brand_id === brand.id && i.kind === "radar"));
  const bank = db.ideas.filter((i) => i.brand_id === brand.id && isOpen(i) && !originsOf(i).some((o) => o.page === "Brainstorm")).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 40).map(ideaPoint);
  return [...analyticsPoints(brand, db, today), ...rivalPoints(brand, db, today), ...trendPoints(brand, db, radar, today), ...audiencePoints(brand, db, radar), ...brandPoints(brand, db, today), ...bank];
}

/** Porque uma origem ainda não chega às 15 conclusões: o que falta recolher, dito com os números que existem. */
export function shortReason(source: PointSource, brand: Brand, db: PlanDb, n: number, today: string): string {
  if (n >= MIN_PER_SOURCE || source === "Banco de ideias" || source === "Texto ou link") return "";
  const own = db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}` && p.posted_at >= addDays(today, -90)).length;
  const rivals = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)), rp = db.competitor_posts.filter((p) => rivals.some((c) => c.id === p.competitor_id) && p.posted_at >= addDays(today, -90)).length;
  const lead = n ? `${plural(n, "conclusão apoiada", "conclusões apoiadas")} em dados. ` : "";
  if (source === "Analítica") return `${lead}A marca tem ${plural(own, "publicação recolhida", "publicações recolhidas")} nos últimos 90 dias; a lista cresce com novas publicações.`;
  if (source === "Concorrentes") return `${lead}Há ${plural(rp, "publicação", "publicações")} de ${plural(rivals.length, "concorrente", "concorrentes")} nos últimos 90 dias.`;
  if (source === "Tendências") return `${lead}${latestKind(db, brand.id, "radar") ? "A recolha dos últimos 30 dias trouxe poucos sinais ligados ao nicho." : "As Tendências ainda não têm uma primeira recolha."}`;
  if (source === "Público") return `${lead}Os comentários e as perguntas recolhidas ainda são poucos.`;
  return `${lead}${brand.strat?.audit ? "O site e a auditoria têm poucos factos por usar." : "A auditoria da marca ainda não terminou."}`;
}
