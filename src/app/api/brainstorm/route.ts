import { NextResponse } from "next/server";
import { withBudget } from "@/lib/apify";
import { liveServer, requireTeam } from "@/lib/server";
import { apiError, aiReady, NO_AI } from "@/lib/claude-run";
import { generateIdeas, readImage, readLink } from "@/lib/brainstorm";
import { needsCopy, persistImage } from "@/lib/persist-media";
import type { BrainstormAsk } from "@/lib/brainstorm-shared";
import type { Brand } from "@/lib/types";

export const maxDuration = 300;

type Body = { action?: string; ask?: BrainstormAsk; url?: string; brand?: Partial<Brand> };

/** Brainstorm. Body: { action: "ideias", ask } | { action: "link" | "imagem", url, brand }. Só responde: quem guarda é o painel. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as Body;
  try {
    if (b.action === "ideias") {
      if (!b.ask?.brand?.name || !b.ask.points?.length) return NextResponse.json({ error: "Escolha pelo menos um ponto." }, { status: 400 });
      return NextResponse.json(await generateIdeas(b.ask));
    }
    if ((b.action === "link" || b.action === "imagem") && b.url) {
      const out = b.action === "link" ? await readLink(b.url, b.brand ?? {}) : await readImage(b.url, b.brand ?? {});
      // As capas das redes expiram: guarda-se uma cópia, na pasta da marca.
      if (liveServer && b.brand?.id && needsCopy(out.img)) out.img = (await persistImage(out.img, `brands/${b.brand.id}/brainstorm-${Date.now()}`)) || out.img;
      return NextResponse.json(out);
    }
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  } catch (e) {
    const { error, status } = apiError(e);
    console.error("[brainstorm]", e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));
