import { NextResponse } from "next/server";
import { admin, liveServer, requireTeam } from "@/lib/server";
import { discover, metaReady } from "@/lib/meta";
import type { Competitor } from "@/lib/types";

export const maxDuration = 60;

async function syncAll(brandId?: string) {
  const sb = admin();
  let q = sb.from("competitors").select("*").neq("instagram", "");
  if (brandId) q = q.eq("brand_id", brandId);
  const { data } = await q;
  const list = (data ?? []) as Competitor[];
  let ok = 0;
  for (const c of list) {
    const now = new Date().toISOString();
    try {
      const r = await discover(c);
      if (r.posts.length) await sb.from("competitor_posts").upsert(r.posts);
      await sb.from("competitors").update({ followers: r.followers, media_count: r.media_count, synced_at: now, sync_error: "" }).eq("id", c.id);
      ok++;
    } catch (e) {
      await sb.from("competitors").update({ synced_at: now, sync_error: e instanceof Error ? e.message.slice(0, 300) : "Erro" }).eq("id", c.id);
    }
  }
  return { total: list.length, ok };
}

/** A equipa pede uma atualização (botão ou ao abrir a página). */
export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Liga o Supabase para guardar as publicações dos concorrentes." }, { status: 503 });
  if (!metaReady) return NextResponse.json({ error: "Falta ligar a Meta (META_ACCESS_TOKEN e META_IG_USER_ID)." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { brand_id?: string };
  if (!body.brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  return NextResponse.json(await syncAll(body.brand_id));
}

/** Cron da Vercel: atualiza todos os concorrentes de todas as marcas. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  if (!liveServer || !metaReady) return NextResponse.json({ skipped: true });
  return NextResponse.json(await syncAll());
}
