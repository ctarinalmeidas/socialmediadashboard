import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { requireTeam } from "@/lib/server";
import { anthropic, BETAS, brandContext, MODEL, postsContext, PT_STYLE, textOf } from "@/lib/claude";
import { FORMATS } from "@/lib/constants";
import type { Brand, Post } from "@/lib/types";

export const maxDuration = 120;

export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Falta configurar a chave da Anthropic (ANTHROPIC_API_KEY)." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { brand?: Partial<Brand>; posts?: Partial<Post>[]; ideas?: string[]; research?: string };
  if (!body.brand?.name) return NextResponse.json({ error: "Escolhe uma marca." }, { status: 400 });

  const schema = {
    type: "object",
    additionalProperties: false,
    properties: {
      ideas: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            title: { type: "string" },
            pillar: { type: "string" },
            format: { type: "string", enum: FORMATS },
            notes: { type: "string" },
          },
          required: ["title", "pillar", "format", "notes"],
        },
      },
    },
    required: ["ideas"],
  };
  try {
    const res = await anthropic().beta.messages.create({
      model: MODEL, max_tokens: 6000, betas: BETAS, fallbacks: "default", system: PT_STYLE,
      output_config: { effort: "low", format: { type: "json_schema", schema } },
      messages: [{
        role: "user",
        content:
          `Sugere 6 ideias novas de publicações para a marca abaixo. Usa os pilares da marca, varia os formatos e não repitas nada do que já está planeado ou no banco de ideias. ` +
          `Em "notes" explica numa frase porque é que a ideia serve a estratégia.\n\n# Ficha\n${brandContext(body.brand)}\n\n` +
          (body.research ? `# Pesquisa\n${body.research.slice(0, 15000)}\n\n` : "") +
          `# Já planeado\n${postsContext(body.posts ?? []) || "nada"}\n\n# Banco de ideias\n${(body.ideas ?? []).slice(0, 60).join("\n") || "vazio"}`,
      }],
    });
    if (res.stop_reason === "refusal") return NextResponse.json({ error: "O Claude não conseguiu sugerir ideias." }, { status: 422 });
    const parsed = JSON.parse(textOf(res.content)) as { ideas: { title: string; pillar: string; format: string; notes: string }[] };
    return NextResponse.json({ ideas: parsed.ideas.slice(0, 6) });
  } catch (e) {
    if (e instanceof Anthropic.APIError) return NextResponse.json({ error: `Erro da API do Claude (${e.status}).` }, { status: 502 });
    return NextResponse.json({ error: "Não foi possível sugerir ideias." }, { status: 500 });
  }
}
