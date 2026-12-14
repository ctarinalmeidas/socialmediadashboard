import { withBudget } from "@/lib/apify";
import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import { brandContext } from "@/lib/brand-context";
import { apiError, structured, aiReady, NO_AI } from "@/lib/claude-run";
import { apifyReady, fbPagesIn, googleSearch, igHandlesIn, instagramProfiles, type Serp } from "@/lib/apify";
import type { Brand } from "@/lib/types";

export const maxDuration = 300;

export interface Proposed { name: string; instagram: string; tiktok: string; facebook: string; website: string; why: string; source: string; followers?: number | null; picture?: string; category?: string }

const COUNTRY: Record<string, string> = { PT: "Portugal", ES: "Espanha", BR: "Brasil", FR: "França", GB: "Reino Unido", US: "Estados Unidos" };
const clean = (h?: string) => (h ?? "").replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").split(/[/?#]/)[0].toLowerCase();

/**
 * Procura concorrentes diretos sem adivinhar contas:
 * 1. o modelo diz o setor e as palavras de pesquisa; 2. pesquisas no Google (incluindo só no Instagram e no Facebook);
 * 3. as contas citadas nos resultados são confirmadas no Instagram (seguidores, bio, categoria);
 * 4. o modelo escolhe, entre as contas confirmadas, as que vendem o mesmo ao mesmo público.
 */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
  if (!apifyReady) return NextResponse.json({ error: "Falta o APIFY_TOKEN para pesquisar concorrentes." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { brand?: Partial<Brand>; exclude?: string[] };
  const brand = body.brand;
  if (!brand?.name) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  const cc = (brand.country || "PT").toUpperCase();
  const where = COUNTRY[cc] ?? cc;
  const own = new Set([clean(brand.links?.instagram), clean(brand.handle)].filter(Boolean));
  const excluded = new Set((body.exclude ?? []).map((x) => x.toLowerCase()));
  try {
    // 1. Setor e termos de pesquisa
    const plan = await structured<{ sector: string; terms: string[]; products: string[] }>(
      `Marca a analisar:\n${brandContext(brand)}\n\nDiz o setor exato desta marca em poucas palavras (ex.: "charcutaria artesanal") e dá 3 termos curtos que um cliente em ${where} escreveria no Google para encontrar marcas iguais (sem o nome da marca) e 3 produtos principais que vende.`,
      { type: "object", additionalProperties: false, required: ["sector", "terms", "products"], properties: { sector: { type: "string" }, terms: { type: "array", items: { type: "string" } }, products: { type: "array", items: { type: "string" } } } },
    );
    const terms = [plan.sector, ...plan.terms].filter(Boolean).slice(0, 3);
    const queries = [
      ...terms.slice(0, 2).map((t) => `site:instagram.com ${t} ${where}`),
      `site:facebook.com ${terms[0]} ${where}`,
      ...terms.slice(0, 2).map((t) => `melhores marcas de ${t} ${where}`),
      `${plan.products[0] ?? terms[0]} marca ${where} loja online`,
    ];
    const serps: Serp[] = await googleSearch(queries, cc);
    const results = serps.flatMap((x) => x.organic);
    if (!results.length) return NextResponse.json({ competitors: [], note: "A pesquisa no Google não devolveu resultados." });

    // 2. Contas citadas nos resultados
    const igCount = new Map<string, number>();
    for (const r of results) for (const h of igHandlesIn(`${r.url} ${r.description}`)) igCount.set(h, (igCount.get(h) ?? 0) + 1);
    // Títulos "Nome (@conta) • Instagram"
    for (const r of results) for (const m of r.title.matchAll(/\(@([A-Za-z0-9._]{2,30})\)/g)) igCount.set(m[1].toLowerCase(), (igCount.get(m[1].toLowerCase()) ?? 0) + 1);
    const candidates = [...igCount.entries()].filter(([h]) => !own.has(h)).sort((a, b) => b[1] - a[1]).map(([h]) => h).slice(0, 20);
    const profiles = await instagramProfiles(candidates).catch(() => []);
    const fbAll = results.flatMap((r) => fbPagesIn(r.url));

    // 3. Escolha entre as contas confirmadas (e marcas citadas em artigos, sem conta)
    const lines = profiles.map((p, i) => `[${i}] @${p.handle} · ${p.name} · ${p.category || "sem categoria"} · ${p.followers ?? "?"} seguidores · bio: ${p.bio.replace(/\s+/g, " ").slice(0, 160)} · site: ${p.website}`).join("\n");
    const web = results.filter((r) => !/instagram\.com/.test(r.url)).slice(0, 25).map((r) => `- ${r.title} | ${r.url} | ${r.description.slice(0, 200)}`).join("\n");
    const pick = await structured<{ chosen: { index: number; why: string }[]; others: { name: string; website: string; facebook: string; why: string }[] }>(
      `Marca: ${brand.name} (${plan.sector}, ${where}).\n${brandContext(brand)}\n\nContas de Instagram encontradas e confirmadas:\n${lines || "(nenhuma)"}\n\nOutros resultados da pesquisa:\n${web}\n\n` +
      `Escolhe até 10 concorrentes diretos: vendem o mesmo tipo de produto ao mesmo público em ${where}. Exclui lojas que só revendem muitas marcas, meios de comunicação, receitas, influenciadores sem produto, contas de outros países e: ${[...excluded].join(", ") || "nenhuma"}. ` +
      `Em "chosen" usa o número [i] das contas confirmadas. Em "others" põe marcas concorrentes que aparecem nos outros resultados mas sem conta confirmada (nome, site e página de Facebook só se estiverem nos resultados; senão string vazia). "why": uma frase concreta, com o que vendem e porque disputa o mesmo cliente.`,
      {
        type: "object", additionalProperties: false, required: ["chosen", "others"], properties: {
          chosen: { type: "array", items: { type: "object", additionalProperties: false, required: ["index", "why"], properties: { index: { type: "integer" }, why: { type: "string" } } } },
          others: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "website", "facebook", "why"], properties: { name: { type: "string" }, website: { type: "string" }, facebook: { type: "string" }, why: { type: "string" } } } },
        },
      },
    );
    const srcFor = (h: string) => results.find((r) => r.url.toLowerCase().includes(`instagram.com/${h}`) || r.title.toLowerCase().includes(`@${h}`))?.url ?? `https://www.instagram.com/${h}/`;
    const fbFor = (name: string, site: string) => {
      const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
      return fbAll.find((u) => key && u.toLowerCase().replace(/[^a-z0-9]/g, "").includes(key.slice(0, 10))) ?? (site.includes("facebook.com") ? site : "");
    };
    const out: Proposed[] = [];
    for (const c of pick.chosen) {
      const p = profiles[c.index];
      if (!p || out.some((o) => o.instagram === p.handle) || excluded.has((p.name || p.handle).toLowerCase())) continue;
      out.push({ name: p.name || p.handle, instagram: p.handle, tiktok: "", facebook: fbFor(p.name || p.handle, ""), website: p.website && !/linktr|instagram/.test(p.website) ? p.website : "", why: c.why, source: srcFor(p.handle), followers: p.followers, picture: p.picture, category: p.category });
    }
    const allText = results.map((r) => `${r.title} ${r.url} ${r.description}`).join(" ").toLowerCase();
    for (const o of pick.others) {
      if (out.length >= 10 || !o.name || out.some((x) => x.name.toLowerCase() === o.name.toLowerCase())) continue;
      if (!allText.includes(o.name.toLowerCase().slice(0, 12))) continue; // só nomes que estão mesmo nos resultados
      const site = o.website && allText.includes(o.website.replace(/^https?:\/\/(www\.)?/, "").split("/")[0].toLowerCase()) ? o.website : "";
      const fb = o.facebook && fbAll.includes(o.facebook) ? o.facebook : fbFor(o.name, "");
      out.push({ name: o.name, instagram: "", tiktok: "", facebook: fb, website: site, why: o.why, source: site || fb });
    }
    return NextResponse.json({ competitors: out.slice(0, 10), sector: plan.sector, queries, sources: results.slice(0, 20).map((r) => r.url) });
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));
