import Anthropic from "@anthropic-ai/sdk";
import { requireTeam } from "@/lib/server";
import { anthropic, BETAS, brandContext, competitorsContext, MODEL, postsContext, PT_STYLE } from "@/lib/claude";
import type { Brand, Post } from "@/lib/types";

export const maxDuration = 300;

export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return new Response(auth.error, { status: auth.status });
  if (!process.env.ANTHROPIC_API_KEY) return new Response("Falta configurar a chave da Anthropic (ANTHROPIC_API_KEY).", { status: 503 });

  const body = (await req.json().catch(() => ({}))) as {
    competitors?: Parameters<typeof competitorsContext>[0];
    brand?: Partial<Brand>; research?: string; posts?: Partial<Post>[]; messages?: { role: "user" | "assistant"; content: string }[];
  };
  const history = (body.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 20000) }));
  if (!body.brand?.name || history.length === 0 || history[history.length - 1].role !== "user") {
    return new Response("Pedido inválido.", { status: 400 });
  }

  const system =
    `${PT_STYLE}\nÉs a parceira de estratégia de uma social media manager numa agência de marketing digital em Portugal. ` +
    "Ajudas a construir estratégia, planos de conteúdo, pilares, ideias de publicações e briefs, sempre ligados à informação da marca abaixo. " +
    "Quando propuseres publicações, usa uma lista com: data sugerida, formato, pilar, título, conceito em uma frase e objetivo. Sê concreta e evita generalidades.\n\n" +
    `# Ficha da marca\n${brandContext(body.brand)}\n\n` +
    (body.research ? `# Pesquisa mais recente\n${body.research.slice(0, 30000)}\n\n` : "") +
    (body.posts?.length ? `# Publicações planeadas\n${postsContext(body.posts)}\n\n` : "") +
    (body.competitors?.length ? `# Concorrentes e últimas publicações\n${competitorsContext(body.competitors)}\n` : "");

  const client = anthropic();
  const stream = client.beta.messages.stream({
    model: MODEL, max_tokens: 16000, betas: BETAS, fallbacks: "default",
    system, messages: history, output_config: { effort: "medium" },
  });

  const encoder = new TextEncoder();
  const out = new ReadableStream({
    async start(controller) {
      try {
        for await (const ev of stream) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") controller.enqueue(encoder.encode(ev.delta.text));
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") controller.enqueue(encoder.encode("\n\n(O Claude não pôde responder a este pedido.)"));
      } catch (e) {
        controller.enqueue(encoder.encode(e instanceof Anthropic.APIError ? `\n\n(Erro da API do Claude: ${e.status})` : "\n\n(Erro inesperado.)"));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(out, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
