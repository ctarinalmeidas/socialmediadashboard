import { withBudget, apifyReady } from "@/lib/apify";
import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import { apiError, aiReady, NO_AI } from "@/lib/claude-run";
import { discoverRivals, type Rival } from "@/lib/rival-discovery";
import type { Brand } from "@/lib/types";

export const maxDuration = 300;

export type Proposed = Rival;

/** Concorrentes nas redes: quatro fontes cruzadas e cada conta confirmada (ver `src/lib/rival-discovery.ts`). */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
  if (!apifyReady) return NextResponse.json({ error: "Falta o APIFY_TOKEN para pesquisar concorrentes." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { brand?: Partial<Brand>; exclude?: string[] };
  if (!body.brand?.name) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try {
    const r = await discoverRivals(body.brand, body.exclude ?? []);
    return NextResponse.json({ competitors: r.rivals, sector: r.sector, checked: r.checked, sources: r.sources });
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(290_000, () => handlePOST(req));
