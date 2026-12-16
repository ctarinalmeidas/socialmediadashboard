import { NextResponse } from "next/server";
import { admin, liveServer, requireTeam } from "@/lib/server";
import { deleteBrandEverywhere } from "@/lib/brand-delete";

export const maxDuration = 60;

/** Apaga a marca e todos os dados e ficheiros ligados a ela. Só para a equipa. */
export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Liga o Supabase para usar esta função." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { brand_id?: string };
  const id = (body.brand_id ?? "").trim();
  if (!id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try {
    return NextResponse.json(await deleteBrandEverywhere(admin(), id));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Não foi possível apagar a marca." }, { status: 500 });
  }
}
