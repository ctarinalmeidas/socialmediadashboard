import "server-only";
/**
 * Palavras-chave da marca, na auditoria inicial (ver `keywords-shared.ts`). Método (aprovado pela Cat a 16/12):
 * 1. Ler o site (página inicial e páginas do menu: produtos, categorias, loja, sobre) e as legendas e hashtags da marca.
 * 2. Candidatas: palavras e expressões de 2 e 3 palavras mais repetidas, sem palavras vazias nem genéricas.
 * 3. O modelo escolhe e classifica as específicas do nicho (núcleo, nicho, contexto); só ficam as que existem no texto.
 * 4. Procura real: sugestões do Google para as do núcleo, só as que contêm a palavra da marca.
 * Nunca o nome da marca, nomes de linhas, cidades sozinhas ou palavras genéricas.
 */
import { brandContext } from "./brand-context";
import { aiReady, structured } from "./claude-run";
import { readPage } from "./web-reach";
import { countIn, norm, type BrandKeyword, type KwTier } from "./keywords-shared";
import type { Brand } from "./types";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36";

/** Palavras vazias e genéricas: sozinhas nunca são palavras-chave (só dentro de uma expressão do nicho). */
const STOP = new Set(("a o as os um uma uns umas de do da dos das em no na nos nas por para pelo pela com sem sob sobre e ou mas que se ao aos à às " +
  "é são ser foi era está estão ter tem têm há mais menos muito muita muitos muitas todo toda todos todas este esta estes estas esse essa isso isto aquele " +
  "nosso nossa nossos nossas seu sua seus suas meu minha teu tua você vocês nós eles elas ele ela já também só ainda sempre nunca aqui ali onde quando como " +
  "porque pois então até desde entre cada outro outra outros outras novo nova novos novas melhor melhores grande grandes pequeno bom boa bons boas " +
  "prato pratos sabor sabores qualidade tradição tradicional tradicionais família receita receitas loja lojas encomenda encomendas compra compras comprar " +
  "produto produtos marca marcas empresa site online envio envios entrega entregas preço preços oferta ofertas promoção desconto natal páscoa verão inverno " +
  "dia dias ano anos hoje semana mês amor vida casa mesa momento momentos experiência descubra conheça saiba ver mais clique link bio siga segue partilhe " +
  "obrigado obrigada olá bem vindo vinda contacto contactos morada telefone email política privacidade cookies termos condições carrinho conta login " +
  "portugal português portuguesa portugueses portuguesas lisboa porto http https www com pt instagram facebook tiktok youtube").split(/\s+/).map(norm));

async function html(url: string): Promise<string> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "pt-PT,pt;q=0.9" }, signal: AbortSignal.timeout(12000), cache: "no-store" });
    return r.ok ? (await r.text()).slice(0, 600_000) : "";
  } catch { return ""; }
}

/** Páginas do menu que dizem o que a marca vende (produtos, categorias, loja, sobre). */
function menuPages(root: string, raw: string): string[] {
  let host = "";
  try { host = new URL(root).hostname.replace(/^www\./, ""); } catch { return []; }
  const out = new Set<string>();
  for (const m of raw.matchAll(/href=["']([^"'#?]+)["']/gi)) {
    let u = "";
    try { u = new URL(m[1], root).toString(); } catch { continue; }
    if (!u.includes(host) || /\.(jpg|jpeg|png|gif|webp|svg|pdf|css|js|xml)$/i.test(u)) continue;
    if (/produt|categor|colec|loja|shop|store|catalog|gama|sobre|about|quem-somos|historia|nossa/i.test(u)) out.add(u.replace(/\/$/, ""));
  }
  return [...out].sort((a, b) => a.length - b.length).slice(0, 6);
}

async function suggest(q: string, cc: string): Promise<string[]> {
  try {
    const r = await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&hl=${cc === "pt" ? "pt-PT" : cc}&gl=${cc}&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(8000), cache: "no-store", headers: { "User-Agent": UA } });
    if (!r.ok) return [];
    const j = (await r.json()) as [string, string[]];
    return j[1] ?? [];
  } catch { return []; }
}

/** Candidatas por frequência: palavras (5+ letras) e expressões de 2 e 3 palavras sem palavras vazias nas pontas. */
function candidates(text: string, banned: Set<string>): { k: string; n: number }[] {
  const words = norm(text).split(" ").filter(Boolean);
  const count = new Map<string, number>();
  const bump = (k: string) => count.set(k, (count.get(k) ?? 0) + 1);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.length >= 5 && !STOP.has(w) && !banned.has(w) && !/\d/.test(w)) bump(w);
    for (const len of [2, 3]) {
      const g = words.slice(i, i + len);
      if (g.length < len || STOP.has(g[0]) || STOP.has(g[len - 1]) || g.some((x) => banned.has(x) || /\d/.test(x) || x.length < 2)) continue;
      bump(g.join(" "));
    }
  }
  return [...count.entries()].filter(([k, n]) => n >= (k.includes(" ") ? 2 : 2)).map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n).slice(0, 160);
}

export interface KeywordInput { brand: Brand; captions: string[]; bio?: string }

export async function extractKeywords({ brand, captions, bio = "" }: KeywordInput): Promise<{ list: BrandKeyword[]; sources: string[]; errors: string[] }> {
  const errors: string[] = [];
  const sources: string[] = [];
  const cc = (brand.country || "PT").toLowerCase();
  // 1. Texto do site: página inicial e páginas do menu.
  let siteText = "";
  const site = brand.links?.site?.trim();
  if (site) {
    const root = /^https?:\/\//.test(site) ? site : `https://${site}`;
    const [first, raw] = await Promise.all([readPage(root, 20000), html(root)]);
    if (first.text) { siteText += ` ${first.text}`; sources.push(root); } else errors.push(`Site: ${first.log.status === "bloqueada" ? "bloqueado" : "não abriu"}.`);
    const pages = menuPages(root, raw);
    const more = await Promise.all(pages.map((u) => readPage(u, 8000).catch(() => null)));
    more.forEach((m, i) => { if (m?.text) { siteText += ` ${m.text}`; sources.push(pages[i]); } });
  }
  const socialText = [bio, ...captions].join(" \n ");
  if (!siteText.trim() && !socialText.trim()) return { list: [], sources, errors: [...errors, "Sem texto do site nem das redes para ler."] };
  const nSite = norm(siteText), nSocial = norm(socialText);

  // O nome da marca, o @ e as palavras do nome nunca são palavras-chave.
  const banned = new Set([...norm(brand.name).split(" "), ...norm(brand.handle || "").split(" ")].filter((w) => w.length > 2));
  const cands = candidates(`${siteText} \n ${socialText}`, banned);

  // 2–3. O modelo escolhe e classifica; só ficam as que existem no texto.
  type Pick = { k: string; tier: KwTier; group: string };
  let picked: Pick[] = [];
  if (aiReady()) {
    const sample = `SITE:\n${siteText.slice(0, 14000)}\n\nREDES (bio, legendas e hashtags):\n${socialText.slice(0, 9000)}`;
    const out = await structured<{ items: Pick[] }>(
      `${brandContext(brand)}\n\n${sample}\n\nPALAVRAS MAIS REPETIDAS NESTES TEXTOS: ${cands.slice(0, 120).map((c) => `${c.k} (${c.n})`).join(", ")}\n\n` +
      "Escolhe 35 a 45 palavras-chave ESPECÍFICAS do nicho desta marca, tiradas destes textos (palavras ou expressões que aparecem tal e qual no site ou nas redes, em minúsculas, 1 a 3 palavras). " +
      "Teste de cada palavra: pesquisada sozinha em Portugal, leva a marcas do mesmo nicho? Se não (prato, sabor, qualidade, tradição, família, receita, loja, Natal, presente, gourmet), fica de fora, a não ser numa expressão do nicho que exista no texto (ex.: 'tábua de enchidos'). " +
      "Nunca: o nome da marca, nomes de linhas ou produtos com marca própria, cidades ou regiões sozinhas, palavras de marketing. " +
      "tier: 'nucleo' (8 a 12: os produtos e a categoria, as mais específicas, ex.: presunto, enchidos, fumeiro, charcutaria), 'nicho' (processo, origem, variações, ex.: cura lenta, fumado, porco bísaro), 'contexto' (ocasiões e usos, ex.: petiscos, tábua de queijos). " +
      "group: Produtos, Categoria, Processo e origem ou Ocasiões.",
      { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", items: { type: "object", additionalProperties: false, required: ["k", "tier", "group"], properties: { k: { type: "string" }, tier: { type: "string", enum: ["nucleo", "nicho", "contexto"] }, group: { type: "string" } } } } } },
    ).catch((e) => { errors.push(`Modelo: ${e instanceof Error ? e.message : "erro"}`); return { items: [] as Pick[] }; });
    picked = out.items;
  }
  if (!picked.length) {
    // Sem modelo: as mais repetidas, as 10 primeiras no núcleo.
    picked = cands.filter((c) => !c.k.includes(" ") || c.n >= 3).slice(0, 40).map((c, i) => ({ k: c.k, tier: i < 10 ? "nucleo" : "nicho", group: i < 10 ? "Produtos" : "Processo e origem" }));
    errors.push("Palavras escolhidas só pela frequência (o modelo não respondeu).");
  }

  const seen = new Set<string>();
  const list: BrandKeyword[] = [];
  for (const p of picked) {
    const k = norm(p.k).replace(/-/g, " ").trim();
    if (!k || seen.has(k) || k.split(" ").some((w) => banned.has(w)) || (!k.includes(" ") && STOP.has(k))) continue;
    const s = countIn(k, nSite), r = countIn(k, nSocial);
    if (!s && !r) continue; // não existe no texto da marca
    seen.add(k);
    list.push({ k: p.k.toLowerCase().trim(), tier: p.tier, group: p.group || "Produtos", n: s + r, where: [...(s ? ["site" as const] : []), ...(r ? ["redes" as const] : [])], on: true });
  }

  // 4. Procura real: como as pessoas pesquisam as do núcleo (só sugestões que contêm a palavra da marca).
  const core = list.filter((x) => x.tier === "nucleo").sort((a, b) => b.n - a.n).slice(0, 8);
  const sugg = await Promise.all(core.map((c) => suggest(c.k, cc).then((xs) => xs.map((x) => ({ x, from: c })))));
  for (const { x, from } of sugg.flat()) {
    if (list.length >= 50) break;
    const k = norm(x);
    const words = k.split(" ");
    if (seen.has(k) || words.length < 2 || words.length > 4 || words.some((w) => banned.has(w)) || !countIn(from.k, k)) continue;
    if (/\b(perto de mim|continente|pingo doce|lidl|auchan|intermarche|mercadona|preco|pre[cç]o|receita|wikipedia)\b/.test(k)) continue;
    seen.add(k);
    list.push({ k: x.toLowerCase().trim(), tier: "nicho", group: from.group, n: 0, where: ["pesquisa"], on: true });
  }
  if (core.length && !sugg.flat().length) errors.push("Sugestões do Google sem resposta.");
  return { list: list.slice(0, 50), sources, errors };
}
