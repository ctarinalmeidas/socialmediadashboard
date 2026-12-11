import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { requireTeam } from "@/lib/server";
import { anthropic, BETAS, brandContext, FIELD_KEYS, MODEL, PT_STYLE, textOf } from "@/lib/claude";
import { BRAND_FIELDS } from "@/lib/constants";
import type { Brand } from "@/lib/types";

export const maxDuration = 300;

function cleanUrls(urls: unknown): string[] {
  if (!Array.isArray(urls)) return [];
  return urls
    .map((u) => String(u).trim())
    .filter((u) => /^https?:\/\/[^\s]+$/i.test(u))
    .slice(0, 8);
}

export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Falta configurar a chave da Anthropic (ANTHROPIC_API_KEY)." }, { status: 503 });

  const body = (await req.json().catch(() => ({}))) as { brand?: Partial<Brand>; urls?: string[]; notes?: string };
  const urls = cleanUrls(body.urls);
  if (!body.brand?.name || urls.length === 0) return NextResponse.json({ error: "Indica pelo menos um link (https://…)." }, { status: 400 });

  const client = anthropic();
  const tools: Anthropic.Beta.BetaToolUnion[] = [
    { type: "web_search_20260318", name: "web_search", max_uses: 8 },
    { type: "web_fetch_20260318", name: "web_fetch", max_uses: 10 },
  ];
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    {
      role: "user",
      content:
        `Faz uma pesquisa de marca para a equipa de social media.\n\nLinks de partida:\n${urls.join("\n")}\n\n` +
        (body.notes ? `Notas da social media manager:\n${String(body.notes).slice(0, 4000)}\n\n` : "") +
        `O que já está na ficha da marca:\n${brandContext(body.brand)}\n\n` +
        "Abre os links (site e redes), procura informação pública relevante (sobre a empresa, produtos, presença nas redes, imprensa recente, concorrentes diretos) e escreve um relatório em markdown com estas secções: " +
        "Resumo da marca; Produtos e oferta; Público; Tom de voz e linha visual (o que se vê nas redes e no site); Presença nas redes (só o que viste: plataformas, frequência aparente, formatos, temas); Concorrência; Oportunidades para as redes sociais; Fontes (lista de URLs). " +
        "Se uma rede bloquear o acesso (Instagram e TikTok costumam bloquear), diz isso e usa o que encontrares noutras fontes.",
    },
  ];

  try {
    let res = await client.beta.messages.create({
      model: MODEL, max_tokens: 16000, betas: BETAS, fallbacks: "default",
      system: PT_STYLE, tools, messages, output_config: { effort: "medium" },
    });
    for (let i = 0; i < 5 && res.stop_reason === "pause_turn"; i++) {
      messages.push({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
      res = await client.beta.messages.create({
        model: MODEL, max_tokens: 16000, betas: BETAS, fallbacks: "default",
        system: PT_STYLE, tools, messages, output_config: { effort: "medium" },
        ...(res.container?.id ? { container: res.container.id } : {}),
      });
    }
    if (res.stop_reason === "refusal") return NextResponse.json({ error: "O Claude não conseguiu fazer esta pesquisa." }, { status: 422 });
    const summary = textOf(res.content).trim();

    // Segundo passo: propostas campo a campo para a ficha (JSON garantido pelo esquema).
    const schema = {
      type: "object",
      additionalProperties: false,
      properties: Object.fromEntries(FIELD_KEYS.map((k) => [k, { type: "string" }])),
      required: FIELD_KEYS,
    };
    const fieldList = BRAND_FIELDS.map((f) => `${f.key}: ${f.label}`).join("\n");
    const structured = await client.beta.messages.create({
      model: MODEL, max_tokens: 8000, betas: BETAS, fallbacks: "default", system: PT_STYLE,
      output_config: { effort: "low", format: { type: "json_schema", schema } },
      messages: [{
        role: "user",
        content:
          `A partir deste relatório, propõe o conteúdo de cada campo da ficha da marca ${body.brand.name}. ` +
          "Escreve frases curtas e utilizáveis. Para listas usa uma ideia por linha. palette: cores em hexadecimal separadas por vírgula, só se as viste. pillars: 3 a 5 pilares separados por vírgula. " +
          "working e notworking: só com base em evidência observada; se não houver, deixa vazio. Campo sem informação = string vazia.\n\n" +
          `Campos:\n${fieldList}\n\nRelatório:\n${summary}`,
      }],
    });
    let proposal: Record<string, string> = {};
    try {
      proposal = JSON.parse(textOf(structured.content));
    } catch {
      proposal = {};
    }
    const sources = [...new Set([...urls, ...(summary.match(/https?:\/\/[^\s)\]>]+/g) ?? [])])].slice(0, 30);
    return NextResponse.json({ summary, proposal, sources });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: "Muitos pedidos ao Claude. Tenta daqui a um minuto." }, { status: 429 });
    if (e instanceof Anthropic.APIError) return NextResponse.json({ error: `Erro da API do Claude (${e.status}).` }, { status: 502 });
    console.error(e);
    return NextResponse.json({ error: "Não foi possível concluir a pesquisa." }, { status: 500 });
  }
}
