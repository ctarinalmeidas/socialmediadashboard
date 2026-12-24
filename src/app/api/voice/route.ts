import { NextResponse } from "next/server";
import { withBudget } from "@/lib/apify";
import { liveServer, requireTeam } from "@/lib/server";
import { apiError, aiReady, NO_AI } from "@/lib/claude-run";
import { readVoice } from "@/lib/voice";

export const maxDuration = 300;

/** Lê os textos das publicações e o tom de uma marca: na auditoria (marca nova ou "Refazer a auditoria"). Body: { brand_id }. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Falta ligar o Supabase para ler o tom da marca." }, { status: 503 });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
  const { brand_id } = (await req.json().catch(() => ({}))) as { brand_id?: string };
  if (!brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try { return NextResponse.json(await readVoice(brand_id)); }
  catch (e) {
    const { error, status } = apiError(e);
    console.error("[voz]", e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(280_000, () => handlePOST(req));
