import { NextResponse } from "next/server";
import { apifyReady, withBudget } from "@/lib/apify";
import { brightdataReady } from "@/lib/brightdata";
import { collectFeedback } from "@/lib/feedback";
import { judgeFeedback } from "@/lib/feedback-fit";
import { liveServer, requireTeam } from "@/lib/server";

export const maxDuration = 300;

/** Comentários públicos das publicações da marca e avaliações do Google, sem login nas contas. Cada um é avaliado com o contexto da marca antes de servir a descrição do público. Body: { brand_id, only?, redo? }; `only` vai buscar o que ficou a recolher em segundo plano. Guarda em `comments-<marca>`. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer || (!apifyReady && !brightdataReady)) return NextResponse.json({ error: "A recolha de comentários está por configurar." }, { status: 503 });
  const { brand_id, only, redo } = (await req.json().catch(() => ({}))) as { brand_id?: string; only?: boolean; redo?: boolean };
  if (!brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try {
    const r = await collectFeedback(brand_id, only ? { only: true } : { reviews: true });
    const fit = await judgeFeedback(brand_id, { redo }).catch((e) => { console.error("[comentários] avaliação", e); return undefined; });
    return NextResponse.json({ ...r, fit });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Não foi possível recolher os comentários." }, { status: 502 });
  }
}

export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));
