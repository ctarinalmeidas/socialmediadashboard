import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { anthropic, BETAS, MODEL, PT_STYLE, textOf } from "./claude";
import type { ReadLog } from "./web-reach";
import { geminiReady, geminiResearch, geminiSee, geminiStructured, type Part } from "./gemini";

/** Há um modelo configurado: Claude (pago) ou Gemini (nível gratuito). */
export const aiReady = () => Boolean(process.env.ANTHROPIC_API_KEY) || geminiReady();
export const NO_AI = "Falta ligar um modelo: a chave gratuita do Gemini (GEMINI_API_KEY) nas variáveis da Vercel.";
const useClaude = () => Boolean(process.env.ANTHROPIC_API_KEY);

/** Pesquisa com web_search/web_fetch (texto livre, com fontes), retomando pause_turn. */
export async function research(prompt: string, maxSearch = 6, log?: ReadLog[]): Promise<string> {
  if (!useClaude()) return geminiResearch(prompt, maxSearch, log);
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
/**
 * `light`: tarefas simples (classificar, extrair, passar a um formato) usam primeiro o modelo leve do Gemini, com muito mais pedidos
 * gratuitos por dia. O principal fica para o que é escrita e estratégia: Brainstorm, recomendações, leitura da manhã, auditoria e calendário.
 */
export async function structured<T>(prompt: string, schema: Record<string, unknown>, opts: { effort?: "low" | "medium" | "high"; system?: string; maxTokens?: number; light?: boolean } = {}): Promise<T> {
  if (!useClaude()) return geminiStructured<T>(prompt, schema, { system: opts.system, maxTokens: opts.maxTokens, light: opts.light });
  const res = await anthropic().beta.messages.create({
    model: MODEL, max_tokens: opts.maxTokens ?? 8000, betas: BETAS, fallbacks: "default", system: PT_STYLE + (opts.system ? " " + opts.system : ""),
    output_config: { effort: opts.effort ?? "low", format: { type: "json_schema", schema } },
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason === "refusal") throw new Error("O Claude recusou este pedido.");
  return JSON.parse(textOf(res.content)) as T;
}

/** Descarrega uma imagem pública (até 1,5 MB) para a mandar ao modelo. */
/** Nenhuma imagem do pedido abriu: não vale a pena perguntar nada ao modelo. */
export class NoImages extends Error { constructor() { super("As imagens não abriram."); } }

async function imageData(url: string): Promise<{ mimeType: string; data: string } | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000), cache: "no-store" });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !/^image\/(jpeg|png|webp|gif)/.test(type)) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 4_000_000) return null;
    return { mimeType: type.split(";")[0], data: buf.toString("base64") };
  } catch { return null; }
}

/**
 * Análise com imagens: cada item é um texto (por exemplo os dados de uma publicação) seguido da imagem dela.
 * Imagens que não abrem ficam de fora e o texto diz isso, para o modelo não descrever o que não viu.
 */
export async function see<T>(intro: string, items: { label: string; image?: string }[], schema: Record<string, unknown>, opts: { system?: string; maxTokens?: number; light?: boolean; /** Recebe a posição das imagens que abriram mesmo. */ opened?: Set<number> } = {}): Promise<T> {
  const imgs = await Promise.all(items.map((it) => (it.image ? imageData(it.image) : Promise.resolve(null))));
  imgs.forEach((x, i) => { if (x) opts.opened?.add(i); });
  if (opts.opened && !opts.opened.size) throw new NoImages();
  if (!useClaude()) {
    const parts: Part[] = [{ text: intro }];
    items.forEach((it, i) => { parts.push({ text: `\n${it.label}${imgs[i] ? "" : "\n(sem imagem disponível)"}` }); if (imgs[i]) parts.push({ inlineData: imgs[i]! }); });
    return geminiSee<T>(parts, schema, opts);
  }
  type Block = { type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; data: string } };
  const content: Block[] = [{ type: "text", text: intro }];
  items.forEach((it, i) => {
    content.push({ type: "text", text: `${it.label}${imgs[i] ? "" : "\n(sem imagem disponível)"}` });
    if (imgs[i]) content.push({ type: "image", source: { type: "base64", media_type: imgs[i]!.mimeType as "image/jpeg", data: imgs[i]!.data } });
  });
  const res = await anthropic().beta.messages.create({
    model: MODEL, max_tokens: opts.maxTokens ?? 8000, betas: BETAS, fallbacks: "default", system: PT_STYLE + (opts.system ? " " + opts.system : ""),
    output_config: { effort: "medium", format: { type: "json_schema", schema } },
    messages: [{ role: "user", content }],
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
