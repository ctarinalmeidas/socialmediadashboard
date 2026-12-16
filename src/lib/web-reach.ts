import "server-only";
/**
 * Leitura e pesquisa na web sem chaves pagas, com o método do Agent Reach (Panniantong/Agent-Reach, MIT):
 * 1) lê a página diretamente; 2) se vier fechada, vazia ou só o esqueleto da aplicação, lê-a pelo
 * Jina Reader (r.jina.ai, gratuito, sem chave); 3) reconhece páginas de verificação (captcha, Cloudflare)
 * e nunca as trata como conteúdo. A pesquisa usa o MCP público e gratuito do Exa (mcp.exa.ai) quando
 * não há Apify, ou quando o Apify não devolve nada. Cada leitura fica registada com o estado real.
 */

export type ReadStatus = "lida" | "leitor" | "bloqueada" | "vazia" | "falhou" | "apify";
export interface ReadLog { url: string; status: ReadStatus; chars: number; kind: "pagina" | "pesquisa"; query?: string }

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
const MIN_TEXT = 400; // menos do que isto é quase sempre o esqueleto da aplicação, não o conteúdo

const strip = (html: string) => html
  .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, " ")
  .replace(/<meta[^>]+(?:name|property)="(?:description|og:description|og:title)"[^>]*content="([^"]*)"[^>]*>/gi, " $1 ")
  .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/\s+/g, " ").trim();

/** Página de verificação (captcha, Cloudflare, muro de login): não é conteúdo. */
export function isBlockPage(text: string): boolean {
  const s = text.slice(0, 4096).toLowerCase();
  const captcha = s.includes("warning:") && s.includes("requiring captcha");
  const challenge = ["title: just a moment...", "## performing security verification", "title: attention required! | cloudflare", "<title>just a moment...</title>", "cf-challenge", "/cdn-cgi/challenge-platform/"].some((m) => s.includes(m));
  const loginWall = /(log in|inicia sessão|iniciar sessão|entrar) (to|para) (continue|continuar|ver)/.test(s) && s.length < 3000;
  return (captcha && challenge) || challenge || loginWall;
}

async function direct(url: string): Promise<{ ok: boolean; text: string; blocked: boolean }> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "pt-PT,pt;q=0.9" }, signal: AbortSignal.timeout(15000), cache: "no-store" });
    const raw = await r.text();
    if (isBlockPage(raw)) return { ok: false, text: "", blocked: true };
    return { ok: r.ok, text: r.ok ? strip(raw) : "", blocked: r.status === 403 || r.status === 429 };
  } catch { return { ok: false, text: "", blocked: false }; }
}

async function jina(url: string): Promise<{ ok: boolean; text: string; blocked: boolean }> {
  try {
    const r = await fetch(`https://r.jina.ai/${url}`, { headers: { "User-Agent": UA, Accept: "text/plain" }, signal: AbortSignal.timeout(25000), cache: "no-store" });
    const body = await r.text();
    if (isBlockPage(body)) return { ok: false, text: "", blocked: true };
    const content = body.includes("Markdown Content:") ? body.split("Markdown Content:")[1] : body;
    return { ok: r.ok, text: content.replace(/\s+/g, " ").trim(), blocked: r.status === 451 || r.status === 403 };
  } catch { return { ok: false, text: "", blocked: false }; }
}

/** Lê uma página e diz o que conseguiu: lida, lida pelo leitor, bloqueada, vazia ou falhou. */
/** Redes sociais fecham as páginas a quem não tem sessão: as publicações vêm dos atores do Apify, nunca desta leitura. */
export const isSocial = (url: string) => /(^|\.)(instagram\.com|facebook\.com|fb\.com|tiktok\.com|threads\.net)$/i.test((() => { try { return new URL(url).hostname; } catch { return ""; } })());

export async function readPage(url: string, max = 12000): Promise<{ text: string; log: ReadLog }> {
  if (isSocial(url)) return { text: "", log: { url, status: "apify", chars: 0, kind: "pagina" } };
  const a = await direct(url);
  if (a.ok && a.text.length >= MIN_TEXT) return { text: a.text.slice(0, max), log: { url, status: "lida", chars: Math.min(a.text.length, max), kind: "pagina" } };
  const b = await jina(url);
  if (b.ok && b.text.length >= MIN_TEXT) return { text: b.text.slice(0, max), log: { url, status: "leitor", chars: Math.min(b.text.length, max), kind: "pagina" } };
  const status: ReadStatus = a.blocked || b.blocked ? "bloqueada" : a.ok || b.ok ? "vazia" : "falhou";
  const shell = (a.text.length >= b.text.length ? a.text : b.text).slice(0, 600);
  return { text: shell, log: { url, status, chars: shell.length, kind: "pagina" } };
}

/** Páginas de dentro do site que dizem quem é a marca: sobre, história, valores, produtos, categorias, lojas, perguntas, prémios.
 *  Lidas do menu e das ligações da página inicial (mesmo domínio), por ordem de utilidade. */
export async function sitePages(root: string, max = 10): Promise<string[]> {
  let host = "";
  try { host = new URL(root).hostname.replace(/^www\./, ""); } catch { return []; }
  let raw = "";
  try {
    const r = await fetch(root, { headers: { "User-Agent": UA, "Accept-Language": "pt-PT,pt;q=0.9" }, signal: AbortSignal.timeout(12000), cache: "no-store" });
    raw = r.ok ? (await r.text()).slice(0, 800_000) : "";
  } catch { /* sem página inicial: tenta só o leitor */ }
  if (!raw) {
    try { const r = await fetch(`https://r.jina.ai/${root}`, { headers: { "User-Agent": UA, "X-With-Links-Summary": "true" }, signal: AbortSignal.timeout(25000), cache: "no-store" }); raw = r.ok ? await r.text() : ""; } catch { /* nada */ }
  }
  const RANK: [RegExp, number][] = [
    [/sobre|about|quem-somos|quem_somos|historia|history|nossa-historia|missao|valores|empresa|a-marca|our-story/i, 1],
    [/produt|categor|colec|gama|catalog|loja|shop|store|menu/i, 2],
    [/faq|perguntas|onde-comprar|pontos-de-venda|lojas|revendedor|premio|award|certific|sustentab|receit|blog/i, 3],
  ];
  const found = new Map<string, number>();
  for (const m of raw.matchAll(/(?:href=["']|\]\()([^"'#?)\s]+)/gi)) {
    let u = "";
    try { u = new URL(m[1], root).toString().replace(/\/$/, ""); } catch { continue; }
    let h = "";
    try { h = new URL(u).hostname.replace(/^www\./, ""); } catch { continue; }
    if (h !== host || u === root.replace(/\/$/, "") || /\.(jpg|jpeg|png|gif|webp|svg|pdf|css|js|xml|ico|woff2?)$/i.test(u) || /carrinho|cart|checkout|login|conta|account|politica|privacy|cookies|termos|terms|wp-json|feed/i.test(u)) continue;
    const rank = RANK.find(([re]) => re.test(new URL(u).pathname))?.[1];
    if (rank && (!found.has(u) || found.get(u)! > rank)) found.set(u, rank);
  }
  return [...found.entries()].sort((a, b) => a[1] - b[1] || a[0].length - b[0].length).map(([u]) => u).slice(0, max);
}

export interface WebHit { title: string; url: string; text: string }

/** Pesquisa na web pelo MCP público e gratuito do Exa (sem chave). Devolve [] se não houver resposta reconhecível. */
export async function exaSearch(query: string, n = 4): Promise<WebHit[]> {
  try {
    const r = await fetch("https://mcp.exa.ai/mcp", {
      method: "POST", signal: AbortSignal.timeout(30000), cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "web_search_exa", arguments: { query, objective: query, numResults: n } } }),
    });
    if (!r.ok) return [];
    const raw = await r.text();
    const payloads = raw.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
    const msg = JSON.parse(payloads.length ? payloads[payloads.length - 1] : raw) as { result?: { content?: { type: string; text?: string }[]; isError?: boolean } };
    if (!msg.result || msg.result.isError) return [];
    const text = (msg.result.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
    return text.split(/\n(?=Title: )/).map((block) => {
      const title = block.match(/^Title:\s*(.*)$/m)?.[1]?.trim() ?? "";
      const url = block.match(/^URL:\s*(.*)$/m)?.[1]?.trim() ?? "";
      const body = block.replace(/^(Title|URL|Published|Author|Published Date|Highlights|Text):.*$/gm, "").replace(/\s+/g, " ").trim();
      return { title, url, text: body.slice(0, 4000) };
    }).filter((h) => h.url.startsWith("http")).slice(0, n);
  } catch { return []; }
}

export const STATUS_LABEL: Record<ReadStatus, string> = {
  lida: "Lida", leitor: "Lida pelo leitor", bloqueada: "Bloqueada (verificação ou login)", vazia: "Só o esqueleto da página", falhou: "Não abriu", apify: "Publicações pelo Apify",
};
