/**
 * Insights da Visão geral (Cat, 24/12). Três partes, todas calculadas com o que está carregado, sem modelo e sem nada guardado:
 * - `facts`: pelo menos 5 factos curtos, de uma frase, sobre as redes da marca. Positivos e negativos alternados, nunca só negativos.
 * - `content`: que conteúdo rende mais ou menos na marca; `make`: o que produzir a seguir, cada proposta presa ao dado que a motiva.
 *   São reservas de até 9: a página mostra sempre 3 de cada, muda de 3 em cada dia e deixa ver as seguintes.
 * Só entram redes que a marca tem (`brandNets`): nem propostas, nem provas de outra rede.
 * Nunca avisos (calendário vazio, ritmo em falta): não são análise.
 *
 * Regras das contas:
 * - Conteúdo: 90 dias (180 com poucas publicações), sem os últimos 2 dias. Primeiro o que passa os testes (`insight-engine.ts`); só na falta
 *   disso, o melhor formato ou tema "até agora", com o número de publicações e a indicação de que falta confirmar.
 * - Passatempos e sorteios ficam fora das contas de conteúdo e nunca são exemplo: somam participações, não interesse pelo conteúdo. Na
 *   evolução contam, mas quando são eles a explicar a diferença isso é dito.
 * - Uma publicação sem gostos recolhidos não vale zero (`counted`), e um zero numa conta que costuma ter interações é falta de recolha.
 * - Nunca os nomes internos das classificações. As pesquisas do Google dizem o assunto, nunca a frase da peça.
 */
import type { Brand, CompetitorPost, Post } from "./types";
import type { PlanDb } from "./plan-facts";
import { addDays, parseDate } from "./format";
import { interactionsOf } from "./analytics";
import { hasResults, num } from "./metrics";
import { brandNets } from "./brand-nets";
import { benchmark } from "./analytics-overview";
import { publicAsPosts } from "./public-posts";
import { median } from "./strategy";
import { firstLine, normTag, NO_IMAGE, tagLookup, TAGS_ID, type PostTags, type TagsData } from "./content-shared";
import { scorePosts, type Scored } from "./outliers";
import { isRival } from "./handles";
import { BRAND_FORMAT } from "./overview";
import { ctaOf, lengthOf } from "./post-analysis";
import { mentions } from "./products-shared";
import { voiceData } from "./voice-shared";
import { aboutBrand } from "./feedback-fit-shared";
import { RIVAL_IDEAS_ID, type RivalIdeasData } from "./rival-ideas-shared";
import { isNicheText, looksPT, nicheStems, radarWindow } from "./radar-shared";
import { ageDays, demandChange, isSensitive, MONTHS, seasonOf } from "./trend-signals";
import { withoutTags } from "./copy-profile";
import { activeKw, kwFamilies, kwRegex, norm } from "./keywords-shared";
import type { TrendsRow } from "./conclusions";
import { findPatterns, YES, type Sample, type TraitDim, type Traits } from "./insight-engine";

/** A publicação ou o vídeo real que se vê ao lado do ponto. */
export interface InsightPost { id: string; quote: string; net: string; url: string; post?: Post; cover?: string }
export interface OverviewInsight {
  id: string;
  title: string;
  /** Uma linha com os dados; o que está entre ** é o número a destacar. */
  text: string;
  /** Em que se baseia: segue com a ideia guardada e aparece ao passar por cima. */
  basis: string;
  post?: InsightPost;
  /** Rende menos do que o resto. */
  down?: boolean;
  /** Formato proposto, nas ideias a produzir. */
  format?: string;
  href: string;
  /** De onde vem o dado. */
  source: string;
  score: number;
}
interface Candidate extends OverviewInsight { kind: string; /** Assunto, para não propor duas vezes o mesmo produto. */ about: string }
/** Um facto numa frase. `tone`: 1 bom, -1 a precisar de atenção, 0 neutro. */
export interface Fact { id: string; title: string; tone: 1 | 0 | -1; /** O que o explica: aparece ao passar por cima. */ why?: string; href: string; about: string; score: number }
export interface OverviewReading { facts: Fact[]; content: OverviewInsight[]; make: OverviewInsight[]; read: { own: number; rivals: number; days: number } }

/** Quantos se veem de cada vez e quantos ficam em reserva. */
export const PER_PAGE = 3;
const POOL = 9, MIN_FACTS = 5, MAX_FACTS = 6;
const DEAD = ["Rejeitado", "Publicado"];
const DAY = 86400000;
/** Passatempos e sorteios: somam participações, não dizem nada sobre o conteúdo. */
export const GIVEAWAY = /\b(passatempos?|sorteios?|sortear|giveaways?|habilit(a|e|em)-(te|se)|vencedor(a|es|as)?)\b/i;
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
/** O que descreve o tipo de conteúdo. O tamanho da legenda ou a chamada à ação são forma, e ficam na Analítica. */
const KIND = new Set<TraitDim>(["format", "subject", "goal", "image", "people", "hook", "family"]);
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

/* ---------- Leitura ---------- */

/** Do que falam as perguntas dos comentários, igual para qualquer marca (texto sem acentos), e o que produzir para lhes responder. */
const ASKS: [string, RegExp][] = [
  ["Mostrar onde se compra", /\b(onde (se )?(compr|encontr|vend|posso|ha|arranj)|a venda|loja|lojas|supermercado)/], ["Publicar os preços", /\b(preco|precos|quanto custa|custa|valor|quanto e|quanto fica)\b/],
  ["Explicar as entregas", /\b(entrega|entregas|enviam|envio|envios|portes|mandam)\b/], ["Publicar os horários", /\b(horario|horarios|abertos?|abrem|fecham|que horas)\b/],
  ["Ensinar como se prepara", /\b(como (se )?(faz|fazem|prepara|usa|conserva|coze|corta)|receita)\b/], ["Explicar o que leva o produto", /\b(ingredientes|gluten|lactose|vegan|alergi|contem|material|tamanho|tamanhos)/],
];
/** O nome de um formato no singular, para uma proposta. */
const ONE: Record<string, string> = { "Imagem única": "Publicação", TikTok: "Vídeo" };

export function overviewReading(brand: Brand, db: PlanDb, today: string): OverviewReading {
  const all = [...db.posts.filter((p) => p.brand_id === brand.id), ...publicAsPosts(db.competitor_posts, brand.id, db.posts)];
  const published = all.filter((p) => p.status === "Publicado" && p.date && p.date <= today);
  const read = published.filter((p) => hasResults(p) && counted(p));
  const has = brandNets(brand, db), nets = [...new Set(read.map((p) => p.platforms[0]))].filter((n) => n && (!has.length || has.includes(n)));
  // Numa conta que costuma ter interações, um zero é um número que ainda não foi recolhido.
  const usual = new Map(nets.map((net) => [net, median(read.filter((p) => p.platforms[0] === net).map(interactionsOf))]));
  const live = read.filter((p) => nets.includes(p.platforms[0])).filter((p) => interactionsOf(p) > 0 || (usual.get(p.platforms[0]) ?? 0) < 5);
  const within = (l: Post[], from: string, to: string) => l.filter((p) => p.date >= from && p.date <= to);
  const covers = voiceData(db.insights, brand.id)?.covers ?? {}, tagOf = tagLookup(data<TagsData>(db, TAGS_ID(brand.id)), db.competitor_posts);
  const isPrize = (p: Post) => GIVEAWAY.test(`${p.title} ${p.caption} ${covers[p.id] ?? ""}`);
  const settled = addDays(today, -2), fair = live.filter((p) => !isPrize(p));
  const d90 = within(fair, addDays(today, -89), settled), days = d90.length >= 24 ? 90 : 180;
  const own = days === 90 ? d90 : within(fair, addDays(today, -179), settled);
  const rivals = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)), rivalIds = new Set(rivals.map((c) => c.id));
  const rivalAll = db.competitor_posts.filter((p) => rivalIds.has(p.competitor_id) && counted(p) && (!has.length || has.includes(p.platform))), rivalName = new Map(rivals.map((c) => [c.id, c.name.normalize("NFKC")]));
  const quoteOf = (text: string) => clip(firstLine(text), 90);
  const proof = (p: Post): InsightPost => ({ id: p.id, quote: quoteOf(p.caption) || clip(p.title, 90) || p.format, net: p.platforms[0], url: db.posts.some((x) => x.id === p.id) ? `/publicacao/${p.id}` : p.url || "/analitica", post: p });
  const low = lowerer(brand, own.map((p) => p.caption));
  const catalog = brand.strat?.catalog?.items ?? [];
  const planned = db.posts.filter((p) => p.brand_id === brand.id && p.date > today && p.date <= addDays(today, 30) && !DEAD.includes(p.status));

  /* O que o conteúdo da marca mostra */
  const families = voiceData(db.insights, brand.id)?.book?.families ?? [], familyOf = new Map(families.flatMap((f) => f.posts.map((id) => [id, f.name] as const)));
  const half = addDays(today, -Math.round(days / 2));
  const ownSamples: Sample<Post>[] = nets.flatMap((net) => {
    const l = own.filter((p) => p.platforms[0] === net), base = median(l.map(interactionsOf));
    return base > 0 ? l.map((p) => ({ item: p, value: interactionsOf(p) / base, stratum: `${net}|${p.date >= half ? 1 : 0}`, traits: traitsOf({ format: p.format, caption: p.caption, tag: tagOf(p), family: familyOf.size ? familyOf.get(p.id) : undefined, products: catalog, brandName: brand.name }) })) : [];
  });
  type Group = { group: Sample<Post>[]; rest: Sample<Post>[]; ratio: number };
  /** Os valores por publicação na rede com mais publicações do grupo, desde que digam o mesmo que o teste e a diferença não seja de meia dúzia de interações. */
  const perPost = (f: Group, min = 1.25) => {
    const pick = (l: Sample<Post>[], net: string) => l.filter((x) => x.item.platforms[0] === net).map((x) => interactionsOf(x.item));
    const net = [...nets].sort((a, b) => pick(f.group, b).length - pick(f.group, a).length)[0], a = pick(f.group, net), b = pick(f.rest, net);
    if (a.length < 3 || b.length < 3) return null;
    const now = median(a), rest = median(b), k = rest > 0 ? now / rest : 0;
    return (f.ratio > 1 ? k >= min : k > 0 && k <= 0.8) && Math.abs(now - rest) >= 5 ? { net, now, rest, k, n: a.length, others: b.length, dates: [...f.group, ...f.rest].filter((x) => x.item.platforms[0] === net).map((x) => x.item.date) } : null;
  };
  const shown = new Set<Post>();
  const point = (id: string, title: string, f: Group & { firm: boolean }, v: NonNullable<ReturnType<typeof perPost>>, score: number): OverviewInsight & { items: Set<Post> } => {
    const l = f.group.filter((x) => x.item.platforms[0] === v.net).map((x) => x.item).sort((a, b) => interactionsOf(b) - interactionsOf(a));
    // Quando rende menos, mostra-se uma publicação típica do grupo, não a pior. A mesma publicação não serve de exemplo a dois pontos.
    const order = f.ratio > 1 ? l : l.slice(Math.floor(l.length / 2)), eg = order.find((p) => !shown.has(p)) ?? order[0];
    shown.add(eg);
    return {
      id, title, text: `**${n0(v.now)} interações** por publicação, contra ${n0(v.rest)} nas outras (${many(v.n, "publicação", "publicações")}${f.firm ? "" : ", por confirmar"}).`, basis: `${many(v.n, "publicação destas", "publicações destas")} e ${n0(v.others)} para comparar, no ${v.net}, ${span(v.dates)}, sem passatempos`,
      post: proof(eg), down: f.ratio < 1 || undefined, href: "/analitica", source: "Analítica", score, items: new Set(f.group.map((x) => x.item)),
    };
  };
  const found = findPatterns(ownSamples), content: ReturnType<typeof point>[] = [];
  let bestFormat = "";
  /** Quase as mesmas publicações de um ponto que já lá está: diria o mesmo duas vezes. */
  const told = (l: Sample<Post>[]) => content.some((x) => l.filter((s) => x.items.has(s.item)).length / l.length > 0.55);
  for (const f of found.filter((x) => x.parts.every((p) => clear(p) && KIND.has(p.dim)) && !x.parts.some((p) => NOT_A_PATH.has(p.value)))) {
    const v = perPost(f), up = f.ratio > 1;
    // O que já é a maior parte das publicações não é uma descoberta: é o que a marca faz.
    if (!v || (up && f.share > 0.6) || (!up && !f.firm && v.n < 5) || told(f.group) || content.filter((x) => !!x.down === !up).length >= (up ? 6 : 3)) continue;
    const fmt = f.parts.find((p) => p.dim === "format")?.value;
    if (up && fmt && !bestFormat) bestFormat = fmt;
    content.push(point(`con-${f.key}`, `${nameOf(f.parts, low).lead} renderam ${gap(v.k)}`, f, v, f.score));
  }
  // O melhor tema, formato, objetivo, imagem e abertura até agora: factos sobre estas publicações, ditos como tal.
  for (const [dim, label] of [["subject", "o tema"], ["format", "o formato"], ["goal", "o conteúdo"], ["image", "a imagem"], ["hook", "a abertura"]] as [TraitDim, string][]) {
    const known = ownSamples.filter((s) => s.traits[dim]), values = [...new Set(known.map((s) => s.traits[dim]!))];
    const groups = values.map((value) => { const group = known.filter((s) => s.traits[dim] === value), rest = known.filter((s) => s.traits[dim] !== value); return { value, group, rest, ratio: median(group.map((x) => x.value)) / (median(rest.map((x) => x.value)) || 1), firm: false }; }).filter((g) => g.group.length >= 3).sort((a, b) => b.ratio - a.ratio);
    const g = groups[0];
    if (!g || groups.length < 2 || NOT_A_PATH.has(g.value) || !clear({ dim, value: g.value }) || g.group.length / known.length > 0.6 || g.ratio < 1.15) continue;
    const top = [...g.group].sort((a, b) => b.value - a.value), v = perPost(g, 1.15);
    if (!v || median(top.slice(1).map((x) => x.value)) / (median(g.rest.map((x) => x.value)) || 1) < 1.05 || told(g.group)) continue;
    if (dim === "format" && !bestFormat) bestFormat = g.value;
    const name = dim === "subject" ? cap(g.value) : dim === "format" ? FORMAT[g.value]?.[1] ?? g.value : WORDS[dim]?.[g.value]?.[1] ?? g.value;
    content.push(point(`ate-${dim}`, `${name}: ${label} com mais interações`, g, v, 0.1));
  }
  // As publicações que passaram o habitual da sua rede: há sempre exemplos reais para completar a lista.
  const stars = [...ownSamples].sort((a, b) => b.value - a.value).filter((x, i, l) => l.findIndex((y) => firstLine(y.item.caption) === firstLine(x.item.caption)) === i).slice(0, 8);
  for (const x of stars) {
    if (content.length >= POOL || shown.has(x.item) || (x.value < 1.1 && content.length >= PER_PAGE)) continue;
    const p = x.item, net = p.platforms[0], v = interactionsOf(p), angle = tagOf(p)?.angle?.trim() ?? "", eg = proof(p);
    shown.add(p);
    content.push({ id: `pub-${p.id}`, title: x.value >= 1.3 ? `“${clip(eg.quote, 48)}” teve ${x1(x.value)} o habitual` : `“${clip(eg.quote, 48)}” somou ${many(v, "interação", "interações")}`, text: `${x.value >= 1.3 ? `**${many(v, "interação", "interações")}** no ${net}, a ${dm(p.date)}` : `No ${net}, a ${dm(p.date)} O habitual são **${n0(v / x.value)}**.`}${angle && !/\d/.test(angle) ? ` ${cap(clip(angle, 90)).replace(/\.$/, "")}.` : ""}`, basis: `O habitual no ${net} são ${n0(v / x.value)} interações por publicação, em ${days} dias, sem passatempos`, post: eg, href: "/analitica", source: "Analítica", score: 0, items: new Set() });
  }

  /* O que produzir a seguir */
  const make: Candidate[] = [];
  const stems = nicheStems([...activeKw(brand, ["nucleo", "nicho"]), ...catalog.map((p) => p.name)]), niche = (t: string) => !stems.length || isNicheText(t, stems);
  const last90 = within(published, addDays(today, -89), today), talks = (term: string, l: Post[]) => l.filter((p) => kwRegex(term).test(norm(`${p.title} ${p.caption} ${covers[p.id] ?? ""}`))).length;
  /** O que a marca já fez sobre o assunto: é o outro lado de cada proposta. */
  const coverage = (term: string) => { const n = talks(term, last90); return n ? `A marca publicou ${n === 1 ? "uma vez" : `${n0(n)} vezes`} sobre isto em 90 dias.` : "A marca não refere o tema há 90 dias."; };
  const shape = bestFormat || "Imagem única", asFormat = (f: string) => ONE[f] ?? f;
  /** Com pouca cobertura vale mais; com o assunto já planeado, a proposta não faz falta. */
  const room = (term: string) => (last90.length < 4 || talks(term, planned) ? 0 : 1 / (1 + talks(term, last90) / 3));
  const trends = latest<TrendsRow>(db, brand.id, "trends")?.trends ?? [], radar = radarWindow(db.insights.filter((i) => i.brand_id === brand.id && i.kind === "radar"), 30, Date.parse(`${today}T23:59:59Z`));
  const google = { href: "/tendencias", source: "Google" };
  for (const t of trends) {
    const r = room(t.term);
    if (isSensitive(t.term) || !r) continue;
    const d = demandChange(t.timeline ?? []), up = d ? change(d.now, d.before) : 0, basis = `Google Trends e ${n0(last90.length)} publicações da marca em 90 dias`;
    const s = seasonOf(t.term, t.timeline ?? [], new Date(`${today}T12:00:00Z`));
    if (d && d.now >= 10 && up >= 20) make.push({ ...google, kind: "procura", about: t.term, id: `proc-${t.term}`, title: `${asFormat(shape)} sobre ${low(t.term)}`, format: shape, text: `As pesquisas no Google subiram **${pc(up)}** em 4 semanas. ${coverage(t.term)}`, basis, score: (0.8 + Math.min(0.5, up / 200)) * r });
    else if (s && s.weeksToPeak > 0 && s.weeksToPeak <= 8 && (s.months[s.peak] ?? 0) > (s.months[s.low] ?? 0) * 1.5) make.push({ ...google, kind: "procura", about: t.term, id: `pico-${t.term}`, title: `${asFormat(shape)} sobre ${low(t.term)}, para ${MONTHS[s.peak]}`, format: shape, text: `É o mês em que mais se pesquisa isto no Google e faltam **${many(s.weeksToPeak, "semana", "semanas")}**. ${coverage(t.term)}`, basis, score: 0.75 * r });
  }
  const nameByTag = new Map((radar?.networks ?? []).map((n) => [n.tag, n.k]));
  const seen = (age: number | null) => age !== null && age <= 60;
  if (has.includes("TikTok")) for (const { tag, videos } of radar?.tiktok?.keyword ?? []) {
    const k = nameByTag.get(tag), best = videos.filter((v) => (v.views ?? 0) >= 10000 && seen(ageDays(v.date)) && looksPT(v.caption) && !isSensitive(v.caption) && !GIVEAWAY.test(v.caption)).sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0];
    if (!k || !best || !room(k)) continue;
    make.push({ kind: "rede", about: k, id: `tt-${tag}`, title: `Vídeo curto sobre ${low(k)}`, format: "Reel", text: `Um vídeo com #${tag} chegou às **${n0(best.views!)} visualizações** no TikTok. ${coverage(k)}`, basis: `Vídeos com #${tag} recolhidos nas Tendências, dos últimos 60 dias`, post: { id: best.url, quote: quoteOf(best.caption) || `#${tag}`, net: "TikTok", url: best.url, cover: best.cover || undefined }, href: "/tendencias", source: "TikTok", score: (0.55 + Math.min(0.4, Math.log10(best.views! / 10000) / 4)) * room(k) });
  }
  if (has.includes("Instagram")) for (const { tag, posts } of radar?.instagram?.tags ?? []) {
    const k = nameByTag.get(tag), best = posts.filter((p) => num(p.likes) >= 200 && seen(ageDays(p.date)) && looksPT(p.caption) && !isSensitive(p.caption) && !GIVEAWAY.test(p.caption)).sort((a, b) => num(b.likes) - num(a.likes))[0];
    if (!k || !best || !room(k)) continue;
    make.push({ kind: "rede", about: k, id: `ig-${tag}`, title: `${asFormat(shape)} sobre ${low(k)}`, format: shape, text: `Uma publicação com #${tag} chegou aos **${n0(num(best.likes))} gostos** no Instagram. ${coverage(k)}`, basis: `Publicações com #${tag} recolhidas nas Tendências, dos últimos 60 dias`, post: { id: best.url, quote: quoteOf(best.caption) || `#${tag}`, net: "Instagram", url: best.url, cover: best.image || undefined }, href: "/tendencias", source: "Instagram", score: (0.5 + Math.min(0.35, Math.log10(num(best.likes) / 200) / 4)) * room(k) });
  }
  for (const n of radar?.networks ?? []) for (const q of n.google?.questions ?? []) {
    if (isSensitive(q) || GIVEAWAY.test(q) || !niche(q) || talks(q.replace(/^(como|qual|quais|quando|quanto|quanta|onde|porqu[eê]|o que|que)\s+(se\s+|[eé]\s+)?/i, "").replace(/\?$/, ""), [...last90, ...planned])) continue;
    make.push({ ...google, kind: "pergunta", about: n.k, id: `perg-${q}`, title: `Responder a “${clip(q.replace(/\?$/, ""), 60)}”`, format: shape, text: "É uma pesquisa feita no Google a que **a marca não respondeu** em 90 dias.", basis: "Perguntas do Google recolhidas nas Tendências. É o assunto da publicação; a frase da peça escreve-se no tom da marca", score: 0.45 });
    break;
  }
  const said = aboutBrand(db.insights, brand).filter((c) => c.date && c.platform !== "Google" && c.date.slice(0, 10) >= addDays(today, -89)), asked = said.filter((c) => c.text.includes("?"));
  const kinds = ASKS.map(([label, re]) => ({ label, l: asked.filter((c) => re.test(norm(c.text))) })).sort((a, b) => b.l.length - a.l.length)[0];
  if (said.length >= 10 && asked.length >= 4 && kinds.l.length >= 3) make.push({ kind: "publico", about: kinds.label, id: "perguntas", title: kinds.label, text: `**${n0(kinds.l.length)} das ${n0(asked.length)} perguntas** nos comentários são sobre isto. Por exemplo: “${clip(kinds.l[0].text.replace(/@[\p{L}\p{N}._]+/gu, ""), 60)}”`, basis: `${n0(said.length)} comentários dos últimos 90 dias`, href: "/marca?tab=publico", source: "Comentários", score: 0.6 + Math.min(0.4, kinds.l.length / 20) });
  const wanted = last90.length >= 8 ? catalog.map((p) => ({ p, n: said.filter((c) => mentions(p.name, c.text, brand.name)).length })).filter((x) => x.n >= 2 && ![...last90, ...planned].some((y) => mentions(x.p.name, `${y.title} ${y.caption}`, brand.name))).sort((a, b) => b.n - a.n)[0] : undefined;
  if (wanted) make.push({ kind: "publico", about: wanted.p.name, id: `prod-${wanted.p.id}`, title: `${asFormat(shape)} sobre ${clip(wanted.p.name, 50)}`, format: shape, text: `O público fala dele em **${n0(wanted.n)} comentários**. A marca não o refere pelo nome há 90 dias.`, basis: `${n0(said.length)} comentários e ${n0(last90.length)} legendas dos últimos 90 dias`, href: "/marca?tab=publico", source: "Comentários", score: 0.7 });
  const silent = (name: string) => last90.length >= 4 && ![...last90, ...planned].some((y) => mentions(name, `${y.title} ${y.caption}`, brand.name));
  for (const p of catalog.filter((x) => silent(x.name)).slice(0, 4)) make.push({ kind: "produto", about: p.name, id: `site-${p.id}`, title: `${asFormat(shape)} sobre ${clip(p.name, 50)}`, format: shape, text: "Está à venda no site e **a marca não o refere** há 90 dias.", basis: `${n0(last90.length)} legendas dos últimos 90 dias, comparadas com os produtos do site`, href: "/marca?tab=produtos", source: "Site", score: 0.35 });
  for (const k of activeKw(brand, ["nucleo"]).filter((x) => room(x) === 1).slice(0, 4)) make.push({ ...google, kind: "tema", about: k, id: `kw-${k}`, title: `${asFormat(shape)} sobre ${low(k)}`, format: shape, text: "É uma palavra-chave da marca **sem publicações** em 90 dias.", basis: `${n0(last90.length)} publicações dos últimos 90 dias`, score: 0.3 });
  for (const x of stars.slice(0, 6).filter((y, i) => y.value >= 1.3 || i < 2)) {
    const p = x.item, subject = normTag(tagOf(p) ?? ({} as PostTags)).subject, eg = proof(p);
    make.push({ kind: "repetir", about: subject || eg.quote, id: `rep-${p.id}`, title: subject ? `Mais uma publicação sobre ${low(subject)}` : `Uma continuação de “${clip(eg.quote, 44)}”`, format: p.format, text: `${x.value >= 1.3 ? `${subject ? "Uma das anteriores" : "Essa publicação"} teve **${x1(x.value)}** o habitual` : `${subject ? "Uma das anteriores" : "Essa publicação"} somou **${many(interactionsOf(p), "interação", "interações")}**`} no ${p.platforms[0]}.`, basis: `Publicação de ${dm(p.date)} “${eg.quote}”`, post: eg, href: "/analitica", source: "Analítica", score: 0.25 + Math.min(0.2, (x.value - 1) / 20) });
  }

  /* O que resulta nos concorrentes e a marca quase não faz */
  const rivalTags = data<TagsData>(db, `tags-rivals-${brand.id}`)?.tags ?? {}, since = new Date(Date.parse(`${today}T12:00:00Z`) - 90 * DAY).toISOString(), until = `${settled}T23:59:59Z`;
  const rivalSamples: Sample<Scored>[] = scorePosts(rivalAll).filter((s) => s.ratio > 0 && s.post.posted_at >= since && s.post.posted_at <= until && !GIVEAWAY.test(s.post.caption)).map((s) => ({ item: s, value: s.ratio, stratum: `${s.post.competitor_id}|${s.post.platform}`, traits: traitsOf({ format: BRAND_FORMAT[s.post.media_type] ?? s.post.media_type, caption: s.post.caption, tag: rivalTags[s.post.id], brandName: brand.name }) }));
  const written = data<RivalIdeasData>(db, RIVAL_IDEAS_ID(brand.id));
  for (const f of findPatterns(rivalSamples).filter((x) => x.ratio > 1 && x.n >= 5 && x.parts.every((p) => clear(p) && !NOT_A_PATH.has(p.value)))) {
    const who = [...new Set(f.group.map((x) => x.item.post.competitor_id))];
    const known = ownSamples.filter((s) => f.parts.every((p) => s.traits[p.dim] !== undefined)), mine = known.filter((s) => f.parts.every((p) => s.traits[p.dim] === p.value));
    // Só é espaço por ocupar se a marca quase não o faz; e nunca se já se sabe que na marca fica aquém.
    if (who.length < 2 || known.length < 8 || mine.length / known.length > f.share / 2 || found.some((x) => x.ratio < 1 && x.key === f.key)) continue;
    const w = nameOf(f.parts, low), best = [...f.group].sort((a, b) => b.value - a.value)[0].item.post, fmt = f.parts.find((p) => p.dim === "format")?.value;
    // A publicação já escrita em Concorrentes para este mesmo traço, no tom da marca, é mais concreta do que o nome do traço.
    const idea = f.parts.length === 1 && written?.voice ? Object.entries(written.ideas).find(([id]) => id.endsWith(`${f.parts[0].dim}:${f.parts[0].value}`))?.[1] : undefined;
    make.push({ kind: "concorrentes", about: idea?.theme ?? f.key, id: `riv-${f.key}`, title: `Mais ${w.lead.replace(/^(As|Os) /, "")}`, format: fmt, text: `Nos concorrentes renderam **${gap(f.ratio)}**. ${mine.length ? `A marca só fez ${n0(mine.length)} em ${days} dias.` : `A marca não fez ${w.male ? "nenhum" : "nenhuma"} em ${days} dias.`}${idea ? ` Por exemplo: “${clip(idea.title, 70)}”` : ""}`, basis: `${n0(f.n)} publicações de ${names(who.map((id) => rivalName.get(id) ?? "um concorrente"))}, em 90 dias`, post: { id: best.id, quote: quoteOf(best.caption) || best.media_type, net: best.platform, url: best.url || "/concorrentes", cover: best.media_url || undefined }, href: "/concorrentes?separador=oportunidades", source: "Concorrentes", score: 0.5 + f.score });
  }

  return { facts: balance(facts()), content: mix(content).map(({ items: _, ...x }) => x), make: spread(make), read: { own: own.length, rivals: rivalSamples.length, days } };

  /** Os factos possíveis: 30 dias face aos 30 anteriores em cada rede, seguidores, concorrentes, avaliações e procura no Google. */
  function facts(): Fact[] {
    const out: Fact[] = [], add = (about: string, tone: Fact["tone"], score: number, title: string, why?: string, href = "/analitica") => out.push({ id: `${about}-${out.length}`, about, tone, score, title, why, href });
    const from = addDays(today, -29), pTo = addDays(from, -1), pFrom = addDays(from, -30), sum = (l: Post[]) => l.reduce((s, p) => s + interactionsOf(p), 0);
    const sign = (x: number) => (x < 0 ? -1 : 1), word = (x: number, m = false) => (x < 0 ? "desceram" : "subiram") + ` ${pc(Math.abs(x))}${m ? "" : " em 30 dias"}`;
    const strip = (x: Post[]) => x.filter((p) => !isPrize(p));
    for (const net of nets) {
      const l = live.filter((p) => p.platforms[0] === net), cur = within(l, from, today), prev = within(l, pFrom, pTo), mid = median(within(strip(l), addDays(today, -89), today).map(interactionsOf));
      const best = [...strip(cur)].sort((a, b) => interactionsOf(b) - interactionsOf(a))[0];
      if (best && mid > 0 && interactionsOf(best) >= mid * 1.5) add(`melhor-${net}`, 1, 0.7, `Uma publicação no ${net} teve ${x1(interactionsOf(best) / mid)} as interações habituais`, `“${quoteOf(best.caption)}”, ${n0(interactionsOf(best))} interações`);
      // Sem história completa dos dois períodos, ou com muitos números em falta, a comparação seria falsa.
      const gone = (a: string, b: string, n: number) => 1 - n / Math.max(1, within(published, a, b).filter((p) => p.platforms[0] === net).length);
      if (cur.length < 3 || prev.length < 3 || !l.some((p) => p.date <= pFrom) || gone(from, today, cur.length) > 0.2 || gone(pFrom, pTo, prev.length) > 0.2) continue;
      const I = change(sum(cur), sum(prev)), a = strip(cur), b = strip(prev), J = a.length >= 3 && b.length >= 3 && a.length + b.length < cur.length + prev.length ? change(sum(a), sum(b)) : null;
      const each = change(median(a.map(interactionsOf)), median(b.map(interactionsOf))), totals = `De ${n0(sum(prev))} para ${n0(sum(cur))}, com ${n0(prev.length)} e ${n0(cur.length)} publicações`;
      if (Math.abs(I) >= 5) add(`inter-${net}`, sign(I), 1 + Math.min(1, Math.abs(I) / 100), `As interações no ${net} ${word(I)}`, totals);
      // Quando um passatempo muda a leitura, diz-se o que aconteceu ao resto.
      if (J !== null && Math.abs(J - I) >= 15 && Math.abs(J) >= 5) add(`cada-${net}`, sign(J), 1.2, `Sem os passatempos, as interações no ${net} ${word(J)}`, `De ${n0(sum(b))} para ${n0(sum(a))}`);
      if (a.length >= 3 && b.length >= 3 && Math.abs(each) >= 8) add(`cada-${net}`, sign(each), 0.8 + Math.min(0.6, Math.abs(each) / 100), `Cada publicação no ${net} rende ${each < 0 ? "menos" : "mais"} ${pc(Math.abs(each))} do que no mês anterior`, `${n0(median(a.map(interactionsOf)))} interações, em vez de ${n0(median(b.map(interactionsOf)))}, sem passatempos`);
      const talk = (x: Post[]) => x.reduce((s, p) => s + num(p.comments), 0), C = change(talk(a), talk(b));
      if (talk(b) >= 10 && Math.abs(C) >= 10) add(`coment-${net}`, sign(C), 0.6 + Math.min(0.4, Math.abs(C) / 150), `Os comentários no ${net} ${word(C)}`, `De ${n0(talk(b))} para ${n0(talk(a))}, sem passatempos`);
      const seenBy = (x: Post[]) => x.filter((p) => num(p.views) > 0).map((p) => num(p.views)), va = seenBy(cur), vb = seenBy(prev), V = change(median(va), median(vb));
      if (va.length >= 3 && vb.length >= 3 && Math.abs(V) >= 10) add(`vis-${net}`, sign(V), 0.6 + Math.min(0.4, Math.abs(V) / 150), `As visualizações por vídeo no ${net} ${word(V)}`, `De ${n0(median(vb))} para ${n0(median(va))}`);
      const moves = rivals.flatMap((c) => { const day = (x: string, y: string) => rivalAll.filter((p) => p.competitor_id === c.id && p.platform === net && p.posted_at.slice(0, 10) >= x && p.posted_at.slice(0, 10) <= y).map((p) => num(p.likes) + num(p.comments) + num(p.shares)), now = day(from, today), old = day(pFrom, pTo); return now.length >= 3 && old.length >= 3 && median(old) > 0 ? [change(median(now), median(old))] : []; });
      if (moves.length >= 2 && Math.abs(median(moves)) >= 10) add(`setor-${net}`, 0, 0.4, `Nos concorrentes, cada publicação no ${net} rende ${median(moves) < 0 ? "menos" : "mais"} ${pc(Math.abs(median(moves)))} do que no mês anterior`, `Mediana de ${n0(moves.length)} contas`, "/concorrentes");
    }
    for (const net of has) {
      const rows = db.stats.filter((s) => s.brand_id === brand.id && s.platform === net && s.followers > 0 && s.date <= today && s.date >= addDays(today, -36)).sort((a, b) => a.date.localeCompare(b.date)), last = rows.at(-1);
      if (!last || last.date < addDays(today, -6)) continue;
      const first = rows.filter((s) => s.date <= addDays(today, -30)).at(-1) ?? rows[0], g = last.followers - first.followers, span = Math.round((Date.parse(last.date) - Date.parse(first.date)) / DAY);
      if (span >= 5 && g) add(`seg-${net}`, sign(g), 0.9, `O ${net} ${g > 0 ? "ganhou" : "perdeu"} ${many(Math.abs(g), "seguidor", "seguidores")} em ${span} dias`, `De ${n0(first.followers)} para ${n0(last.followers)}`);
    }
    const bench = has.includes("Instagram") ? benchmark(db.competitors, db.competitor_posts.filter(counted), brand.id, from, today, "Instagram") : [], me = bench.find((b) => b.self), rated = bench.filter((b) => !b.self && b.posts >= 3 && b.rate !== null);
    if (me && me.posts >= 3 && me.rate !== null && rated.length >= 2) {
      const r = median(rated.map((b) => b.rate!)), k = r > 0 ? me.rate / r : 1;
      if (k >= 1.15 || k <= 0.85) add("taxa", k > 1 ? 1 : -1, 0.75, `No Instagram, a marca tem ${n1(me.rate)} interações por cada 100 seguidores, contra ${n1(r)} nos concorrentes`, `Média por publicação, em 30 dias, com ${names(rated.map((b) => b.name.normalize("NFKC")))}`, "/concorrentes");
    }
    const reviews = aboutBrand(db.insights, brand).filter((c) => c.platform === "Google" && typeof c.stars === "number").map((c) => c.stars!), avg = reviews.reduce((s, x) => s + x, 0) / Math.max(1, reviews.length);
    if (reviews.length >= 5) add("google", avg >= 4.2 ? 1 : avg <= 3.7 ? -1 : 0, 0.6, `${n1(avg)} estrelas em média nas ${n0(reviews.length)} avaliações do Google recolhidas`, undefined, "/marca?tab=publico");
    for (const t of trends) {
      const d = demandChange(t.timeline ?? []), up = d ? change(d.now, d.before) : 0;
      if (d && d.now >= 10 && Math.abs(up) >= 15 && !isSensitive(t.term)) add("procura", up > 0 ? 1 : 0, up > 0 ? 0.65 + Math.min(0.3, up / 200) : 0.2, `As pesquisas por “${t.term}” no Google ${up < 0 ? "desceram" : "subiram"} ${pc(Math.abs(up))} em 4 semanas`, undefined, "/tendencias");
    }
    // O retrato do período, para haver sempre factos mesmo sem história para comparar.
    const l90 = within(live, addDays(today, -89), today), bestNet = nets.map((net) => ({ net, l: l90.filter((p) => p.platforms[0] === net) })).filter((x) => x.l.length >= 3).map((x) => ({ net: x.net, n: x.l.length, mid: median(strip(x.l).map(interactionsOf)) })).sort((a, b) => b.mid - a.mid);
    if (bestNet.length > 1 && bestNet[1].mid > 0 && bestNet[0].mid >= bestNet[1].mid * 1.2) add("redes", 1, 0.5, `O ${bestNet[0].net} é a rede com mais interações por publicação: ${n0(bestNet[0].mid)}, contra ${n0(bestNet[1].mid)} no ${bestNet[1].net}`);
    for (const x of bestNet) {
      if (x.mid > 0) add(`normal-${x.net}`, 0, 0.15, `Cada publicação no ${x.net} soma, em regra, ${many(x.mid, "interação", "interações")}`);
      add(`total-${x.net}`, 0, 0.1, `A marca publicou ${n0(x.n)} vezes no ${x.net} em 90 dias`);
    }
    const all90 = strip(l90), peak = [...all90].sort((a, b) => interactionsOf(b) - interactionsOf(a))[0], forms = [...new Set(all90.map((p) => p.format))].map((f) => ({ f, n: all90.filter((p) => p.format === f).length })).sort((a, b) => b.n - a.n)[0];
    if (peak && all90.length >= 3) add(within(strip(live), from, today).includes(peak) && interactionsOf(peak) >= median(all90.filter((p) => p.platforms[0] === peak.platforms[0]).map(interactionsOf)) * 1.5 ? `melhor-${peak.platforms[0]}` : "topo", 1, 0.3, `A publicação com mais interações em 90 dias somou ${n0(interactionsOf(peak))}`, `“${quoteOf(peak.caption)}”, no ${peak.platforms[0]}`);
    if (forms && all90.length >= 3) add("formato", 0, forms.n < all90.length ? 0.12 : 0.05, `${forms.n === all90.length ? "Todas as" : `${pc((forms.n / all90.length) * 100)} das`} publicações dos últimos 90 dias são ${(FORMAT[forms.f]?.[1] ?? forms.f).toLowerCase()}`);
    const s90 = all90.reduce((s, p) => s + interactionsOf(p), 0);
    if (all90.length >= 2 && s90 > 0) add("soma", 0, 0.04, `As publicações dos últimos 90 dias somaram ${many(s90, "interação", "interações")}`);
    const c90 = all90.reduce((s, p) => s + num(p.comments), 0);
    if (c90 >= 5) add("conversa", 0, 0.11, `A marca recebeu ${n0(c90)} comentários em 90 dias`);
    return out;
  }
}

/** Entre 5 e 6 factos, um por assunto, a alternar bons e a precisar de atenção; nunca mais negativos do que positivos enquanto houver positivos. */
function balance(all: Fact[]): Fact[] {
  const once = [...all].sort((a, b) => b.score - a.score).filter((x, i, l) => l.findIndex((y) => y.about === x.about) === i), of = (t: number) => once.filter((x) => x.tone === t);
  const good = of(1).slice(0, 4), bad = of(-1).slice(0, Math.max(1, Math.min(3, good.length))), out: Fact[] = [];
  for (let i = 0; i < 4; i++) for (const x of [good[i], bad[i]]) if (x && out.length < MAX_FACTS) out.push(x);
  for (const x of [...of(0), ...of(1), ...of(-1)]) if (out.length < MIN_FACTS && !out.includes(x)) out.push(x);
  return out;
}

/** Em cada 3, no máximo um que rende menos, e sempre depois dos que rendem mais. */
function mix<T extends OverviewInsight>(all: T[]): T[] {
  const up = all.filter((x) => !x.down).sort((a, b) => b.score - a.score), down = all.filter((x) => x.down).sort((a, b) => b.score - a.score), out: T[] = [];
  while (out.length < POOL && (up.length || down.length)) out.push(...up.splice(0, down.length ? 2 : 3), ...down.splice(0, 1));
  return out.slice(0, POOL);
}

/** As propostas mais fortes, a alternar os dados que as motivam, e nunca duas sobre o mesmo produto. */
function spread(all: Candidate[]): OverviewInsight[] {
  const sorted = [...all].sort((a, b) => b.score - a.score), out: Candidate[] = [];
  const same = (a: string, b: string) => norm(a) === norm(b) || kwFamilies([a, b]).length === 1;
  for (const max of [1, 2, 3, 4]) for (const x of sorted) if (out.length < POOL && !out.includes(x) && out.filter((y) => y.kind === x.kind).length < max && !out.some((y) => same(x.about, y.about))) out.push(x);
  // Uma marca de um só produto: antes duas propostas sobre ele do que menos de 3.
  for (const x of sorted) if (out.length < PER_PAGE && !out.includes(x) && !out.some((y) => y.title === x.title)) out.push(x);
  return out.map(({ kind: _k, about: _a, ...x }) => x);
}
