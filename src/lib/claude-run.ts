import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { anthropic, BETAS, MODEL, PT_STYLE, textOf } from "./claude";
import { geminiReady, geminiResearch, geminiStructured } from "./gemini";

/** Há um modelo configurado: Claude (pago) ou Gemini (nível gratuito). */
export const aiReady = () => Boolean(process.env.ANTHROPIC_API_KEY) || geminiReady();
export const NO_AI = "Falta ligar um modelo: a chave gratuita do Gemini (GEMINI_API_KEY) nas variáveis da Vercel.";
const useClaude = () => Boolean(process.env.ANTHROPIC_API_KEY);

/** Pesquisa com web_search/web_fetch (texto livre, com fontes), retomando pause_turn. */
export async function research(prompt: string, maxSearch = 6): Promise<string> {
  if (!useClaude()) return geminiResearch(prompt, maxSearch);
  const client = anthropic();
  const tools: Anthropic.Beta.BetaToolUnion[] = [
    { type: "web_search_20260318", name: "web_search", max_uses: maxSearch },
    { type: "web_fetch_20260318", name: "web_fetch", max_uses: maxSearch },
  ];
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: prompt }];
  let res = await client.beta.messages.create({ model: MODEL, max_tokens: 16000, betas: BETAS, fallbacks: "default", system: PT_STYLE, tools, messages, output_config: { effort: "medium" } });
  for (let i = 0; i < 5 && res.stop_reason === "pause_turn"; i++) {
    messages.push({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
    res = await client.beta.messages.create({
      model: MODEL, max_tokens: 16000, betas: BETAS, fallbacks: "default", system: PT_STYLE, tools, messages, output_config: { effort: "medium" },
      ...(res.container?.id ? { container: res.container.id } : {}),
    });
  }
  if (res.stop_reason === "refusal") throw new Error("O Claude não conseguiu fazer esta pesquisa.");
  return textOf(res.content).trim();
}

/** Resposta em JSON garantida pelo esquema. */
export async function structured<T>(prompt: string, schema: Record<string, unknown>, opts: { effort?: "low" | "medium" | "high"; system?: string; maxTokens?: number } = {}): Promise<T> {
  if (!useClaude()) return geminiStructured<T>(prompt, schema, { system: opts.system, maxTokens: opts.maxTokens });
  const res = await anthropic().beta.messages.create({
    model: MODEL, max_tokens: opts.maxTokens ?? 8000, betas: BETAS, fallbacks: "default", system: PT_STYLE + (opts.system ? " " + opts.system : ""),
    output_config: { effort: opts.effort ?? "low", format: { type: "json_schema", schema } },
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason === "refusal") throw new Error("O Claude recusou este pedido.");
  return JSON.parse(textOf(res.content)) as T;
}

export function apiError(e: unknown): { error: string; status: number } {
  if (e instanceof Anthropic.RateLimitError) return { error: "Muitos pedidos ao Claude. Tenta daqui a um minuto.", status: 429 };
  if (e instanceof Anthropic.APIError) return { error: `Erro da API do Claude (${e.status}).`, status: 502 };
  return { error: e instanceof Error ? e.message : "Erro inesperado.", status: 500 };
}

export const urlsIn = (t: string) => [...new Set(t.match(/https?:\/\/[^\s)\]>"']+/g) ?? [])].slice(0, 30);
