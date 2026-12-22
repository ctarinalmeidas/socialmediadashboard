import { withBudget } from "@/lib/apify";
import { NextResponse } from "next/server";
import { liveServer, requireTeam } from "@/lib/server";
import { apiError, aiReady, NO_AI } from "@/lib/claude-run";
import { monthlyReports } from "@/lib/monthly-run";
import { buildPanorama, panoramaAll } from "@/lib/panorama-run";

export const maxDuration = 300;

/** Cron das 7h00 (vercel.json), depois da atualização das 6h00: a leitura do dia de todas as marcas. */
async function handleGET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  if (!liveServer) return NextResponse.json({ skipped: true });
  // Primeiro os relatórios mensais: só contas, sem modelo, e quase sempre sem nada para fazer.
  const reports = await monthlyReports().catch((e) => ({ relatorios: e instanceof Error ? e.message : "erro" }));
  if (!aiReady()) return NextResponse.json({ skipped: true, ...reports });
  return NextResponse.json({ ...reports, ...(await panoramaAll()) });
}

/** A mesma leitura para uma marca (primeira vez, ou quando a da manhã falhou). */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Liga o Supabase para gerar o panorama." }, { status: 503 });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
  const { brand_id } = (await req.json().catch(() => ({}))) as { brand_id?: string };
  if (!brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try {
    const r = await buildPanorama(brand_id, { sync: true });
    return NextResponse.json({ ok: true, notes: r.notes });
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const GET = (req: Request) => withBudget(280_000, () => handleGET(req));
export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));
