import "server-only";
/**
 * Fontes das Tendências que não dependem do Apify (pedido da Cat a 16/12, depois de esgotar o crédito do Apify):
 * - Bright Data (vídeos do TikTok, publicações das hashtags do Instagram e anúncios por palavra-chave): em `radar-batch.ts`.
 * - YouTube Data API (oficial, grátis até 10 000 unidades por dia): vídeos em alta no país e vídeos por palavra-chave.
 *   Usa YOUTUBE_API_KEY; sem ela tenta a GEMINI_API_KEY, que funciona se a YouTube Data API v3 estiver ativa no mesmo projeto.
 * - Reddit: conversas encontradas pela pesquisa gratuita do Exa (sem conta).
 * O que não responde fica vazio: nunca se inventa.
 */
import { exaSearch } from "./web-reach";

export const bdTrendsReady = Boolean(process.env.BRIGHTDATA_API_KEY);
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));

/** Som usado no vídeo, só quando não é o som original de quem publicou (esse não é tendência). */
export function soundName(title: unknown, original: unknown, author = ""): string {
  const t = s(title).trim();
  if (!t || original === true || /^(som original|original sound|sonido original|son original|suono originale)/i.test(t)) return "";
  return author ? `${t} · ${author}` : t;
}

/* ---------- YouTube Data API (oficial e grátis) ---------- */
/* ---------- Reddit (pesquisa gratuita do Exa) ---------- */
export async function redditThreads(k: string, country: string): Promise<{ title: string; url: string }[]> {
  const hits = await exaSearch(`${k} ${country.toUpperCase() === "PT" ? "Portugal" : ""} reddit`, 6).catch(() => []);
  return hits.filter((h) => /reddit\.com\/r\//.test(h.url)).map((h) => ({ title: h.title, url: h.url })).slice(0, 4);
}
