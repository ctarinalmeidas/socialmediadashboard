/**
 * Refinar uma ideia antes do calendário (pedido da Cat a 24/12): o momento de estratégia em que se junta tudo o que o painel sabe da marca
 * (Analítica, Estratégia, Tendências, Público, Concorrentes, produtos, tom real) e se constrói a publicação, com variantes para escolher.
 *  1. Caminhos: três formas estratégicas de fazer a mesma ideia, cada uma apoiada em dados, mais a ideia tal como estava.
 *  2. Peças do caminho escolhido: texto da peça, slides ou planos, imagem e legenda, com variantes que combinam entre si.
 *  3. Dia e hora, e só então a publicação passa para o calendário.
 * Guardado em `ideas[].refine` da linha `brainstorm-<marca>`, sem migração. Sem servidor nem React; o modelo corre em `refine.ts`.
 */
import type { Idea, Post } from "./types";
import { type Fact, type PlanDb } from "./plan-facts";
import { publicAsPosts } from "./public-posts";
import { DOW_LONG, interactionsOf, SLOTS } from "./analytics";
import { addDays, parseDate } from "./format";
import { norm } from "./keywords-shared";
import { captionRange, profileText, withoutTags } from "./copy-profile";
import { noDashes, unknownClaims, writingFaults } from "./idea-method";
import { ideaMethod, voiceFaults, voiceText } from "./voice-shared";
import { creativeKind } from "./posts";
import { FACT_CODE } from "./post-recs";
import { formatsFor } from "./networks";
import { SOURCE_LABEL, type Point } from "./conclusions";
import { pointId, postOfIdea, sameIdea, stemsOf, tagTarget, type BrainstormAsk, type BsIdea, type BsSlide, type BsTag } from "./brainstorm-shared";
import { briefOf } from "./idea-bank";

export interface Cite { source: string; label: string; href?: string; url?: string }
export interface Route { id: string; name: string; text: string; audience: string; objective: string; format: string; platform: string; because: string; cites: Cite[] }
export interface HeadOpt { id: string; title: string; text: string }
/** O que vem depois da capa e o que se vê em cada parte. O texto da capa é o que estiver escolhido em `heads`. */
export interface ScriptOpt { id: string; name: string; slides: BsSlide[] }
export interface NamedOpt { id: string; name: string; text: string }
/** As variantes de um caminho e a escolhida em cada bloco. */
export interface PieceSet { heads: HeadOpt[]; head?: string; scripts: ScriptOpt[]; script?: string; looks: NamedOpt[]; look?: string; captions: NamedOpt[]; caption?: string; tags: BsTag[]; /** As variantes deste caminho já foram pedidas. */ made?: boolean }
export interface Refine { at: string; routes: Route[]; route?: string; sets: Record<string, PieceSet>; date?: string; time?: string }

/** O caminho que segue a ideia tal como foi escolhida. */
export const OWN = "ideia";
export type Block = "heads" | "scripts" | "looks" | "captions";
export const BLOCKS: Block[] = ["heads", "scripts", "looks", "captions"];
const PICK = { heads: "head", scripts: "script", looks: "look", captions: "caption" } as const;
export const pickKey = (b: Block) => PICK[b];
export const manyParts = (format: string) => creativeKind(format) !== "image";
export const partName = (format: string) => ({ carousel: "Slides", video: "Planos", story: "Frames", image: "Imagem" })[creativeKind(format)];

export const EMPTY_SET: PieceSet = { heads: [], scripts: [], looks: [], captions: [], tags: [] };
export const ownRoute = (i: BsIdea): Route => ({
  id: OWN, name: "Seguir a ideia original", text: i.brief, audience: "", objective: i.objective, format: i.format || "Imagem única", platform: i.platform, because: "",
  cites: i.points.map((p) => ({ source: SOURCE_LABEL[p.source], label: p.title, href: p.href, url: p.url })),
});
/** A ideia original como primeira variante de cada bloco: escolher não depende de o modelo responder. */
export function ownSet(i: BsIdea): PieceSet {
  const s = i.slides, first = s[0], many = manyParts(i.format) && s.length > 1;
  return {
    heads: [{ id: "h0", title: first?.title || i.title, text: first?.text ?? "" }], head: "h0",
    scripts: many ? [{ id: "s0", name: "Da ideia original", slides: s }] : [], script: many ? "s0" : undefined,
    looks: first?.visual ? [{ id: "l0", name: "Da ideia original", text: first.visual }] : [], look: first?.visual ? "l0" : undefined,
    captions: i.caption ? [{ id: "c0", name: "Da ideia original", text: i.caption }] : [], caption: i.caption ? "c0" : undefined,
    tags: i.tags,
  };
}
export const refineOf = (i: BsIdea): Refine => i.refine ?? { at: "", routes: [], sets: {} };
export const routeOf = (i: BsIdea, r: Refine): Route | undefined => (r.route === OWN ? ownRoute(i) : r.routes.find((x) => x.id === r.route));
export const setOf = (i: BsIdea, r: Refine, route = r.route): PieceSet => (route && r.sets[route]) || (route === OWN ? ownSet(i) : EMPTY_SET);

/** A ideia com o que está escolhido: é isto que a pré-visualização mostra e que segue para o calendário. */
export function applied(i: BsIdea, r: Refine): BsIdea {
  const route = routeOf(i, r);
  if (!route) return i;
  const s = setOf(i, r);
  const head = s.heads.find((x) => x.id === s.head), script = s.scripts.find((x) => x.id === s.script), look = s.looks.find((x) => x.id === s.look), caption = s.captions.find((x) => x.id === s.caption);
  const blank: BsSlide = { title: "", text: "", visual: "", voice: "", time: "" };
  // Enquanto um bloco não tem variantes, vale o que a ideia já trazia: nunca segue uma publicação vazia.
  const first = i.slides[0], many = manyParts(route.format), base = many && script ? script.slides : many && manyParts(i.format) && i.slides.length ? i.slides : [first ?? blank];
  const slides = base.map((x, k) => (k ? x : { ...x, title: head?.title ?? (first?.title || i.title), text: head ? head.text : first?.text ?? "", visual: look?.text || x.visual }));
  return { ...i, title: head?.title || i.title, format: route.format, platform: route.platform, brief: route.text || i.brief, objective: route.objective || i.objective, slides, caption: caption?.text ?? i.caption, tags: s.tags.length || s.made ? s.tags : i.tags };
}

/** A publicação completa para o calendário, com a estratégia que a decidiu no briefing. */
export function postOfRefined(i: BsIdea, r: Refine, brandId: string, id: string, newId: (p: string) => string, date = "", time = ""): Post {
  const route = routeOf(i, r), done = applied(i, r), p = postOfIdea(done, brandId, id, newId, date);
  const s = setOf(i, r), look = s.looks.find((x) => x.id === s.look);
  return {
    ...p, time,
    concept: [p.concept, route?.audience ? `Para quem: ${route.audience}` : "", route?.because ? `Porquê: ${route.because}` : ""].filter(Boolean).join("\n"),
    // Com vários slides, a direção de imagem vale para todos; numa imagem única já está nas indicações.
    moodboard_note: done.slides.length > 1 ? look?.text ?? "" : "",
  };
}

/** Uma ideia do banco, vinda de qualquer página, pronta a refinar. */
export function ideaOfBank(x: Idea, id: string, platform: string): BsIdea {
  const why = briefOf(x), title = x.title.trim();
  return {
    id, title, format: x.format || "Carrossel", platform, pillar: x.pillar, brief: why.split("\n")[0]?.slice(0, 260) || title, objective: "", audio: "",
    slides: [{ title, text: "", visual: "", voice: "", time: "" }], caption: "", tags: [], evidence: [], confirm: [], at: new Date().toISOString(), state: "guardada", voice: true,
    points: [{ id: pointId("Banco de ideias", title), source: "Banco de ideias", title, note: "Guardada no banco de ideias", detail: `Ideia guardada pela equipa: ${title}. ${why.replace(/\n+/g, " ")}`, href: `/calendario?ideia=${x.id}#ideias`, idea: x.id }],
  };
}

/* ---------- O que a marca já sabe sobre o tema ---------- */

export interface Known { id: string; source: string; title: string; note: string; figure?: string; href?: string; url?: string }
const ORDER: { source: Point["source"]; n: number; any: boolean }[] = [
  { source: "Analítica", n: 2, any: true }, { source: "Tendências", n: 2, any: true }, { source: "Público", n: 2, any: false }, { source: "Concorrentes", n: 2, any: false }, { source: "Necessidade da marca", n: 2, any: false },
];
/**
 * As conclusões do painel que interessam a esta ideia: primeiro as que lhe deram origem, depois as mais próximas do tema em cada página.
 * Na Analítica e nas Tendências, sem nada sobre o tema, entram as mais fortes, porque valem para qualquer publicação da marca.
 */
export function knownAbout(i: BsIdea, points: Point[], facts: Fact[], brandName: string, max = 9): Point[] {
  const skip = stemsOf(brandName), mine = new Set([...stemsOf(`${i.title} ${i.brief} ${i.caption}`)].filter((w) => !skip.has(w)));
  const score = (p: Point) => [...stemsOf(`${p.title} ${p.note}`)].filter((w) => mine.has(w)).length;
  const out: Point[] = i.points.filter((p) => p.source !== "Banco de ideias"), has = (p: Point) => out.some((o) => o.id === p.id || norm(o.title) === norm(p.title));
  const near = ORDER.map((o) => ({ ...o, list: points.filter((p) => p.source === o.source && !has(p)).map((p, k) => ({ p, w: score(p), k })).filter((x) => x.w > 0 || o.any).sort((a, b) => b.w - a.w || a.k - b.k).slice(0, o.n).map((x) => x.p) }));
  const plan = facts.filter((f) => f.source === "Estratégia" && (f.pillar ? f.pillar === i.pillar : /^(Objetivo|Tipo de conteúdo)/.test(f.label))).slice(0, 2).map((f): Point => ({ id: `est-${f.label}`, source: "Necessidade da marca", title: f.label, note: f.pillar ? f.text.match(/”[^:]*: (.+)$/)?.[1] ?? "" : f.label.startsWith("Tipo") ? f.text.replace(/^[^:]+: /, "") : "", detail: f.text, href: f.href }));
  for (let k = 0; k < 2; k++) { for (const o of near) if (o.list[k] && !has(o.list[k])) out.push(o.list[k]); if (plan[k]) out.push(plan[k]); }
  return out.slice(0, Math.max(max, i.points.length));
}
export const knownLabel = (p: Point) => (p.id.startsWith("est-") ? "Estratégia" : SOURCE_LABEL[p.source]);

/* ---------- Dia e hora ---------- */

export interface Slot { date: string; time: string; why: string }
const median = (l: number[]) => { const a = [...l].sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) / 2)] : 0; };
/** Os próximos dias em que a marca costuma render mais nessa rede, sem publicação marcada. Sem dados que cheguem, não sugere nada. */
export function bestSlots(brandId: string, db: PlanDb, platform: string, today: string, max = 3): Slot[] {
  const all = [...db.posts.filter((p) => p.brand_id === brandId && p.status === "Publicado"), ...publicAsPosts(db.competitor_posts, brandId, db.posts)].filter((p) => p.time && p.platforms.includes(platform) && p.date >= addDays(today, -180));
  if (all.length < 8) return [];
  const mid = median(all.map(interactionsOf)) || 1, cells = new Map<string, Post[]>();
  for (const p of all) { const h = Number(p.time.slice(0, 2)), k = `${(parseDate(p.date).getDay() + 6) % 7}|${SLOTS.findIndex((s) => h >= s.from && h < s.to)}`; cells.set(k, [...(cells.get(k) ?? []), p]); }
  const best = [...cells].map(([k, l]) => ({ d: Number(k.split("|")[0]), s: Number(k.split("|")[1]), n: l.length, r: median(l.map(interactionsOf)) / mid, h: median(l.map((p) => Number(p.time.slice(0, 2)))) })).filter((c) => c.n >= 3 && c.r >= 1.05).sort((a, b) => b.r - a.r);
  const busy = new Set(db.posts.filter((p) => p.brand_id === brandId && p.platforms.includes(platform) && p.status !== "Rejeitado").map((p) => p.date));
  const out: Slot[] = [];
  for (const c of best) {
    if (out.length >= max) break;
    for (let k = 1; k <= 21; k++) {
      const d = addDays(today, k);
      if ((parseDate(d).getDay() + 6) % 7 !== c.d || busy.has(d) || out.some((x) => x.date === d)) continue;
      out.push({ date: d, time: `${String(c.h).padStart(2, "0")}:00`, why: `${DOW_LONG[c.d][0].toUpperCase()}${DOW_LONG[c.d].slice(1)}, ${SLOTS[c.s].label.toLowerCase()}: ${c.r.toFixed(1).replace(".", ",")}× o habitual em ${c.n} publicações` });
      break;
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------- Pedidos ao modelo ---------- */

export interface RefineAsk {
  /** O mesmo conjunto de dados do Brainstorm: marca, conclusões, factos, voz, legendas e hashtags. */
  ask: BrainstormAsk;
  idea: BsIdea;
  route?: Route;
  /** O que está escolhido agora, para as variantes novas combinarem com o resto. */
  now?: BsIdea;
  blocks?: Block[];
  /** Variantes já mostradas, para não se repetirem. */
  seen?: string[];
  /** Pedido da equipa, por palavras dela. */
  note?: string;
}

const S = { type: "string" }, L = { type: "array", items: S };
const obj = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
export const routesSchema = obj({ routes: { type: "array", items: obj({ name: S, text: S, audience: S, objective: S, format: S, platform: S, because: S, facts: L }) } });
export interface RawRoute { name: string; text: string; audience: string; objective: string; format: string; platform: string; because: string; facts: string[] }
export interface RawPieces { heads?: { title: string; text: string }[]; scripts?: { name: string; slides: BsSlide[] }[]; looks?: { name: string; text: string }[]; captions?: { name: string; text: string }[]; hashtags?: string[] }
const named = { type: "array", items: obj({ name: S, text: S }) };
const PIECE: Record<Block, unknown> = { heads: { type: "array", items: obj({ title: S, text: S }) }, scripts: { type: "array", items: obj({ name: S, slides: { type: "array", items: obj({ title: S, text: S, visual: S, voice: S, time: S }) } }) }, looks: named, captions: named };
export const piecesSchema = (blocks: Block[]) => obj({ ...Object.fromEntries(blocks.map((b) => [b, PIECE[b]])), ...(blocks.includes("captions") ? { hashtags: L } : {}) });

const ideaText = (i: BsIdea) => [`Título: ${i.title}`, `Formato: ${i.format}, ${i.platform}`, i.pillar && `Pilar: ${i.pillar}`, `Ideia: ${i.brief}`, i.objective && `Objetivo: ${i.objective}`,
  ...i.slides.map((s, k) => `Parte ${k + 1}: ${[s.title, s.text, s.visual && `Vê-se: ${s.visual}`, s.voice && `Voz off: ${s.voice}`].filter(Boolean).join(". ")}`), i.caption && `Legenda: ${i.caption}`].filter(Boolean).join("\n");
const dataText = (a: BrainstormAsk, context: string) =>
  `O QUE O PAINEL SABE SOBRE ESTE TEMA (conclusões mais próximas)\n${a.points.map((p) => `${p.key} [${p.source}] ${p.title}. ${p.detail}`).join("\n")}\n\nTODOS OS DADOS DA MARCA (Analítica, estratégia, auditoria, concorrentes, tendências dos últimos 30 dias, público e produtos)\n${a.facts.map((f) => `${f.id} [${f.source}] ${f.text}`).join("\n").slice(0, 34000)}\n\nFICHA DA MARCA\n${context.slice(0, 22000)}`;
const nets = (a: BrainstormAsk) => a.networks?.length ? a.networks : ["Instagram"];

export function routesPrompt({ ask: a, idea, seen, note }: RefineAsk, context: string): string {
  return (
    `És a estratega de conteúdo da marca ${a.brand.name}. A equipa escolheu a ideia abaixo. Antes de ir para o calendário, decide como a fazer da melhor forma possível, com tudo o que se sabe da marca.\n\nIDEIA ESCOLHIDA\n${ideaText(idea)}\n\n${ideaMethod(a.voice)}\n\n${dataText(a, context)}\n\n${a.voice ? `${voiceText(a.voice, false)}\n\n` : ""}` +
    "PROPÕE 3 CAMINHOS para a mesma ideia. Mantém o assunto; muda a decisão estratégica: a quem fala, o que quer provocar, o que mostra ou o formato. Têm de ser diferentes ao ponto de a escolha entre eles mudar a publicação.\n" +
    "- Cada caminho cruza pelo menos duas páginas de dados: o que rende na conta, o que a estratégia decidiu, uma tendência ou pesquisa do nicho, o que o público diz, um produto, um concorrente.\n" +
    "- name: até 5 palavras, concreto (nunca “Caminho 1” nem “Abordagem emocional”).\n" +
    "- text: o que a publicação mostra e o que a pessoa leva dela, em 2 frases.\n" +
    "- audience: a quem fala, com um segmento que esteja nos dados, até 14 palavras. Sem idades, sexo ou família que os dados não digam.\n" +
    "- objective: o que se quer (guardados, partilhas, comentários, visitas) e porque este caminho o consegue, numa frase curta.\n" +
    "- because: porque os dados apoiam este caminho, em 1 ou 2 frases, com os números exatos dos dados. Nunca escrevas as chaves P ou F no texto.\n" +
    "- facts: as chaves P e F em que te apoias, de 2 a 5.\n" +
    `- platform: só uma destas redes, as únicas que a marca tem: ${nets(a).join(", ")}. Um dado de outra rede serve de inspiração, nunca de destino.\n` +
    `- format: um de ${formatsFor(nets(a)).join(", ")}. Nunca um formato que os dados mostram abaixo do habitual da marca, a não ser que o motivo esteja em because.\n` +
    (seen?.length ? `- Já foram propostos, traz outros: ${seen.join("; ")}.\n` : "") + (note ? `- Pedido da equipa, a cumprir: ${note}\n` : "")
  );
}

const PARTS = { carousel: "4 a 7 slides (capa, um passo ou uma cena por slide, fecho)", video: "3 a 5 planos, com time (“0 a 2 s”) e voice quando há voz off", story: "2 a 4 frames", image: "1 imagem" };
export function piecesPrompt(r: RefineAsk, context: string): string {
  const { ask: a, idea, route, now, note, seen } = r, blocks = r.blocks ?? BLOCKS, more = !!now, has = (b: Block) => blocks.includes(b);
  const [min, max] = captionRange(a.profile), t = route!, n = (all: number) => (more ? 3 : all);
  return (
    `És a redatora e diretora de arte da marca ${a.brand.name}. ${more ? "A equipa quer outras variantes para uma parte da publicação." : "Constrói a publicação pelo caminho escolhido, com variantes para a equipa comparar."}\n\nIDEIA DE PARTIDA\n${ideaText(idea)}\n\n` +
    `CAMINHO ESCOLHIDO\n${t.name}. ${t.text}\nPara quem: ${t.audience || "o público da marca"}\nObjetivo: ${t.objective}\nFormato: ${t.format}, ${t.platform}\n${t.because ? `Porquê: ${t.because}\n` : ""}\n` +
    (now ? `O QUE JÁ ESTÁ ESCOLHIDO (as variantes novas têm de combinar com isto)\n${ideaText(now)}\n\n` : "") +
    `${ideaMethod(a.voice)}\n\n${dataText(a, context)}\n\nCOMO A MARCA ESCREVE\n${profileText(a.profile, !a.voice)}\n${a.voice ? `\n${voiceText(a.voice)}\n` : ""}\n` +
    "VARIANTES A ENTREGAR\nQualquer variante de um bloco tem de funcionar com qualquer variante dos outros. Dentro do mesmo bloco, cada uma toma uma decisão diferente; mudar palavras não chega.\n" +
    (has("heads") ? `- heads: ${n(4)} textos para a peça${manyParts(t.format) ? " (a capa)" : ""}. title = a frase principal, tal como a marca a escreveria, até 9 palavras. text = a frase curta que a acompanha, até 8 palavras. Maiúsculas e minúsculas normais.\n` : "") +
    (has("scripts") ? `- scripts: 2 formas de contar em ${PARTS[creativeKind(t.format)]}. name = a estrutura, até 4 palavras. A primeira parte é a capa: title e text vazios. Nas outras, title = o texto grande, até 9 palavras, e text = a informação escrita por inteiro, em 1 ou 2 frases. visual = o que se vê em cada parte, concreto e fácil de produzir. O fecho tem um só pedido, do género dos que a marca já faz.\n` : "") +
    (has("looks") ? `- looks: ${n(3)} direções para a imagem${manyParts(t.format) ? " (capa e linguagem visual)" : ""}. name = até 4 palavras. text = 2 ou 3 frases prontas a entregar ao designer: enquadramento, o que se vê, fundo, luz, cores e onde fica o texto. Segue a linha gráfica da marca e parte do tipo de imagem que mais rende nas publicações dela. Fotografáveis com o que a marca tem: produto, pessoas, espaço.\n` : "") +
    (has("captions") ? `- captions: ${n(3)} legendas completas, ${min} a ${max} caracteres, sem hashtags. name = como abre, até 4 palavras. Mudam a abertura e o ângulo; acabam com uma só chamada à ação. Nunca começam pelo nome da marca nem repetem o texto da peça.\n- hashtags: ${tagTarget(a.profile, t.platform)} desta lista, as mais próximas do tema: ${a.tags.map((x) => x.tag).join(" ") || "(sem lista: deixa vazio)"}\n` : "") +
    "- Nunca escrevas as chaves P ou F. Números, preços, prazos e origem só os que estão nos dados.\n" +
    (seen?.length ? `- Já foram mostradas, não repitas nem reformules: ${seen.map((x) => `“${x}”`).join("; ")}.\n` : "") + (note ? `- PEDIDO DA EQUIPA, a cumprir em todas: ${note}\n` : "")
  );
}

/* ---------- Validação ---------- */

const cleaner = (a: BrainstormAsk) => { const noEmoji = !!a.profile && a.profile.emoji < 0.05; return (s: unknown) => { const x = noDashes(typeof s === "string" ? s : "").replace(/\*\*/g, "").replace(FACT_CODE, ""); return (noEmoji ? x.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "") : x).replace(/[ \t]{2,}/g, " ").trim(); }; };
const knownText = (r: RefineAsk) => [...r.ask.points.map((p) => `${p.title} ${p.detail}`), ...r.ask.facts.map((f) => f.text), ideaText(r.idea), JSON.stringify(r.ask.brand.strat?.catalog?.items ?? "").replace(/"price":(\d+)\.(\d+)/g, "$1,$2")].join("\n");

export function checkRoutes(raw: RawRoute[], r: RefineAsk, id: () => string): Route[] {
  const a = r.ask, t = cleaner(a), known = knownText(r), ok = formatsFor(nets(a)), out: Route[] = [];
  for (const x of raw ?? []) {
    const keys = new Set((x.facts ?? []).map((k) => String(k).trim().toUpperCase())), text = t(x.text), name = t(x.name).replace(/\.$/, "");
    const cites: Cite[] = [...a.points.filter((p) => keys.has(p.key)).map((p) => ({ source: knownLabel(p), label: p.title, href: p.href, url: p.url })), ...a.facts.filter((f) => keys.has(f.id)).map((f) => ({ source: f.source as string, label: f.label, href: f.href, url: f.url }))];
    // Uma rede que a marca não tem, sem dados que apoiem o caminho ou com números que ninguém recolheu: fica de fora.
    const platform = nets(a).find((n) => norm(n) === norm(x.platform || "")), format = ok.find((f) => norm(f) === norm(x.format || ""));
    if (!name || !text || !cites.length || !platform || !format || out.some((o) => norm(o.name) === norm(name))) continue;
    if (unknownClaims([text, x.audience, x.objective].join("\n"), known).length) continue;
    out.push({ id: id(), name, text, audience: t(x.audience), objective: t(x.objective), format, platform, because: unknownClaims(x.because || "", known).length ? "" : t(x.because), cites: cites.filter((c, k) => cites.findIndex((d) => d.label === c.label) === k).slice(0, 5) });
  }
  return out.slice(0, 3);
}

export interface Checked { set: Pick<PieceSet, Block | "tags">; faults: string[] }
/** Fica o que soa à marca e não traz números inventados; o motivo de cada recusa volta uma vez ao modelo. */
export function checkPieces(raw: RawPieces, r: RefineAsk, id: () => string): Checked {
  const a = r.ask, t = cleaner(a), known = knownText(r), faults: string[] = [], seen = (r.seen ?? []).map(norm);
  const keep = (label: string, f: string[]) => { if (f.length) faults.push(`${label}: ${f.join("; ")}`); return !f.length; };
  const fresh = (s: string) => !seen.includes(norm(s));
  const heads = (raw.heads ?? []).map((h) => ({ id: id(), title: t(h.title).replace(/\.$/, "").replace(/^["“]|["”]$/g, ""), text: t(h.text).replace(/\.$/, "") }))
    .filter((h, k, l) => h.title && fresh(h.title) && !l.slice(0, k).some((o) => sameIdea(o.title, h.title)) && keep(`Texto “${h.title}”`, [...voiceFaults(h.title, a.voice), ...writingFaults(h.title, h.text, known)]));
  const kind = creativeKind(r.route?.format ?? ""), [lo, hi] = kind === "carousel" ? [3, 8] : kind === "video" ? [2, 7] : kind === "story" ? [1, 5] : [1, 1];
  const scripts = (raw.scripts ?? []).map((s) => ({ id: id(), name: t(s.name), slides: (s.slides ?? []).map((x) => ({ title: t(x.title), text: t(x.text), visual: t(x.visual), voice: t(x.voice), time: t(x.time) })) }))
    .filter((s) => keep(`Estrutura “${s.name}”`, [
      ...(s.slides.length < lo || s.slides.length > hi ? [`tem ${s.slides.length} partes; precisa de ${lo} a ${hi}`] : []),
      ...(kind === "carousel" && s.slides.slice(1, -1).some((x) => [...x.text].length < 20) ? ["há slides do meio sem a informação escrita"] : []),
      ...writingFaults("", s.slides.map((x) => `${x.title}. ${x.text} ${x.voice}`).join("\n"), known),
    ]));
  const looks = (raw.looks ?? []).map((x) => ({ id: id(), name: t(x.name).replace(/\.$/, ""), text: t(x.text) })).filter((x) => x.name && x.text.length > 30 && fresh(x.name));
  const [min, max] = captionRange(a.profile), bad = (a.brand.words_avoid ?? "").split(/[,;\n]/).map((x) => x.trim()).filter((x) => x.length > 3);
  const captions = (raw.captions ?? []).map((x) => ({ id: id(), name: t(x.name).replace(/\.$/, ""), text: withoutTags(t(x.text)) })).filter((c) => {
    const len = [...c.text].length;
    return c.text && fresh(c.text.split("\n")[0]) && keep(`Legenda “${c.name}”`, [
      ...(len < min / 1.3 || len > max * 1.3 ? [`tem ${len} caracteres; o hábito da marca é ${min} a ${max}`] : []),
      ...(a.brand.name && norm(c.text).startsWith(norm(a.brand.name)) ? ["começa pelo nome da marca"] : []),
      ...bad.filter((w) => norm(` ${c.text} `).includes(norm(w))).map((w) => `usa uma palavra que a marca evita (${w})`),
      ...voiceFaults("", a.voice, c.text), ...writingFaults("", c.text, known),
    ]);
  });
  const pool = new Map(a.tags.map((x) => [x.tag, x]));
  const tags = [...new Set((raw.hashtags ?? []).map((h) => `#${String(h).replace(/^#+/, "").toLowerCase()}`))].map((h) => pool.get(h)).filter((x): x is BsTag => !!x).slice(0, tagTarget(a.profile, r.route?.platform ?? "Instagram"));
  return { set: { heads, scripts, looks, captions, tags }, faults };
}

/** Junta variantes novas às que já existem e escolhe a primeira onde ainda não havia escolha. */
export function addPieces(old: PieceSet, got: Checked["set"], first: boolean): PieceSet {
  const next: PieceSet = { ...old, heads: [...old.heads, ...got.heads].slice(0, 16), scripts: [...old.scripts, ...got.scripts].slice(0, 8), looks: [...old.looks, ...got.looks].slice(0, 14), captions: [...old.captions, ...got.captions].slice(0, 14), tags: old.tags.length ? old.tags : got.tags };
  for (const b of BLOCKS) { const k = PICK[b]; if (!next[k]) next[k] = next[b][0]?.id; }
  return first ? { ...next, made: true } : next;
}
