/**
 * Brainstorm de Ideias (pedido da Cat a 22/12, refeito a 23/12): junta conclusões da Analítica, dos Concorrentes, das Tendências, do
 * público, da marca, do banco de ideias e o que a equipa escreve ou cola, e propõe publicações completas (briefing, copy, hashtags).
 * A lógica é replicar o que já resultou noutra marca com o produto da marca, para resolver o que a Analítica mostra.
 *
 * As conclusões calculam-se em `conclusions.ts`. Aqui ficam os tipos, o pedido ao modelo e a validação: sem servidor nem React. O modelo só corre em `brainstorm.ts`.
 * Guardado em `insights` id `brainstorm-<marca>` (`kind = 'brainstorm'`, sem migração), com a memória do que já foi visto,
 * guardado, usado ou dispensado, para nada se repetir. A adequação à marca nunca aparece no ecrã: é uma regra de cada ideia.
 */
import type { Brand, Insight, Post } from "./types";
import { EVIDENCE_SOURCES, planFacts, type Fact, type PlanDb } from "./plan-facts";
import { scorePosts } from "./outliers";
import { hashtagStats } from "./competitive";
import { isRival } from "./handles";
import { activeKw, asTag, norm } from "./keywords-shared";
import { nicheStems, isNicheTag, radarWindow } from "./radar-shared";
import { productKey } from "./products-shared";
import { addDays } from "./format";
import { FORMATS, PLATFORMS, RATIOS, defaultRatio } from "./constants";
import { CAPTION_RULES } from "./caption-check";
import { captionRange, copyProfile, profileText, tagsIn, withoutTags, type CopyProfile } from "./copy-profile";
import { noDashes, writingFaults } from "./idea-method";
import { ideaMethod, voiceData, voiceFaults, voiceOf, voiceText, type Voice } from "./voice-shared";
import { creativeKind, patchSlide } from "./posts";
import { emptyPost } from "./seed";
import { fitNetwork, formatsFor, ownNetworks } from "./networks";
import { rivalScored, type Point, type PointSource } from "./conclusions";
import { GENERIC, FACT_CODE } from "./post-recs";

export { pointId, pointsFor, type Point, type PointSource } from "./conclusions";

export const BRAINSTORM_ID = (brandId: string) => `brainstorm-${brandId}`;
export const MAX_POINTS = 4;

export interface InspImage { url: string; who: string; note: string; link: string; from: PointSource | "Produtos" | "Equipa" }
export interface BsSlide { title: string; text: string; visual: string; voice: string; time: string }
export type TagOrigin = "marca" | "nicho" | "concorrentes" | "equipa";
export const TAG_LABEL: Record<TagOrigin, string> = { marca: "Melhor desempenho na marca", nicho: "Em destaque no nicho", concorrentes: "Utilizadas pelos concorrentes", equipa: "Acrescentadas pela equipa" };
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
  /** O que cada conclusão decidiu na publicação (id do ponto → frase). As ideias antigas não o têm. */
  decided?: Record<string, string>;
  confirm: string[];
  /** Só nas ideias antigas: as imagens de inspiração saíram a pedido da Cat (23/12), por não terem ligação às ideias. */
  images?: InspImage[];
  /** Escrita com o tom real da marca (`voice-shared.ts`). */
  voice?: boolean;
  at: string;
  state?: "guardada" | "usada" | "dispensada";
  post?: string;
  /** O momento de estratégia antes do calendário (`refine-shared.ts`). */
  refine?: import("./refine-shared").Refine;
}
export interface BrainstormData {
  /** Pontos acrescentados pela equipa ou vindos de outras páginas. */
  inputs: Point[];
  /** Conclusões na mesa; null = ainda ninguém escolheu (mesa vazia, mostram-se todas as ideias). */
  selected: Point[] | null;
  ideas: BsIdea[];
  /** Títulos já propostos que saíram da lista, para não se repetirem. */
  past: string[];
  at: string;
  /** Dia (AAAA-MM-DD) das últimas ideias feitas sozinhas a partir dos dados da manhã. */
  daily?: string;
}
export const EMPTY: BrainstormData = { inputs: [], selected: null, ideas: [], past: [], at: "" };
export const brainstormOf = (insights: Insight[], brandId: string): BrainstormData =>
  retire({ ...EMPTY, ...((insights.find((i) => i.id === BRAINSTORM_ID(brandId))?.data as unknown as Partial<BrainstormData>) ?? {}) }, !!voiceData(insights, brandId)?.book);
/** Com o tom real lido, as ideias escritas antes dele saem e pedem-se outras. As que a equipa guardou, usou ou dispensou ficam. */
export function retire(d: BrainstormData, voiced: boolean): BrainstormData {
  const old = voiced ? d.ideas.filter((i) => !i.voice && !i.state && !i.refine) : [];
  if (!old.length) return d;
  return { ...d, ideas: d.ideas.filter((i) => !old.includes(i)), past: [...new Set([...old.map((i) => i.title), ...d.past])].slice(0, 160), daily: undefined };
}

const clip = (s: string, n: number) => { const t = (s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, "").trim()}…` : t; };
const quoted = (s: string) => `“${s}”`;

/* ---------- Pedido ---------- */

const netsOf = (a: BrainstormAsk) => (a.networks?.length ? a.networks : ["Instagram"]);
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
  /** As publicações reais da marca, para escrever como ela. null = ainda sem leitura. */
  voice?: Voice | null;
  /** As redes que a marca tem: nunca se propõe para outras. */
  networks?: string[];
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
    brand, facts, need, networks: ownNetworks(brand, db.competitor_posts, db.competitors), voice: voiceOf(db, brand.id), points: points.map((p, i) => ({ ...p, key: `P${i + 1}` })), profile: copyProfile(brand, db.posts, db.competitor_posts, today), tags: tagPool(brand, db, today),
    avoid: [...new Set([...data.ideas.map((i) => i.title), ...recent, ...bank, ...data.past].filter(Boolean))].slice(0, 90),
    liked: data.ideas.filter((i) => i.state === "guardada" || i.state === "usada").slice(0, 8).map((i) => `${i.title} (${i.format})`),
    dropped: data.ideas.filter((i) => i.state === "dispensada").slice(0, 10).map((i) => `${i.title} (${i.format})`),
  };
}

/** Ideias feitas sozinhas todas as manhãs: quatro que cruzam dois dados e quatro que cruzam três. */
export const DAILY_NEED = [0, 4, 4];
/**
 * As conclusões da manhã a cruzar: uma ou duas de cada origem, começando pelas que ainda não deram origem a ideias, para as ideias
 * mudarem de dia para dia mesmo quando os dados mudam pouco.
 */
export function dailyPoints(all: Point[], d: BrainstormData): Point[] {
  const used = new Map<string, number>();
  for (const i of d.ideas) for (const p of i.points) used.set(p.id, (used.get(p.id) ?? 0) + 1);
  const pick = (source: PointSource, n: number) => all.filter((p) => p.source === source).map((p, i) => ({ p, w: (used.get(p.id) ?? 0) * 100 + i })).sort((a, b) => a.w - b.w).slice(0, n).map((x) => x.p);
  return [...pick("Analítica", 2), ...pick("Concorrentes", 2), ...pick("Tendências", 1), ...pick("Público", 1), ...pick("Necessidade da marca", 2)];
}

const S = { type: "string" }, L = { type: "array", items: S };
const obj = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
/** As secções a preencher: quantos pontos combinam e quantas ideias faltam. */
export const sectionsOf = (a: BrainstormAsk) => (a.need ?? missing([], a.points.length)).slice(0, a.points.length).map((want, k) => ({ size: k + 1, want: Math.min(want, PER_SECTION) })).filter((s) => s.want > 0);
const sizeText = (size: number, n: number) => (size === n ? (n === 1 ? "o ponto escolhido" : `os ${n} pontos ao mesmo tempo`) : size === 1 ? "um só ponto" : `exatamente ${size} pontos`);

export const optionsSchema = obj({ options: { type: "array", items: obj({ title: S, insights: L, facts: L, question: S, learns: S, how: S, format: S }) } });
export interface Option { title: string; insights: string[]; facts: string[]; question: string; learns: string; how: string; format: string }

const slideSchema = obj({ title: S, text: S, visual: S, voice: S, time: S });
const ideaSchema = obj({ key: S, title: S, format: S, platform: S, pillar: S, brief: S, objective: S, audio: S, slides: { type: "array", items: slideSchema }, caption: S, hashtags: L, insights: L, facts: L, decided: { type: "array", items: obj({ key: S, text: S }) }, confirm: L });
export const ideasSchema = obj({ ideas: { type: "array", items: ideaSchema } });
export interface RawIdea { key: string; title: string; format: string; platform: string; pillar: string; brief: string; objective: string; audio: string; slides: BsSlide[]; caption: string; hashtags: string[]; insights: string[]; facts: string[]; decided?: { key: string; text: string }[]; confirm: string[] }

const pointsText = (a: BrainstormAsk) => a.points.map((p) => `${p.key} [${p.source}] ${p.title}. ${p.detail}`).join("\n");
const dataText = (a: BrainstormAsk, context: string) =>
  `PONTOS ESCOLHIDOS PELA EQUIPA\n${pointsText(a)}\n\nDADOS DA MARCA (Analítica, concorrentes, tendências dos últimos 30 dias, público, auditoria, estratégia, produtos)\n${a.facts.map((f) => `${f.id} [${f.source}] ${f.text}`).join("\n").slice(0, 36000)}\n\nFICHA DA MARCA\n${context.slice(0, 24000)}`;

/** O que separa uma ideia desta marca de uma ideia genérica (pedido da Cat, 23/12). */
const CROSS =
  "CRUZAMENTO E ESPECIFICIDADE\n" +
  "- Cada ponto decide uma coisa diferente da publicação: um dá o assunto ou o produto, outro o mecanismo (como é contado), outro o formato, a abertura, o áudio ou o momento. Se a ideia ficasse igual sem um dos pontos, não o cruzaste.\n" +
  "- Só esta marca a podia publicar: assenta num produto, serviço, processo ou facto real da marca (dito pelo nome no brief; no texto da peça só se a marca o costuma fazer) e resolve algo que os dados mostram. Se servir para qualquer marca do setor trocando o nome, rejeita-a.\n" +
  "- Procura a ligação menos óbvia que os dados sustentam: uma pergunta do público respondida com o mecanismo que resultou num concorrente; um produto sem publicações no formato que mais rende; uma falha da auditoria resolvida com uma tendência do nicho.\n" +
  "- Dá-lhe uma estrutura própria e com progressão: cada slide ou plano acrescenta informação nova e o último dá uma razão para guardar, partilhar ou responder.";

/** Passo 1: muitas opções curtas, para escolher depois. */
export function optionsPrompt(a: BrainstormAsk, context: string): string {
  const n = a.points.length, plan = sectionsOf(a).map((s) => ({ ...s, ask: s.want + 2 }));
  return (
    `És a social media manager sénior da marca ${a.brand.name}. Faz um brainstorm de ${plan.reduce((t, s) => t + s.ask, 0)} ideias de publicação a partir dos pontos escolhidos.\n\n${ideaMethod(a.voice)}\n\n${CROSS}\n\n${dataText(a, context)}\n\n${a.voice ? `${voiceText(a.voice, false)}\n\n` : ""}` +
    "REGRAS\n" +
    `- ${n > 1 ? `Quantas ideias e quantos pontos cada uma usa: ${plan.map((s) => `${s.ask} usam ${sizeText(s.size, n)}`).join("; ")}. Varia os pontos escolhidos de ideia para ideia. Combinar é o produto ou tema de um ponto, dito com o mecanismo de outro, no formato ou áudio de outro.` : "Todas partem do ponto escolhido, com abordagens diferentes entre si."} insights = as chaves P usadas a sério na ideia.\n` +
    "- Cada ideia é sobre um produto, serviço ou tema desta marca e responde ao que a Analítica mostra. facts = os F que a sustentam (pelo menos um de Analítica, Concorrentes, Tendências, Público ou Auditoria). Nunca escolhas um formato que os dados mostram abaixo do habitual da marca.\n" +
    (a.voice ? "- question = o que a pessoa sente, procura ou precisa nesse momento. learns = o que leva da publicação (uma receita, um facto, uma memória, uma vontade), já concreto. how" : "- question = a dúvida ou tarefa real da pessoa, nas palavras dela. learns = o que fica a saber no fim, já com a informação concreta (não a promessa). how") + " = o que se mostra, passo a passo, numa frase.\n" +
    `- format: um de ${formatsFor(netsOf(a)).join(", ")}. A marca só tem ${netsOf(a).join(" e ")}: um dado de outra rede serve de inspiração, nunca de destino.\n` +
    (a.voice ? "- Reparte as ideias pelos tipos de publicação da marca, na proporção em que ela os faz, e varia os formatos. title = o texto que fica escrito na peça, tal como a marca o escreveria.\n" : "- Varia os mecanismos (receita, erros e solução, comparação, plano, resposta a uma pergunta, escolha, processo) e os formatos. title até 9 palavras e diz do que se trata.\n") +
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
    (a.voice ? "- Num tipo de publicação que não ensina nada, os slides e a legenda também não ensinam: trazem a cena, a frase e o produto, como nas publicações reais.\n" : "") +
    `- caption: a legenda completa, ${min} a ${max} caracteres, sem hashtags, na voz da marca. ${a.voice ? "Segue a construção das legendas completas do mesmo tipo de publicação, da abertura ao fecho." : "Abre como as legendas que mais renderam; a meio dá a informação útil, mesmo a quem não abre a imagem; fecha com uma só chamada à ação, do género das que a marca já usa."} Nunca começa pelo nome da marca.\n` +
    `- hashtags: ${tagN} da lista permitida, as mais próximas do tema.\n` +
    "- objective: o que se quer (guardados, partilhas, comentários, visitas) e porque esta publicação o consegue, numa frase curta.\n" +
    "- audio: só quando um ponto traz um áudio e o formato é vídeo ou imagem com som; senão vazio.\n" +
    `- pillar: ${a.brand.pillars?.length ? `um de ${a.brand.pillars.join(", ")}` : "vazio"}. platform: só ${netsOf(a).join(" ou ")}, as redes que a marca tem. format: um de ${formatsFor(netsOf(a)).join(", ")}.\n` +
    "- insights e facts: as chaves P e F que sustentam a ideia. decided: por cada P usado, uma frase curta (até 18 palavras) com o que esse dado decidiu nesta publicação, concreta (ex.: “A capa abre com um número, a abertura que mais rende na conta”). Nunca escrevas as chaves P ou F dentro dos textos. confirm: o que falta confirmar com a marca antes de publicar (vazio quando não falta nada).\n"
  );
};
const writes = (a: BrainstormAsk) => (a.voice ? `${profileText(a.profile, false)}\n\n${voiceText(a.voice)}` : profileText(a.profile));
const allowedTags = (a: BrainstormAsk) => a.tags.map((t) => t.tag).join(" ") || "(sem lista: deixa vazio)";

/** Passo 2: escolher as melhores e desenvolvê-las por completo. */
export function developPrompt(a: BrainstormAsk, options: Option[], context: string, section: { size: number; want: number }): string {
  const n = section.want + 1, uses = sizeText(section.size, a.points.length);
  return (
    `És a social media manager sénior da marca ${a.brand.name}. Escolhe as ${n} melhores opções abaixo e desenvolve cada uma até ficar pronta a entregar ao designer.\n\n${ideaMethod(a.voice)}\n\n${CROSS}\n\n${dataText(a, context)}\n\n` +
    `COMO A MARCA ESCREVE\n${writes(a)}\n\nHASHTAGS PERMITIDAS\n${allowedTags(a)}\n\n` +
    `OPÇÕES\n${options.map((o, i) => `O${i + 1} (${o.format}; ${(o.insights ?? []).join(", ")}; ${(o.facts ?? []).join(", ")}) ${o.title}. Dúvida: ${o.question} Fica a saber: ${o.learns} Mostra: ${o.how}`).join("\n")}\n\n` +
    (a.voice ? "ESCOLHA: fica com as que mais parecem publicações desta marca, têm mais apoio nos dados" : "ESCOLHA: fica com as que resolvem uma dúvida real com informação concreta, têm mais apoio nos dados") + " e só esta marca (ou este tipo de produto) podia publicar. Rejeita as genéricas, as rebuscadas e as que se parecem entre si. Mantém variedade de formatos. Se as opções não chegarem, cria outras com o mesmo critério.\n" +
    `Devolve ${n} ideias e todas usam ${uses}: insights leva ${section.size === 1 ? "uma só chave P" : `${section.size} chaves P`}, e cada ponto indicado tem de se notar na publicação.\n\n` +
    `CADA IDEIA\n- key: I1, I2…\n- title: ${a.voice ? "o texto que fica escrito na peça (na capa, se tiver vários slides), tal como a marca o escreveria; é também o title do primeiro slide, e a assinatura da marca, quando esse tipo de publicação a leva, vai no text desse slide. Na capa, text é sempre a frase curta que acompanha o title (até 8 palavras); numa imagem única também, e a restante informação fica na legenda. Title e text em maiúsculas e minúsculas normais" : "até 9 palavras, diz do que se trata"}.\n${FIELD_RULES(a)}`
  );
}

/** Uma só correção, com o motivo de cada recusa. */
export function repairPrompt(a: BrainstormAsk, bad: { idea: RawIdea; faults: string[] }[], context: string): string {
  return (
    `Corrige estas propostas de publicação da marca ${a.brand.name}. Mantém a ideia e a key de cada uma; muda o que falhou e devolve-as completas.\n\n${ideaMethod(a.voice)}\n\n${dataText(a, context)}\n\nCOMO A MARCA ESCREVE\n${writes(a)}\n\nHASHTAGS PERMITIDAS\n${allowedTags(a)}\n\n` +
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
  const t = (s: unknown) => { const x = noDashes(typeof s === "string" ? s : "").replace(/\*\*/g, "").replace(FACT_CODE, ""); return (noEmoji ? x.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "") : x).replace(/[ \t]{2,}/g, " ").trim(); };
  const nets = netsOf(a), ask = PLATFORMS.find((x) => norm(x) === norm(raw.platform || ""));
  const { platform, format } = fitNetwork({ platform: ask ?? nets[0], format: fixFormat(raw.format) }, nets);
  return {
    ...raw, title: t(raw.title).replace(/\.$/, "").replace(/^["“]|["”]$/g, ""), brief: t(raw.brief), objective: t(raw.objective), audio: t(raw.audio), caption: withoutTags(t(raw.caption)), format, platform,
    pillar: (a.brand.pillars ?? []).find((p) => norm(p) === norm(raw.pillar || "")) ?? "",
    slides: (raw.slides ?? []).map((s) => ({ title: t(s.title), text: t(s.text), visual: t(s.visual), voice: t(s.voice), time: t(s.time) })).filter((s) => s.title || s.text || s.visual),
    decided: (raw.decided ?? []).map((d) => ({ key: String(d.key ?? "").trim().toUpperCase(), text: t(d.text) })).filter((d) => d.key && d.text),
    confirm: (raw.confirm ?? []).map(t).filter(Boolean).slice(0, 4),
  };
}

const ids = (l: string[] | undefined) => [...new Set((l ?? []).map((x) => String(x).trim().toUpperCase()))];
const DATA_SOURCES: PointSource[] = ["Analítica", "Concorrentes", "Tendências", "Público"];

/** A ideia fala de alguma coisa que a marca vende ou é: um produto ou serviço, uma palavra-chave ou um pilar. Sem nada disto recolhido, não se exige. */
export function aboutBrand(text: string, b: Brand): boolean {
  const t = ` ${norm(text).replace(/-/g, " ")} `, has = (w: string) => w.length >= 4 && t.includes(` ${w.slice(0, Math.max(4, w.length - 2))}`);
  const kw = activeKw(b, ["nucleo", "nicho"], 80), items = b.strat?.catalog?.items ?? [];
  if (!kw.length && !items.length) return true;
  return kw.some((k) => norm(k).split(/[\s-]+/).filter((w) => w.length >= 4).every(has)) || items.some((p) => { const k = productKey(p.name, b.name); return k.length > 0 && k.every(has); });
}

/** O que falha numa ideia já endireitada. `strict = false` (depois da correção) aceita pequenas diferenças de comprimento. */
export function faultsOf(i: RawIdea, a: BrainstormAsk, strict = true, size = 0): string[] {
  const out: string[] = [];
  const pts = a.points.filter((p) => ids(i.insights).includes(p.key)), fs = a.facts.filter((f) => ids(i.facts).includes(f.id));
  if (!i.title || !i.caption || !i.slides.length || !i.brief) return ["faltam campos"];
  if (!i.format) out.push("o formato não é um dos permitidos");
  if (!pts.length) out.push("não usa nenhum dos pontos escolhidos (insights)");
  else if (strict && size && pts.length !== size) out.push(`usa ${pts.length} dos pontos escolhidos; tem de usar ${sizeText(size, a.points.length)} (insights)`);
  if (!pts.some((p) => DATA_SOURCES.includes(p.source)) && !fs.some((f) => EVIDENCE_SOURCES.includes(f.source))) out.push("falta um dado de Analítica, Concorrentes, Tendências, Público ou Auditoria que a sustente (facts)");
  if (!aboutBrand([i.title, i.brief, i.caption, ...i.slides.map((s) => `${s.title} ${s.text} ${s.visual}`)].join(" "), a.brand)) out.push("não fala de nenhum produto, serviço ou tema da marca: tem de assentar num deles, dito pelo nome");
  out.push(...voiceFaults(i.title, a.voice, i.caption));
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
  const used = a.points.filter((p) => ids(i.insights).includes(p.key));
  const points = used.map(({ key: _k, ...p }) => p);
  const decided = Object.fromEntries(used.flatMap((p) => { const d = i.decided?.find((x) => x.key === p.key); return d ? [[p.id, d.text]] : []; }));
  const cited = a.facts.filter((f) => ids(i.facts).includes(f.id) && f.source !== "Estratégia" && f.source !== "Produtos" && f.source !== "Datas" && !points.some((p) => p.url && p.url === f.url));
  // O dado do formato escolhido, quando existe, mostra-se sempre primeiro.
  const fmt = a.facts.find((f) => f.source === "Analítica" && f.format === i.format && / a mediana$/.test(f.label) && /rendeu [\d,]+× /.test(f.text) && Number((f.label.match(/([\d,]+)×/)?.[1] ?? "0").replace(",", ".")) >= 1.1);
  const ev = [...(fmt ? [fmt] : []), ...cited.filter((f) => f !== fmt)].slice(0, 4);
  return {
    id, title: i.title, format: i.format, platform: i.platform, pillar: i.pillar, brief: i.brief, objective: i.objective, audio: i.audio, slides: i.slides, caption: i.caption, tags: picked, points,
    evidence: ev.map((f) => ({ source: f.source, label: f.label, href: f.href, url: f.url })), ...(Object.keys(decided).length ? { decided } : {}), confirm: i.confirm, at, ...(a.voice ? { voice: true } : {}),
  };
}

/* ---------- Memória e calendário ---------- */

/** Guarda uma leva nova: as guardadas e usadas ficam; as anteriores ficam enquanto couberem; o resto passa à lista do que não se repete. `fill` só acrescenta às que estão no ecrã. */
export function addBatch(d: BrainstormData, batch: BsIdea[], points: Point[], fill = false, max = 64): BrainstormData {
  const keep = d.ideas.filter((i) => i.state !== "dispensada" && (i.state || i.refine));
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

/** O que mais sai destes dados: ideias que usam algum deles, juntamente com outros. */
export function relatedIdeas(d: BrainstormData, selected: Point[]): BsIdea[] {
  const on = new Set(selected.map((p) => p.id)), exact = new Set(ideasFor(d, selected).map((i) => i.id));
  return openIdeas(d).filter((i) => !exact.has(i.id) && i.points.some((p) => on.has(p.id)));
}
/** Todas as que não foram dispensadas, da mais recente para a mais antiga. */
export const openIdeas = (d: BrainstormData): BsIdea[] => d.ideas.filter((i) => i.state !== "dispensada").sort((a, b) => b.at.localeCompare(a.at));

/** As ideias que se mostram com os pontos escolhidos, das que combinam mais para as que combinam menos. */
export function ideasFor(d: BrainstormData, selected: Point[]): BsIdea[] {
  const on = new Set(selected.map((p) => p.id));
  return d.ideas.filter((i) => i.state !== "dispensada" && i.points.length > 0 && i.points.every((p) => on.has(p.id))).sort((a, b) => b.points.length - a.points.length || b.at.localeCompare(a.at));
}

export const sizeOf = (platform: string, format: string) => { const r = RATIOS.find((x) => x.v === defaultRatio(platform, format)); return r ? { ratio: r.v, px: r.size.replace("×", " × ") } : null; };

/** A publicação completa para o calendário (sem data, fica por agendar): briefing, slides, legenda, hashtags e ligações de referência. */
export function postOfIdea(i: BsIdea, brandId: string, id: string, newId: (p: string) => string, date = ""): Post {
  const size = sizeOf(i.platform, i.format);
  const links = i.points.filter((p) => p.url && p.source !== "Necessidade da marca" && p.source !== "Analítica").map((p) => `${p.title} (${p.url})`);
  return {
    ...emptyPost(id, brandId, date), title: i.title, format: i.format, platforms: [i.platform], pillar: i.pillar, objective: i.objective, concept: [i.brief, i.audio ? `Áudio: ${i.audio}` : "", i.confirm.length ? `A confirmar com a marca: ${i.confirm.join("; ")}` : "", links.length ? `Referências: ${links.join("; ")}` : ""].filter(Boolean).join("\n"),
    spec: [`${i.format}${i.slides.length > 1 ? `, ${i.slides.length} ${creativeKind(i.format) === "video" ? "planos" : creativeKind(i.format) === "story" ? "frames" : "slides"}` : ""}`, size ? `${size.ratio} (${size.px})` : ""].filter(Boolean).join(", "),
    slides: i.slides.map((s) => patchSlide({ id: newId("s_"), text: "" }, { title: s.title, body: s.text, visual: s.visual, voice: s.voice, time: s.time })),
    caption: i.caption, hashtags: i.tags.map((t) => t.tag).join(" "),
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
