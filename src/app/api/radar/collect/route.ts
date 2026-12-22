import { NextResponse } from "next/server";
import { withBudget } from "@/lib/apify";
import { bdSpend, bdTake } from "@/lib/brightdata";
import { liveServer, requireTeam } from "@/lib/server";
import { lastRadar, nicheRule } from "@/lib/radar";
import { harvest } from "@/lib/radar-batch";
import type { Brand } from "@/lib/types";

export const maxDuration = 120;

/** Junta à última recolha das Tendências os pedidos do Bright Data que já terminaram. Body: { brand }. Devolve { data } ou { data: null } se nada mudou. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { brand } = (await req.json().catch(() => ({}))) as { brand?: Partial<Brand> };
  if (!brand?.id || !liveServer) return NextResponse.json({ data: null, pending: 0 });
  const prev = await lastRadar(brand.id).catch(() => null);
  if (!prev?.pending?.length) return NextResponse.json({ data: null, pending: 0 });
  const r = await harvest(prev, nicheRule(brand)).catch(() => ({ data: prev, changed: false }));
  await bdSpend(brand.id, bdTake()).catch(() => undefined);
  return NextResponse.json({ data: r.changed ? r.data : null, pending: r.data.pending?.length ?? 0 });
}

export const POST = (req: Request) => withBudget(110_000, () => handlePOST(req));
