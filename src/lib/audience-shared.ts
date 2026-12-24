/**
 * Descrição do público de cada marca (Cat, 24/12: "quero que use tudo"). Junta numa lista numerada de factos tudo o que o painel sabe de quem
 * segue, compra e comenta a marca, e só aceita frases que citem factos dessa lista. Regra igual para todas as marcas. Sem servidor nem React.
 * Guardado em `insights` id `audience-<marca>` (`kind = 'audience'`, sem migração); o texto em uso é o campo `brands.audience`.
 */
import { audienceComments, brandPicture, fitData, fitKey, offRoad, type FitItem } from "./feedback-fit-shared";
import type { GscRow } from "./gsc";
import { noDashes, unknownClaims } from "./idea-method";
import { productPrefs, PRODUCTS_ID, shownProducts, type ProductsData } from "./products-shared";
import type { Brand, BrandIntel, CompetitorPost, Insight } from "./types";
import { piecesOf, sureCovers, voiceData, voicePosts } from "./voice-shared";

/** De onde vem cada facto, pela ordem em que se mostra. */
export const AUDIENCE_SOURCES = [
  ["google", "Avaliações do Google"], ["instagram", "Comentários do Instagram"], ["facebook", "Comentários do Facebook"], ["publicacoes", "Publicações da marca"],
  ["site", "Site"], ["produtos", "Produtos e serviços"], ["pesquisas", "Pesquisas no Google"], ["segmentos", "Segmentos e auditoria"], ["internet", "Informação pública na internet"],
] as const;
export type AudienceSource = (typeof AUDIENCE_SOURCES)[number][0];
export const sourceLabel = (s: AudienceSource) => AUDIENCE_SOURCES.find(([k]) => k === s)?.[1] ?? "";
/** O que as pessoas escreveram. */
const SAID: AudienceSource[] = ["google", "instagram", "facebook"];

export interface AudienceFact { id: string; source: AudienceSource; text: string; /** Copiado tal e qual: mostra-se entre aspas. */ quote?: boolean; url?: string; /** Só para o pedido (rendimento, estrelas). */ note?: string; /** O que se mostra como prova, quando não é o texto inteiro. */ show?: string }

export const ASPECTS = ["Quem é", "O que procura", "O que valoriza", "O que pergunta", "O que o faz hesitar"] as const;
export type Aspect = (typeof ASPECTS)[number];
export interface AudiencePart { aspect: Aspect; text: string; proofs: Omit<AudienceFact, "id" | "note" | "show">[] }
export interface AudienceData {
  parts: AudiencePart[];
  /** Quantos registos de cada origem foram lidos. */
  read: Partial<Record<AudienceSource, number>>;
  at: string;
  /** O texto da leitura anterior: se a ficha ainda o tiver, ninguém o alterou e pode ser substituído. */
  prev?: string;
  rule?: number;
}
/** 2: comentários e avaliações escolhidos com o contexto da marca. Uma descrição anterior refaz-se uma vez, sozinha. */
export const AUDIENCE_RULE = 2;

export const AUDIENCE_ID = (brandId: string) => `audience-${brandId}`;
export const audienceData = (insights: Pick<Insight, "id" | "data">[], brandId: string) => insights.find((i) => i.id === AUDIENCE_ID(brandId))?.data as unknown as AudienceData | undefined;
export const audienceText = (d: Pick<AudienceData, "parts"> | undefined) => (d?.parts ?? []).map((p) => p.text).join(" ");
/**
 * A descrição entra sempre sozinha (Cat, 24/12: "não quero ser eu a descrever"): num campo vazio, com a leitura anterior ou com um texto proposto
 * por uma auditoria antiga (`proposed`). Só um texto escrito à mão fica como está.
 */
export const mayFill = (current: string, d: AudienceData, proposed: string[] = []) => { const c = current.trim(); return !c || [d.prev ?? "", ...proposed].some((x) => x.trim() === c); };
export const saidCount = (read: AudienceData["read"]) => SAID.reduce((n, s) => n + (read[s] ?? 0), 0);
/** Abaixo disto, o que as pessoas escrevem não chega para caracterizar o público. */
export const FEW_SAID = 10;

const cut = (s: string, n: number) => { const t = (s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, "")}…` : t; };
type Db = { insights: Pick<Insight, "id" | "brand_id" | "kind" | "data" | "created_at">[]; competitor_posts: CompetitorPost[]; brand_intel: Pick<BrandIntel, "brand_id" | "summary" | "created_at">[] };

/** Regulamentos e avisos legais dizem quem pode participar num passatempo, não quem é o público. */
const LEGAL = /regulament|passatempo|sorteio|giveaway|termos e condi|pol[ií]tica de (privacidade|cookies)|maior(es)? de (idade|\d)/i;
/** Uma linha do relatório sem etiquetas nem indicações de fonte. */
const tidy = (s: string) => s.replace(/^[\s#*>-]+|\*\*/g, "").replace(/\s*[[(](fontes?|source)\b[^\])]*[\])]?/gi, "").replace(/^(facto|recomenda[cç][aã]o|observa[cç][aã]o|nota)\s*:\s*/i, "").trim();

/** O que já se concluiu sobre o público noutras etapas, antes de avaliado. */
export function audienceClaims(brand: Brand, db: Db): (FitItem & { source: "segmentos" | "internet"; note?: string; show?: string })[] {
  const out: ReturnType<typeof audienceClaims> = [], rows = db.insights.filter((i) => i.brand_id === brand.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const seg = (parts: (string | false | undefined)[], sure: boolean) => out.push({ source: "segmentos", text: parts.filter(Boolean).join(". "), show: parts.filter(Boolean).slice(0, 2).join(": "), note: sure ? "com prova" : "por confirmar" });
  for (const p of (brand.personas ?? []).filter((x) => x.name)) seg([p.name, p.job || p.description, p.needs && `Deseja: ${p.needs}`, p.pains && `Impede: ${p.pains}`, p.objections && `Hesita: ${p.objections}`], p.evidence === "confirmado");
  for (const a of brand.strat?.audit?.audience ?? []) seg([a.segment, a.evidence], a.confirmed);
  const tool = rows.find((i) => i.kind === "tool" && (i.data as { tool?: string }).tool === "publico")?.data as unknown as { out?: { segments?: { name: string; job: string; needs: string; pains: string; confirmed: boolean }[] } } | undefined;
  for (const s of tool?.out?.segments ?? []) seg([s.name, s.job, s.needs && `Deseja: ${s.needs}`, s.pains && `Impede: ${s.pains}`], s.confirmed);
  const report = db.brand_intel.filter((i) => i.brand_id === brand.id && i.summary).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.summary ?? "";
  for (const l of report.split("\n").map(tidy).filter((x) => x.length > 40 && !/^https?:/.test(x) && !LEGAL.test(x)).slice(0, 60)) out.push({ source: "internet", text: l });
  return out;
}

/** Tudo o que o painel tem sobre o público da marca, numerado (P1, P2…). */
export function audienceFacts(brand: Brand, db: Db): AudienceFact[] {
  const out: AudienceFact[] = [], seen = new Set<string>();
  const add = (source: AudienceSource, text: string, more: Partial<AudienceFact> = {}) => {
    const t = more.quote ? text.trim() : cut(text, 400), k = `${source}|${t.toLowerCase()}`;
    if (t.length < 3 || seen.has(k)) return;
    seen.add(k);
    out.push({ id: `P${out.length + 1}`, source, text: t, ...more });
  };
  const rows = db.insights.filter((i) => i.brand_id === brand.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const last = <T,>(kind: string) => rows.find((i) => i.kind === kind)?.data as unknown as T | undefined;

  // Só o que foi escrito por clientes e fala do que a marca oferece (`feedback-fit-shared.ts`).
  for (const c of audienceComments(rows, brand)) {
    add(c.platform === "Google" ? "google" : c.platform === "Instagram" ? "instagram" : "facebook", c.text, { quote: true, show: c.bit, url: c.post_url || undefined, note: c.stars ? `${c.stars} de 5 estrelas` : undefined });
  }
  // Publicações: o que mais interessa a quem segue a marca vê-se nas que ficam acima do habitual, e o que não interessa nas que ficam abaixo.
  const posts = voicePosts(db.competitor_posts, brand.id), url = new Map(posts.map((p) => [p.id, p])), covers = sureCovers(voiceData(rows, brand.id));
  for (const p of piecesOf(posts, covers).sort((a, b) => b.ratio - a.ratio)) {
    const src = url.get(p.id);
    add("publicacoes", cut([p.cover.replace(/\s*\n\s*/g, " "), p.caption].filter(Boolean).join(". "), 300), {
      url: src?.url || undefined,
      note: [p.ratio ? `${p.ratio.toFixed(1).replace(".", ",")} vezes o habitual da conta` : "", src?.comments ? `${src.comments} comentários` : ""].filter(Boolean).join(", ") || undefined,
    });
  }
  const st = brand.strat ?? {};
  for (const f of st.siteKnowledge?.facts ?? []) add("site", `${f.area}: ${f.text}`, { url: f.url || undefined });
  const products = rows.find((i) => i.id === PRODUCTS_ID(brand.id))?.data as unknown as ProductsData | undefined;
  for (const p of shownProducts(products, productPrefs(brand)).filter((x) => !x.gone)) add("produtos", [p.name, p.group, p.detail?.audience && `Para quem: ${p.detail.audience}`, p.detail?.use && `Utilização: ${p.detail.use}`].filter(Boolean).join(". "), { show: p.detail?.audience ? `${p.name}: ${p.detail.audience}` : p.name, url: p.url || undefined });

  const trends = last<{ asked?: { question: string; url: string }[]; wheels?: { groups: { items: string[] }[] }[]; trends?: { rising?: { query: string }[]; top?: { query: string }[] }[] }>("trends");
  const radar = last<{ networks?: { google?: { searches?: string[]; questions?: string[] } }[] }>("radar");
  const gsc = last<{ rows?: GscRow[] }>("gsc");
  for (const r of (gsc?.rows ?? []).filter((x) => x.kind === "consulta").sort((a, b) => b.impressions - a.impressions).slice(0, 60)) add("pesquisas", r.key, { note: `${r.clicks} cliques para o site da marca` });
  for (const q of trends?.asked ?? []) add("pesquisas", q.question);
  for (const n of radar?.networks ?? []) for (const q of [...(n.google?.questions ?? []), ...(n.google?.searches ?? [])]) add("pesquisas", q);
  for (const t of trends?.trends ?? []) for (const q of [...(t.rising ?? []), ...(t.top ?? [])]) add("pesquisas", q.query);
  for (const w of trends?.wheels ?? []) for (const g of w.groups) for (const q of g.items) add("pesquisas", q);

  // Os segmentos e a informação da internet podem ter partido de um comentário sem relação com a marca: passam pela mesma avaliação.
  const marks = fitData(rows, brand.id)?.marks ?? {};
  for (const x of audienceClaims(brand, db)) if (marks[fitKey(x.source, x.text)]?.fit !== "fora") add(x.source, x.text, { note: x.note, show: x.show });
  return out;
}

export const readCount = (facts: AudienceFact[]): AudienceData["read"] => facts.reduce<AudienceData["read"]>((n, f) => ({ ...n, [f.source]: (n[f.source] ?? 0) + 1 }), {});

/** Limite de texto de cada origem no pedido: chega para todos os comentários na maior parte das marcas e nenhuma origem expulsa outra. */
const ROOM: Record<AudienceSource, number> = { google: 30000, instagram: 30000, facebook: 30000, publicacoes: 24000, site: 12000, produtos: 14000, pesquisas: 9000, segmentos: 8000, internet: 10000 };

/** Os factos que vão no pedido, por origem; os que não cabem não se podem citar nem contam como lidos. */
export function fitFacts(facts: AudienceFact[]): AudienceFact[] {
  const left = { ...ROOM };
  return facts.filter((f) => { const n = f.text.length + (f.note?.length ?? 0) + 10; if (n > left[f.source]) return false; left[f.source] -= n; return true; });
}
export const factsText = (facts: AudienceFact[]) => AUDIENCE_SOURCES.map(([k, label]) => {
  const l = facts.filter((f) => f.source === k);
  return l.length ? `## ${label}\n${l.map((f) => `[${f.id}] ${f.text.replace(/\s+/g, " ")}${f.note ? ` (${f.note})` : ""}`).join("\n")}` : "";
}).filter(Boolean).join("\n\n");

/** Sexo, idade, rendimento e situação familiar não se deduzem: só passam se o facto citado o disser. */
const DEMOGRAPHIC = /\b(mulher(es)?|homens?|feminin[oa]s?|masculin[oa]s?|jove(m|ns)|idos[oa]s?|s[eé]nior(es)?|reformad[oa]s?|adolescentes?|millennials?|gera[cç][aã]o [xyz]|classe (m[eé]dia|alta|baixa)|poder de compra|rendimentos?|fam[ií]lias?|casa(l|is)|filhos|pais|m[aã]es|avós|solteir[oa]s?|casad[oa]s?)\b/giu;
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Uma prova lê-se inteira: frases completas até ao limite, ou nada. */
export function wholeText(s: string, max = 220): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return /…$/.test(t) ? "" : t;
  return (t.slice(0, max + 1).match(/^.*[.!?](?=\s)/)?.[0] ?? "").trim();
}

export interface RawPart { aspect: string; text: string; facts: string[] }
/** Só fica o que se confirma: aspeto conhecido, factos que existem, sem números nem características pessoais que os factos citados não digam. */
export function checkParts(raw: RawPart[], facts: AudienceFact[], brand: Brand): { parts: AudiencePart[]; faults: string[] } {
  const by = new Map(facts.map((f) => [f.id, f])), parts: AudiencePart[] = [], faults: string[] = [], shown = new Set<string>(), picture = brandPicture(brand);
  for (const aspect of ASPECTS) {
    const r = raw.find((x) => x.aspect === aspect);
    const text = noDashes(r?.text ?? "").replace(/\s*[[(]\s*P\d+(?:\s*[,;e]\s*P\d+)*\s*[\])]/g, "").trim();
    if (!r || !text) continue;
    const cited = [...new Set(r.facts ?? [])].map((id) => by.get(id.replace(/[[\]\s]/g, ""))).filter((f): f is AudienceFact => !!f);
    if (!cited.length) { faults.push(`${aspect}: não cita nenhum facto da lista`); continue; }
    const base = cited.map((f) => `${f.text} ${f.note ?? ""}`).join("\n"), hay = fold(base);
    const nums = unknownClaims(text, base), who = [...text.matchAll(DEMOGRAPHIC)].map((m) => m[0]).filter((w) => !hay.includes(fold(w).replace(/(es|s)$/, "")));
    if (nums.length || who.length) { faults.push(`${aspect}: ${[...new Set([...nums, ...who])].join(", ")} não está nos factos citados`); continue; }
    if (offRoad(text, picture, [], true)) { faults.push(`${aspect}: fala de transporte ou de caminhos, que não descrevem os clientes desta marca`); continue; }
    if (/maior(es)? de (idade|\d)/i.test(text)) { faults.push(`${aspect}: uma condição de participação não descreve o público`); continue; }
    // Um caso isolado não descreve o público.
    const said = cited.filter((f) => SAID.includes(f.source)).length, other = cited.length - said;
    if (cited.length < 2 || (aspect === "Quem é" && said < 3 && !other)) { faults.push(`${aspect}: baseia-se num caso isolado; junta outros factos que o confirmem ou deixa de fora`); continue; }
    // Primeiro o que as pessoas escreveram, depois as outras origens, uma de cada vez.
    // Cada prova aparece uma só vez na página e nunca cortada a meio.
    const clean = cited.map((f) => ({ ...f, text: wholeText(f.show ?? f.text) || wholeText(f.text) })).filter((f) => f.text);
    const fresh = clean.filter((f) => !shown.has(f.text)), order = AUDIENCE_SOURCES.map(([k]) => (fresh.length ? fresh : clean).filter((f) => f.source === k)), proofs: AudienceFact[] = [];
    for (let i = 0; proofs.length < 4 && order.some((l) => l[i]); i++) for (const l of order) if (l[i] && proofs.length < 4) proofs.push(l[i]);
    for (const f of proofs) shown.add(f.text);
    parts.push({ aspect, text: /[.!?]$/.test(text) ? text : `${text}.`, proofs: proofs.map(({ source, text: t, quote, url }) => ({ source, text: t, ...(quote ? { quote } : {}), ...(url ? { url } : {}) })) });
  }
  return { parts, faults };
}
