import { NextResponse } from "next/server";
import { withBudget } from "@/lib/apify";
import { liveServer, requireTeam } from "@/lib/server";
import { apiError } from "@/lib/claude-run";
import { buildProducts } from "@/lib/products";

export const maxDuration = 300;

/** Produtos e serviços da marca. Body: { brand_id, update?: "tudo" | "links" }. Guarda em insights `products-<marca>` e devolve quantos entraram, quantos estão por ler e o resumo para a marca. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Liga o Supabase para recolher os produtos." }, { status: 503 });
  const { brand_id, update } = (await req.json().catch(() => ({}))) as { brand_id?: string; update?: string };
  if (!brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  try {
    return NextResponse.json(await buildProducts(brand_id, update === "tudo" || update === "links" ? update : undefined));
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));
