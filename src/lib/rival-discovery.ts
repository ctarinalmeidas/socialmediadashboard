import "server-only";
import { searchMany } from "./web-search";
import { keywordsOf, sharedKw, type BrandKeyword } from "./keywords-shared";
import { brandContext } from "./brand-context";
import { structured } from "./claude-run";
import { fbPagesIn, igHandlesIn, instagramFull, instagramSearchUsers, metaAds, secondsLeft, type IgFull } from "./apify";
import { exaSearch } from "./web-reach";
import { geminiGrounded } from "./gemini";
import { igHandle } from "./handles";
import { countryName, countryOf } from "./country-check";
import { fitLine, offMarket, productFit, type ProductFit } from "./rival-fit";
import type { Brand } from "./types";

/**
 * Procura de concorrentes nas redes, em etapas curtas (cada uma é um pedido próprio, para nunca passar dos 300 s da Vercel):
 *
 * 1. `plan`    setor, termos de pesquisa (na língua do país) e produtos; perfil da marca com as contas que o Instagram sugere.
 * 2. `search`  candidatas de 5 fontes: sugeridas pelo Instagram, pesquisa de contas no Instagram, Google (só Instagram,
 *              Facebook e TikTok), pesquisa na web (Exa, grátis) e anunciantes do setor na Meta Ad Library.
 *              A ronda 2 usa os produtos e a ronda 3 o setor mais largo, para haver sempre concorrentes.
 * 3. `verify`  perfil público de cada candidata: tem de ser pública, ativa (publicação nos últimos 60 dias) e do mesmo país
 *              (`countryOf`: "Sobre esta conta", site, telefone, cidades, língua). Contas de outro país saem logo.
 * 4. `judge`   o modelo só diz o que não se mede: se é marca com produto próprio e se vende o mesmo ao mesmo cliente.
 *              Sem modelo, passam só contas de empresa com sinais do país.
 *
 * Nunca se adivinha um @: todas as contas vêm de uma fonte e são abertas antes de entrar.
 */

export type Src = "site" | "rel1" | "rel2" | "igsearch" | "google" | "web" | "ads" | "gsearch" | "tags";
export const SRC_LABEL: Record<Src, string> = {
  site: "Site encontrado na pesquisa pelo nicho, com as redes ligadas",
  rel1: "Sugerida pelo Instagram como semelhante à marca",
  rel2: "Sugerida pelo Instagram a partir de outra concorrente",
  igsearch: "Aparece na pesquisa do Instagram pelo setor",
  google: "Aparece na pesquisa do Google pelo setor",
  web: "Aparece na pesquisa na web pelo setor",
  ads: "Anuncia no mesmo setor (Meta Ad Library)",
  gsearch: "Indicada pela pesquisa Google do Gemini",
  tags: "Publica nas hashtags do nicho com as publicações de topo",
};
const WEIGHT: Record<Src, number> = { site: 4, rel1: 4, rel2: 2.5, igsearch: 2, google: 1.5, web: 1.5, ads: 1.5, gsearch: 2, tags: 2.5 };
const DAY = 864e5;
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

export interface Plan { sector: string; broader: string; terms: string[]; igTerms: string[]; products: string[]; category: string; related: string[]; own: string;
  /** Núcleo das palavras-chave da marca: cada concorrente tem de partilhar pelo menos 3 (ou 2 com menos de 6 no núcleo). */
  core?: string[];
  /** Palavras do nicho (processo, origem): com o núcleo, dizem se as publicações falam dos mesmos produtos. */
  niche?: string[] }

/** Palavras que contam para "as publicações falam dos mesmos produtos": núcleo e nicho, senão produtos e termos do plano. */
export const fitWords = (plan: Plan) => { const w = [...(plan.core ?? []), ...(plan.niche ?? [])]; return w.length ? w : [...plan.products, ...plan.terms]; };
export interface Candidate { handle: string; src: Src[] }
/** Perfil confirmado (só o que o juízo e a lista precisam). */
export interface Checked {
  handle: string; name: string; bio: string; category: string; followers: number | null; website: string; picture: string; fbPage: string;
  business: boolean; captions: string[]; related: string[]; countryProof: string[]; countrySure: boolean; confirmed: boolean; src: Src[];
  /** Palavras do núcleo da marca que a conta usa (nome, categoria, bio, site e últimas legendas). */
  shared?: string[];
  /** Pesquisas em que o site apareceu (procura pelos sites). */
  queries?: string[];
  tiktok?: string;
  /** Quantas das últimas publicações falam dos produtos da marca. */
  fit?: ProductFit;
  /** Provas do mercado: pesquisas do Google, anúncios, Shopping, lojas onde se vende (`rival-market.ts`). */
  market?: string[];
}
export interface Rival {
  name: string; instagram: string; tiktok: string; facebook: string; website: string; why: string; source: string;
  followers?: number | null; picture?: string; category?: string;
  /** Provas por ordem de força, em frases curtas para mostrar. */
  evidence: string[];
  /** "confirmado" = país de "Sobre esta conta"; "provável" = pelo site, telefone, morada, locais e língua. */
  country: "confirmado" | "provável";
  score: number;
}

/** Corre uma promessa com limite de tempo; devolve `fallback` se não couber. */
async function timed<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  if (ms <= 0) return fallback;
  let t: ReturnType<typeof setTimeout> | undefined;
  const out = await Promise.race([p.catch(() => fallback), new Promise<T>((r) => { t = setTimeout(() => r(fallback), ms); })]);
  if (t) clearTimeout(t);
  return out;
}
const leftMs = (reserve = 20) => Math.max(0, (Math.min(secondsLeft(), 280) - reserve) * 1000);

/* ---------- 1. Plano ---------- */

export async function phasePlan(brand: Partial<Brand>): Promise<Plan> {
  const cc = (brand.country || "PT").toUpperCase();
  const where = countryName(cc);
  const own = igHandle(brand.links?.instagram || brand.handle || "");
  const [planR, seed] = await Promise.all([
    timed(structured<{ sector: string; broader: string; terms: string[]; igTerms: string[]; products: string[] }>(
      `Marca a analisar:\n${brandContext(brand)}\n\nDiz:\n- "sector": o setor exato desta marca em poucas palavras (ex.: "charcutaria artesanal");\n- "broader": o setor mais largo a que pertence (ex.: "produtos alimentares de carne");\n- "terms": 4 termos curtos que um cliente em ${where} escreveria no Google para encontrar marcas iguais (sem o nome da marca);\n- "igTerms": 4 termos de 1 ou 2 palavras para pesquisar contas de marcas no Instagram em ${where}, na língua de ${where} (sem pontuação);\n- "products": 4 produtos ou categorias de produto principais, em 1 a 3 palavras.`,
      { type: "object", additionalProperties: false, required: ["sector", "broader", "terms", "igTerms", "products"], properties: { sector: { type: "string" }, broader: { type: "string" }, terms: { type: "array", items: { type: "string" } }, igTerms: { type: "array", items: { type: "string" } }, products: { type: "array", items: { type: "string" } } } }, { light: true },
    ), 70_000, null),
    own ? timed(instagramFull([own]).then((r) => r[0] ?? null), 120_000, null) : Promise.resolve(null),
  ]);
  const base = planR ?? fallbackPlan(brand, seed);
  // Palavras-chave da marca (núcleo): passam a ser os termos de procura. Categoria primeiro, produtos depois.
  const kwAll = keywordsOf(brand as Brand).filter((x) => x.on && x.tier === "nucleo");
  if (kwAll.length >= 3) {
    const rank = (a: BrandKeyword, z: BrandKeyword) => Number(!!z.own) - Number(!!a.own) || z.n - a.n;
    const cat = kwAll.filter((x) => /categ/i.test(x.group)).sort(rank).map((x) => x.k);
    const prod = kwAll.filter((x) => !/categ/i.test(x.group)).sort(rank).map((x) => x.k);
    const all = [...cat, ...prod];
    const niche = keywordsOf(brand as Brand).filter((x) => x.on && x.tier === "nicho").sort((a, z) => z.n - a.n).map((x) => x.k).slice(0, 12);
    return { ...base, terms: all.slice(0, 4), igTerms: all.filter((k) => k.split(" ").length <= 2).slice(0, 4), products: (prod.length ? prod : all).slice(0, 4), category: seed?.category ?? "", related: seed?.related ?? [], own, core: all, niche };
  }
  return { ...base, category: seed?.category ?? "", related: seed?.related ?? [], own };
}

/** Plano sem o modelo: setor da ficha, categoria do Instagram e termos da bio da marca. */
function fallbackPlan(brand: Partial<Brand>, seed: IgFull | null) {
  const sector = (brand.sector || seed?.category || brand.name || "").trim();
  const ws = `${brand.sector ?? ""} ${seed?.bio ?? ""}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").match(/[a-z]{5,}/g) ?? [];
  const stop = new Set(["somos", "nossa", "nosso", "nossos", "nossas", "todos", "todas", "sobre", "online", "loja", "www", "https", "contacto", "encomendas", "desde"]);
  const top = [...new Set(ws.filter((w) => !stop.has(w)))].slice(0, 4);
  const terms = [sector, ...top].filter(Boolean).slice(0, 4);
  return { sector, broader: seed?.category || sector, terms, igTerms: terms, products: top };
}

/* ---------- 2. Candidatas ---------- */

export async function phaseSearch(brand: Partial<Brand>, plan: Plan, round = 1, exclude: string[] = [], related: string[] = [], tagOwners: string[] = []): Promise<{ candidates: Candidate[]; adPages: string[]; fbFound: string[] }> {
  const cc = (brand.country || "PT").toUpperCase();
  const where = countryName(cc);
  const hits = new Map<string, Set<Src>>();
  const skip = new Set([plan.own, ...exclude.map((x) => x.toLowerCase().replace(/^@/, ""))].filter(Boolean));
  const add = (h: string, src: Src) => {
    const k = h.toLowerCase().replace(/^@/, "").replace(/\.+$/, "");
    if (!k || skip.has(k) || k.length < 3) return;
    hits.set(k, (hits.get(k) ?? new Set()).add(src));
  };
  if (round === 1) for (const h of plan.related) add(h, "rel1");
  for (const h of related) add(h, "rel2");
  for (const h of tagOwners) add(h, "tags");

  // Termos de cada ronda: 1 = setor e termos; 2 = produtos; 3 = setor mais largo e "marcas portuguesas de…"
  const base = plan.core?.length ? (round === 1 ? plan.terms : round === 2 ? plan.products : [...plan.core.slice(4, 7), plan.sector]) : round === 1 ? [plan.sector, ...plan.terms] : round === 2 ? plan.products : [plan.broader, ...plan.products.slice(0, 2)];
  const terms = [...new Set(base.map((t) => t.trim()).filter(Boolean))].slice(0, 3);
  const ig = round === 1 ? plan.igTerms : terms;
  const igTerms = [...new Set([...ig.slice(0, 2).map((x) => `${x} ${where}`), ...ig])].slice(0, 4);
  const adj = cc === "PT" ? "portuguesa" : cc === "BR" ? "brasileira" : cc === "ES" ? "española" : where;
  const queries = [
    ...terms.slice(0, 2).map((t) => `site:instagram.com ${t} ${where}`),
    `site:facebook.com ${terms[0] ?? plan.sector} ${where}`,
    `site:tiktok.com ${terms[0] ?? plan.sector} ${where}`,
    ...terms.slice(0, 2).map((t) => `marca ${adj} de ${t} instagram`),
  ];
  const adsUrl = `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${cc}&q=${encodeURIComponent(terms[0] ?? "")}&search_type=keyword_unordered`;
  const budget = leftMs(30);
  const [igR, serps, web, ads, grounded] = await Promise.all([
    timed(instagramSearchUsers(igTerms, 15), budget, []),
    timed(searchMany(queries, cc), budget, []),
    timed(Promise.all(terms.slice(0, 2).map((t) => exaSearch(`marcas ${adj}s de ${t} no instagram`, 8))).then((x) => x.flat()), Math.min(budget, 45_000), []),
    round === 1 && secondsLeft() > 200 ? timed(metaAds("", adsUrl, true, 20), Math.min(budget, 100_000), []) : Promise.resolve([]),
    timed(geminiGrounded(`Lista até 15 marcas de ${where} que vendem ${terms.join(", ")} e têm conta no Instagram. Só marcas com produto próprio (não lojas, revistas ou influenciadores), sediadas em ${where}. Para cada uma escreve o link completo do Instagram (https://www.instagram.com/...), um por linha.`), 50_000, ""),
  ]);
  for (const h of igHandlesIn(grounded)) add(h, "gsearch");
  for (const x of igR) add(x.handle, "igsearch");
  const results = serps.flatMap((x) => x.organic);
  for (const r of results) {
    for (const h of igHandlesIn(`${r.url} ${r.description}`)) add(h, "google");
    for (const m of r.title.matchAll(/\(@([A-Za-z0-9._]{2,30})\)/g)) add(m[1], "google");
  }
  for (const w of web) for (const h of igHandlesIn(`${w.url} ${w.text}`)) add(h, "web");
  const adPages = [...new Set(ads.map((a) => a.pageName).filter(Boolean))];
  const fbFound = [...new Set(results.flatMap((r) => fbPagesIn(r.url)))];
  const score = (s: Set<Src>) => [...s].reduce((a, k) => a + WEIGHT[k], 0) + (s.size - 1) * 1.5;
  const candidates = [...hits.entries()].sort((a, b) => score(b[1]) - score(a[1])).slice(0, 40).map(([handle, s]) => ({ handle, src: [...s] }));
  return { candidates, adPages, fbFound };
}

/* ---------- 3. Confirmação ---------- */

export async function phaseVerify(brand: Partial<Brand>, candidates: Candidate[], core: string[] = [], words: string[] = core): Promise<{ checked: Checked[]; rejected: { handle: string; reason: string }[] }> {
  const cc = (brand.country || "PT").toUpperCase();
  const list = candidates.slice(0, 20);
  const profiles = await timed(instagramFull(list.map((c) => c.handle), true), leftMs(15), [] as IgFull[]);
  const recent = Date.now() - 60 * DAY;
  const checked: Checked[] = [], rejected: { handle: string; reason: string }[] = [];
  const byHandle = new Map(list.map((c) => [c.handle, c]));
  for (const p of profiles) {
    const c = byHandle.get(p.handle);
    if (!c) continue;
    if (p.private) { rejected.push({ handle: p.handle, reason: "conta privada" }); continue; }
    if ((p.posts ?? 0) <= 3 || !p.lastPostAt || Date.parse(p.lastPostAt) < recent) { rejected.push({ handle: p.handle, reason: "sem publicações nos últimos 60 dias" }); continue; }
    const v = countryOf(p, cc);
    if (v.verdict === "nao") { rejected.push({ handle: p.handle, reason: `conta de ${v.other || "outro país"}` }); continue; }
    const off = offMarket(`${p.name} ${p.handle} ${p.category}`, p.bio);
    if (off) { rejected.push({ handle: p.handle, reason: `fora do mercado (${off})` }); continue; }
    const fit = productFit(p.captions, words);
    if (!fit.ok) { rejected.push({ handle: p.handle, reason: `só ${fitLine(fit)}` }); continue; }
    checked.push({
      handle: p.handle, name: p.name, bio: p.bio, category: p.category, followers: p.followers, website: p.website, picture: p.picture, fbPage: p.fbPage,
      business: p.business, captions: p.captions.slice(0, 8), related: p.related.slice(0, 12),
      countryProof: v.reasons, countrySure: v.verdict === "sim", confirmed: v.confirmed, src: c.src, fit,
      shared: sharedKw(core, [p.name, p.category, p.bio, p.website, ...p.captions].join(" \n ")),
    });
  }
  return { checked, rejected };
}

/* ---------- 4. Juízo ---------- */

export async function phaseJudge(brand: Partial<Brand>, plan: Plan, input: Checked[], adPages: string[] = [], fbFound: string[] = []): Promise<Rival[]> {
  const cc = (brand.country || "PT").toUpperCase();
  const where = countryName(cc);
  let checked = input;
  if (!checked.length) return [];
  const words = fitWords(plan);
  // Antes do modelo: fora do mercado e publicações que não falam dos produtos saem já (regra medida, igual para todas as marcas).
  checked = checked.filter((p) => !offMarket(`${p.name} ${p.handle} ${p.category}`, p.bio) && (p.fit ?? productFit(p.captions, words)).ok);
  if (!checked.length) return [];
  const lines = checked.map((p, i) => `[${i}] ${p.handle ? `@${p.handle}` : p.fbPage || p.website} · ${p.name} · ${p.category || "sem categoria"}${p.shared?.length ? ` · palavras-chave da marca em comum: ${p.shared.join(", ")}` : ""} · ${p.followers ?? "?"} seguidores · sinais do país: ${p.countryProof.join(", ") || "nenhum"} · site: ${p.website || "?"} · bio: ${p.bio.replace(/\s+/g, " ").slice(0, 180)}\n   últimas legendas: ${p.captions.slice(0, 6).map((c) => c.slice(0, 130)).join(" | ") || "nenhuma"}`).join("\n");
  const judgedR = await timed(structured<{ items: { index: number; kind: "marca" | "revendedor" | "media" | "influenciador" | "outro"; sells: string; sameOffer: boolean; sameMarket: boolean; contentAboutProduct: boolean; country: "sim" | "nao" | "incerto"; why: string }[] }>(
    `Marca: ${brand.name} (${plan.sector}, ${where}). Produtos da marca: ${(plan.core?.length ? plan.core : plan.products).slice(0, 10).join(", ")}.\n${brandContext(brand)}\n\nContas encontradas:\n${lines}\n\n` +
    `Um concorrente direto vende produtos semelhantes aos da marca, ao mesmo tipo de cliente, no mesmo país, e as publicações dele mostram esses produtos. Para cada conta diz: ` +
    `"kind" (marca = marca ou produtor com produto próprio; revendedor = loja ou supermercado que vende muitas marcas; media = jornal, revista, blogue ou página de receitas; influenciador = pessoa sem produto próprio; outro = associação, sindicato, movimento, partido, entidade pública, evento ou qualquer conta que não vende), ` +
    `"sells" (o que vende, em até 6 palavras, tirado da bio, do site ou das legendas; "nada" se não vende), ` +
    `"sameOffer" (os produtos são semelhantes aos da marca, mesmo que noutra gama de preço; um grupo grande que vende outra categoria não conta), ` +
    `"sameMarket" (vende ao mesmo tipo de cliente que a marca, consumidor final ou empresas, em ${where}), ` +
    `"contentAboutProduct" (a maior parte das últimas legendas fala desses produtos; false se fala sobretudo de outra coisa: institucional, eventos, causas, outras marcas do grupo), ` +
    `"country" (a conta é de ${where}? usa os sinais do país, a língua das legendas e da bio, a cidade e os locais; atenção a português do Brasil e a espanhol; "incerto" se não houver sinais) ` +
    `e "why" numa frase concreta com o que vende e porque disputa o mesmo cliente. Não inventes nada que não esteja nos dados.`,
    { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", items: { type: "object", additionalProperties: false, required: ["index", "kind", "sells", "sameOffer", "sameMarket", "contentAboutProduct", "country", "why"], properties: { index: { type: "integer" }, kind: { type: "string", enum: ["marca", "revendedor", "media", "influenciador", "outro"] }, sells: { type: "string" }, sameOffer: { type: "boolean" }, sameMarket: { type: "boolean" }, contentAboutProduct: { type: "boolean" }, country: { type: "string", enum: ["sim", "nao", "incerto"] }, why: { type: "string" } } } } } }, { light: true },
  ), leftMs(10), null);
  // Sem modelo: só contas de empresa cujas publicações falam dos produtos (a regra medida já passou acima).
  const judged = judgedR ?? { items: checked.map((p, index) => ({ index, kind: looksPerson(p) || !p.business ? "outro" as const : "marca" as const, sells: "", sameOffer: true, sameMarket: true, contentAboutProduct: true, country: p.countrySure ? "sim" as const : "incerto" as const, why: `${p.category || "Conta"} encontrada na pesquisa pelo setor (${plan.sector}).` })) };

  const df = new Map<string, number>();
  for (const p of checked) for (const k of p.shared ?? []) df.set(k, (df.get(k) ?? 0) + 1);
  const out: Rival[] = [];
  for (const j of judged.items) {
    const p = checked[j.index];
    if (!p || j.kind !== "marca" || !j.sameOffer || !j.sameMarket || !j.contentAboutProduct || j.country === "nao") continue;
    // País: tem de haver prova medida (Sobre esta conta, site, telefone, cidade). Só com a língua, precisa também do juízo do modelo.
    if (!p.confirmed && !p.countrySure && !(p.countryProof.length && j.country === "sim")) continue;
    // Especificidade: tem de partilhar o núcleo das palavras-chave da marca (as mais raras entre as candidatas pesam mais).
    const core = plan.core ?? [];
    const shared = p.shared ?? [];
    if (core.length >= 3 && shared.length < (core.length >= 6 ? 3 : 2)) continue;
    const kwScore = shared.reduce((a, k) => a + 1 + Math.log((checked.length + 1) / (1 + (df.get(k) ?? 0))), 0);
    const country: Rival["country"] = p.confirmed ? "confirmado" : "provável";
    const sameCat = Boolean(plan.category && p.category && plan.category === p.category);
    const ads = adPages.some((n) => norm(n) && (norm(n) === norm(p.name) || norm(p.name).includes(norm(n)) || norm(n).includes(norm(p.handle))));
    const src = new Set<Src>(p.src); if (ads) src.add("ads");
    const evidence = [...src].sort((a, b) => WEIGHT[b] - WEIGHT[a]).map((k) => SRC_LABEL[k]);
    if (p.queries?.length) evidence.unshift(`Aparece no Google em "${p.queries[0]}"${p.queries.length > 1 ? ` e mais ${p.queries.length - 1} pesquisas` : ""}`);
    const fit = p.fit ?? productFit(p.captions, words);
    if (fit.n) evidence.unshift(`${fitLine(fit)} da marca`);
    if (p.market?.length) evidence.unshift(...p.market);
    if (shared.length) evidence.unshift(`Partilha ${shared.length}${core.length ? ` de ${core.length}` : ""} palavras-chave: ${shared.slice(0, 5).join(", ")}`);
    if (sameCat) evidence.push(`Mesma categoria no Instagram (${p.category})`);
    evidence.push(...p.countryProof.slice(0, 2));
    const score = (p.market?.length ?? 0) * 2.5 + fit.share * 4 + kwScore * 1.5 + [...src].reduce((a, k) => a + WEIGHT[k], 0) + (src.size - 1) * 1.5 + (sameCat ? 2 : 0) + (p.confirmed ? 2 : 0) + Math.min(2, p.countryProof.length * 0.5);
    const fb = p.fbPage ? `https://www.facebook.com/${p.fbPage.replace(/^.*facebook\.com\//, "")}` : (p.handle && fbFound.find((u) => norm(u).includes(norm(p.handle).slice(0, 10)))) || "";
    out.push({
      name: p.name || p.handle, instagram: p.handle, tiktok: p.tiktok ?? "", facebook: fb, website: p.website && !/linktr|instagram|linkin\.bio|bio\.link/.test(p.website) ? p.website : "",
      why: j.sells && j.sells !== "nada" && !j.why.toLowerCase().includes(j.sells.toLowerCase()) ? `Vende ${j.sells}. ${j.why}` : j.why, source: p.handle ? `https://www.instagram.com/${p.handle}/` : p.website || fb, followers: p.followers, picture: p.picture, category: p.category, evidence, country, score,
    });
  }
  out.sort((a, b) => b.score - a.score || (b.followers ?? 0) - (a.followers ?? 0));
  return out;
}

function looksPerson(p: Pick<Checked, "name" | "category">): boolean {
  return /nutricionista|nutritionist|personal|coach|blogger|blog|influenc|creator|criador|trainer|atleta|athlete|m[eé]dic[oa]\b|dr\.?\s|chef\b/i.test(`${p.name} ${p.category}`);
}
