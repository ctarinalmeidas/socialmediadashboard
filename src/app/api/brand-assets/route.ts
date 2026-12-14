import { withBudget } from "@/lib/apify";
import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import { collectAssets } from "@/lib/brand-assets";

export const maxDuration = 120;

/** Logótipo, ícone e imagens da marca a partir do site e do perfil público do Instagram. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = (await req.json().catch(() => ({}))) as { brand_id?: string; site?: string; instagram?: string };
  if (!body.brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  if (!body.site && !body.instagram) return NextResponse.json({ error: "Faltam o site ou o Instagram da marca." }, { status: 400 });
  try {
    return NextResponse.json(await collectAssets(body.brand_id.replace(/[^a-z0-9_-]/gi, ""), body.site ?? "", body.instagram ?? ""));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Não foi possível ler as imagens da marca." }, { status: 502 });
  }
}

export const POST = (req: Request) => withBudget(110_000, () => handlePOST(req));
