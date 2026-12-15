import "server-only";
/**
 * Alternativa gratuita ao Claude: API do Gemini no nível gratuito (chave criada em aistudio.google.com).
 * Sem pesquisa Google incluída no nível gratuito: a pesquisa na web é feita lendo os links diretamente
 * e, com APIFY_TOKEN (plano gratuito do Apify), com o ator rag-web-browser.
 */
import { PT_STYLE } from "./brand-context";
import { apifyReady, runActor } from "./apify";

export const geminiReady = () => Boolean(process.env.GEMINI_API_KEY);
const MODELS = [process.env.GEMINI_MODEL || "gemini-3.8-flash", process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite"];

/** O Gemini aceita JSON Schema, mas mais vale tirar o que não precisa (additionalProperties). */
function clean(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(clean);
  if (s && typeof s === "object") return Object.fromEntries(Object.entries(s).filter(([k]) => k !== "additionalProperties").map(([k, v]) => [k, clean(v)]));
  return s;
}

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

async function call(prompt: string | Part[], opts: { system?: string; schema?: Record<string, unknown>; maxTokens?: number; light?: boolean }): Promise<string> {
  let last = "";
  // Tarefas simples (escolher pesquisas) usam primeiro o modelo leve, que tem mais pedidos gratuitos por dia.
  for (const model of opts.light ? [...MODELS].reverse() : MODELS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: PT_STYLE + (opts.system ? " " + opts.system : "") }] },
        contents: [{ role: "user", parts: typeof prompt === "string" ? [{ text: prompt }] : prompt }],
        generationConfig: {
          maxOutputTokens: opts.maxTokens ?? 8192,
          ...(opts.schema ? { responseMimeType: "application/json", responseJsonSchema: clean(opts.schema) } : {}),
        },
      }),
      cache: "no-store",
    });
    if (r.ok) {
      const j = await r.json() as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] };
      const text = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
      if (text) return text;
      last = `O Gemini não devolveu resposta (${j.candidates?.[0]?.finishReason ?? "sem motivo"}).`;
      continue;
    }
    const t = await r.text().catch(() => "");
    last = r.status === 429 ? "Limite diário gratuito do Gemini atingido. Tente mais tarde ou amanhã." : `Erro da API do Gemini (${r.status}). ${t.slice(0, 160)}`;
    if (r.status !== 429 && r.status !== 404 && r.status < 500) break;
  }
  throw new Error(last || "Erro da API do Gemini.");
}

export async function geminiStructured<T>(prompt: string, schema: Record<string, unknown>, opts: { system?: string; maxTokens?: number; light?: boolean } = {}): Promise<T> {
  const text = await call(prompt, { ...opts, schema });
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  return JSON.parse(text.slice(a, b + 1)) as T;
}

/** Pedido com imagens (o Gemini lê-as diretamente): texto e imagens intercalados, resposta pelo esquema. */
export async function geminiSee<T>(parts: Part[], schema: Record<string, unknown>, opts: { system?: string; maxTokens?: number } = {}): Promise<T> {
  const text = await call(parts, { ...opts, schema });
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  return JSON.parse(text.slice(a, b + 1)) as T;
}

const strip = (html: string) => html
  .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, " ")
  .replace(/<meta[^>]+(?:name|property)="(?:description|og:description|og:title)"[^>]*content="([^"]*)"[^>]*>/gi, " $1 ")
  .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/\s+/g, " ").trim();

/** Lê uma página diretamente (sites; Instagram e TikTok costumam bloquear). */
async function readUrl(url: string): Promise<string> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (painel de social media)", "Accept-Language": "pt-PT,pt;q=0.9" }, signal: AbortSignal.timeout(15000), cache: "no-store" });
    if (!r.ok) return `(${url}: não abriu, ${r.status})`;
    return strip(await r.text()).slice(0, 12000);
  } catch { return `(${url}: não abriu)`; }
}

/** Pesquisa no Google e lê os primeiros resultados com o Apify (plano gratuito). */
async function webSearch(query: string): Promise<string> {
  const items = await runActor("apify/rag-web-browser", { query, maxResults: 3, outputFormats: ["markdown"] }, 120).catch(() => []);
  // Muitas páginas bloqueiam a leitura: nesse caso fica pelo menos o título, o link e a descrição do Google.
  return items.map((it) => {
    const m = it.metadata as { url?: string; title?: string } | undefined;
    const r = it.searchResult as { url?: string; title?: string; description?: string } | undefined;
    const body = String(it.markdown ?? it.text ?? "").slice(0, 5000);
    return `### ${m?.title || r?.title || ""}\nURL: ${m?.url || r?.url || ""}\n${r?.description ? `Descrição no Google: ${r.description}\n` : ""}${body}`;
  }).join("\n\n");
}

/** Equivalente gratuito do research() do Claude: recolhe material e escreve o relatório pedido. */
export async function geminiResearch(prompt: string, maxSearch = 6): Promise<string> {
  const urls = [...new Set(prompt.match(/https?:\/\/[^\s)\]>"']+/g) ?? [])].slice(0, 8);
  const pages = await Promise.all(urls.map(async (u) => `## ${u}\n${await readUrl(u)}`));
  let searched = "";
  if (apifyReady) {
    const q = await geminiStructured<{ queries: string[] }>(
      `Para responder ao pedido abaixo, que pesquisas no Google farias? Dá até ${Math.min(maxSearch, 5)} pesquisas curtas, em português quando o mercado é Portugal.\n\nPedido:\n${prompt.slice(0, 6000)}`,
      { type: "object", properties: { queries: { type: "array", items: { type: "string" } } }, required: ["queries"] }, { light: true },
    ).catch(() => ({ queries: [] }));
    const res = await Promise.all(q.queries.slice(0, 5).map(async (x) => `## Pesquisa: ${x}\n${await webSearch(x)}`));
    searched = res.join("\n\n");
  }
  const material = [pages.join("\n\n"), searched].filter(Boolean).join("\n\n").slice(0, 90000);
  return call(
    `${prompt}\n\nMATERIAL RECOLHIDO AGORA (páginas lidas${apifyReady ? " e resultados de pesquisa" : "; sem APIFY_TOKEN não houve pesquisa no Google"}):\n${material || "Nenhum material recolhido."}\n\n` +
    "Responde só com base neste material. Cita os URLs de onde vem cada informação. Se uma fonte não abriu ou não tinha dados, diz isso. Não inventes números nem citações.",
    { maxTokens: 8192 },
  );
}
