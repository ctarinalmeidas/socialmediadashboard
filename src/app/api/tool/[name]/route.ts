import { withBudget } from "@/lib/apify";
import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import type { ReadLog } from "@/lib/web-reach";
import { apiError, research, structured, aiReady, NO_AI } from "@/lib/claude-run";
import { TOOLS } from "@/lib/tools";

export const maxDuration = 300;

/** Ferramentas feitas a partir das skills (ver src/lib/tools.ts). O Claude propõe; o painel mostra e a pessoa escolhe. */
async function handlePOST(req: Request, ctx: { params: Promise<{ name: string }> }) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
  const { name } = await ctx.params;
  const tool = TOOLS[name];
  if (!tool) return NextResponse.json({ error: "Ferramenta desconhecida." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown> & { brand?: { name?: string } };
  if (!body.brand?.name) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  const missing = tool.needs?.(body);
  if (missing) return NextResponse.json({ error: missing }, { status: 400 });
  try {
    // Ferramentas que precisam de abrir links (auditoria): primeiro lê o site e as redes, depois responde no esquema.
    const sources: ReadLog[] = [];
    const site = tool.research ? await research(tool.research(body), tool.searches ?? 8, sources).catch(() => "") : "";
    if (site) body.site = site;
    const out = await structured<Record<string, unknown>>(tool.prompt(body), tool.schema, { effort: tool.effort, system: tool.system, maxTokens: tool.maxTokens, light: tool.light });
    return NextResponse.json(site ? { ...out, _site: site, _sources: sources } : out);
  } catch (e) {
    const { error, status } = apiError(e);
    console.error(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request, ctx: { params: Promise<{ name: string }> }) => withBudget(285_000, () => handlePOST(req, ctx));
