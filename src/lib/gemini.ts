import "server-only";
/**
 * Alternativa gratuita ao Claude: API do Gemini no nível gratuito (chave criada em aistudio.google.com).
 * Sem pesquisa Google incluída no nível gratuito: a pesquisa na web é feita lendo os links diretamente
 * e, com APIFY_TOKEN (plano gratuito do Apify), com o ator rag-web-browser.
 */
import { PT_STYLE } from "./brand-context";
import { apifyReady, OutOfTime, runActor, secondsLeft } from "./apify";
import { exaSearch, isSocial, readPage, sitePages, STATUS_LABEL, type ReadLog } from "./web-reach";

export const geminiReady = () => Boolean(process.env.GEMINI_API_KEY);
const MODELS = [process.env.GEMINI_MODEL || "gemini-3.8-flash", process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite"];

/** Segundos que cada pedido ao Gemini pode demorar, no máximo. */
const CALL_SECS = 150;

/** O Gemini aceita JSON Schema, mas mais vale tirar o que não precisa (additionalProperties). */
function clean(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(clean);
  if (s && typeof s === "object") return Object.fromEntries(Object.entries(s).filter(([k]) => k !== "additionalProperties").map(([k, v]) => [k, clean(v)]));
  return s;
}

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

async function call(prompt: string | Part[], opts: { system?: string; schema?: Record<string, unknown>; maxTokens?: number; light?: boolean; reserve?: number }): Promise<string> {
  let last = "";
  // Tempo que sobra ao pedido, menos o que fica reservado para os passos seguintes. A Vercel corta aos 300 s sem resposta útil.
  const left = () => secondsLeft() - (opts.reserve ?? 5);
  // Tarefas simples (classificar, extrair, escolher pesquisas) usam primeiro o modelo leve, que tem mais pedidos gratuitos por dia; o outro fica de reserva.
  // Limite por minuto ou servidor ocupado: espera o que o Gemini indica (no máximo 20 s) e tenta outra vez, até 3 vezes por modelo.
  // O limite diário não se resolve a esperar: passa logo ao modelo seguinte.
  let waited = 0;
  for (const model of opts.light ? [...MODELS].reverse() : MODELS) for (let attempt = 0; attempt < 3; attempt++) {
    if (left() < 10) throw last ? new Error(last) : new OutOfTime();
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
      signal: AbortSignal.timeout(Math.min(left(), CALL_SECS) * 1000),
    }).catch(() => null);
    // Sem resposta a tempo: passa ao modelo seguinte em vez de prender o pedido.
    if (!r) { last = "O Gemini não respondeu a tempo."; break; }
    if (r.ok) {
      const j = await r.json().catch(() => null) as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] } | null;
      if (!j) { last = "O Gemini não respondeu a tempo."; break; }
      const text = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
      if (text) return text;
      last = `O Gemini não devolveu resposta (${j.candidates?.[0]?.finishReason ?? "sem motivo"}).`;
      break;
    }
    const t = await r.text().catch(() => "");
    const daily = /PerDay/i.test(t);
    last = r.status === 429 ? (daily ? "Limite diário do Gemini atingido. Tente mais tarde ou amanhã." : "O Gemini recebeu demasiados pedidos ao mesmo tempo.") : `Erro da API do Gemini (${r.status}). ${t.slice(0, 160)}`;
    if (r.status !== 429 && r.status !== 404 && r.status < 500) throw new Error(last);
    if (r.status === 404 || daily || waited >= 45 || attempt === 2) break;
    const hint = Number(t.match(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/)?.[1] ?? 0);
    const secs = Math.min(20, Math.max(hint, 4 * (attempt + 1)));
    if (left() < secs + 10) break;
    waited += secs;
    await new Promise((ok) => setTimeout(ok, secs * 1000));
  }
  throw new Error(last || "Erro da API do Gemini.");
}

export async function geminiStructured<T>(prompt: string, schema: Record<string, unknown>, opts: { system?: string; maxTokens?: number; light?: boolean; reserve?: number } = {}): Promise<T> {
  return parsed<T>(prompt, schema, opts);
}

async function parsed<T>(prompt: string | Part[], schema: Record<string, unknown>, opts: { system?: string; maxTokens?: number; light?: boolean; reserve?: number }): Promise<T> {
  const parse = (text: string) => { const a = text.indexOf("{"), b = text.lastIndexOf("}"); return JSON.parse(text.slice(a, b + 1)) as T; };
  try { return parse(await call(prompt, { ...opts, schema })); }
  // JSON cortado ou mal formado (acontece em respostas longas): uma segunda tentativa, com mais espaço para a resposta.
  catch (e) { if (!(e instanceof SyntaxError)) throw e; return parse(await call(prompt, { ...opts, schema, maxTokens: Math.max(opts.maxTokens ?? 8192, 16384) })); }
}

/**
 * Pesquisa Google dentro do Gemini ("Grounding with Google Search"). Só existe com faturação ativa no projeto da chave
 * (5000 pedidos por mês grátis nos modelos Gemini 3, depois 14 USD por 1000). Sem faturação ou com erro devolve "" e
 * quem chama segue pelas outras fontes. A resposta é só uma pista: as contas são sempre abertas e confirmadas depois.
 */
export async function geminiGrounded(prompt: string): Promise<string> {
  if (!geminiReady() || process.env.GEMINI_GROUNDING === "0") return "";
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELS[0]}:generateContent`, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(45000),
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: 2048 } }),
    });
    if (!r.ok) return "";
    const j = await r.json() as { candidates?: { content?: { parts?: { text?: string }[] }; groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] } }[] };
    const c = j.candidates?.[0];
    const text = (c?.content?.parts ?? []).map((p) => p.text ?? "").join("");
    const titles = (c?.groundingMetadata?.groundingChunks ?? []).map((g) => g.web?.title ?? "").filter(Boolean);
    return `${text}\n${titles.join("\n")}`;
  } catch { return ""; }
}

/** Pedido com imagens (o Gemini lê-as diretamente): texto e imagens intercalados, resposta pelo esquema. */
export async function geminiSee<T>(parts: Part[], schema: Record<string, unknown>, opts: { system?: string; maxTokens?: number; light?: boolean } = {}): Promise<T> {
  return parsed<T>(parts, schema, opts);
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

/** Equivalente gratuito do research() do Claude: recolhe material e escreve o relatório pedido.
 *  Método do Agent Reach: lê direto, recorre ao Jina Reader, reconhece bloqueios, pesquisa no Exa sem chave.
 *  `log` recebe o que foi realmente lido (e o que ficou bloqueado), para mostrar no painel. */
export async function geminiResearch(prompt: string, maxSearch = 6, log?: ReadLog[]): Promise<string> {
  const given = [...new Set(prompt.match(/https?:\/\/[^\s)\]>"']+/g) ?? [])].slice(0, 8);
  // Do site da marca lê também as páginas de dentro (sobre, história, produtos, lojas), não só a página inicial.
  const roots = given.filter((u) => !isSocial(u) && (() => { try { return new URL(u).pathname.length <= 1; } catch { return false; } })()).slice(0, 2);
  const inner = (await Promise.all(roots.map((r) => sitePages(r, 6).catch(() => [] as string[])))).flat();
  const urls = [...new Set([...given, ...inner])].slice(0, 16);
  const pages = await Promise.all(urls.map(async (u) => {
    const r = await readPage(u);
    log?.push(r.log);
    const ok = r.log.status === "lida" || r.log.status === "leitor";
    if (r.log.status === "apify") return `## ${u}\nRede social: as publicações desta conta foram recolhidas pelo Apify e vêm nos dados do pedido.`;
    return `## ${u} (${STATUS_LABEL[r.log.status]})\n${ok ? r.text : "Sem conteúdo utilizável: não usar como fonte."}`;
  }));
  const q = await geminiStructured<{ queries: string[] }>(
    `Para responder ao pedido abaixo, que pesquisas na web farias? Dá até ${Math.min(maxSearch, 5)} pesquisas curtas, em português quando o mercado é Portugal.\n\nPedido:\n${prompt.slice(0, 6000)}`,
    { type: "object", properties: { queries: { type: "array", items: { type: "string" } } }, required: ["queries"] }, { light: true, reserve: 150 },
  ).catch(() => ({ queries: [] as string[] }));
  const res = await Promise.all(q.queries.slice(0, 5).map(async (x) => {
    let body = apifyReady ? await webSearch(x) : "";
    if (!body.trim()) {
      const hits = await exaSearch(x, 4);
      body = hits.map((h) => `### ${h.title}\nURL: ${h.url}\n${h.text}`).join("\n\n");
      hits.forEach((h) => log?.push({ url: h.url, status: "lida", chars: h.text.length, kind: "pesquisa", query: x }));
    } else {
      for (const m of body.matchAll(/^URL: (https?:\S+)/gm)) log?.push({ url: m[1], status: "lida", chars: 0, kind: "pesquisa", query: x });
    }
    return `## Pesquisa: ${x}\n${body || "Sem resultados."}`;
  }));
  const searched = res.join("\n\n");
  const material = [pages.join("\n\n"), searched].filter(Boolean).join("\n\n").slice(0, 90000);
  return call(
    `${prompt}\n\nMATERIAL RECOLHIDO AGORA (páginas lidas e resultados de pesquisa):\n${material || "Nenhum material recolhido."}\n\n` +
    "Responde só com base neste material. Cita os URLs de onde vem cada informação. Uma página bloqueada, vazia ou que não abriu não é fonte: diz que não foi possível lê-la. Não inventes números nem citações.",
    // Quem chama ainda faz outro pedido a partir deste relatório: guarda-lhe tempo.
    { maxTokens: 8192, reserve: 75 },
  );
}
