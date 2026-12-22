import { NextResponse } from "next/server";
import { withBudget } from "@/lib/apify";
import { liveServer, requireTeam } from "@/lib/server";
import { apiError, aiReady, NO_AI } from "@/lib/claude-run";
import { buildBlogs } from "@/lib/blogs";

export const maxDuration = 300;

/** Blogs do setor. Body: { brand_id, update?: "tudo" | "fontes" }. Guarda em insights `blogs-<marca>` e devolve quantos artigos ficaram prontos e quantos estão por ler. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Liga o Supabase para recolher os blogs." }, { status: 503 });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
  const { brand_id, update } = (await req.json().catch(() => ({}))) as { brand_id?: string; update?: string };
  if (!brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try {
    return NextResponse.json(await buildBlogs(brand_id, { update: update === "tudo" || update === "fontes" ? update : undefined, max: 2 }));
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));
