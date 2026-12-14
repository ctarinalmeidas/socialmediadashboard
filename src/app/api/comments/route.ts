import { withBudget } from "@/lib/apify";
import { NextResponse } from "next/server";
import { admin, liveServer, requireTeam } from "@/lib/server";
import { apifyReady, publicComments } from "@/lib/apify";

export const maxDuration = 300;

/** Comentários públicos das últimas publicações da marca (Instagram e Facebook), sem login nas contas. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!apifyReady) return NextResponse.json({ error: "Falta a chave gratuita do Apify (APIFY_TOKEN) nas variáveis da Vercel." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { brand_id?: string; posts?: { url: string; platform: string }[] };
  let posts = (body.posts ?? []).filter((p) => p?.url).slice(0, 12);
  // Só com a marca: usa as últimas publicações públicas já recolhidas (as que têm mais comentários primeiro).
  if (!posts.length && body.brand_id && liveServer) {
    const { data } = await admin().from("competitor_posts").select("url, platform, comments, posted_at").eq("competitor_id", `self-${body.brand_id}`).order("posted_at", { ascending: false }).limit(30);
    posts = (data ?? []).filter((p) => p.url).sort((a, b) => (b.comments ?? 0) - (a.comments ?? 0)).slice(0, 10);
  }
  if (!posts.length) return NextResponse.json({ error: "Ainda não há publicações públicas recolhidas da marca." }, { status: 400 });
  try {
    const r = await publicComments(posts);
    return NextResponse.json({ ...r, fetched_at: new Date().toISOString() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Não foi possível recolher os comentários." }, { status: 502 });
  }
}

export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));
