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

export interface OverviewInsight {
  id: string;
  side: "bom" | "atencao";
  topic: "conteudo" | "conversa" | "evolucao" | "seguidores" | "concorrentes" | "calendario" | "produtos" | "publico" | "procura" | "auditoria";
  title: string;
  /** Uma ou duas frases; o que está entre ** é o número a destacar. */
  text: string;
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
    "Convite ou ordem": ["que abrem com um convite", "Abrir com um convite"], "Afirmação": ["que abrem com uma afirmação", "Abrir com uma afirmação"],
  },
  image: {
    "Produto sozinho": ["só com o produto na imagem", "Imagens só com o produto"], "Produto em contexto": ["com o produto em contexto", "Produto em contexto"],
    "Pessoas com o produto": ["com pessoas e o produto na imagem", "Pessoas com o produto"], "Pessoas sem o produto": ["com pessoas, sem o produto na imagem", "Pessoas sem o produto"],
    "Produção e lugares": ["que mostram a produção e os lugares", "Produção e lugares"], "Grafismo ou ilustração": ["com grafismo ou ilustração", "Grafismo e ilustração"],
  },
  people: { [YES]: ["com pessoas na imagem", "Pessoas na imagem"] },
  text: { [YES]: ["com texto na imagem", "Texto na imagem"] },
  cta: { [YES]: ["com chamada à ação", "Chamada à ação"] },
  product: { [YES]: ["que referem um produto pelo nome", "Produtos referidos pelo nome"] },
  length: { curta: ["com legenda curta", "Legendas curtas"], "média": ["com legenda média", "Legendas médias"], longa: ["com legenda longa", "Legendas longas"] },
};
/** Não são uma ideia de conteúdo: nunca aparecem como caminho a repetir (regra das recomendações). */
const NOT_A_PATH = new Set(["Promoção ou passatempo", "Assinalar uma data"]);

type Lower = (s: string) => string;
const suffix = (p: { dim: TraitDim; value: string }, low: Lower) => (p.dim === "subject" ? `sobre ${low(p.value)}` : p.dim === "family" ? `do tipo “${p.value}”` : WORDS[p.dim]?.[p.value]?.[0] ?? "");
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
  const live = all.filter((p) => p.status === "Publicado" && p.date && p.date <= today && hasResults(p));
  const nets = [...new Set(live.map((p) => p.platforms[0]))].filter(Boolean);
  const within = (l: Post[], from: string, to: string) => l.filter((p) => p.date >= from && p.date <= to);
  const settled = addDays(today, -2);
  const d90 = within(live, addDays(today, -89), settled), days = d90.length >= 24 ? 90 : 180;
  const own = days === 90 ? d90 : within(live, addDays(today, -179), settled);
  const rivals = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)), rivalIds = new Set(rivals.map((c) => c.id));
  const rivalAll = db.competitor_posts.filter((p) => rivalIds.has(p.competitor_id));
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
  /** Os valores por publicação na rede com mais publicações do grupo, desde que digam o mesmo que o teste. */
  const perPost = (f: Finding<Post>, value: (p: Post) => number) => {
    const pick = (l: Sample<Post>[], net: string) => l.filter((x) => x.item.platforms[0] === net).map((x) => value(x.item));
    const net = [...nets].sort((a, b) => pick(f.group, b).length - pick(f.group, a).length)[0], a = pick(f.group, net), b = pick(f.rest, net);
    if (a.length < 3 || b.length < 3) return null;
    const now = median(a), rest = median(b);
    return (f.ratio > 1 ? now >= rest * 1.1 : now <= rest * 0.9) && Math.round(now) !== Math.round(rest) && rest > 0 ? { net, now, rest } : null;
  };
  const ownSamples = samples(interactionsOf), found = findPatterns(ownSamples);
  const quoted = new Set<string>();
  const few = (f: { firm: boolean; n: number }) => (f.firm ? "" : f.n < 8 ? ` Ainda são só ${n0(f.n)} publicações.` : " É um primeiro sinal, a confirmar com mais publicações.");
  for (const f of found) {
    const up = f.ratio > 1;
    if (up && f.parts.some((p) => NOT_A_PATH.has(p.value))) continue;
    const w = nameOf(f.parts, low), v = perPost(f, interactionsOf), where = nets.length > 1 && v ? `No ${v.net}, ${w.lead[0].toLowerCase()}${w.lead.slice(1)}` : w.lead;
    const best = [...f.group].sort((a, b) => b.value - a.value)[0].item, hook = clip(firstLine(best.caption) || best.title, 58).replace(/[^.]\.$/, (x) => x[0]);
    const fmt = f.parts.length === 1 && f.parts[0].dim === "format" ? f.parts[0].value : "", inPlan = fmt ? planned.filter((p) => p.format === fmt).length : 0;
    const share = pc(f.share * 100), out = up ? undefined : wayOut(f), better = out && perPost(out, interactionsOf);
    const verb = f.parts.length > 1 ? "chegam a" : f.parts[0].dim === "goal" || f.parts[0].dim === "family" ? "rendem" : "somam";
    const text = up
      ? `${v ? `${where} ${verb} **${n0(v.now)} interações** cada, contra ${n0(v.rest)} nas restantes.` : `${where} rendem **${x1(f.ratio)}** o que rendem as restantes.`}${f.firm ? hook && !quoted.has(hook) ? ` A melhor abre com “${hook}”.` : "" : few(f)}`
      : `${v ? `${where} ficam em **${n0(v.now)} interações** cada, contra ${n0(v.rest)} nas restantes.` : `${where} rendem **menos ${pc((1 - f.ratio) * 100)}** do que as restantes.`}${out && better ? ` ${cap(suffix(out.parts[0], low) ? `as publicações ${suffix(out.parts[0], low)}` : nameOf(out.parts, low).lead)} sobem para ${n0(better.now)}.` : few(f)}`;
    const next = up
      ? fmt && planned.length >= 3 && inPlan / planned.length < f.share ? `${inPlan ? `Só ${many(inPlan, "está planeada", "estão planeadas")}` : "Nenhuma está planeada"} para os próximos 30 dias.` : f.share < 0.25 ? `São só ${share} do que se publica: há espaço para mais.` : `Já são ${share} do que se publica: manter como base.`
      : out && better ? "Seguir este caminho nas próximas." : f.share >= 0.25 ? `São ${share} do que se publica: reduzir ou mudar a abordagem.` : fmt && inPlan ? `Rever ${many(inPlan, "a que está planeada", "que estão planeadas")} para os próximos 30 dias.` : "Mudar a abordagem antes de repetir.";
    if (up && f.firm) quoted.add(hook);
    add({ id: `con-${f.key}`, side: up ? "bom" : "atencao", topic: "conteudo", title: w.title, text, next: w.male ? next.replace("Nenhuma está planeada", "Nenhum está planeado").replace("está planeada", "está planeado").replace("estão planeadas", "estão planeados") : next, bars: v ? [{ label: w.title, value: v.now, show: n0(v.now) }, { label: "Restantes", value: v.rest, show: n0(v.rest) }] : undefined, href: "/analitica", source: "Analítica", score: 0.35 + f.score * (up ? 1.35 - f.share : 0.7 + f.share) });
  }

  /* O que puxa por comentários */
  const comments = (p: Post) => num(p.comments);
  for (const f of findPatterns(samples(comments), false).filter((x) => x.ratio > 1 && !x.parts.some((p) => NOT_A_PATH.has(p.value))).slice(0, 2)) {
    const v = perPost(f, comments), w = nameOf(f.parts, low);
    if (!v || v.now < 3 || v.now < v.rest * 1.4 || found.some((x) => x.ratio > 1 && overlap(x, f) > 0.55)) continue;
    add({ id: `com-${f.key}`, side: "bom", topic: "conversa", title: "O que gera conversa", text: `${w.lead} recebem **${n0(v.now)} comentários** cada, contra ${n0(v.rest)} nas restantes.${few(f)}`, next: "Usar este caminho quando o objetivo for ouvir o público.", bars: [{ label: w.title, value: v.now, show: n0(v.now) }, { label: "Restantes", value: v.rest, show: n0(v.rest) }], href: "/analitica", source: "Analítica", score: 0.2 + f.score * 0.8 });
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
    const I = change(sum(cur), sum(prev)), P = change(cur.length, prev.length), each = change(median(cur.map(interactionsOf)), median(prev.map(interactionsOf)));
    const top = (x: Post[]) => Math.max(...x.map(interactionsOf)), alone = Math.sign(change(sum(cur) - top(cur), sum(prev) - top(prev))) !== Math.sign(I);
    const s = sector(net), them = s && Math.abs(s.chg) >= 5 ? `Nos concorrentes, cada publicação rendeu ${s.chg > 0 ? "mais" : "menos"} ${pc(Math.abs(s.chg))} no mesmo período.` : s ? "Nos concorrentes, o rendimento manteve-se." : "";
    const base = { topic: "evolucao" as const, href: "/analitica", source: "Analítica" };
    const total = [{ label: "Últimos 30 dias", value: sum(cur), show: n0(sum(cur)) }, { label: "30 anteriores", value: sum(prev), show: n0(sum(prev)) }];
    const size = Math.min(1, Math.abs(I) / 60);
    if (P >= 20 && I <= 2) add({ ...base, id: `evo-${net}`, side: "atencao", title: `Mais publicações no ${net}, menos retorno`, text: `Publicou-se **mais ${pc(P)}** (${n0(cur.length)} em vez de ${n0(prev.length)}), mas as interações ${I < -2 ? `desceram ${pc(-I)}, para ${n0(sum(cur))}` : "ficaram iguais"}.`, next: "Trocar quantidade por temas que já provaram resultar.", bars: total, score: 0.9 + size * 0.5 });
    else if (I <= -15) {
      const pace = P <= -20 && each > -10;
      add({ ...base, id: `evo-${net}`, side: "atencao", title: `Interações no ${net}`, text: `Desceram **${pc(-I)}**, de ${n0(sum(prev))} para ${n0(sum(cur))}. ${alone ? "A diferença vem de uma só publicação do período anterior." : pace ? `Cada publicação rende ${each >= 10 ? "até mais" : "o mesmo"}: a quebra vem de publicar menos (${n0(cur.length)} em vez de ${n0(prev.length)}).` : them || `Cada publicação rende menos ${pc(Math.max(1, -each))}.`}`, next: pace ? `Voltar às ${n0(prev.length)} publicações por mês.` : undefined, bars: total, score: alone ? 0.4 : 0.6 + size * 0.7 });
    } else if (I >= 15) add({ ...base, id: `evo-${net}`, side: "bom", title: `Interações no ${net}`, text: `Subiram **${pc(I)}**, de ${n0(sum(prev))} para ${n0(sum(cur))}. ${alone ? "A diferença vem de uma só publicação." : each >= 10 ? `${P <= 10 ? "Sem publicar muito mais, cada" : "Cada"} publicação rende mais ${pc(each)}.${s && s.chg < each - 10 && them ? ` ${them}` : ""}` : `Publicou-se mais: ${n0(cur.length)} em vez de ${n0(prev.length)}.`}`, bars: total, score: alone ? 0.35 : 0.55 + size * 0.6 });
    const two = [...cur].sort((a, b) => interactionsOf(b) - interactionsOf(a)).slice(0, 2), part = sum(cur) ? (sum(two) / sum(cur)) * 100 : 0;
    if (cur.length >= 8 && part >= 50) add({ ...base, id: `dep-${net}`, side: "atencao", title: "Resultados presos a duas publicações", text: `**${pc(part)}** das interações do mês no ${net} vêm de 2 das ${n0(cur.length)} publicações: “${clip(firstLine(two[0].caption) || two[0].title, 44)}” e “${clip(firstLine(two[1].caption) || two[1].title, 44)}”.`, next: "Desdobrar estes dois temas em mais publicações.", score: 0.4 + part / 200 });
  }

  /* A publicação do mês: um facto, sem dizer que é um padrão */
  const month = nets.map((net) => { const l = within(live, from, today).filter((p) => p.platforms[0] === net), best = [...l].sort((a, b) => interactionsOf(b) - interactionsOf(a))[0]; return { net, n: l.length, best, usual: median(l.map(interactionsOf)) }; }).filter((x) => x.n >= 5 && x.usual > 0 && interactionsOf(x.best) >= x.usual * 2).sort((a, b) => interactionsOf(b.best) / b.usual - interactionsOf(a.best) / a.usual)[0];
  if (month) {
    const v = interactionsOf(month.best), hook = clip(firstLine(month.best.caption) || month.best.title, 58).replace(/[^.]\.$/, (x) => x[0]);
    add({ id: "melhor", side: "bom", topic: "evolucao", title: "A publicação do mês", text: `“${hook}” somou **${n0(v)} interações** no ${month.net}, ${x1(v / month.usual)} o normal do mês.`, next: "Voltar ao tema com outra abordagem.", bars: [{ label: "Esta publicação", value: v, show: n0(v) }, { label: "Normal do mês", value: month.usual, show: n0(month.usual) }], href: "/analitica", source: "Analítica", score: 0.42 });
  }

  /* A semana mais forte dos últimos 3 meses */
  const weeks = Array.from({ length: 12 }, (_, i) => addDays(weekStart(today), -7 * (i + 1))).map((w) => ({ w, l: within(live, w, addDays(w, 6)) })).filter((x) => x.l.length);
  const strong = [...weeks].sort((a, b) => sum(b.l) - sum(a.l))[0], usual = median(weeks.map((x) => sum(x.l)));
  if (weeks.length >= 6 && usual > 0 && sum(strong.l) >= usual * 1.6 && strong.l.length >= 2) {
    const a = parseDate(strong.w), b = parseDate(addDays(strong.w, 6)), dm = (d: Date) => `${d.getDate()} de ${MONTHS[d.getMonth()]}`;
    add({ id: "semana", side: "bom", topic: "evolucao", title: "A semana mais forte", text: `De ${a.getMonth() === b.getMonth() ? a.getDate() : dm(a)} a ${dm(b)}, ${many(strong.l.length, "publicação somou", "publicações somaram")} **${n0(sum(strong.l))} interações**, ${x1(sum(strong.l) / usual)} uma semana normal.`, bars: [{ label: "Essa semana", value: sum(strong.l), show: n0(sum(strong.l)) }, { label: "Semana normal", value: usual, show: n0(usual) }], href: "/analitica", source: "Analítica", score: 0.45 });
  }

  /* Seguidores: só com registos perto das três datas */
  const growth = followerSeries(data<FollowerDays>(db, `followers-${brand.id}`), rivals.map((c) => c.id), 0, Date.parse(`${today}T12:00:00Z`)).flatMap((f) => (f.now && f.d30 !== null && f.now - f.d30 > 0 ? [(f.d30 / (f.now - f.d30)) * 100] : []));
  for (const net of new Set(db.stats.filter((s) => s.brand_id === brand.id).map((s) => s.platform))) {
    const rows = db.stats.filter((s) => s.brand_id === brand.id && s.platform === net && s.followers > 0).sort((a, b) => a.date.localeCompare(b.date));
    const at = (d: string) => rows.filter((s) => s.date <= d && s.date >= addDays(d, -6)).at(-1)?.followers ?? null;
    const now = at(today), mid = at(addDays(today, -30)), old = at(addDays(today, -60));
    if (now === null || mid === null) continue;
    const g = now - mid, before = old === null ? null : mid - old, rate = (g / mid) * 100, them = growth.length >= 2 ? median(growth) : null;
    const base = { id: `seg-${net}`, topic: "seguidores" as const, title: `Seguidores no ${net}`, href: "/analitica", source: "Analítica" };
    const versus = them === null ? "" : ` Os concorrentes cresceram ${n1(them)}% e a marca ${n1(rate)}%.`;
    const bars = before !== null && before > 0 && g >= 0 ? [{ label: "Últimos 30 dias", value: g, show: `+${n0(g)}` }, { label: "30 anteriores", value: before, show: `+${n0(before)}` }] : undefined;
    if (g < 0) add({ ...base, side: "atencao", text: `A conta perdeu **${many(-g, "seguidor", "seguidores")}** em 30 dias e está em ${n0(now)}.${versus}`, score: 0.6 + Math.min(0.6, -rate / 3) });
    else if (before !== null && before - g >= 10 && g <= before * 0.7) add({ ...base, side: "atencao", text: `O crescimento abrandou **${pc((1 - g / before) * 100)}**: ${n0(g)} novos em 30 dias, contra ${n0(before)} nos 30 anteriores.${versus}`, bars, score: 0.6 + (1 - g / before) * 0.5 });
    else if (before !== null && before > 0 && g - before >= 10 && g >= before * 1.3) add({ ...base, side: "bom", text: `O crescimento acelerou: **${n0(g)} novos** em 30 dias, contra ${n0(before)} nos 30 anteriores.${versus}`, bars, score: 0.6 + Math.min(0.5, (g / before - 1) / 3) });
    else if (them !== null && rate - them >= 1) add({ ...base, side: "bom", text: `A conta cresceu **${n1(rate)}%** em 30 dias; os concorrentes, ${n1(them)}%.`, bars: them > 0 ? [{ label: brand.name, value: rate, show: `${n1(rate)}%` }, { label: "Concorrentes", value: them, show: `${n1(them)}%` }] : undefined, score: 0.6 });
  }

  /* Face aos concorrentes */
  const bench = benchmark(db.competitors, db.competitor_posts, brand.id, from, today), me = bench.find((b) => b.self), others = bench.filter((b) => !b.self && b.posts >= 3);
  if (me && me.posts >= 3) {
    const rates = others.map((b) => b.rate).filter((r): r is number => r !== null);
    if (me.rate !== null && rates.length >= 2) {
      const r = median(rates), k = r > 0 ? me.rate / r : 1, bars = [{ label: brand.name, value: me.rate, show: `${n1(me.rate)}%` }, { label: "Concorrentes", value: r, show: `${n1(r)}%` }];
      const base = { id: "taxa", topic: "concorrentes" as const, title: "Interação face aos concorrentes", bars, href: "/concorrentes", source: "Concorrentes" };
      if (k >= 1.25) add({ ...base, side: "bom", text: `Cada publicação tem **${n1(me.rate)} interações** por cada 100 seguidores; nos ${n0(rates.length)} concorrentes, ${n1(r)}.`, score: 0.5 + Math.min(0.5, (k - 1) / 3) });
      else if (k <= 0.75) add({ ...base, side: "atencao", text: `Cada publicação tem só **${n1(me.rate)} interações** por cada 100 seguidores; nos ${n0(rates.length)} concorrentes, ${n1(r)}.`, score: 0.55 + (1 - k) * 0.6 });
    }
    const pace = others.length >= 2 ? median(others.map((b) => b.perWeek)) : 0;
    if (pace > 0 && me.perWeek / pace <= 0.7) add({ id: "ritmo", side: "atencao", topic: "concorrentes", title: "Ritmo de publicação", text: `A marca publica **${n1(me.perWeek)} vezes** por semana; os concorrentes, ${n1(pace)}.`, bars: [{ label: brand.name, value: me.perWeek, show: n1(me.perWeek) }, { label: "Concorrentes", value: pace, show: n1(pace) }], href: "/concorrentes", source: "Concorrentes", score: 0.45 + (1 - me.perWeek / pace) * 0.4 });
  }
  const rivalTags = data<TagsData>(db, `tags-rivals-${brand.id}`)?.tags ?? {}, since = new Date(Date.parse(`${today}T12:00:00Z`) - 90 * DAY).toISOString(), until = `${settled}T23:59:59Z`;
  const rivalSamples: Sample<Scored>[] = scorePosts(rivalAll).filter((s) => s.ratio > 0 && s.post.posted_at >= since && s.post.posted_at <= until).map((s) => ({ item: s, value: s.ratio, stratum: `${s.post.competitor_id}|${s.post.platform}`, traits: traitsOf({ format: BRAND_FORMAT[s.post.media_type] ?? s.post.media_type, caption: s.post.caption, tag: rivalTags[s.post.id], brandName: brand.name }) }));
  for (const f of findPatterns(rivalSamples).filter((x) => x.ratio > 1 && x.n >= 5 && !x.parts.some((p) => NOT_A_PATH.has(p.value)))) {
    const accounts = new Set(f.group.map((x) => x.item.post.competitor_id)).size;
    const known = ownSamples.filter((s) => f.parts.every((p) => s.traits[p.dim] !== undefined)), mine = known.filter((s) => f.parts.every((p) => s.traits[p.dim] === p.value));
    // Só é espaço por ocupar se a marca quase não o faz; e nunca se já se sabe que na marca fica aquém.
    if (accounts < 2 || known.length < 8 || mine.length / known.length > f.share / 2 || found.some((x) => x.ratio < 1 && x.key === f.key)) continue;
    const w = nameOf(f.parts, low);
    add({ id: `riv-${f.key}`, side: "atencao", topic: "concorrentes", title: `Por explorar: ${w.title[0].toLowerCase()}${w.title.slice(1)}`, text: `Em ${n0(accounts)} concorrentes, ${w.lead[0].toLowerCase()}${w.lead.slice(1)} rendem **${x1(f.ratio)}** o que rendem as restantes (${n0(f.n)} publicações). ${mine.length ? `A marca fez ${n0(mine.length)} em ${days} dias.` : `A marca não fez nenhuma em ${days} dias.`}`.replace("não fez nenhuma", w.male ? "não fez nenhum" : "não fez nenhuma"), next: "Testar com um tema da marca.", href: "/concorrentes?separador=conteudo", source: "Concorrentes", score: 0.3 + f.score });
  }

  /* Calendário */
  const ahead = planned.filter((p) => p.date <= addDays(today, 14)), pace = (within(live, addDays(today, -59), today).length / 60) * 14, soon = ahead.reduce((s, p) => s + Math.max(1, p.platforms.length), 0);
  if (pace >= 2 && soon < pace * 0.6) add({ id: "calendario", side: "atencao", topic: "calendario", title: "Calendário das próximas 2 semanas", text: `${soon ? `Há **${many(soon, "publicação planeada", "publicações planeadas")}**` : "Ainda **não há publicações planeadas**"}. Ao ritmo dos últimos 2 meses seriam ${n0(pace)}.`, next: soon ? "Preencher os dias em falta." : "Gerar o calendário a partir do que está a resultar.", bars: [{ label: "Planeadas", value: soon, show: n0(soon) }, { label: "Ritmo habitual", value: pace, show: n0(pace) }], href: "/calendario", source: "Calendário", score: 0.55 + (1 - soon / pace) * 0.4 });
  const pillar = planned.length >= 5 ? pillarHealth(brand, db.posts, parseDate(today)).filter((p) => p.target !== null && p.plannedShare !== null && Math.abs(p.plannedShare - p.target!) >= 15).sort((a, b) => Math.abs(b.plannedShare! - b.target!) - Math.abs(a.plannedShare! - a.target!))[0] : undefined;
  if (pillar) add({ id: `pilar-${pillar.name}`, side: "atencao", topic: "calendario", title: `Pilar ${pillar.name} ${pillar.plannedShare! < pillar.target! ? "abaixo" : "acima"} do previsto`, text: `Ocupa **${pc(pillar.plannedShare!)}** do calendário dos próximos 30 dias; a estratégia prevê ${pc(pillar.target!)}.`, bars: [{ label: "No calendário", value: pillar.plannedShare!, show: pc(pillar.plannedShare!) }, { label: "Na estratégia", value: pillar.target!, show: pc(pillar.target!) }], href: "/calendario", source: "Estratégia", score: 0.5 + Math.abs(pillar.plannedShare! - pillar.target!) / 100 });

  /* Público: perguntas dos comentários e avaliações do Google */
  const said = (commentsOf(db.insights, brand.id)?.comments ?? []).filter((c) => c.date);
  const social = said.filter((c) => c.platform !== "Google" && c.date.slice(0, 10) >= addDays(today, -89)), asked = social.filter((c) => c.text.includes("?"));
  const kinds = ASKS.map(([label, re]) => ({ label, l: asked.filter((c) => re.test(norm(c.text))) })).sort((a, b) => b.l.length - a.l.length)[0];
  if (social.length >= 10 && asked.length >= 4 && kinds.l.length >= 2) {
    const eg = clip(kinds.l[0].text.replace(/@[\p{L}\p{N}._]+/gu, ""), 64);
    add({ id: "perguntas", side: "atencao", topic: "publico", title: `O público pergunta ${kinds.label}`, text: `Há ${n0(asked.length)} perguntas nos comentários dos últimos 90 dias e **${n0(kinds.l.length)}** são sobre isto: “${eg}”`, next: "Responder numa publicação e fixá-la no perfil.", href: "/marca?tab=publico", source: "Público", score: 0.4 + Math.min(0.5, kinds.l.length / 20) });
  }
  const stars = said.filter((c) => c.platform === "Google" && typeof c.stars === "number" && c.date.slice(0, 10) >= addDays(today, -179)).map((c) => c.stars!), avg = stars.reduce((s, x) => s + x, 0) / Math.max(1, stars.length);
  if (stars.length >= 5 && (avg >= 4.5 || avg <= 4)) add({ id: "google", side: avg >= 4.5 ? "bom" : "atencao", topic: "publico", title: "Avaliações no Google", text: `As ${n0(stars.length)} avaliações dos últimos 6 meses têm **${n1(avg)} estrelas** em média.${avg <= 4 ? ` ${many(stars.filter((x) => x <= 2).length, "tem", "têm")} 2 ou menos.` : ""}`, next: avg >= 4.5 ? "Usar uma avaliação real numa publicação." : "Ler o que motivou as mais baixas.", href: "/marca?tab=publico", source: "Público", score: avg >= 4.5 ? 0.4 : 0.8 });

  /* Produtos do site que não aparecem */
  const recent = within(live, addDays(today, -89), today);
  if (catalog.length >= 4 && recent.length >= 8) {
    const missing = catalog.filter((p) => !recent.some((x) => mentions(p.name, `${x.title} ${x.caption}`, brand.name))), wanted = missing.filter((p) => social.some((c) => mentions(p.name, c.text, brand.name)));
    if (wanted.length || missing.length / catalog.length >= 0.5) add({ id: "produtos", side: "atencao", topic: "produtos", title: "Produtos por mostrar", text: `${missing.length === catalog.length ? `**Nenhum dos ${n0(catalog.length)} produtos** do site é referido` : `**${n0(missing.length)} dos ${n0(catalog.length)} produtos** do site não ${missing.length === 1 ? "é referido" : "são referidos"}`} pelo nome nas publicações dos últimos 90 dias${wanted.length ? `, e o público já fala ${wanted.length > 1 ? "de alguns nos comentários" : "de um deles nos comentários"}` : ""}.`, next: `Começar por ${list([...wanted, ...missing.filter((p) => !wanted.includes(p))].slice(0, 2).map((p) => clip(p.name, 36)))}.`, bars: [{ label: "Referidos", value: catalog.length - missing.length, show: n0(catalog.length - missing.length) }, { label: "No site", value: catalog.length, show: n0(catalog.length) }], href: "/marca?tab=produtos", source: "Marca", score: 0.4 + (missing.length / catalog.length) * 0.25 + (wanted.length ? 0.2 : 0) });
  }

  /* Procura no Google e a resposta da marca */
  const last60 = within(all.filter((p) => p.status === "Publicado"), addDays(today, -59), today), talks = (term: string, l: Post[]) => l.filter((p) => kwRegex(term).test(norm(`${p.title} ${p.caption}`))).length;
  for (const t of latest<TrendsRow>(db, brand.id, "trends")?.trends ?? []) {
    if (isSensitive(t.term) || last60.length < 4) continue;
    const d = demandChange(t.timeline ?? []), up = d ? change(d.now, d.before) : 0, said60 = talks(t.term, last60), next30 = talks(t.term, planned);
    const s = seasonOf(t.term, t.timeline ?? [], new Date(`${today}T12:00:00Z`)), peak = s && s.weeksToPeak > 0 && s.weeksToPeak <= 8 && (s.months[s.peak] ?? 0) > (s.months[s.low] ?? 0) * 1.5 ? s : null;
    const base = { topic: "procura" as const, href: "/tendencias", source: "Tendências" };
    if (d && d.now >= 10 && up >= 20) {
      const rise = `As pesquisas por “${t.term}” no Google subiram **${pc(up)}** nas últimas 4 semanas`;
      if (!said60 && !next30) add({ ...base, id: `proc-${t.term}`, side: "atencao", title: `Procura por ${low(t.term)} a subir`, text: `${rise} e a marca não falou do tema nos últimos 60 dias.`, next: "Publicar sobre o tema enquanto a procura está alta.", score: 0.5 + Math.min(0.4, up / 200) });
      else if (said60 >= 2) add({ ...base, id: `proc-${t.term}`, side: "bom", title: `Presença num tema em alta: ${low(t.term)}`, text: `${rise} e a marca já publicou ${n0(said60)} vezes sobre o tema em 60 dias.`, score: 0.4 + Math.min(0.3, up / 250) });
    } else if (peak && !next30) add({ ...base, id: `pico-${t.term}`, side: "atencao", title: `Preparar ${low(t.term)} para ${MONTHS[peak.peak]}`, text: `É o mês em que mais se pesquisa “${t.term}” no Google. Faltam **${many(peak.weeksToPeak, "semana", "semanas")}** e o calendário ainda não tem nada sobre o tema.`, score: 0.55 });
  }

  /* Auditoria: a mudança de maior impacto que continua por aplicar */
  const audit = brand.strat?.audit, state = brand.strat?.changes ?? {};
  const todo = (audit?.changes ?? []).filter((c) => c.impact === "alto" && state[c.id] !== "feito" && state[c.id] !== "depois").sort((a, b) => Number(state[b.id] === "aceite") - Number(state[a.id] === "aceite") || EFFORT[a.effort] - EFFORT[b.effort]);
  if (todo.length) {
    // O texto vem da auditoria: só passam frases sem números, porque aqui não há como os confirmar.
    const why = todo[0].why.split(/(?<=[.!?])\s+/).find((s) => !/\d/.test(s)) ?? "";
    if (!/\d/.test(todo[0].change)) add({ id: `aud-${todo[0].id}`, side: "atencao", topic: "auditoria", title: "Por aplicar da auditoria", text: `**${clip(todo[0].change, 110).replace(/\.$/, "")}.**${why ? ` ${clip(why, 110)}` : ""}`, next: todo.length > 1 ? `Mais ${many(todo.length - 1, "mudança de grande impacto", "mudanças de grande impacto")} por decidir ou aplicar.` : undefined, href: "/estrategia?passo=adaptar", source: "Auditoria", score: state[todo[0].id] === "aceite" ? 0.6 : 0.45 });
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
  const out: OverviewInsight[] = [], per = new Map<string, number>();
  for (const x of [...all].sort((a, b) => b.score - a.score)) {
    if (out.length >= PER_SIDE || (per.get(x.topic) ?? 0) >= (x.topic === "conteudo" ? 2 : 1)) continue;
    per.set(x.topic, (per.get(x.topic) ?? 0) + 1); out.push(x);
  }
  return out;
}
