import { NextResponse } from "next/server";
import { withBudget } from "@/lib/apify";
import { requireTeam } from "@/lib/server";
import { apiError } from "@/lib/claude-run";
import { buildRadar, lastRadar, olderRadar, type RadarInput } from "@/lib/radar";

export const maxDuration = 300;

/** Tendências (todos os dias; as partes pagas só quando há crédito). Body: { brand, tags, ads?, rising? }. O painel guarda o resultado em insights (kind = 'radar'). */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = (await req.json().catch(() => ({}))) as Partial<RadarInput>;
  if (!body.brand?.name) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try {
    return NextResponse.json(await buildRadar({ brand: body.brand, tags: body.tags ?? [], kwTags: body.kwTags ?? [], keywords: body.keywords ?? [], ads: body.ads ?? [], rising: body.rising ?? [], prev: body.brand.id ? await lastRadar(body.brand.id).catch(() => null) : null, base: body.brand.id ? await olderRadar(body.brand.id).catch(() => null) : null }));
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(280_000, () => handlePOST(req));
