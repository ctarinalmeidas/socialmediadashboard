import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { requireTeam } from "@/lib/server";
import { anthropic, BETAS, brandContext, MODEL, PT_STYLE, textOf } from "@/lib/claude";
import type { Brand } from "@/lib/types";

export const maxDuration = 120;

/** O Claude escreve a leitura do relatório a partir dos números e da estratégia. A equipa revê antes de publicar. */
export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Falta configurar a chave da Anthropic (ANTHROPIC_API_KEY)." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { brand?: Partial<Brand>; period?: string; numbers?: string };
  if (!body.brand?.name || !body.numbers) return NextResponse.json({ error: "Faltam dados para o relatório." }, { status: 400 });

  const list = { type: "array", items: { type: "string" } };
  const schema = {
    type: "object", additionalProperties: false,
    properties: { going_well: list, going_badly: list, next_steps: list },
    required: ["going_well", "going_badly", "next_steps"],
  };
  try {
    const res = await anthropic().beta.messages.create({
      model: MODEL, max_tokens: 4000, betas: BETAS, fallbacks: "default", system: PT_STYLE,
      output_config: { effort: "medium", format: { type: "json_schema", schema } },
      messages: [{
        role: "user",
        content:
          `Escreve a leitura de um relatório de redes sociais para o cliente, período ${body.period ?? ""}. ` +
          `Sê sucinto: 2 a 4 pontos por secção, uma frase cada, linguagem clara para quem não é da área. ` +
          `Liga os resultados à estratégia e aos pilares da marca (o que a estratégia pedia e se está a acontecer). ` +
          `Usa só os números abaixo; se algo não estiver nos dados, não o afirmes.\n\n# Ficha e estratégia\n${brandContext(body.brand)}\n\n# Números do período\n${body.numbers.slice(0, 12000)}`,
      }],
    });
    if (res.stop_reason === "refusal") return NextResponse.json({ error: "O Claude não conseguiu escrever o relatório." }, { status: 422 });
    const p = JSON.parse(textOf(res.content)) as { going_well: string[]; going_badly: string[]; next_steps: string[] };
    return NextResponse.json({ going_well: p.going_well.join("\n"), going_badly: p.going_badly.join("\n"), next_steps: p.next_steps.join("\n") });
  } catch (e) {
    if (e instanceof Anthropic.APIError) return NextResponse.json({ error: `Erro da API do Claude (${e.status}).` }, { status: 502 });
    return NextResponse.json({ error: "Não foi possível escrever o relatório." }, { status: 500 });
  }
}
