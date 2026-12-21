import { NextResponse } from "next/server";
import { withBudget } from "@/lib/apify";
import { liveServer, requireTeam } from "@/lib/server";
import { apiError, aiReady, NO_AI } from "@/lib/claude-run";
import { tagBrand } from "@/lib/content-tags";

export const maxDuration = 300;

/** Lê o conteúdo (imagem e legenda) das publicações da marca ainda por etiquetar. Body: { brand_id }. Guarda em insights `tags-<marca>`. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Liga o Supabase para analisar o conteúdo." }, { status: 503 });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
  const { brand_id } = (await req.json().catch(() => ({}))) as { brand_id?: string };
  if (!brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try {
    return NextResponse.json(await tagBrand(brand_id, 40));
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(280_000, () => handlePOST(req));
