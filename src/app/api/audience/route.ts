import { NextResponse } from "next/server";
import { withBudget } from "@/lib/apify";
import { liveServer, requireTeam } from "@/lib/server";
import { apiError, aiReady, NO_AI } from "@/lib/claude-run";
import { describeAudience } from "@/lib/audience";

export const maxDuration = 300;

/** Descreve o público de uma marca com tudo o que foi recolhido: na auditoria, ou uma vez ao abrir Marca > Público. Body: { brand_id }. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Falta ligar o Supabase para descrever o público." }, { status: 503 });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
  const { brand_id } = (await req.json().catch(() => ({}))) as { brand_id?: string };
  if (!brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try { return NextResponse.json(await describeAudience(brand_id)); }
  catch (e) {
    const { error, status } = apiError(e);
    console.error("[público]", e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(280_000, () => handlePOST(req));
