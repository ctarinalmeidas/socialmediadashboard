import "server-only";
/**
 * O que o site diz da marca (pedido da Cat a 16/12): lido na auditoria inicial a partir da página inicial e das páginas
 * de dentro (sobre, história, produtos, lojas…). Factos curtos por área, cada um com a página de onde vem. Entra no
 * contexto de todos os pedidos ao modelo (`brandContext`), para as propostas, os concorrentes e as tendências.
 */
import { brandContext } from "./brand-context";
import { aiReady, structured } from "./claude-run";
import type { Brand, SiteKnowledge } from "./types";

export const SITE_AREAS = ["O que vende", "História e origem", "Diferenciação", "Valores e causas", "Público declarado", "Provas", "Onde vende", "Tom do site"] as const;

export async function siteKnowledge(brand: Partial<Brand>, pages: { url: string; text: string }[]): Promise<SiteKnowledge | null> {
  if (!aiReady() || !pages.length) return null;
  const material = pages.map((p) => `## ${p.url}\n${p.text.slice(0, 7000)}`).join("\n\n").slice(0, 60000);
  const out = await structured<{ facts: { area: string; text: string; url: string }[] }>(
    `${brandContext({ ...brand, strat: { ...(brand.strat ?? {}), siteKnowledge: undefined } })}\n\nPÁGINAS DO SITE DA MARCA:\n${material}\n\n` +
    `Resume o que o site diz sobre a marca, em factos curtos (1 ou 2 frases cada, em português de Portugal, sem travessões), por área: ${SITE_AREAS.join(", ")}. ` +
    "Provas = anos de atividade, prémios, certificações, números de produção ou de clientes tal como estão escritos. Tom do site = como escreve (ex.: próximo, técnico, familiar), com uma expressão real entre aspas. " +
    "Só o que está escrito nestas páginas, nada deduzido nem inventado; cada facto com o url exato da página de onde vem. Sem facto para uma área, não a incluas. Até 3 factos por área.",
    { type: "object", additionalProperties: false, required: ["facts"], properties: { facts: { type: "array", items: { type: "object", additionalProperties: false, required: ["area", "text", "url"], properties: { area: { type: "string", enum: [...SITE_AREAS] }, text: { type: "string" }, url: { type: "string" } } } } } }, { light: true },
  ).catch(() => null);
  if (!out) return null;
  const urls = new Set(pages.map((p) => p.url));
  const facts = out.facts.filter((f) => f.text.trim() && urls.has(f.url)).slice(0, 24);
  return facts.length ? { at: new Date().toISOString(), sources: [...urls], facts } : null;
}
