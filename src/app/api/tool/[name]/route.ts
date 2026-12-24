import { withBudget } from "@/lib/apify";
import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import type { ReadLog } from "@/lib/web-reach";
import { apiError, research, structured, aiReady, NO_AI } from "@/lib/claude-run";
import { voiceFaults } from "@/lib/voice-shared";
import { pieceText, properNames } from "@/lib/piece-text";
import { TOOLS, VOICE_TOOLS } from "@/lib/tools";
import { inVoice, loadVoice } from "@/lib/voice";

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
    const voice = VOICE_TOOLS.has(name) ? await loadVoice((body.brand as { id?: string } | undefined)?.id) : null;
    body.voice = voice;
    const out = await structured<Record<string, unknown>>(tool.prompt(body), tool.schema, { effort: tool.effort, system: tool.system, maxTokens: tool.maxTokens, light: tool.light });
    // Calendário: só as propostas que falham as medidas do tom voltam a ser escritas, para não gastar pedidos com as que já servem.
    if (name === "calendario") {
      const items = (out.items ?? []) as { slot: string; title: string; sub: string; hook: string; concept: string }[];
      const said = await inVoice(voice, items.filter((i) => voiceFaults(i.title, voice).length).map((i) => ({ key: i.slot, about: i.concept, texts: [{ label: "Texto da peça", text: i.title }, { label: "Primeira frase da legenda", text: i.hook }, { label: "Frase que acompanha o título na peça", text: i.sub ?? "" }] })), String(body.facts ?? ""));
      for (const i of items) { const t = said.get(i.slot); if (t) [i.title, i.hook, i.sub] = t; }
      const names = properNames(body.brand.name, voice?.pieces.map((p) => p.caption) ?? []);
      for (const i of items) { const p = pieceText(i.title, names, i.sub); i.title = p.head; i.sub = p.sub; }
    }
    return NextResponse.json(site ? { ...out, _site: site, _sources: sources } : out);
  } catch (e) {
    const { error, status } = apiError(e);
    console.error(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request, ctx: { params: Promise<{ name: string }> }) => withBudget(285_000, () => handlePOST(req, ctx));
