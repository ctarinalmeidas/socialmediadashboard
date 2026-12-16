import { NextResponse } from "next/server";
import { apifyCredit, apifyOut, apifyReady } from "@/lib/apify";
import { BD_MONTHLY, bdLeft, brightdataReady } from "@/lib/brightdata";
import { requireTeam } from "@/lib/server";

/** Estado das fontes de dados das redes: registos do Bright Data no mês (fonte principal) e crédito do Apify (TikTok e reserva). */
export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const [credit, left] = await Promise.all([apifyCredit(), brightdataReady ? bdLeft().catch(() => null) : Promise.resolve(null)]);
  return NextResponse.json({ apify: { ready: apifyReady, out: apifyOut() || !!credit?.out, credit }, brightdata: { ready: brightdataReady, left, monthly: BD_MONTHLY } });
}
