import { NextResponse } from "next/server";
import { withBudget } from "@/lib/apify";
import { liveServer, requireTeam } from "@/lib/server";
import { apiError, aiReady, NO_AI } from "@/lib/claude-run";
import { buildRivalIdeas } from "@/lib/rival-ideas";
import type { IdeaAsk } from "@/lib/rival-ideas-shared";

export const maxDuration = 120;

/** Publicações concretas para as Recomendações da concorrência. Body: { brand_id, asks }. Guarda em insights `rivalideas-<marca>`. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Liga o Supabase para propor publicações." }, { status: 503 });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
  const { brand_id, asks } = (await req.json().catch(() => ({}))) as { brand_id?: string; asks?: IdeaAsk[] };
  if (!brand_id || !Array.isArray(asks)) return NextResponse.json({ error: "Faltam a marca ou as recomendações." }, { status: 400 });
  try {
    return NextResponse.json(await buildRivalIdeas(brand_id, asks));
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(110_000, () => handlePOST(req));
