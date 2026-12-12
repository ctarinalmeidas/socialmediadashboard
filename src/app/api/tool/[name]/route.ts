import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import { apiError, structured } from "@/lib/claude-run";
import { TOOLS } from "@/lib/tools";

export const maxDuration = 300;

/** Ferramentas feitas a partir das skills (ver src/lib/tools.ts). O Claude propõe; o painel mostra e a pessoa escolhe. */
export async function POST(req: Request, ctx: { params: Promise<{ name: string }> }) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Falta configurar a chave da Anthropic (ANTHROPIC_API_KEY)." }, { status: 503 });
  const { name } = await ctx.params;
  const tool = TOOLS[name];
  if (!tool) return NextResponse.json({ error: "Ferramenta desconhecida." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown> & { brand?: { name?: string } };
  if (!body.brand?.name) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  const missing = tool.needs?.(body);
  if (missing) return NextResponse.json({ error: missing }, { status: 400 });
  try {
    const out = await structured(tool.prompt(body), tool.schema, { effort: tool.effort, system: tool.system, maxTokens: tool.maxTokens });
    return NextResponse.json(out);
  } catch (e) {
    const { error, status } = apiError(e);
    console.error(e);
    return NextResponse.json({ error }, { status });
  }
}
