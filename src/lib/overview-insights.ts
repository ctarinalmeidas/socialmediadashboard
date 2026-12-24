/**
 * Insights da Visão geral (Cat, 24/12: uma lista "a resultar" e outra "a precisar de atenção", tirada de uma análise profunda da Analítica,
 * do calendário, da Marca, da auditoria e das outras páginas, e escrita de forma simples). Sem modelo e sem nada guardado: calcula-se com o
 * que está carregado, por isso muda no momento em que entram dados novos. Todos os números de cada frase são calculados aqui.
 *
 * O que se compara:
 * - Conteúdo: cada traço e combinação das publicações da marca face às restantes (`insight-engine.ts`), 90 dias (180 com poucas publicações),
 *   sem as dos últimos 2 dias, que ainda estão a somar interações. O mesmo para os comentários.
 * - Evolução: 30 dias face aos 30 anteriores, por rede. Separa o que vem de publicar mais ou menos do que vem de cada publicação render mais
 *   ou menos, confirma que não é obra de uma só publicação e vê se os concorrentes tiveram o mesmo movimento.
 * - Concorrentes: taxa de interação e ritmo face à mediana, e o que resulta neles (face ao habitual de cada conta) e a marca quase não faz.
 * - Calendário, produtos do site, perguntas dos comentários, avaliações do Google, procura no Google e mudanças da auditoria por aplicar.
 * Um sinal fraco não aparece, e um indício diz que ainda são poucas publicações.
 *
 * Regra da Cat (24/12: "não parecem fundamentados em nada, informação muito genérica"): cada ponto diz no título o que aconteceu, leva por baixo
 * a base (quantas publicações, de quem e de quando) e mostra publicações reais. Nunca os nomes internos das classificações. Uma publicação
 * recolhida sem gostos não conta como zero: fica de fora das contas (`counted`).
 */
import type { Brand, CompetitorPost, Post } from "./types";
import type { PlanDb } from "./plan-facts";
import { addDays, parseDate, weekStart } from "./format";
import { interactionsOf } from "./analytics";
import { benchmark } from "./analytics-overview";
import { hasResults, num } from "./metrics";
import { publicAsPosts } from "./public-posts";
import { median, pillarHealth } from "./strategy";
import { firstLine, normTag, NO_IMAGE, tagLookup, TAGS_ID, type PostTags, type TagsData } from "./content-shared";
import { scorePosts, type Scored } from "./outliers";
import { isRival } from "./handles";
import { BRAND_FORMAT } from "./overview";
import { ctaOf, lengthOf } from "./post-analysis";
import { mentions } from "./products-shared";
import { voiceData } from "./voice-shared";
import { commentsOf } from "./feedback-shared";
import { followerSeries, type FollowerDays } from "./competitive";
import { demandChange, isSensitive, MONTHS, seasonOf } from "./trend-signals";
import { withoutTags } from "./copy-profile";
import { kwRegex, norm } from "./keywords-shared";
import type { TrendsRow } from "./conclusions";
import { findPatterns, overlap, wayOut, YES, type Finding, type Sample, type TraitDim, type Traits } from "./insight-engine";

/** Uma publicação real que sustenta o ponto. */
export interface InsightPost { id: string; quote: string; date: string; net: string; show: string; /** Conta do concorrente. */ by?: string; /** Porque aparece, quando não é óbvio. */ note?: string; url: string; post?: Post; cover?: string }
export interface OverviewInsight {
  id: string;
  side: "bom" | "atencao";
  topic: "conteudo" | "conversa" | "evolucao" | "seguidores" | "concorrentes" | "calendario" | "produtos" | "publico" | "procura" | "auditoria";
  title: string;
  /** Uma ou duas frases; o que está entre ** é o número a destacar. */
  text: string;
  /** Em que se baseia: quantas publicações, de quem e de quando. */
  basis: string;
  posts?: InsightPost[];
  /** O que fazer com isto. */
  next?: string;
  /** Os dois valores comparados, com o da marca (ou o do grupo) primeiro. */
  bars?: { label: string; value: number; show: string }[];
  href: string;
  /** Página de origem. */
  source: string;
  score: number;
}
export interface OverviewReading { good: OverviewInsight[]; watch: OverviewInsight[]; read: { own: number; rivals: number; days: number } }

const PER_SIDE = 4;
const DEAD = ["Rejeitado", "Publicado"];
const DAY = 86400000;
const n0 = (n: number) => Math.round(n).toLocaleString("pt-PT");
const n1 = (n: number) => n.toLocaleString("pt-PT", { maximumFractionDigits: 1 });
const pc = (n: number) => `${Math.round(n)}%`;
const many = (n: number, one: string, more: string) => `${n0(n)} ${n === 1 ? one : more}`;
const x1 = (r: number) => `${n1(Math.round(r * 10) / 10)} vezes`;
const clip = (s: string, n: number) => { const t = (s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, "").replace(/[,;:.]$/, "").trim()}…` : t; };
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** Um grupo face ao resto: "2,3 vezes o normal", "mais 40%" ou "menos 35%". */
const gap = (r: number) => (r >= 1.95 ? `${x1(r)} o normal` : r >= 1 ? `mais ${pc((r - 1) * 100)}` : `menos ${pc((1 - r) * 100)}`);
const dm = (d: string) => { const x = parseDate(d); return `${x.getDate()} ${MONTHS[x.getMonth()].slice(0, 3)}.`; };
const span = (dates: string[]) => { const l = [...dates].sort(); return l[0] === l[l.length - 1] ? `a ${dm(l[0])}` : `de ${dm(l[0])} a ${dm(l[l.length - 1])}`; };
const names = (xs: string[]) => (xs.length > 3 ? `${xs.slice(0, 2).join(", ")} e mais ${xs.length - 2}` : list(xs));
/** Sem gostos recolhidos (escondidos ou em falta), ou tudo a zero com muitas visualizações, não se sabe o resultado: não é um zero. */
export const counted = (p: Pick<CompetitorPost, "likes" | "comments" | "views">) => typeof p.likes === "number" && !(p.likes === 0 && !num(p.comments) && num(p.views) >= 100);
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}` : xs[0] ?? "");
const change = (now: number, before: number) => (before > 0 ? (now / before - 1) * 100 : 0);
const data = <T,>(db: PlanDb, id: string) => db.insights.find((i) => i.id === id)?.data as unknown as T | undefined;
const latest = <T,>(db: PlanDb, brandId: string, kind: string) => db.insights.filter((i) => i.brand_id === brandId && i.kind === kind).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.data as unknown as T | undefined;

/* ---------- As palavras de cada traço ---------- */

const FORMAT: Record<string, [string, string]> = {
  Carrossel: ["Os carrosséis", "Carrosséis"], Reel: ["Os reels", "Reels"], "Vídeo": ["Os vídeos", "Vídeos"], Stories: ["Os stories", "Stories"],
  "Imagem única": ["As imagens únicas", "Imagens únicas"], TikTok: ["Os vídeos do TikTok", "Vídeos do TikTok"],
};
const MALE = new Set(["Carrossel", "Reel", "Vídeo", "Stories", "TikTok"]);
/** O que se junta a "As publicações…" e o título quando o traço aparece sozinho. */
const WORDS: Partial<Record<TraitDim, Record<string, [string, string]>>> = {
  goal: {
    "Mostrar o produto": ["que mostram o produto", "Conteúdo de produto"], "Ensinar": ["que ensinam alguma coisa", "Conteúdo que ensina"],
    "Contar a história da marca": ["que contam a história da marca", "História da marca"], "Mostrar clientes": ["que mostram clientes", "Clientes em destaque"],
    "Anunciar novidade ou evento": ["que anunciam novidades ou eventos", "Novidades e eventos"], "Promoção ou passatempo": ["com promoções ou passatempos", "Promoções e passatempos"],
    "Assinalar uma data": ["que assinalam datas especiais", "Datas especiais"], "Conversar e entreter": ["feitas para conversar", "Conteúdo para conversar"],
  },
  hook: {
    "Pergunta": ["que abrem com uma pergunta", "Abrir com uma pergunta"], "Número ou lista": ["que abrem com um número", "Abrir com um número"],
    "Promessa de benefício": ["que abrem com um benefício", "Abrir com um benefício"], "Início de história": ["que abrem com uma história", "Abrir com uma história"],
    "Convite ou ordem": ["que abrem com um convite", "Abrir com um convite"],
  },
  image: {
    "Produto sozinho": ["só com o produto na imagem", "Imagens só com o produto"], "Produto em contexto": ["com o produto em contexto", "Produto em contexto"],
    "Pessoas com o produto": ["com pessoas e o produto na imagem", "Pessoas com o produto"], "Pessoas sem o produto": ["com pessoas, sem o produto na imagem", "Pessoas sem o produto"],
    "Produção e lugares": ["que mostram a produção e os lugares", "Produção e lugares"], "Grafismo ou ilustração": ["com grafismo em vez de fotografia", "Grafismo em vez de fotografia"],
  },
  people: { [YES]: ["com pessoas na imagem", "Pessoas na imagem"] },
  cta: { [YES]: ["com chamada à ação", "Chamada à ação"] },
  product: { [YES]: ["que referem um produto pelo nome", "Produtos referidos pelo nome"] },
  length: { curta: ["com legenda curta", "Legendas curtas"], longa: ["com legenda longa", "Legendas longas"] },
};
/** Não são uma ideia de conteúdo: nunca aparecem como caminho a repetir (regra das recomendações). */
const NOT_A_PATH = new Set(["Promoção ou passatempo", "Assinalar uma data"]);

/** Traços vagos demais para dizerem alguma coisa a quem lê (por exemplo "abre com uma afirmação") ficam de fora. */
const clear = (p: { dim: TraitDim; value: string }) => p.dim === "format" || p.dim === "subject" || p.dim === "family" || !!WORDS[p.dim]?.[p.value];
type Lower = (s: string) => string;
const suffix = (p: { dim: TraitDim; value: string }, low: Lower) => (p.dim === "subject" ? `sobre ${low(p.value)}` : p.dim === "family" ? `“${p.value}”` : WORDS[p.dim]?.[p.value]?.[0] ?? "");
/** "Os carrosséis sobre presunto fatiado"; `title` sem artigo. */
function nameOf(parts: { dim: TraitDim; value: string }[], low: Lower) {
  const f = parts.find((p) => p.dim === "format"), rest = parts.filter((p) => p.dim !== "format"), tail = rest.map((p) => suffix(p, low)).filter(Boolean).join(" ");
  // "feitas para conversar" concorda com "as publicações"; com um formato no masculino muda.
  const tuned = f && MALE.has(f.value) ? tail.replace("feitas para", "feitos para") : tail;
  const [art, bare] = f ? FORMAT[f.value] ?? [`As publicações em ${f.value.toLowerCase()}`, f.value] : ["As publicações", "Publicações"];
  const only = parts.length === 1 && !f ? (parts[0].dim === "subject" || parts[0].dim === "family" ? cap(parts[0].value) : WORDS[parts[0].dim]?.[parts[0].value]?.[1]) : undefined;
  return { lead: `${art}${tuned ? ` ${tuned}` : ""}`, title: only ?? `${bare}${tuned ? ` ${tuned}` : ""}`, male: !!f && MALE.has(f.value) };
}

/** Um tema a meio da frase: minúscula inicial, exceto se as legendas o escrevem com maiúscula (nomes próprios). */
function lowerer(brand: Brand, captions: string[]): Lower {
  const text = captions.join("\n");
  return (s) => {
    const w = s.split(/\s+/)[0] ?? "";
    if (!w || w === w.toUpperCase() || norm(brand.name).split(" ").includes(norm(w))) return s;
    const lower = w.toLowerCase(), inside = (x: string) => text.split(`${x}`).length - 1;
    return inside(` ${w}`) > inside(` ${lower}`) && inside(` ${w}`) >= 3 ? s : lower + s.slice(w.length);
  };
}

/* ---------- Traços de cada publicação ---------- */

function traitsOf(o: { format: string; caption: string; tag?: PostTags; family?: string; products?: { name: string }[]; brandName: string }): Traits {
  const t: Traits = { format: o.format };
  const text = withoutTags(o.caption);
  if (text) {
    t.length = lengthOf(text).startsWith("Curta") ? "curta" : lengthOf(text).startsWith("Média") ? "média" : "longa";
    t.cta = ctaOf(o.caption).startsWith("Com") ? YES : "";
    if (o.products?.length) t.product = o.products.some((p) => mentions(p.name, o.caption, o.brandName)) ? YES : "";
  }
  if (o.family !== undefined) t.family = o.family;
  if (o.tag) {
    const g = normTag(o.tag);
    if (g.subject) t.subject = g.subject;
    if (g.goal) t.goal = g.goal;
    if (g.hook) t.hook = g.hook;
    if (g.image && g.image !== NO_IMAGE) { t.image = g.image; t.people = g.people ? YES : ""; t.text = g.text ? YES : ""; }
  }
  return t;
}

const inter = (p: Pick<CompetitorPost, "likes" | "comments" | "shares">) => num(p.likes) + num(p.comments) + num(p.shares);

/* ---------- Leitura ---------- */

export function overviewReading(brand: Brand, db: PlanDb, today: string): OverviewReading {
  const good: OverviewInsight[] = [], watch: OverviewInsight[] = [];
  const add = (x: OverviewInsight) => { if (x.score > 0) (x.side === "bom" ? good : watch).push(x); };

  const all = [...db.posts.filter((p) => p.brand_id === brand.id), ...publicAsPosts(db.competitor_posts, brand.id, db.posts)];
  const live = all.filter((p) => p.status === "Publicado" && p.date && p.date <= today && hasResults(p) && counted(p));
  const nets = [...new Set(live.map((p) => p.platforms[0]))].filter(Boolean);
  const within = (l: Post[], from: string, to: string) => l.filter((p) => p.date >= from && p.date <= to);
  const settled = addDays(today, -2);
  const d90 = within(live, addDays(today, -89), settled), days = d90.length >= 24 ? 90 : 180;
  const own = days === 90 ? d90 : within(live, addDays(today, -179), settled);
  const rivals = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)), rivalIds = new Set(rivals.map((c) => c.id));
  const rivalAll = db.competitor_posts.filter((p) => rivalIds.has(p.competitor_id) && counted(p)), rivalName = new Map(rivals.map((c) => [c.id, c.name]));
  const quoteOf = (text: string) => clip(firstLine(text), 76);
  const proof = (p: Post, note?: string, show = many(interactionsOf(p), "interação", "interações")): InsightPost => ({ id: p.id, quote: quoteOf(p.caption) || clip(p.title, 76) || p.format, date: p.date, net: p.platforms[0], show, note, url: db.posts.some((x) => x.id === p.id) ? `/publicacao/${p.id}` : p.url || "/analitica", post: p });
  const low = lowerer(brand, own.map((p) => p.caption));
  const catalog = brand.strat?.catalog?.items ?? [];
  const planned = db.posts.filter((p) => p.brand_id === brand.id && p.date > today && p.date <= addDays(today, 30) && !DEAD.includes(p.status));

  /* Conteúdo da marca */
  const tagOf = tagLookup(data<TagsData>(db, TAGS_ID(brand.id)), db.competitor_posts);
  const families = voiceData(db.insights, brand.id)?.book?.families ?? [];
  const familyOf = new Map(families.flatMap((f) => f.posts.map((id) => [id, f.name] as const)));
  const half = addDays(today, -Math.round(days / 2));
  const samples = (value: (p: Post) => number): Sample<Post>[] => nets.flatMap((net) => {
    const l = own.filter((p) => p.platforms[0] === net), base = median(l.map(value));
    return base > 0 ? l.map((p) => ({ item: p, value: value(p) / base, stratum: `${net}|${p.date >= half ? 1 : 0}`, traits: traitsOf({ format: p.format, caption: p.caption, tag: tagOf(p), family: familyOf.size ? familyOf.get(p.id) : undefined, products: catalog, brandName: brand.name }) })) : [];
  });
  /** Os valores por publicação na rede com mais publicações do grupo, desde que digam o mesmo que o teste e a diferença não seja de meia dúzia de interações. */
  const perPost = (f: Finding<Post>, value: (p: Post) => number) => {
    const pick = (l: Sample<Post>[], net: string) => l.filter((x) => x.item.platforms[0] === net).map((x) => value(x.item));
    const net = [...nets].sort((a, b) => pick(f.group, b).length - pick(f.group, a).length)[0], a = pick(f.group, net), b = pick(f.rest, net);
    if (a.length < 3 || b.length < 3) return null;
    const now = median(a), rest = median(b);
    return (f.ratio > 1 ? now >= rest * 1.1 : now <= rest * 0.9) && Math.abs(now - rest) >= 5 && rest > 0 ? { net, now, rest, n: a.length, others: b.length, dates: [...f.group, ...f.rest].filter((x) => x.item.platforms[0] === net).map((x) => x.item.date) } : null;
  };
  const ownSamples = samples(interactionsOf), found = findPatterns(ownSamples);
  const few = (f: { firm: boolean }) => (f.firm ? "" : " Ainda são poucas publicações para ter a certeza.");
  const based = (v: { net: string; n: number; others: number; dates: string[] }) => `${many(v.n, "publicação destas", "publicações destas")} e ${n0(v.others)} para comparar, no ${v.net}, ${span(v.dates)}`;
  const usable = found.filter((f) => f.parts.every(clear)).flatMap((f) => { const v = perPost(f, interactionsOf); return v ? [{ f, v, w: nameOf(f.parts, low) }] : []; });
  const strongest = usable.find((x) => x.f.ratio > 1 && x.f.firm && !x.f.parts.some((p) => NOT_A_PATH.has(p.value)));
  for (const { f, v, w } of usable) {
    const up = f.ratio > 1;
    if (up && f.parts.some((p) => NOT_A_PATH.has(p.value))) continue;
    // Os exemplos são da rede de que falam os números.
    const inNet = (x: Finding<Post>) => x.group.filter((s) => s.item.platforms[0] === v.net).map((s) => s.item).sort((a, b) => interactionsOf(b) - interactionsOf(a));
    const seen = inNet(f), fmt = f.parts.length === 1 && f.parts[0].dim === "format" ? f.parts[0].value : "", inPlan = fmt ? planned.filter((p) => p.format === fmt).length : 0;
    const share = pc(f.share * 100), out = up ? undefined : wayOut(f), way = out && out.parts.every(clear) ? perPost(out, interactionsOf) : null, better = way?.net === v.net ? way : null;
    const outName = out && better ? (suffix(out.parts[0], low) ? `as publicações ${suffix(out.parts[0], low)}` : nameOf(out.parts, low).lead) : "";
    const text = `Cada publicação destas soma, em regra, **${n0(v.now)} interações**. As outras somam ${n0(v.rest)}.${outName ? ` Dentro delas, ${outName[0].toLowerCase()}${outName.slice(1)} chegam às ${n0(better!.now)}.` : few(f)}`;
    const next = up
      ? fmt && planned.length >= 3 && inPlan / planned.length < f.share ? `Planear mais: ${inPlan ? `só há ${n0(inPlan)}` : "ainda não há"} no calendário dos próximos 30 dias.` : f.share < 0.25 ? `Publicar mais vezes: são só ${share} do que a marca publica.` : `Manter: já são ${share} do que a marca publica.`
      : outName ? `Fazer as próximas como estas últimas.` : strongest && overlap(strongest.f, f) < 0.2 ? `Trocar algumas por ${strongest.w.lead.replace(/^(As|Os) /, "")}, que rendem ${gap(strongest.v.now / strongest.v.rest)}.` : undefined;
    const posts = up ? seen.slice(0, 5).map((p, i) => proof(p, i ? undefined : "A que mais rendeu")) : [proof(seen[seen.length - 1], "A que menos rendeu"), ...(outName ? inNet(out!).slice(0, 1).map((p) => proof(p, "A que mais rendeu")) : [])];
    add({ id: `con-${f.key}`, side: up ? "bom" : "atencao", topic: "conteudo", title: `${w.lead} rendem ${gap(v.now / v.rest)}`, text, basis: based(v), posts, next, bars: [{ label: "Estas publicações", value: v.now, show: n0(v.now) }, { label: "As outras", value: v.rest, show: n0(v.rest) }], href: "/analitica", source: "Analítica", score: 0.35 + f.score * (up ? 1.35 - f.share : 0.7 + f.share) });
  }

  /* O que puxa por comentários */
  const comments = (p: Post) => num(p.comments);
  for (const f of findPatterns(samples(comments), false).filter((x) => x.ratio > 1 && x.parts.every((p) => clear(p) && !NOT_A_PATH.has(p.value))).slice(0, 2)) {
    const v = perPost(f, comments), w = nameOf(f.parts, low);
    if (!v || v.now < 3 || v.now < v.rest * 1.4 || found.some((x) => x.ratio > 1 && overlap(x, f) > 0.55)) continue;
    const top = f.group.filter((x) => x.item.platforms[0] === v.net).map((x) => x.item).sort((a, b) => comments(b) - comments(a));
    add({ id: `com-${f.key}`, side: "bom", topic: "conversa", title: `${w.lead} recebem mais comentários`, text: `Cada uma recebe, em regra, **${n0(v.now)} comentários**. As outras recebem ${n0(v.rest)}.${few(f)}`.replace("Cada uma recebe", w.male ? "Cada um recebe" : "Cada uma recebe"), basis: based(v), posts: top.slice(0, 5).map((p) => proof(p, undefined, many(comments(p), "comentário", "comentários"))), next: "Usar quando o objetivo for pôr o público a falar.", bars: [{ label: "Estas publicações", value: v.now, show: n0(v.now) }, { label: "As outras", value: v.rest, show: n0(v.rest) }], href: "/analitica", source: "Analítica", score: 0.2 + f.score * 0.8 });
  }

  /* Evolução por rede: 30 dias face aos 30 anteriores */
  const from = addDays(today, -29), pTo = addDays(from, -1), pFrom = addDays(from, -30);
  const sum = (l: Post[]) => l.reduce((s, p) => s + interactionsOf(p), 0);
  /** Variação mediana das interações por publicação nas contas dos concorrentes na mesma rede. */
  const sector = (net: string) => {
    const moves = rivals.flatMap((c) => {
      const l = rivalAll.filter((p) => p.competitor_id === c.id && p.platform === net), day = (p: CompetitorPost) => p.posted_at.slice(0, 10);
      const now = l.filter((p) => day(p) >= from && day(p) <= today).map(inter), before = l.filter((p) => day(p) >= pFrom && day(p) <= pTo).map(inter);
      return now.length >= 3 && before.length >= 3 && median(before) > 0 ? [change(median(now), median(before))] : [];
    });
    return moves.length >= 2 ? { chg: median(moves), n: moves.length } : null;
  };
  for (const net of nets) {
    const l = live.filter((p) => p.platforms[0] === net), cur = within(l, from, today), prev = within(l, pFrom, pTo);
    // Sem publicações recolhidas desde o início do período anterior, a comparação seria falsa.
    if (cur.length < 3 || prev.length < 3 || !l.some((p) => p.date <= pFrom)) continue;
    // Se faltam os números de muitas publicações num dos períodos, a diferença pode ser só da recolha.
    const gone = (a: string, b: string, has: number) => 1 - has / Math.max(1, within(all, a, b).filter((p) => p.status === "Publicado" && p.platforms[0] === net).length);
    if (gone(from, today, cur.length) > 0.2 || gone(pFrom, pTo, prev.length) > 0.2) continue;
    const I = change(sum(cur), sum(prev)), P = change(cur.length, prev.length), each = change(median(cur.map(interactionsOf)), median(prev.map(interactionsOf)));
    const top = (x: Post[]) => Math.max(...x.map(interactionsOf)), alone = Math.sign(change(sum(cur) - top(cur), sum(prev) - top(prev))) !== Math.sign(I);
    const s = sector(net), them = s && Math.abs(s.chg) >= 5 ? `Nos concorrentes, cada publicação rendeu ${s.chg > 0 ? "mais" : "menos"} ${pc(Math.abs(s.chg))} no mesmo período.` : s ? "Nos concorrentes, o rendimento manteve-se." : "";
    const byResult = (x: Post[]) => [...x].sort((a, b) => interactionsOf(b) - interactionsOf(a));
    const base = { topic: "evolucao" as const, href: "/analitica", source: "Analítica", basis: `${n0(cur.length)} publicações ${span([from, today])} e ${n0(prev.length)} ${span([pFrom, pTo])}` };
    const fell = [proof(byResult(prev)[0], "A melhor do período anterior"), proof(byResult(cur)[0], "A melhor dos últimos 30 dias")];
    const total = [{ label: "Últimos 30 dias", value: sum(cur), show: n0(sum(cur)) }, { label: "30 anteriores", value: sum(prev), show: n0(sum(prev)) }];
    const size = Math.min(1, Math.abs(I) / 60);
    if (P >= 20 && I <= 2) add({ ...base, id: `evo-${net}`, side: "atencao", posts: fell, title: `Mais publicações no ${net}, ${I < -2 ? "menos interações" : "as mesmas interações"}`, text: `Publicou-se **mais ${pc(P)}** (${n0(cur.length)} em vez de ${n0(prev.length)}), mas as interações ${I < -2 ? `desceram ${pc(-I)}, para ${n0(sum(cur))}` : "ficaram iguais"}.`, next: strongest ? `Publicar menos e melhor: ${strongest.w.lead.replace(/^(As|Os) /, "")} rendem ${gap(strongest.v.now / strongest.v.rest)}.` : `Voltar às ${n0(prev.length)} publicações por mês, mais trabalhadas.`, bars: total, score: 0.9 + size * 0.5 });
    else if (I <= -15) {
      const pace = P <= -20 && each > -10;
      add({ ...base, id: `evo-${net}`, side: "atencao", posts: fell, title: `As interações no ${net} desceram ${pc(-I)}`, text: `Passaram de ${n0(sum(prev))} para **${n0(sum(cur))}** em 30 dias. ${alone ? "A diferença vem de uma só publicação do período anterior." : pace ? `Cada publicação rende ${each >= 10 ? "até mais" : "o mesmo"}: a quebra vem de publicar menos (${n0(cur.length)} em vez de ${n0(prev.length)}).` : them || `Cada publicação rende menos ${pc(Math.max(1, -each))}.`}`, next: pace ? `Voltar às ${n0(prev.length)} publicações por mês.` : undefined, bars: total, score: alone ? 0.4 : 0.6 + size * 0.7 });
    } else if (I >= 15) add({ ...base, id: `evo-${net}`, side: "bom", posts: byResult(cur).slice(0, 2).map((p, i) => proof(p, i ? undefined : "A que mais somou")), title: `As interações no ${net} subiram ${pc(I)}`, text: `Passaram de ${n0(sum(prev))} para **${n0(sum(cur))}** em 30 dias. ${alone ? "A diferença vem de uma só publicação." : each >= 10 ? `${P <= 10 ? "Sem publicar muito mais, cada" : "Cada"} publicação rende mais ${pc(each)}.${s && s.chg < each - 10 && them ? ` ${them}` : ""}` : `Publicou-se mais: ${n0(cur.length)} em vez de ${n0(prev.length)}.`}`, bars: total, score: alone ? 0.35 : 0.55 + size * 0.6 });
    const two = byResult(cur).slice(0, 2), part = sum(cur) ? (sum(two) / sum(cur)) * 100 : 0;
    if (cur.length >= 8 && part >= 50) add({ ...base, id: `dep-${net}`, side: "atencao", posts: two.map((p) => proof(p)), title: `Duas publicações fizeram ${pc(part)} das interações do mês`, text: `No ${net}, somaram **${n0(sum(two))}** das ${n0(sum(cur))} interações. As outras ${n0(cur.length - 2)} publicações ficaram com o resto.`, next: "Voltar a estes dois temas com novas publicações.", score: 0.4 + part / 200 });
  }

  /* A publicação do mês: um facto, sem dizer que é um padrão */
  const month = nets.map((net) => { const l = within(live, from, today).filter((p) => p.platforms[0] === net), best = [...l].sort((a, b) => interactionsOf(b) - interactionsOf(a))[0]; return { net, n: l.length, best, usual: median(l.map(interactionsOf)) }; }).filter((x) => x.n >= 5 && x.usual > 0 && interactionsOf(x.best) >= x.usual * 2).sort((a, b) => interactionsOf(b.best) / b.usual - interactionsOf(a.best) / a.usual)[0];
  if (month) {
    const v = interactionsOf(month.best);
    add({ id: "melhor", side: "bom", topic: "evolucao", title: `Uma publicação rendeu ${x1(v / month.usual)} o normal do mês`, text: `Somou **${n0(v)} interações** no ${month.net}. As publicações deste mês somam, em regra, ${n0(month.usual)}.`, basis: `${n0(month.n)} publicações no ${month.net}, ${span([from, today])}`, posts: [proof(month.best)], next: "Fazer uma segunda publicação sobre o mesmo assunto.", bars: [{ label: "Esta publicação", value: v, show: n0(v) }, { label: "Normal do mês", value: month.usual, show: n0(month.usual) }], href: "/analitica", source: "Analítica", score: 0.42 });
  }

  /* A semana mais forte dos últimos 3 meses */
  const weeks = Array.from({ length: 12 }, (_, i) => addDays(weekStart(today), -7 * (i + 1))).map((w) => ({ w, l: within(live, w, addDays(w, 6)) })).filter((x) => x.l.length);
  const strong = [...weeks].sort((a, b) => sum(b.l) - sum(a.l))[0], usual = median(weeks.map((x) => sum(x.l)));
  if (weeks.length >= 6 && usual > 0 && sum(strong.l) >= usual * 1.6 && strong.l.length >= 2) {
    const a = parseDate(strong.w), b = parseDate(addDays(strong.w, 6)), full = (d: Date) => `${d.getDate()} de ${MONTHS[d.getMonth()]}`;
    add({ id: "semana", side: "bom", topic: "evolucao", title: `A melhor semana foi a de ${a.getMonth() === b.getMonth() ? a.getDate() : full(a)} a ${full(b)}`, basis: `${n0(weeks.length)} semanas com publicações nos últimos 3 meses`, posts: [...strong.l].sort((x, y) => interactionsOf(y) - interactionsOf(x)).slice(0, 2).map((p) => proof(p)), text: `${many(strong.l.length, "publicação somou", "publicações somaram")} **${n0(sum(strong.l))} interações**, ${x1(sum(strong.l) / usual)} uma semana normal.`, bars: [{ label: "Essa semana", value: sum(strong.l), show: n0(sum(strong.l)) }, { label: "Semana normal", value: usual, show: n0(usual) }], href: "/analitica", source: "Analítica", score: 0.45 });
  }

  /* Seguidores: só com registos perto das três datas */
  const growth = followerSeries(data<FollowerDays>(db, `followers-${brand.id}`), rivals.map((c) => c.id), 0, Date.parse(`${today}T12:00:00Z`)).flatMap((f) => (f.now && f.d30 !== null && f.now - f.d30 > 0 ? [(f.d30 / (f.now - f.d30)) * 100] : []));
  for (const net of new Set(db.stats.filter((s) => s.brand_id === brand.id).map((s) => s.platform))) {
    const rows = db.stats.filter((s) => s.brand_id === brand.id && s.platform === net && s.followers > 0).sort((a, b) => a.date.localeCompare(b.date));
    const at = (d: string) => rows.filter((s) => s.date <= d && s.date >= addDays(d, -6)).at(-1)?.followers ?? null;
    const now = at(today), mid = at(addDays(today, -30)), old = at(addDays(today, -60));
    if (now === null || mid === null) continue;
    const g = now - mid, before = old === null ? null : mid - old, rate = (g / mid) * 100, them = growth.length >= 2 ? median(growth) : null;
    const base = { id: `seg-${net}`, topic: "seguidores" as const, basis: `Seguidores registados ${span([addDays(today, old === null ? -30 : -60), today])}${them === null ? "" : `, da marca e de ${n0(growth.length)} concorrentes`}`, href: "/analitica", source: "Analítica" };
    const versus = them === null ? "" : ` Os concorrentes cresceram ${n1(them)}% e a marca ${n1(rate)}%.`;
    const bars = before !== null && before > 0 && g >= 0 ? [{ label: "Últimos 30 dias", value: g, show: `+${n0(g)}` }, { label: "30 anteriores", value: before, show: `+${n0(before)}` }] : undefined;
    if (g < 0) add({ ...base, side: "atencao", title: `O ${net} perdeu ${many(-g, "seguidor", "seguidores")} em 30 dias`, text: `A conta passou de ${n0(mid)} para **${n0(now)}**.${versus}`, score: 0.6 + Math.min(0.6, -rate / 3) });
    else if (before !== null && before - g >= 10 && g <= before * 0.7) add({ ...base, side: "atencao", title: `Menos seguidores novos no ${net}`, text: `Entraram **${n0(g)}** em 30 dias. Nos 30 anteriores tinham sido ${n0(before)}.${versus}`, bars, score: 0.6 + (1 - g / before) * 0.5 });
    else if (before !== null && before > 0 && g - before >= 10 && g >= before * 1.3) add({ ...base, side: "bom", title: `Mais seguidores novos no ${net}`, text: `Entraram **${n0(g)}** em 30 dias. Nos 30 anteriores tinham sido ${n0(before)}.${versus}`, bars, score: 0.6 + Math.min(0.5, (g / before - 1) / 3) });
    else if (them !== null && rate - them >= 1) add({ ...base, side: "bom", title: `O ${net} cresce mais do que os concorrentes`, text: `A conta cresceu **${n1(rate)}%** em 30 dias. Os concorrentes cresceram ${n1(them)}%.`, bars: them > 0 ? [{ label: brand.name, value: rate, show: `${n1(rate)}%` }, { label: "Concorrentes", value: them, show: `${n1(them)}%` }] : undefined, score: 0.6 });
  }

  /* Face aos concorrentes */
  const bench = benchmark(db.competitors, db.competitor_posts.filter(counted), brand.id, from, today), paces = benchmark(db.competitors, db.competitor_posts, brand.id, from, today), mePace = paces.find((b) => b.self), otherPace = paces.filter((b) => !b.self && b.posts >= 3), me = bench.find((b) => b.self), others = bench.filter((b) => !b.self && b.posts >= 3);
  if (me && me.posts >= 3) {
    const rated = others.filter((b) => b.rate !== null), rates = rated.map((b) => b.rate!);
    if (me.rate !== null && rates.length >= 2) {
      const r = median(rates), k = r > 0 ? me.rate / r : 1, bars = [{ label: brand.name, value: me.rate, show: `${n1(me.rate)}%` }, { label: "Concorrentes", value: r, show: `${n1(r)}%` }];
      const base = { id: "taxa", topic: "concorrentes" as const, bars, basis: `${n0(me.posts)} publicações da marca e ${n0(rated.reduce((t, b) => t + b.posts, 0))} de ${names(rated.map((b) => b.name))}, em 30 dias`, href: "/concorrentes", source: "Concorrentes" };
      if (k >= 1.25) add({ ...base, side: "bom", title: "O público da marca reage mais do que o dos concorrentes", text: `Por cada 100 seguidores, uma publicação da marca tem **${n1(me.rate)} interações**. Nos concorrentes tem ${n1(r)}.`, score: 0.5 + Math.min(0.5, (k - 1) / 3) });
      else if (k <= 0.75) add({ ...base, side: "atencao", title: "O público da marca reage menos do que o dos concorrentes", text: `Por cada 100 seguidores, uma publicação da marca tem **${n1(me.rate)} interações**. Nos concorrentes tem ${n1(r)}.`, score: 0.55 + (1 - k) * 0.6 });
    }
  }
  const pace30 = otherPace.length >= 2 ? median(otherPace.map((b) => b.perWeek)) : 0;
  if (mePace && mePace.posts >= 3 && pace30 > 0 && mePace.perWeek / pace30 <= 0.7) {
    const active = [...otherPace].sort((a, b) => b.perWeek - a.perWeek)[0];
    add({ id: "ritmo", side: "atencao", topic: "concorrentes", title: "Os concorrentes publicam mais vezes", text: `A marca publica **${n1(mePace.perWeek)} vezes** por semana e os concorrentes ${n1(pace30)}. Quem mais publica é ${active.name}, com ${n1(active.perWeek)}.`, basis: `${n0(mePace.posts)} publicações da marca e ${n0(otherPace.reduce((t, b) => t + b.posts, 0))} de ${names(otherPace.map((b) => b.name))}, em 30 dias`, bars: [{ label: brand.name, value: mePace.perWeek, show: n1(mePace.perWeek) }, { label: "Concorrentes", value: pace30, show: n1(pace30) }], href: "/concorrentes", source: "Concorrentes", score: 0.45 + (1 - mePace.perWeek / pace30) * 0.4 });
  }
  const rivalTags = data<TagsData>(db, `tags-rivals-${brand.id}`)?.tags ?? {}, since = new Date(Date.parse(`${today}T12:00:00Z`) - 90 * DAY).toISOString(), until = `${settled}T23:59:59Z`;
  const rivalSamples: Sample<Scored>[] = scorePosts(rivalAll).filter((s) => s.ratio > 0 && s.post.posted_at >= since && s.post.posted_at <= until).map((s) => ({ item: s, value: s.ratio, stratum: `${s.post.competitor_id}|${s.post.platform}`, traits: traitsOf({ format: BRAND_FORMAT[s.post.media_type] ?? s.post.media_type, caption: s.post.caption, tag: rivalTags[s.post.id], brandName: brand.name }) }));
  for (const f of findPatterns(rivalSamples).filter((x) => x.ratio > 1 && x.n >= 5 && x.parts.every((p) => clear(p) && !NOT_A_PATH.has(p.value)))) {
    const accounts = new Set(f.group.map((x) => x.item.post.competitor_id)).size;
    const known = ownSamples.filter((s) => f.parts.every((p) => s.traits[p.dim] !== undefined)), mine = known.filter((s) => f.parts.every((p) => s.traits[p.dim] === p.value));
    // Só é espaço por ocupar se a marca quase não o faz; e nunca se já se sabe que na marca fica aquém.
    if (accounts < 2 || known.length < 8 || mine.length / known.length > f.share / 2 || found.some((x) => x.ratio < 1 && x.key === f.key)) continue;
    const w = nameOf(f.parts, low);
    const best = [...f.group].sort((a, b) => b.value - a.value).filter((x, i, l) => l.findIndex((y) => y.item.post.competitor_id === x.item.post.competitor_id) === i).slice(0, 2).map(({ item: { post, ratio } }): InsightPost => ({ id: post.id, quote: quoteOf(post.caption) || post.media_type, date: post.posted_at.slice(0, 10), net: post.platform, show: `${many(inter(post), "interação", "interações")}, ${x1(ratio)} o normal da conta`, by: rivalName.get(post.competitor_id) ?? post.handle, url: post.url || "/concorrentes", cover: post.media_url || undefined }));
    add({ id: `riv-${f.key}`, side: "atencao", topic: "concorrentes", title: `Os concorrentes ganham com ${w.lead.replace(/^(As|Os) /, "")}`, text: `Rendem-lhes **${gap(f.ratio)}**. ${mine.length ? `A marca só fez ${n0(mine.length)} em ${days} dias.` : `A marca não fez ${w.male ? "nenhum" : "nenhuma"} em ${days} dias.`}`, basis: `${n0(f.n)} publicações de ${names([...new Set(f.group.map((x) => rivalName.get(x.item.post.competitor_id) ?? x.item.post.handle))])}, em 90 dias`, posts: best, next: `Experimentar ${w.male ? "um" : "uma"} nas próximas 2 semanas e comparar.`, href: "/concorrentes?separador=conteudo", source: "Concorrentes", score: 0.3 + f.score });
  }

  /* Calendário */
  const ahead = planned.filter((p) => p.date <= addDays(today, 14)), pace = (within(live, addDays(today, -59), today).length / 60) * 14, soon = ahead.reduce((s, p) => s + Math.max(1, p.platforms.length), 0);
  if (pace >= 2 && soon < pace * 0.6) add({ id: "calendario", side: "atencao", topic: "calendario", title: soon ? `Só ${many(soon, "publicação planeada", "publicações planeadas")} para as próximas 2 semanas` : "Nada planeado para as próximas 2 semanas", text: `Ao ritmo dos últimos 2 meses, seriam **${n0(pace)} publicações** até ${dm(addDays(today, 14))}`, basis: `${n0(within(live, addDays(today, -59), today).length)} publicações feitas nos últimos 60 dias`, next: `Faltam ${n0(pace - soon)} para manter o ritmo.`, bars: [{ label: "Planeadas", value: soon, show: n0(soon) }, { label: "Ritmo habitual", value: pace, show: n0(pace) }], href: "/calendario", source: "Calendário", score: 0.55 + (1 - soon / pace) * 0.4 });
  const pillar = planned.length >= 5 ? pillarHealth(brand, db.posts, parseDate(today)).filter((p) => p.target !== null && p.plannedShare !== null && Math.abs(p.plannedShare - p.target!) >= 15).sort((a, b) => Math.abs(b.plannedShare! - b.target!) - Math.abs(a.plannedShare! - a.target!))[0] : undefined;
  if (pillar) add({ id: `pilar-${pillar.name}`, side: "atencao", topic: "calendario", title: `${pillar.plannedShare! < pillar.target! ? "Pouco" : "Demasiado"} conteúdo de ${pillar.name} planeado`, text: `Ocupa **${pc(pillar.plannedShare!)}** do calendário dos próximos 30 dias. A estratégia prevê ${pc(pillar.target!)}.`, basis: `${n0(planned.length)} publicações planeadas até ${dm(addDays(today, 30))}`, bars: [{ label: "No calendário", value: pillar.plannedShare!, show: pc(pillar.plannedShare!) }, { label: "Na estratégia", value: pillar.target!, show: pc(pillar.target!) }], href: "/calendario", source: "Estratégia", score: 0.5 + Math.abs(pillar.plannedShare! - pillar.target!) / 100 });

  /* Público: perguntas dos comentários e avaliações do Google */
  const said = (commentsOf(db.insights, brand.id)?.comments ?? []).filter((c) => c.date);
  const social = said.filter((c) => c.platform !== "Google" && c.date.slice(0, 10) >= addDays(today, -89)), asked = social.filter((c) => c.text.includes("?"));
  const kinds = ASKS.map(([label, re]) => ({ label, l: asked.filter((c) => re.test(norm(c.text))) })).sort((a, b) => b.l.length - a.l.length)[0];
  if (social.length >= 10 && asked.length >= 4 && kinds.l.length >= 2) {
    const eg = clip(kinds.l[0].text.replace(/@[\p{L}\p{N}._]+/gu, ""), 64);
    add({ id: "perguntas", side: "atencao", topic: "publico", title: `O público pergunta ${kinds.label}`, text: `**${n0(kinds.l.length)} das ${n0(asked.length)} perguntas** nos comentários são sobre isto. Por exemplo: “${eg}”`, basis: `${n0(social.length)} comentários dos últimos 90 dias`, next: "Responder numa publicação e fixá-la no perfil.", href: "/marca?tab=publico", source: "Público", score: 0.4 + Math.min(0.5, kinds.l.length / 20) });
  }
  const stars = said.filter((c) => c.platform === "Google" && typeof c.stars === "number" && c.date.slice(0, 10) >= addDays(today, -179)).map((c) => c.stars!), avg = stars.reduce((s, x) => s + x, 0) / Math.max(1, stars.length);
  const review = said.filter((c) => c.platform === "Google" && c.text && c.date.slice(0, 10) >= addDays(today, -179) && (avg >= 4.5 ? c.stars === 5 : typeof c.stars === "number" && c.stars <= 2)).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (stars.length >= 5 && (avg >= 4.5 || avg <= 4)) add({ id: "google", basis: `${n0(stars.length)} avaliações do Google dos últimos 6 meses`, side: avg >= 4.5 ? "bom" : "atencao", topic: "publico", title: `${n1(avg)} estrelas em média no Google`, text: `**${n0(stars.filter((x) => (avg >= 4.5 ? x === 5 : x <= 2)).length)} das ${n0(stars.length)}** avaliações ${avg >= 4.5 ? "dão 5 estrelas" : "dão 2 estrelas ou menos"}.${review ? ` Uma delas: “${clip(review.text, 110)}”` : ""}`, next: avg >= 4.5 ? "Usar uma avaliação real numa publicação." : "Ler o que motivou as mais baixas.", href: "/marca?tab=publico", source: "Público", score: avg >= 4.5 ? 0.4 : 0.8 });

  /* Produtos do site que não aparecem */
  const recent = within(live, addDays(today, -89), today);
  if (catalog.length >= 4 && recent.length >= 8) {
    const missing = catalog.filter((p) => !recent.some((x) => mentions(p.name, `${x.title} ${x.caption}`, brand.name))), wanted = missing.filter((p) => social.some((c) => mentions(p.name, c.text, brand.name)));
    if (wanted.length || missing.length / catalog.length >= 0.5) add({ id: "produtos", side: "atencao", topic: "produtos", title: missing.length === catalog.length ? `Nenhum dos ${n0(catalog.length)} produtos do site é referido pelo nome` : `${n0(missing.length)} dos ${n0(catalog.length)} produtos do site nunca são referidos`, basis: `${n0(recent.length)} legendas dos últimos 90 dias, comparadas com os produtos do site`, text: `Por exemplo, **${list([...wanted, ...missing.filter((p) => !wanted.includes(p))].slice(0, 3).map((p) => clip(p.name, 36)))}**${wanted.length ? `, e o público já fala ${wanted.length > 1 ? "de alguns nos comentários" : "de um deles nos comentários"}` : ""}.`, next: `Fazer uma publicação sobre ${clip((wanted[0] ?? missing[0]).name, 36)}.`, bars: [{ label: "Referidos", value: catalog.length - missing.length, show: n0(catalog.length - missing.length) }, { label: "No site", value: catalog.length, show: n0(catalog.length) }], href: "/marca?tab=produtos", source: "Marca", score: 0.4 + (missing.length / catalog.length) * 0.25 + (wanted.length ? 0.2 : 0) });
  }

  /* Procura no Google e a resposta da marca */
  const last60 = within(all.filter((p) => p.status === "Publicado"), addDays(today, -59), today), talks = (term: string, l: Post[]) => l.filter((p) => kwRegex(term).test(norm(`${p.title} ${p.caption}`))).length;
  for (const t of latest<TrendsRow>(db, brand.id, "trends")?.trends ?? []) {
    if (isSensitive(t.term) || last60.length < 4) continue;
    const d = demandChange(t.timeline ?? []), up = d ? change(d.now, d.before) : 0, said60 = talks(t.term, last60), next30 = talks(t.term, planned);
    const s = seasonOf(t.term, t.timeline ?? [], new Date(`${today}T12:00:00Z`)), peak = s && s.weeksToPeak > 0 && s.weeksToPeak <= 8 && (s.months[s.peak] ?? 0) > (s.months[s.low] ?? 0) * 1.5 ? s : null;
    const base = { topic: "procura" as const, basis: `Google Trends e ${n0(last60.length)} publicações da marca em 60 dias`, href: "/tendencias", source: "Tendências" };
    if (d && d.now >= 10 && up >= 20) {
      const rise = `As pesquisas por “${t.term}” no Google subiram **${pc(up)}** nas últimas 4 semanas`;
      if (!said60 && !next30) add({ ...base, id: `proc-${t.term}`, side: "atencao", title: `Há mais gente a pesquisar “${t.term}”`, text: `${rise}. A marca não falou disto nos últimos 60 dias nem tem nada planeado.`, next: `Publicar sobre ${low(t.term)} nas próximas 2 semanas.`, score: 0.5 + Math.min(0.4, up / 200) });
      else if (said60 >= 2) add({ ...base, id: `proc-${t.term}`, side: "bom", title: `“${t.term}” está em alta e a marca já fala disso`, text: `${rise}. A marca publicou ${n0(said60)} vezes sobre o assunto em 60 dias.`, score: 0.4 + Math.min(0.3, up / 250) });
    } else if (peak && !next30) add({ ...base, id: `pico-${t.term}`, side: "atencao", title: `Preparar ${low(t.term)} para ${MONTHS[peak.peak]}`, text: `É o mês em que mais se pesquisa “${t.term}” no Google. Faltam **${many(peak.weeksToPeak, "semana", "semanas")}** e o calendário ainda não tem nada sobre o tema.`, score: 0.55 });
  }

  /* Auditoria: a mudança de maior impacto que continua por aplicar */
  const audit = brand.strat?.audit, state = brand.strat?.changes ?? {};
  const todo = (audit?.changes ?? []).filter((c) => c.impact === "alto" && state[c.id] !== "feito" && state[c.id] !== "depois").sort((a, b) => Number(state[b.id] === "aceite") - Number(state[a.id] === "aceite") || EFFORT[a.effort] - EFFORT[b.effort]);
  if (todo.length) {
    // O texto vem da auditoria: só passa com uma frase real da marca a sustentá-lo e sem números, porque aqui não há como os confirmar.
    const c = todo[0], said = audit?.areas.find((a) => a.area === c.area)?.evidence.find((e) => e.text.trim()), why = c.why.split(/(?<=[.!?])\s+/).find((s) => !/\d/.test(s)) ?? "";
    if (said && !/\d/.test(c.change)) add({ id: `aud-${c.id}`, side: "atencao", topic: "auditoria", title: clip(c.change, 90).replace(/\.$/, ""), text: `${why ? `${clip(why, 130)} ` : ""}A auditoria encontrou: “${clip(said.text, 90)}”`, basis: `Auditoria da marca${said.source && !/^https?:/.test(said.source) ? `, ${clip(said.source, 50)}` : ""}`, next: todo.length > 1 ? `Há mais ${many(todo.length - 1, "mudança importante", "mudanças importantes")} por aplicar.` : undefined, href: "/estrategia?passo=adaptar", source: "Auditoria", score: state[c.id] === "aceite" ? 0.6 : 0.45 });
  }

  return { good: choose(good), watch: choose(watch), read: { own: own.length, rivals: rivalSamples.length, days } };
}

const EFFORT = { baixo: 0, medio: 1, alto: 2 } as const;
/** Do que falam as perguntas, igual para qualquer marca (texto sem acentos). */
const ASKS: [string, RegExp][] = [
  ["onde comprar", /\b(onde (se )?(compr|encontr|vend|posso|ha|arranj)|a venda|loja|lojas|supermercado)/], ["o preço", /\b(preco|precos|quanto custa|custa|valor|quanto e|quanto fica)\b/],
  ["pelas entregas", /\b(entrega|entregas|enviam|envio|envios|portes|mandam)\b/], ["pelos horários", /\b(horario|horarios|abertos?|abrem|fecham|que horas)\b/],
  ["como se faz", /\b(como (se )?(faz|fazem|prepara|usa|conserva|coze|corta)|receita)\b/], ["pela composição", /\b(ingredientes|gluten|lactose|vegan|alergi|contem|material|tamanho|tamanhos)/],
];

/** As mais fortes de cada lado, no máximo duas por assunto, para a lista não dizer sempre o mesmo. */
function choose(all: OverviewInsight[]): OverviewInsight[] {
  const out: OverviewInsight[] = [], per = new Map<string, number>(), shown = new Set<string>();
  for (const x of [...all].sort((a, b) => b.score - a.score)) {
    if (out.length >= PER_SIDE || (per.get(x.topic) ?? 0) >= (x.topic === "conteudo" ? 2 : 1)) continue;
    // A mesma publicação não serve de exemplo a dois pontos, enquanto houver outra.
    const fresh = x.posts?.filter((p) => !shown.has(p.id));
    if (x.id === "melhor" && !fresh?.length) continue;
    const posts = (fresh?.length ? fresh : x.posts)?.slice(0, out.length ? 1 : 2);
    posts?.forEach((p) => shown.add(p.id));
    per.set(x.topic, (per.get(x.topic) ?? 0) + 1); out.push({ ...x, posts });
  }
  return out;
}
