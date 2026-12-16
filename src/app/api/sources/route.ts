import { NextResponse } from "next/server";
import { apifyCredit, apifyOut, apifyReady } from "@/lib/apify";
import { brightdataReady } from "@/lib/brightdata";
import { requireTeam } from "@/lib/server";

/** Estado das fontes de dados das redes: crédito do Apify no mês e fontes de reserva ligadas. */
export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const credit = await apifyCredit();
  return NextResponse.json({ apify: { ready: apifyReady, out: apifyOut() || !!credit?.out, credit }, brightdata: { ready: brightdataReady } });
}
