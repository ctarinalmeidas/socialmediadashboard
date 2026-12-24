/**
 * Insights da Visão geral (Cat, 24/12 16:48: "está muito poluído… faltam insights sobre o tipo de conteúdo, ou que conteúdo produzir consoante
 * as tendências"). Só três coisas, cada uma numa linha de título e uma de dados:
 * - `content`: que tipo de conteúdo e que temas rendem mais ou menos na marca (até 3).
 * - `make`: o que produzir a seguir (até 3), cada proposta presa ao dado que a motiva: procura no Google, TikTok e Instagram do nicho,
 *   concorrentes e perguntas dos comentários, cruzados com o que a marca já publicou e com o formato que melhor lhe resulta.
 * - `move`: a única variação de desempenho que conta, com a causa. Sem variação relevante, não há linha.
 * Nunca avisos (calendário vazio, melhor semana, ritmo): não são análise. Sem modelo e sem nada guardado: calcula-se com o que está carregado.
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
import { publicAsPosts } from "./public-posts";
import { median } from "./strategy";
import { firstLine, normTag, NO_IMAGE, tagLookup, TAGS_ID, type PostTags, type TagsData } from "./content-shared";
import { scorePosts, type Scored } from "./outliers";
import { isRival } from "./handles";
import { BRAND_FORMAT } from "./overview";
import { ctaOf, lengthOf } from "./post-analysis";
import { mentions } from "./products-shared";
import { voiceData } from "./voice-shared";
import { commentsOf } from "./feedback-shared";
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
export interface OverviewReading { content: OverviewInsight[]; make: OverviewInsight[]; move?: OverviewInsight; read: { own: number; rivals: number; days: number } }

const PER_LIST = 3;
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
  const nets = [...new Set(read.map((p) => p.platforms[0]))].filter(Boolean);
  // Numa conta que costuma ter interações, um zero é um número que ainda não foi recolhido.
  const usual = new Map(nets.map((net) => [net, median(read.filter((p) => p.platforms[0] === net).map(interactionsOf))]));
  const live = read.filter((p) => interactionsOf(p) > 0 || (usual.get(p.platforms[0]) ?? 0) < 5);
  const within = (l: Post[], from: string, to: string) => l.filter((p) => p.date >= from && p.date <= to);
  const covers = voiceData(db.insights, brand.id)?.covers ?? {}, tagOf = tagLookup(data<TagsData>(db, TAGS_ID(brand.id)), db.competitor_posts);
  const isPrize = (p: Post) => GIVEAWAY.test(`${p.title} ${p.caption} ${covers[p.id] ?? ""}`);
  const settled = addDays(today, -2), fair = live.filter((p) => !isPrize(p));
  const d90 = within(fair, addDays(today, -89), settled), days = d90.length >= 24 ? 90 : 180;
  const own = days === 90 ? d90 : within(fair, addDays(today, -179), settled);
  const rivals = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)), rivalIds = new Set(rivals.map((c) => c.id));
  const rivalAll = db.competitor_posts.filter((p) => rivalIds.has(p.competitor_id) && counted(p)), rivalName = new Map(rivals.map((c) => [c.id, c.name.normalize("NFKC")]));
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
  const perPost = (f: Group) => {
    const pick = (l: Sample<Post>[], net: string) => l.filter((x) => x.item.platforms[0] === net).map((x) => interactionsOf(x.item));
    const net = [...nets].sort((a, b) => pick(f.group, b).length - pick(f.group, a).length)[0], a = pick(f.group, net), b = pick(f.rest, net);
    if (a.length < 3 || b.length < 3) return null;
    const now = median(a), rest = median(b), k = rest > 0 ? now / rest : 0;
    return (f.ratio > 1 ? k >= 1.25 : k > 0 && k <= 0.8) && Math.abs(now - rest) >= 5 ? { net, now, rest, k, n: a.length, others: b.length, dates: [...f.group, ...f.rest].filter((x) => x.item.platforms[0] === net).map((x) => x.item.date) } : null;
  };
  const shown = new Set<Post>();
  const point = (id: string, title: string, f: Group & { firm: boolean }, v: NonNullable<ReturnType<typeof perPost>>, score: number): OverviewInsight & { items: Set<Post> } => {
    const l = f.group.filter((x) => x.item.platforms[0] === v.net).map((x) => x.item).sort((a, b) => interactionsOf(b) - interactionsOf(a));
    // Quando rende menos, mostra-se uma publicação típica do grupo, não a pior. A mesma publicação não serve de exemplo a dois pontos.
    const order = f.ratio > 1 ? l : l.slice(Math.floor(l.length / 2)), eg = order.find((p) => !shown.has(p)) ?? order[0];
    shown.add(eg);
    return {
      id, title, text: `**${n0(v.now)} interações** por publicação, contra ${n0(v.rest)} nas outras. São ${n0(v.n)} das ${n0(v.n + v.others)} publicações em ${days} dias${f.firm ? "" : ": falta confirmar com mais"}.`, basis: `${many(v.n, "publicação destas", "publicações destas")} e ${n0(v.others)} para comparar, no ${v.net}, ${span(v.dates)}, sem passatempos`,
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
    if (!v || (up && f.share > 0.6) || (!up && !f.firm && v.n < 5) || told(f.group) || content.filter((x) => !!x.down === !up).length >= (up ? PER_LIST : 1)) continue;
    const fmt = f.parts.find((p) => p.dim === "format")?.value;
    if (up && fmt && !bestFormat) bestFormat = fmt;
    content.push(point(`con-${f.key}`, `${nameOf(f.parts, low).lead} renderam ${gap(v.k)}`, f, v, f.score));
  }
  // Sem dois padrões confirmados, o melhor tema e o melhor formato até agora: factos sobre estas publicações, ditos como tal.
  for (const [dim, label] of [["subject", "tema"], ["format", "formato"], ["goal", "tipo de conteúdo"]] as [TraitDim, string][]) {
    if (content.filter((x) => !x.down).length >= 2) break;
    const known = ownSamples.filter((s) => s.traits[dim]), values = [...new Set(known.map((s) => s.traits[dim]!))];
    const groups = values.map((value) => { const group = known.filter((s) => s.traits[dim] === value), rest = known.filter((s) => s.traits[dim] !== value); return { value, group, rest, ratio: median(group.map((x) => x.value)) / (median(rest.map((x) => x.value)) || 1), firm: false }; }).filter((g) => g.group.length >= 4).sort((a, b) => b.ratio - a.ratio);
    const g = groups[0];
    if (!g || groups.length < 2 || NOT_A_PATH.has(g.value) || !clear({ dim, value: g.value }) || g.group.length / known.length > 0.6 || g.ratio < 1.25) continue;
    const top = [...g.group].sort((a, b) => b.value - a.value), v = perPost(g);
    if (!v || median(top.slice(1).map((x) => x.value)) / (median(g.rest.map((x) => x.value)) || 1) < 1.1) continue;
    if (told(g.group)) continue;
    if (dim === "format" && !bestFormat) bestFormat = g.value;
    const name = dim === "subject" ? low(g.value) : dim === "format" ? (FORMAT[g.value]?.[1] ?? g.value).toLowerCase() : (WORDS.goal?.[g.value]?.[1] ?? g.value).toLowerCase();
    content.push(point(`ate-${dim}`, `Melhor ${label} até agora: ${name}`, g, v, 0.1));
  }

  /* O que produzir a seguir */
  const make: Candidate[] = [];
  const stems = nicheStems([...activeKw(brand, ["nucleo", "nicho"]), ...catalog.map((p) => p.name)]), niche = (t: string) => !stems.length || isNicheText(t, stems);
  const last90 = within(published, addDays(today, -89), today), talks = (term: string, l: Post[]) => l.filter((p) => kwRegex(term).test(norm(`${p.title} ${p.caption} ${covers[p.id] ?? ""}`))).length;
  /** O que a marca já fez sobre o assunto: é o outro lado de cada proposta. */
  const coverage = (term: string) => { const n = talks(term, last90); return n ? `Em 90 dias, ${n === 1 ? "só uma publicação da marca refere este tema" : `${n0(n)} publicações da marca referem este tema`}.` : "Em 90 dias, nenhuma publicação da marca refere este tema."; };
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
  for (const { tag, videos } of radar?.tiktok?.keyword ?? []) {
    const k = nameByTag.get(tag), best = videos.filter((v) => (v.views ?? 0) >= 10000 && seen(ageDays(v.date)) && looksPT(v.caption) && !isSensitive(v.caption) && !GIVEAWAY.test(v.caption)).sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0];
    if (!k || !best || !room(k)) continue;
    make.push({ kind: "rede", about: k, id: `tt-${tag}`, title: `Vídeo curto sobre ${low(k)}`, format: "Reel", text: `Um vídeo com #${tag} chegou às **${n0(best.views!)} visualizações** no TikTok. ${coverage(k)}`, basis: `Vídeos com #${tag} recolhidos nas Tendências, dos últimos 60 dias`, post: { id: best.url, quote: quoteOf(best.caption) || `#${tag}`, net: "TikTok", url: best.url, cover: best.cover || undefined }, href: "/tendencias", source: "TikTok", score: (0.55 + Math.min(0.4, Math.log10(best.views! / 10000) / 4)) * room(k) });
  }
  for (const { tag, posts } of radar?.instagram?.tags ?? []) {
    const k = nameByTag.get(tag), best = posts.filter((p) => num(p.likes) >= 500 && seen(ageDays(p.date)) && looksPT(p.caption) && !isSensitive(p.caption) && !GIVEAWAY.test(p.caption)).sort((a, b) => num(b.likes) - num(a.likes))[0];
    if (!k || !best || !room(k)) continue;
    make.push({ kind: "rede", about: k, id: `ig-${tag}`, title: `${asFormat(shape)} sobre ${low(k)}`, format: shape, text: `Uma publicação com #${tag} chegou aos **${n0(num(best.likes))} gostos** no Instagram. ${coverage(k)}`, basis: `Publicações com #${tag} recolhidas nas Tendências, dos últimos 60 dias`, post: { id: best.url, quote: quoteOf(best.caption) || `#${tag}`, net: "Instagram", url: best.url, cover: best.image || undefined }, href: "/tendencias", source: "Instagram", score: (0.5 + Math.min(0.35, Math.log10(num(best.likes) / 500) / 4)) * room(k) });
  }
  for (const n of radar?.networks ?? []) for (const q of n.google?.questions ?? []) {
    if (isSensitive(q) || GIVEAWAY.test(q) || !niche(q) || talks(q.replace(/^(como|qual|quais|quando|quanto|quanta|onde|porqu[eê]|o que|que)\s+(se\s+|[eé]\s+)?/i, "").replace(/\?$/, ""), [...last90, ...planned])) continue;
    make.push({ ...google, kind: "pergunta", about: n.k, id: `perg-${q}`, title: `Responder a “${clip(q.replace(/\?$/, ""), 60)}”`, format: shape, text: `É uma pergunta feita no Google com “${n.k}”. **A marca ainda não respondeu** em 90 dias de publicações.`, basis: "Perguntas do Google recolhidas nas Tendências. É o assunto da publicação; a frase da peça escreve-se no tom da marca", score: 0.45 });
    break;
  }
  const said = (commentsOf(db.insights, brand.id)?.comments ?? []).filter((c) => c.date && c.platform !== "Google" && c.date.slice(0, 10) >= addDays(today, -89)), asked = said.filter((c) => c.text.includes("?"));
  const kinds = ASKS.map(([label, re]) => ({ label, l: asked.filter((c) => re.test(norm(c.text))) })).sort((a, b) => b.l.length - a.l.length)[0];
  if (said.length >= 10 && asked.length >= 4 && kinds.l.length >= 3) make.push({ kind: "publico", about: kinds.label, id: "perguntas", title: kinds.label, text: `**${n0(kinds.l.length)} das ${n0(asked.length)} perguntas** nos comentários são sobre isto. Por exemplo: “${clip(kinds.l[0].text.replace(/@[\p{L}\p{N}._]+/gu, ""), 60)}”`, basis: `${n0(said.length)} comentários dos últimos 90 dias`, href: "/marca?tab=publico", source: "Comentários", score: 0.6 + Math.min(0.4, kinds.l.length / 20) });
  const wanted = last90.length >= 8 ? catalog.map((p) => ({ p, n: said.filter((c) => mentions(p.name, c.text, brand.name)).length })).filter((x) => x.n >= 2 && ![...last90, ...planned].some((y) => mentions(x.p.name, `${y.title} ${y.caption}`, brand.name))).sort((a, b) => b.n - a.n)[0] : undefined;
  if (wanted) make.push({ kind: "publico", about: wanted.p.name, id: `prod-${wanted.p.id}`, title: `${asFormat(shape)} sobre ${clip(wanted.p.name, 50)}`, format: shape, text: `O público fala dele em **${n0(wanted.n)} comentários**. A marca não o refere pelo nome há 90 dias.`, basis: `${n0(said.length)} comentários e ${n0(last90.length)} legendas dos últimos 90 dias`, href: "/marca?tab=publico", source: "Comentários", score: 0.7 });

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

  return { content: content.sort((a, b) => Number(!!a.down) - Number(!!b.down) || b.score - a.score).slice(0, PER_LIST).map(({ items: _, ...x }) => x), make: spread(make), move: movement(), read: { own: own.length, rivals: rivalSamples.length, days } };

  /** 30 dias face aos 30 anteriores: fica só a rede em que a diferença pesa mais, com o que a explica. */
  function movement(): OverviewInsight | undefined {
    const from = addDays(today, -29), pTo = addDays(from, -1), pFrom = addDays(from, -30), sum = (l: Post[]) => l.reduce((s, p) => s + interactionsOf(p), 0);
    return nets.flatMap((net): OverviewInsight[] => {
      const l = live.filter((p) => p.platforms[0] === net), cur = within(l, from, today), prev = within(l, pFrom, pTo);
      // Sem publicações recolhidas desde o início do período anterior, a comparação seria falsa.
      if (cur.length < 3 || prev.length < 3 || !l.some((p) => p.date <= pFrom)) return [];
      // Se faltam os números de muitas publicações num dos períodos, a diferença pode ser só da recolha.
      const gone = (a: string, b: string, has: number) => 1 - has / Math.max(1, within(published, a, b).filter((p) => p.platforms[0] === net).length);
      if (gone(from, today, cur.length) > 0.2 || gone(pFrom, pTo, prev.length) > 0.2) return [];
      const I = change(sum(cur), sum(prev));
      if (Math.abs(I) < 20) return [];
      const word = (x: number) => (x < 0 ? "desceram" : "subiram"), strip = (x: Post[]) => x.filter((p) => !isPrize(p));
      const prizes = [...prev, ...cur].filter(isPrize), a = strip(cur), b = strip(prev), J = a.length >= 3 && b.length >= 3 ? change(sum(a), sum(b)) : null;
      const P = change(cur.length, prev.length), each = change(median(cur.map(interactionsOf)), median(prev.map(interactionsOf)));
      const top = [...(I < 0 ? prev : cur)].sort((x, y) => interactionsOf(y) - interactionsOf(x))[0], alone = interactionsOf(top) >= Math.abs(sum(cur) - sum(prev)) * 0.6;
      const why = prizes.length && J !== null && (Math.sign(J) !== Math.sign(I) || Math.abs(J) <= Math.abs(I) * 0.75)
        ? `Sem ${prizes.length === 1 ? `o passatempo de ${dm(prizes[0].date)}` : "os passatempos"}, teriam ${Math.abs(J) < 10 ? "ficado quase iguais" : `${J < 0 ? "descido" : "subido"} ${pc(Math.abs(J))}`}.`
        : alone ? `Uma só publicação, de ${dm(top.date)}, somou ${n0(interactionsOf(top))}.`
          : Math.sign(P) === Math.sign(I) && Math.abs(P) >= 20 && Math.abs(each) < 10 ? `Cada publicação rende o mesmo: publicou-se ${P < 0 ? "menos" : "mais"} (${n0(cur.length)} em vez de ${n0(prev.length)}).`
            : Math.sign(each) === Math.sign(I) && Math.abs(each) >= 10 ? `Cada publicação rende ${each < 0 ? "menos" : "mais"} ${pc(Math.abs(each))}.` : "";
      return [{ id: `evo-${net}`, title: `As interações no ${net} ${word(I)} ${pc(Math.abs(I))} em 30 dias`, text: `De ${n0(sum(prev))} para **${n0(sum(cur))}**. ${why}`.trim(), basis: `${n0(cur.length)} publicações ${span([from, today])} e ${n0(prev.length)} ${span([pFrom, pTo])}`, down: I < 0 || undefined, href: "/analitica", source: "Analítica", score: Math.abs(sum(cur) - sum(prev)) }];
    }).sort((a, b) => b.score - a.score)[0];
  }
}

/** As propostas mais fortes, uma por tipo de dado enquanto houver outros, e nunca duas sobre o mesmo produto. */
function spread(all: Candidate[]): OverviewInsight[] {
  const sorted = [...all].sort((a, b) => b.score - a.score), out: Candidate[] = [];
  const same = (a: string, b: string) => norm(a) === norm(b) || kwFamilies([a, b]).length === 1;
  for (const max of [1, 2]) for (const x of sorted) if (out.length < PER_LIST && !out.includes(x) && out.filter((y) => y.kind === x.kind).length < max && !out.some((y) => same(x.about, y.about))) out.push(x);
  return out.map(({ kind: _k, about: _a, ...x }) => x);
}
