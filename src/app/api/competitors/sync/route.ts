import { withBudget } from "@/lib/apify";
import { NextResponse } from "next/server";
import { admin, liveServer, requireTeam } from "@/lib/server";
import { apifyReady } from "@/lib/apify";
import { syncBrand } from "@/lib/social-sync";

export const maxDuration = 300;

/** A equipa pede uma atualização (botão ou ao abrir a página). */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Liga o Supabase para guardar os dados públicos." }, { status: 503 });
  if (!apifyReady) return NextResponse.json({ error: "Falta a chave do Apify (APIFY_TOKEN) na Vercel." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { brand_id?: string; deep?: boolean };
  if (!body.brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try {
    return NextResponse.json(await syncBrand(body.brand_id, { deep: Boolean(body.deep) }));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Não foi possível atualizar." }, { status: 502 });
  }
}

/** Cron da Vercel: atualiza todas as marcas. */
async function handleGET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  if (!liveServer || !apifyReady) return NextResponse.json({ skipped: true });
  const { data } = await admin().from("brands").select("id");
  const out: Record<string, unknown> = {};
  for (const b of data ?? []) {
    try { out[b.id] = await syncBrand(b.id); } catch (e) { out[b.id] = { error: e instanceof Error ? e.message : "erro" }; }
  }
  return NextResponse.json(out);
}

export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));

export const GET = (req: Request) => withBudget(285_000, () => handleGET(req));
