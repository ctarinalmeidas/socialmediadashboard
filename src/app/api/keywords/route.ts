import { NextResponse } from "next/server";
import { apifyReady, instagram, withBudget } from "@/lib/apify";
import { admin, requireTeam } from "@/lib/server";
import { apiError } from "@/lib/claude-run";
import { extractKeywords } from "@/lib/keywords";
import { productsText } from "@/lib/products";
import { siteKnowledge } from "@/lib/site-knowledge";
import { igHandle } from "@/lib/handles";
import type { Brand } from "@/lib/types";

export const maxDuration = 300;

/**
 * Palavras-chave da marca (`src/lib/keywords.ts`). Body: { brand_id } ou { brand }. Lê o site e as legendas da marca já
 * recolhidas; numa marca nova ainda sem publicações, recolhe primeiro as últimas do Instagram. O painel guarda o resultado
 * em `brands.strat.keywords`, juntando-o às escolhas anteriores da equipa.
 */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = (await req.json().catch(() => ({}))) as { brand_id?: string; brand?: Brand };
  try {
    const sb = admin();
    const id = body.brand_id || body.brand?.id;
    const brand = (id ? (await sb.from("brands").select("*").eq("id", id).maybeSingle()).data : null) as Brand | null ?? body.brand ?? null;
    if (!brand?.name) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
    const { data: posts } = await sb.from("competitor_posts").select("caption").eq("competitor_id", `self-${brand.id}`).order("posted_at", { ascending: false }).limit(100);
    let captions = (posts ?? []).map((p) => (p.caption as string) || "").filter(Boolean);
    let bio = "";
    const ig = igHandle(brand.links?.instagram || brand.handle || "");
    if (apifyReady && ig && captions.length < 6) {
      const r = await instagram([ig]).catch(() => null);
      if (r) { captions = [...captions, ...r.posts.map((p) => p.caption)]; bio = r.profiles[0]?.bio ?? ""; }
    }
    const out = await extractKeywords({ brand, captions, bio, products: await productsText(brand.id).catch(() => "") });
    // O que o site diz (sobre, história, produtos…): fica na marca e entra no contexto de todos os pedidos ao modelo.
    const knowledge = await siteKnowledge(brand, out.pages).catch(() => null);
    return NextResponse.json({ list: out.list, sources: out.sources, errors: out.errors, knowledge, at: new Date().toISOString() });
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(240_000, () => handlePOST(req));
