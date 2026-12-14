import { withBudget } from "@/lib/apify";
import { NextResponse } from "next/server";
import { liveServer, requireTeam } from "@/lib/server";
import { apifyReady } from "@/lib/apify";
import { refreshAll, refreshBrand } from "@/lib/daily";

export const maxDuration = 300;

/** Cron diário da Vercel (vercel.json): atualiza os dados públicos de todas as marcas. */
async function handleGET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  if (!liveServer || !apifyReady) return NextResponse.json({ skipped: true });
  return NextResponse.json(await refreshAll());
}

/** "Atualizar agora": a mesma atualização para uma marca, pedida pela equipa. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Liga o Supabase para guardar os dados públicos." }, { status: 503 });
  if (!apifyReady) return NextResponse.json({ error: "Falta a chave gratuita do Apify (APIFY_TOKEN) nas variáveis da Vercel." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { brand_id?: string };
  if (!body.brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try { return NextResponse.json(await refreshBrand(body.brand_id, { full: true })); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Não foi possível atualizar." }, { status: 502 }); }
}

export const GET = (req: Request) => withBudget(280_000, () => handleGET(req));

export const POST = (req: Request) => withBudget(280_000, () => handlePOST(req));
