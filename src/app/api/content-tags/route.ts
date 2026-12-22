import { NextResponse } from "next/server";
import { withBudget } from "@/lib/apify";
import { liveServer, requireTeam } from "@/lib/server";
import { apiError, aiReady, NO_AI } from "@/lib/claude-run";
import { tagBrand, tagRivals } from "@/lib/content-tags";

export const maxDuration = 300;

/** Lê o conteúdo (imagem e legenda) das publicações ainda por etiquetar. Body: { brand_id, rivals? }. Guarda em insights `tags-<marca>` ou, com `rivals`, `tags-rivals-<marca>`. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Liga o Supabase para analisar o conteúdo." }, { status: 503 });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
  const { brand_id, rivals } = (await req.json().catch(() => ({}))) as { brand_id?: string; rivals?: boolean };
  if (!brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try {
    return NextResponse.json(rivals ? await tagRivals(brand_id, 30) : await tagBrand(brand_id, 40));
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(280_000, () => handlePOST(req));
