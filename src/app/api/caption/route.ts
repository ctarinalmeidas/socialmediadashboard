import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { requireTeam } from "@/lib/server";
import { anthropic, BETAS, brandContext, MODEL, PT_STYLE, textOf } from "@/lib/claude";
import { CAPTION_RULES, GOALS } from "@/lib/caption-check";
import type { Brand, Post } from "@/lib/types";

export const maxDuration = 120;

/** Propostas de legenda para uma rede (método da skill caption-writer). O Claude propõe 3, a pessoa escolhe. */
export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Falta configurar a chave da Anthropic (ANTHROPIC_API_KEY)." }, { status: 503 });

  const body = (await req.json().catch(() => ({}))) as { brand?: Partial<Brand>; post?: Partial<Post>; platform?: string; goal?: string; current?: string };
  const platform = String(body.platform || "Instagram");
  const rule = CAPTION_RULES[platform] ?? CAPTION_RULES.Instagram;
  const goal = GOALS.find((g) => g.v === body.goal) ?? GOALS[0];
  const p = body.post ?? {};
  if (!body.brand?.name || !p.title) return NextResponse.json({ error: "Falta a marca ou o título da publicação." }, { status: 400 });

  const slides = (p.slides ?? []).map((s, i) => `${i + 1}. ${s.text}`).join("\n");
  const schema = {
    type: "object", additionalProperties: false,
    properties: {
      options: {
        type: "array",
        items: {
          type: "object", additionalProperties: false,
          properties: { angle: { type: "string" }, caption: { type: "string" }, hashtags: { type: "string" }, why: { type: "string" } },
          required: ["angle", "caption", "hashtags", "why"],
        },
      },
      recommended: { type: "integer" },
    },
    required: ["options", "recommended"],
  };

  try {
    const res = await anthropic().beta.messages.create({
      model: MODEL, max_tokens: 6000, betas: BETAS, fallbacks: "default",
      system: PT_STYLE + " Escreves legendas no tom de voz da marca, nunca com ar de texto gerado por IA: sem emojis em excesso, sem frases feitas, sem promessas que a marca não pode cumprir.",
      output_config: { effort: "medium", format: { type: "json_schema", schema } },
      messages: [{
        role: "user",
        content:
          `Escreve 3 legendas diferentes para o ${platform} (ângulos ou formatos realmente diferentes, não a mesma reescrita).\n\n` +
          `Regras do ${platform}: a primeira linha tem de prender e caber em ${rule.fold} caracteres (é o que se vê antes do "…mais"); ` +
          `no máximo ${rule.tags[1]} hashtags relevantes; ${rule.links ? "links funcionam" : "links não são clicáveis, usa \"link na bio\""}. ${rule.note}\n` +
          `Objetivo desta publicação: ${goal.label}. Uma só chamada à ação, ligada a esse objetivo. A primeira linha nunca é uma saudação nem descreve a imagem.\n\n` +
          `Publicação: ${p.title}\nFormato: ${p.format ?? ""}\nPilar: ${p.pillar ?? ""}\nIdeia: ${p.concept ?? ""}\nObjetivo escrito no brief: ${p.objective ?? ""}\n` +
          (slides ? `Texto em cada imagem:\n${slides}\n` : "") +
          (body.current ? `Legenda atual (para melhorar, se servir):\n${String(body.current).slice(0, 3000)}\n` : "") +
          `\nFicha da marca (tom de voz, palavras a usar e a evitar, público):\n${brandContext(body.brand)}\n\n` +
          "Em cada opção: angle = nome curto do ângulo; caption = a legenda completa sem hashtags; hashtags = as hashtags separadas por espaço (ou vazio); why = uma frase sobre porque serve o objetivo. recommended = índice (0 a 2) da que recomendas.",
      }],
    });
    if (res.stop_reason === "refusal") return NextResponse.json({ error: "O Claude não conseguiu escrever estas legendas." }, { status: 422 });
    const out = JSON.parse(textOf(res.content)) as { options: { angle: string; caption: string; hashtags: string; why: string }[]; recommended: number };
    return NextResponse.json({ options: (out.options ?? []).slice(0, 3), recommended: Math.max(0, Math.min(2, out.recommended ?? 0)) });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: "Muitos pedidos ao Claude. Tenta daqui a um minuto." }, { status: 429 });
    if (e instanceof Anthropic.APIError) return NextResponse.json({ error: `Erro da API do Claude (${e.status}).` }, { status: 502 });
    console.error(e);
    return NextResponse.json({ error: "Não foi possível escrever as legendas." }, { status: 500 });
  }
}
