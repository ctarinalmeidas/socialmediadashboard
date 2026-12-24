import { NextResponse } from "next/server";
import { apifyReady, withBudget } from "@/lib/apify";
import { brightdataReady } from "@/lib/brightdata";
import { collectFeedback } from "@/lib/feedback";
import { liveServer, requireTeam } from "@/lib/server";

export const maxDuration = 300;

/** Comentários públicos das publicações da marca e avaliações do Google, sem login nas contas. Body: { brand_id, only? }; `only` vai buscar o que ficou a recolher em segundo plano. Guarda em `comments-<marca>`. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer || (!apifyReady && !brightdataReady)) return NextResponse.json({ error: "A recolha de comentários está por configurar." }, { status: 503 });
  const { brand_id, only } = (await req.json().catch(() => ({}))) as { brand_id?: string; only?: boolean };
  if (!brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try {
    return NextResponse.json(await collectFeedback(brand_id, only ? { only: true } : { reviews: true }));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Não foi possível recolher os comentários." }, { status: 502 });
  }
}

export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));
