import "server-only";
import { brandContext } from "./brand-context";
import { structured } from "./claude-run";
import { fbPagesIn, googleSearch, igHandlesIn, instagramFull, instagramSearchUsers, metaAds, secondsLeft, type IgFull } from "./apify";
import { igHandle } from "./handles";
import type { Brand } from "./types";

/**
 * Procura de concorrentes nas redes, sem adivinhar contas, com quatro fontes cruzadas:
 * 1. as contas que o próprio Instagram sugere como semelhantes à marca (e às semelhantes mais fortes);
 * 2. a pesquisa de perfis do Instagram com os termos do setor;
 * 3. a pesquisa no Google (também só no Instagram e no Facebook);
 * 4. os anunciantes do mesmo setor na Meta Ad Library.
 * Depois confirma cada conta (país, categoria, atividade, tipo de conta) e ordena pela força das provas.
 */

export interface Rival {
  name: string; instagram: string; tiktok: string; facebook: string; website: string; why: string; source: string;
  followers?: number | null; picture?: string; category?: string;
  /** Provas por ordem de força, em frases curtas para mostrar. */
  evidence: string[];
  /** "confirmado" = país de "Sobre esta conta"; "provável" = pela língua, morada ou locais das publicações. */
  country: "confirmado" | "provável";
  score: number;
}

const COUNTRY: Record<string, { name: string; en: string }> = {
  PT: { name: "Portugal", en: "portugal" }, ES: { name: "Espanha", en: "spain" }, BR: { name: "Brasil", en: "brazil" },
  FR: { name: "França", en: "france" }, GB: { name: "Reino Unido", en: "united kingdom" }, US: { name: "Estados Unidos", en: "united states" },
};
const DAY = 864e5;

type Src = "rel1" | "rel2" | "igsearch" | "google" | "ads";
const LABEL: Record<Src, string> = {
  rel1: "Sugerida pelo Instagram como semelhante à marca",
  rel2: "Sugerida pelo Instagram a partir de outra concorrente",
  igsearch: "Aparece na pesquisa do Instagram pelo setor",
  google: "Aparece na pesquisa do Google pelo setor",
  ads: "Anuncia no mesmo setor (Meta Ad Library)",
};
const WEIGHT: Record<Src, number> = { rel1: 4, rel2: 2, igsearch: 2, google: 1.5, ads: 1.5 };
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

export async function discoverRivals(brand: Partial<Brand>, exclude: string[] = []): Promise<{ rivals: Rival[]; sector: string; checked: number; sources: Record<Src, number> }> {
  const cc = (brand.country || "PT").toUpperCase();
  const where = COUNTRY[cc]?.name ?? cc;
  const own = igHandle(brand.links?.instagram || brand.handle || "");
  const excluded = new Set(exclude.map((x) => norm(x)));

  // 0. Setor e termos (o modelo), e o perfil da própria marca com as sugeridas pelo Instagram
  const [planR, seed] = await Promise.all([
    structured<{ sector: string; terms: string[]; igTerms: string[]; products: string[] }>(
      `Marca a analisar:\n${brandContext(brand)}\n\nDiz o setor exato desta marca em poucas palavras (ex.: "charcutaria artesanal"), 3 termos curtos que um cliente em ${where} escreveria no Google para encontrar marcas iguais (sem o nome da marca), 3 termos de 1 ou 2 palavras para pesquisar contas no Instagram em ${where} (na língua local, sem pontuação) e 3 produtos principais.`,
      { type: "object", additionalProperties: false, required: ["sector", "terms", "igTerms", "products"], properties: { sector: { type: "string" }, terms: { type: "array", items: { type: "string" } }, igTerms: { type: "array", items: { type: "string" } }, products: { type: "array", items: { type: "string" } } } },
    ).then((x) => x, () => null),
    own ? instagramFull([own]).then((r) => r[0] ?? null).catch(() => null) : Promise.resolve(null),
  ]);
  // Sem resposta do modelo, a procura continua com o que a marca já diz de si (setor da ficha, categoria do Instagram, palavras da bio).
  const plan = planR ?? fallbackPlan(brand, seed);
  // Termos de pesquisa no Instagram com o país, para não trazer contas de outros países com a mesma língua.
  const igTerms = [...new Set([...(plan.igTerms.length ? plan.igTerms : plan.terms).slice(0, 2).map((x) => `${x} ${where}`), ...(plan.igTerms.length ? plan.igTerms : plan.terms)])].slice(0, 4);

  const hits = new Map<string, Set<Src>>();
  const add = (h: string, src: Src) => {
    const k = h.toLowerCase().replace(/^@/, "");
    if (!k || k === own) return;
    hits.set(k, (hits.get(k) ?? new Set()).add(src));
  };
  for (const h of seed?.related ?? []) add(h, "rel1");

  // 1-4. Fontes em paralelo (cada uma pode falhar sem parar as outras)
  const terms = [plan.sector, ...plan.terms].filter(Boolean).slice(0, 3);
  const queries = [
    ...terms.slice(0, 2).map((t) => `site:instagram.com ${t} ${where}`),
    `site:facebook.com ${terms[0]} ${where}`,
    ...terms.slice(0, 2).map((t) => `melhores marcas de ${t} ${where}`),
  ];
  const adsUrl = `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${cc}&q=${encodeURIComponent(terms[0] ?? "")}&search_type=keyword_unordered`;
  const [ig, serps, ads] = await Promise.allSettled([
    instagramSearchUsers(igTerms, 15),
    googleSearch(queries, cc),
    secondsLeft() > 200 ? metaAds("", adsUrl, true, 20) : Promise.resolve([]),
  ]);
  if (ig.status === "fulfilled") for (const x of ig.value) add(x.handle, "igsearch");
  const results = serps.status === "fulfilled" ? serps.value.flatMap((x) => x.organic) : [];
  for (const r of results) {
    for (const h of igHandlesIn(`${r.url} ${r.description}`)) add(h, "google");
    for (const m of r.title.matchAll(/\(@([A-Za-z0-9._]{2,30})\)/g)) add(m[1], "google");
  }
  const adPages = ads.status === "fulfilled" ? [...new Set(ads.value.map((a) => a.pageName).filter(Boolean))] : [];
  const fbFound = results.flatMap((r) => fbPagesIn(r.url));

  // 2.º nível: sugeridas pelo Instagram a partir das candidatas mais fortes
  const strongest = [...hits.entries()].sort((a, b) => b[1].size - a[1].size || Number(b[1].has("rel1")) - Number(a[1].has("rel1"))).slice(0, 4).map(([h]) => h);
  const level2 = secondsLeft() > 150 ? await instagramFull(strongest).catch(() => [] as IgFull[]) : [];
  for (const p of level2) for (const h of p.related.slice(0, 12)) add(h, "rel2");

  // Confirmação: perfil completo com país, até 30 candidatas por força das provas
  const score0 = (s: Set<Src>) => [...s].reduce((a, k) => a + WEIGHT[k], 0) + (s.size - 1) * 1.5;
  const ranked = [...hits.entries()].sort((a, b) => score0(b[1]) - score0(a[1])).slice(0, 30);
  const profiles = secondsLeft() > 90 ? await instagramFull(ranked.map(([h]) => h), true).catch(() => [] as IgFull[]) : [];
  const recent = Date.now() - 45 * DAY;
  const alive = profiles.filter((p) => !foreign(p, cc) && !p.private && (p.posts ?? 0) > 3 && p.lastPostAt && Date.parse(p.lastPostAt) >= recent && !excluded.has(norm(p.name || p.handle)) && !excluded.has(norm(p.handle)));
  for (const p of alive) if (adPages.some((n) => norm(n) && (norm(n) === norm(p.name) || norm(p.name).includes(norm(n)) || norm(n).includes(norm(p.handle))))) add(p.handle, "ads");
  if (!alive.length) return { rivals: [], sector: plan.sector, checked: profiles.length, sources: countSources(hits) };

  // O modelo classifica só o que não se mede: o que vende, o tipo de conta e o país quando a conta não o mostra
  const lines = alive.map((p, i) => `[${i}] @${p.handle} · ${p.name} · ${p.category || "sem categoria"} · ${p.followers ?? "?"} seguidores · país da conta: ${p.country || "não mostra"} · cidade: ${p.city || "?"} · locais das publicações: ${p.locations.join(", ") || "?"} · site: ${p.website || "?"} · bio: ${p.bio.replace(/\s+/g, " ").slice(0, 180)} · legendas: ${p.captions.slice(0, 2).join(" | ")}`).join("\n");
  const judgedR = await structured<{ items: { index: number; kind: "marca" | "revendedor" | "media" | "influenciador" | "outro"; sameOffer: boolean; country: "sim" | "nao" | "incerto"; why: string }[] }>(
    `Marca: ${brand.name} (${plan.sector}, ${where}).\n${brandContext(brand)}\n\nContas encontradas:\n${lines}\n\n` +
    `Para cada conta diz: "kind" (marca = marca ou produtor com produto próprio; revendedor = loja que vende muitas marcas; media = jornal, revista, blogue ou página de receitas; influenciador = pessoa sem produto próprio; outro), ` +
    `"sameOffer" (vende o mesmo tipo de produto ao mesmo tipo de cliente que a marca), "country" (a conta é de ${where}? usa o país da conta quando existe; senão a língua das legendas e da bio, a cidade e os locais; atenção a português do Brasil vs. de Portugal; "incerto" se não houver sinais) ` +
    `e "why" numa frase concreta com o que vende e porque disputa o mesmo cliente. Não inventes nada que não esteja nos dados.`,
    { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", items: { type: "object", additionalProperties: false, required: ["index", "kind", "sameOffer", "country", "why"], properties: { index: { type: "integer" }, kind: { type: "string", enum: ["marca", "revendedor", "media", "influenciador", "outro"] }, sameOffer: { type: "boolean" }, country: { type: "string", enum: ["sim", "nao", "incerto"] }, why: { type: "string" } } } } } },
  ).catch(() => null);
  // Sem o modelo: só passam contas de empresa com sinais locais e sem ar de pessoa, como prováveis.
  const judged = judgedR ?? { items: alive.map((p, index) => ({ index, kind: looksPerson(p) || !p.business ? "outro" as const : "marca" as const, sameOffer: true, country: localSignal(p, cc) ? "sim" as const : "incerto" as const, why: `${p.category || "Conta"} encontrada na pesquisa pelo setor (${plan.sector}).` })) };

  const out: Rival[] = [];
  for (const j of judged.items) {
    const p = alive[j.index];
    if (!p || j.kind !== "marca" || !j.sameOffer) continue;
    // País: o de "Sobre esta conta" manda; sem ele, o juízo do modelo com pelo menos um sinal local
    const shown = p.country.toLowerCase();
    let country: Rival["country"] | null = null;
    if (shown) country = shown.includes(where.toLowerCase()) || shown.includes(COUNTRY[cc]?.en ?? "#") || shown === cc.toLowerCase() ? "confirmado" : null;
    else if (j.country === "sim") country = "provável";
    if (!country) continue;
    const src = hits.get(p.handle) ?? new Set<Src>();
    const sameCat = Boolean(seed?.category && p.category && seed.category === p.category);
    const evidence = [...src].sort((a, b) => WEIGHT[b] - WEIGHT[a]).map((k) => LABEL[k]);
    if (sameCat) evidence.push(`Mesma categoria no Instagram (${p.category})`);
    evidence.push(country === "confirmado" ? `Conta de ${where} (indicado pelo Instagram)` : `Conta de ${where} (pela língua e localização)`);
    const score = score0(src) + (sameCat ? 2 : 0) + (country === "confirmado" ? 2 : 0);
    const fb = p.fbPage ? `https://www.facebook.com/${p.fbPage.replace(/^.*facebook\.com\//, "")}` : fbFound.find((u) => norm(u).includes(norm(p.handle).slice(0, 10))) ?? "";
    out.push({
      name: p.name || p.handle, instagram: p.handle, tiktok: "", facebook: fb, website: p.website && !/linktr|instagram/.test(p.website) ? p.website : "",
      why: j.why, source: `https://www.instagram.com/${p.handle}/`, followers: p.followers, picture: p.picture, category: p.category, evidence, country, score,
    });
  }
  out.sort((a, b) => b.score - a.score || (b.followers ?? 0) - (a.followers ?? 0));
  return { rivals: out.slice(0, 10), sector: plan.sector, checked: profiles.length, sources: countSources(hits) };
}

function countSources(hits: Map<string, Set<Src>>): Record<Src, number> {
  const c: Record<Src, number> = { rel1: 0, rel2: 0, igsearch: 0, google: 0, ads: 0 };
  for (const s of hits.values()) for (const k of s) c[k]++;
  return c;
}

/** Plano de pesquisa sem o modelo: setor da ficha, categoria do Instagram e termos da bio da marca. */
function fallbackPlan(brand: Partial<Brand>, seed: IgFull | null): { sector: string; terms: string[]; igTerms: string[]; products: string[] } {
  const sector = (brand.sector || seed?.category || brand.name || "").trim();
  const words = `${brand.sector ?? ""} ${seed?.bio ?? ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z]{5,}/g) ?? [];
  const stop = new Set(["somos", "nossa", "nosso", "nossos", "nossas", "todos", "todas", "sobre", "online", "loja", "www", "https", "contacto", "encomendas"]);
  const top = [...new Set(words.filter((w) => !stop.has(w)))].slice(0, 3);
  const terms = [sector, ...top].filter(Boolean).slice(0, 3);
  return { sector, terms, igTerms: terms.slice(0, 3), products: [] };
}

/** Domínios de país: o site de uma conta diz muitas vezes de onde ela é. */
const TLD: Record<string, string> = { br: "BR", ar: "AR", cl: "CL", co: "CO", mx: "MX", pe: "PE", uy: "UY", ve: "VE", es: "ES", fr: "FR", it: "IT", de: "DE", uk: "GB", us: "US", ru: "RU", ua: "UA", pl: "PL", pt: "PT", ao: "AO", mz: "MZ", nl: "NL", be: "BE" };
function siteCountry(url: string): string {
  const host = url.toLowerCase().replace(/^https?:\/\//, "").split(/[/?#]/)[0];
  const tld = host.split(".").pop() ?? "";
  return TLD[tld] ?? "";
}
/** Sinais claros de outro país: site com domínio de outro país, escrita não latina ou registos profissionais de outro país. */
function foreign(p: IgFull, cc: string): boolean {
  const sc = siteCountry(p.website);
  if (sc && sc !== cc) return true;
  const text = `${p.name} ${p.bio}`;
  if (/[\u0400-\u04FF\u0590-\u06FF\u3040-\u30FF\u4E00-\u9FFF]/.test(text)) return true;
  if (cc === "PT" && /\b(CRN|CRM|CREF)[-\s]?\d|\bbrasil\b|\bargentina\b|\bchile\b|\bm[eé]xico\b/i.test(text)) return true;
  return false;
}
function localSignal(p: IgFull, cc: string): boolean {
  if (siteCountry(p.website) === cc) return true;
  const where = COUNTRY[cc];
  const text = `${p.city} ${p.locations.join(" ")} ${p.bio}`.toLowerCase();
  return Boolean(where && (text.includes(where.name.toLowerCase()) || text.includes(where.en)));
}
function looksPerson(p: IgFull): boolean {
  return /nutricionista|nutritionist|personal|coach|blogger|blog|influenc|creator|criador|trainer|atleta|athlete|m[eé]dic[oa]\b|dr\.?\s/i.test(`${p.name} ${p.category}`);
}
