import "server-only";
import { searchMany } from "./web-search";
import { fbPagesIn, igHandlesIn, instagramFull, instagramSearchUsers, type IgFull } from "./apify";
import { exaSearch } from "./web-reach";
import { geminiGrounded } from "./gemini";
import { countryOf } from "./country-check";
import type { Competitor } from "./types";

/**
 * Encontra as redes de um concorrente que só tem nome (ou nome e site), sem adivinhar contas:
 * 1. lê o site (as marcas põem os links das redes no rodapé);
 * 2. se faltar alguma rede, pesquisa no Google só no Instagram, no Facebook e no TikTok pelo nome;
 * 3. cada conta do Instagram é confirmada no perfil público (nome, site ou @ têm de bater com a marca).
 * Devolve só o que encontrou com prova; o resto fica vazio.
 */

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const STOP = new Set(["grupo", "group", "lda", "sa", "the", "de", "da", "do", "dos", "das", "e", "and", "oficial", "official", "portugal", "pt"]);
const keyOf = (name: string) => {
  const words = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\(.*?\)/g, " ").split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w));
  return { full: words.join(""), words };
};
/** O texto (um @, um endereço de página ou um nome) refere-se à marca? */
function matches(name: string, text: string, site = ""): boolean {
  const k = keyOf(name);
  const t = norm(text);
  if (!k.full || !t) return false;
  if (t.includes(k.full) || (k.full.length >= 5 && k.full.includes(t) && t.length >= 5)) return true;
  const longWords = k.words.filter((w) => w.length >= 4);
  if (longWords.length >= 2 && longWords.every((w) => t.includes(w))) return true;
  const dom = site.replace(/^https?:\/\/(www\.)?/, "").split(/[/.]/)[0];
  return dom.length >= 4 && t.includes(norm(dom));
}

const TT_SKIP = new Set(["discover", "tag", "music", "foryou", "explore", "live", "about", "legal"]);
function tiktokHandlesIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/tiktok\.com\/@([A-Za-z0-9._]{2,30})/g)) if (!TT_SKIP.has(m[1].toLowerCase())) out.add(m[1].toLowerCase());
  return [...out];
}

export async function siteHtml(url: string): Promise<string> {
  const u = url.startsWith("http") ? url : `https://${url}`;
  try {
    const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36" }, signal: AbortSignal.timeout(15000), cache: "no-store" });
    if (r.ok) { const t = await r.text(); if (/instagram\.com|facebook\.com|tiktok\.com/.test(t)) return t; }
  } catch { /* segue para o leitor */ }
  try {
    const r = await fetch(`https://r.jina.ai/${u}`, { headers: { Accept: "text/plain" }, signal: AbortSignal.timeout(25000), cache: "no-store" });
    return r.ok ? await r.text() : "";
  } catch { return ""; }
}

const WD_COUNTRY: Record<string, string> = { PT: "Q45", ES: "Q29", BR: "Q155", FR: "Q142", GB: "Q145", US: "Q30" };
const WD_UA = { "User-Agent": "PainelSocialMedia/1.0 (https://socialmediadashboard-jet.vercel.app)" };

/**
 * Wikidata (grátis, sem chave): muitas marcas têm lá o @ do Instagram (P2003), a página de Facebook (P2013),
 * o TikTok (P7085), o site (P856) e o país (P17), escritos por pessoas. Só aceita entradas do país da marca.
 */
export async function wikidataSocials(name: string, cc = "PT"): Promise<{ instagram: string; facebook: string; tiktok: string; website: string }> {
  const none = { instagram: "", facebook: "", tiktok: "", website: "" };
  try {
    const q = await fetch(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&limit=7&language=pt&uselang=pt&search=${encodeURIComponent(name)}`, { headers: WD_UA, signal: AbortSignal.timeout(10000), cache: "no-store" });
    if (!q.ok) return none;
    const ids = (((await q.json()) as { search?: { id: string }[] }).search ?? []).map((x) => x.id).slice(0, 7);
    if (!ids.length) return none;
    const e = await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims|labels&languages=pt|en&ids=${ids.join("|")}`, { headers: WD_UA, signal: AbortSignal.timeout(10000), cache: "no-store" });
    if (!e.ok) return none;
    type Claim = { mainsnak?: { datavalue?: { value?: unknown } } };
    const ents = (((await e.json()) as { entities?: Record<string, { claims?: Record<string, Claim[]>; labels?: Record<string, { value: string }> }> }).entities) ?? {};
    const val = (c: Claim[] | undefined) => { const v = c?.[0]?.mainsnak?.datavalue?.value; return typeof v === "string" ? v : (v && typeof v === "object" && "id" in v ? String((v as { id: string }).id) : ""); };
    for (const id of ids) {
      const x = ents[id];
      if (!x?.claims) continue;
      const label = x.labels?.pt?.value ?? x.labels?.en?.value ?? "";
      const country = (x.claims.P17 ?? []).map((c) => val([c]));
      if (!country.includes(WD_COUNTRY[cc] ?? "")) continue;
      if (!matches(name, label) && !matches(label, name)) continue;
      const ig = val(x.claims.P2003), fb = val(x.claims.P2013), tt = val(x.claims.P7085), site = val(x.claims.P856);
      if (ig || fb || tt) return { instagram: ig.toLowerCase(), facebook: fb ? `https://www.facebook.com/${fb}` : "", tiktok: tt.toLowerCase(), website: site };
    }
  } catch { /* sem resposta: seguem as outras fontes */ }
  return none;
}

export interface FoundSocials { instagram: string; facebook: string; tiktok: string; website: string; source: string; proof: string[] }

const SECTOR_STOP = new Set(["produtos", "produto", "marca", "marcas", "servicos", "serviços", "empresa", "loja", "online", "artesanal", "portuguesa", "portugues", "português", "nacional", "premium"]);
const sectorWords = (hints: string[]) => [...new Set(hints.join(" ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z]+/).filter((w) => w.length >= 5 && !SECTOR_STOP.has(w)))].slice(0, 8);

/**
 * Encontra e confirma as redes de um concorrente só com nome (ou nome e site). Várias fontes, por ordem:
 * 1. o site da marca (as redes estão no rodapé); sem site, procura o site oficial pelo nome;
 * 2. Google só no Instagram, Facebook e TikTok, com o nome completo E com o nome curto + o setor
 *    (ex.: "Grupo Primor" tem as redes como "Primor Charcutaria");
 * 3. pesquisa de contas no próprio Instagram e pesquisa na web (Exa, grátis);
 * 4. cada conta do Instagram é aberta e confirmada: o nome ou o @ têm de bater, não pode ser privada
 *    e tem de ser do país da marca (`countryOf`); entre várias, ganha a que bate com o site e com o setor.
 * O Facebook vem primeiro da página ligada ao Instagram confirmado. Nunca se adivinha um @.
 */
export async function findSocials(c: Pick<Competitor, "name" | "website" | "instagram" | "facebook" | "tiktok">, country = "PT", hints: string[] = []): Promise<FoundSocials> {
  const found: FoundSocials = { instagram: c.instagram || "", facebook: c.facebook || "", tiktok: c.tiktok || "", website: c.website || "", source: "", proof: [] };
  const name = c.name.replace(/\(teste\)/i, "").trim();
  const key = keyOf(name);
  const core = key.words.join(" ") || name;
  const sw = sectorWords(hints);
  const sector = sw.slice(0, 2).join(" ");
  const igCands = new Set<string>();

  // 0. Wikidata: redes escritas por pessoas, só de entradas do país da marca (o Instagram é confirmado à mesma no passo 4)
  const wd = await wikidataSocials(name, country);
  if (wd.instagram && !found.instagram) igCands.add(wd.instagram);
  if (wd.facebook && !found.facebook) { found.facebook = wd.facebook; found.proof.push("Facebook indicado na Wikidata"); found.source ||= "wikidata"; }
  if (wd.tiktok && !found.tiktok) { found.tiktok = wd.tiktok; found.proof.push("TikTok indicado na Wikidata"); found.source ||= "wikidata"; }
  if (wd.website && !found.website) found.website = wd.website;

  // 1. Links no site da marca
  if (c.website) {
    const html = await siteHtml(c.website);
    const ig = igHandlesIn(html);
    if (!found.instagram && ig.length) { ig.slice(0, 3).forEach((h) => igCands.add(h)); }
    if (!found.facebook) found.facebook = fbPagesIn(html).find((u) => !/sharer|share\.php|plugins/.test(u)) ?? "";
    if (!found.tiktok) found.tiktok = tiktokHandlesIn(html)[0] ?? "";
    if (ig.length || found.facebook || found.tiktok) { found.source = "site"; found.proof.push("Links no site oficial"); }
  }

  // 2 e 3. Pesquisas (Google nas redes, contas do Instagram, web)
  if (!found.instagram || !found.facebook || !found.tiktok) {
    const variants = [...new Set([`"${name}"`, core !== name.toLowerCase() ? `"${core}"` : "", sector ? `${core} ${sector}` : ""].filter(Boolean))];
    const queries = [
      ...(!found.instagram && !igCands.size ? variants.map((v) => `site:instagram.com ${v}`) : []),
      ...(!found.facebook ? variants.slice(0, 2).map((v) => `site:facebook.com ${v}`) : []),
      ...(!found.tiktok ? [`site:tiktok.com ${variants[variants.length - 1]}`] : []),
      ...(!found.website ? [`${name} site oficial`] : []),
    ];
    const [serps, igSearch, web, grounded] = await Promise.all([
      searchMany(queries, country).catch(() => []),
      !found.instagram && !igCands.size ? instagramSearchUsers([core, sector ? `${core} ${sector}` : ""].filter(Boolean), 8).catch(() => []) : Promise.resolve([]),
      !found.instagram && !igCands.size ? exaSearch(`${name} ${sector} instagram oficial`, 6).catch(() => []) : Promise.resolve([]),
      // Pesquisa Google do Gemini (só com faturação ativa na chave; senão devolve vazio)
      geminiGrounded(`Quais são as contas oficiais de Instagram, Facebook e TikTok da marca "${name}"${sector ? ` (${sector})` : ""} em ${country}? Responde só com os links completos dos perfis, um por linha. Se não tiveres a certeza, não respondas.`),
    ]);
    for (const h of igHandlesIn(grounded)) igCands.add(h);
    if (!found.facebook) { const fb = fbPagesIn(grounded).find((u) => matches(name, u.split("/").pop() ?? "") || matches(core, u.split("/").pop() ?? "")); if (fb) { found.facebook = fb; found.proof.push("Facebook encontrado na pesquisa Google"); } }
    if (!found.tiktok) { const tt = tiktokHandlesIn(grounded).find((h) => matches(name, h) || matches(core, h)); if (tt) { found.tiktok = tt; found.proof.push("TikTok encontrado na pesquisa Google"); } }
    const res = serps.flatMap((s) => s.organic);
    if (!found.website) {
      const site = res.find((r) => !/instagram|facebook|tiktok|linkedin|youtube|wikipedia|pinterest|twitter|x\.com|racius|einforma|infoempresas|cbinsights|crunchbase/.test(r.url) && (matches(name, r.url) || matches(core, r.url)));
      if (site) found.website = site.url.split("/").slice(0, 3).join("/");
    }
    for (const r of res) {
      for (const h of igHandlesIn(r.url)) igCands.add(h);
      for (const m of r.title.matchAll(/\(@([A-Za-z0-9._]{2,30})\)/g)) igCands.add(m[1].toLowerCase());
    }
    for (const x of igSearch) igCands.add(x.handle);
    for (const w of web) for (const h of igHandlesIn(w.url)) igCands.add(h);
    // Site encontrado pela pesquisa: ler as redes que lá estão
    if (found.website && !c.website && (!found.facebook || !igCands.size)) {
      const html = await siteHtml(found.website);
      igHandlesIn(html).slice(0, 3).forEach((h) => igCands.add(h));
      if (!found.facebook) found.facebook = fbPagesIn(html).find((u) => !/sharer|share\.php|plugins/.test(u)) ?? "";
      if (!found.tiktok) found.tiktok = tiktokHandlesIn(html)[0] ?? "";
    }
    if (!found.facebook) {
      const page = res.flatMap((r) => fbPagesIn(r.url).map((u) => ({ u, title: r.title }))).find((p) => matches(name, p.u.split("/").pop() ?? "") || matches(name, p.title) || matches(core, p.title));
      if (page) { found.facebook = page.u; found.source ||= "pesquisa"; found.proof.push("Página de Facebook com o mesmo nome"); }
    }
    if (!found.tiktok) {
      const tt = res.flatMap((r) => tiktokHandlesIn(r.url).map((h) => ({ h, title: r.title }))).find((p) => matches(name, p.h) || matches(name, p.title) || matches(core, p.h));
      if (tt) { found.tiktok = tt.h; found.source ||= "pesquisa"; found.proof.push("Conta de TikTok com o mesmo nome"); }
    }
  }

  // 4. Confirmar o Instagram: abrir cada candidata e escolher a que bate com o nome, o país, o site e o setor
  if (!found.instagram && igCands.size) {
    const dom = found.website.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
    const profiles = await instagramFull([...igCands].slice(0, 10), true).catch(() => [] as IgFull[]);
    const scored = profiles.map((p) => {
      const nameOk = matches(name, p.handle, found.website) || matches(name, p.name, found.website) || matches(core, p.handle) || matches(core, p.name);
      const siteOk = Boolean(dom && p.website && norm(p.website).includes(norm(dom)));
      const v = countryOf(p, country);
      const text = norm(`${p.name} ${p.bio} ${p.category} ${p.handle}`);
      const sec = sw.filter((w) => text.includes(norm(w))).length;
      const ok = !p.private && (nameOk || siteOk) && v.verdict !== "nao";
      const score = (siteOk ? 6 : 0) + (nameOk ? 3 : 0) + Math.min(4, sec * 2) + (v.confirmed ? 3 : v.verdict === "sim" ? 2 : 0) + Math.log10((p.followers ?? 0) + 1) * 0.5 + (p.business ? 1 : 0);
      return { p, ok, score, v, siteOk, sec };
    }).filter((x) => x.ok).sort((a, b) => b.score - a.score);
    const best = scored[0];
    if (best) {
      found.instagram = best.p.handle;
      found.source ||= "pesquisa";
      found.proof.push(best.siteOk ? "Instagram ligado ao site oficial" : "Instagram com o mesmo nome", ...best.v.reasons.slice(0, 1));
      if (best.sec) found.proof.push("Bio e categoria do mesmo setor");
      if (!found.facebook && best.p.fbPage) found.facebook = `https://www.facebook.com/${best.p.fbPage.replace(/^.*facebook\.com\//, "")}`;
      if (!found.website && best.p.website && !/linktr|instagram|linkin\.bio|bio\.link/.test(best.p.website)) found.website = best.p.website;
    }
  }
  return found;
}

const LI_SKIP = /^(company\/)?(linkedin|feed|shareArticle|sharing|share)$/i;
const X_SKIP = new Set(["intent", "share", "home", "search", "hashtag", "i", "x", "twitter", "explore", "settings", "login", "signup", "tos", "privacy"]);
/**
 * LinkedIn (página de empresa) e X a partir das ligações do site da conta (normalmente no rodapé).
 * Só o que o próprio site aponta: nunca se adivinha uma página.
 */
export async function siteLinkedinX(site: string): Promise<{ linkedin: string; x: string }> {
  if (!site) return { linkedin: "", x: "" };
  const html = await siteHtml(site);
  const li = [...html.matchAll(/https?:\/\/(?:[a-z]{2,3}\.)?(?:www\.)?linkedin\.com\/(company|school|showcase)\/([A-Za-z0-9._%-]{2,100})/gi)]
    .map((m) => `https://www.linkedin.com/${m[1].toLowerCase()}/${m[2]}`).find((u) => !LI_SKIP.test(u.split("/").pop() ?? "")) ?? "";
  const x = [...html.matchAll(/https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:#!\/)?@?([A-Za-z0-9_]{2,15})(?=[/"'?#\s<]|$)/gi)]
    .map((m) => m[1].toLowerCase()).find((h) => !X_SKIP.has(h)) ?? "";
  return { linkedin: li, x };
}
