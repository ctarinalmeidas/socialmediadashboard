import "server-only";
/**
 * A ficha do Google Maps que o próprio site da marca indica (Cat, 24/12: a auditoria tem de tirar logo o link do Google Maps e o das avaliações).
 * Lê a página inicial e as de contactos ou lojas: ligações, mapas incorporados e botões de avaliação. As regras do endereço estão em `feedback-shared.ts`.
 */
import { mapsRef, type MapsRef } from "./feedback-shared";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
const LINK = /https?:(?:\\?\/){2}(?:(?:www\.|maps\.|search\.)?google\.[a-z.]{2,6}(?:\\?\/)(?:maps|local|url|\?)|maps\.google\.[a-z.]{2,6}|maps\.app\.goo\.gl|goo\.gl(?:\\?\/)maps|g\.page|g\.co(?:\\?\/)kgs|share\.google)[^"'<>\s)]*/gi;
const SHORT = /^https:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.page|g\.co\/kgs|share\.google)\//i;
const WHERE = /contact|onde-estamos|localiza|visit|lojas?(?:\/|$)|store|morada|sobre|about/i;

async function html(url: string, ms = 12000): Promise<string> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "pt-PT,pt;q=0.9" }, signal: AbortSignal.timeout(ms), cache: "no-store" });
    if (r.ok) return (await r.text()).slice(0, 1_500_000);
  } catch { /* segue para o leitor */ }
  try {
    const r = await fetch(`https://r.jina.ai/${url}`, { headers: { "User-Agent": UA, "X-Return-Format": "html" }, signal: AbortSignal.timeout(20000), cache: "no-store" });
    return r.ok ? (await r.text()).slice(0, 1_500_000) : "";
  } catch { return ""; }
}

/** Abre um link curto do Google e devolve o endereço completo, mesmo que o Google responda com a página de consentimento. */
async function expand(url: string): Promise<string> {
  if (!SHORT.test(url)) return url;
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(10000), cache: "no-store" });
    void r.body?.cancel().catch(() => undefined);
    const u = new URL(r.url);
    return u.hostname.startsWith("consent.") ? u.searchParams.get("continue") ?? r.url : r.url;
  } catch { return ""; }
}

const clean = (s: string) => s.replace(/\\\//g, "/").replace(/&amp;|&#0?38;|\\u0026/gi, "&").replace(/^http:/i, "https:");

/** As fichas indicadas no site e os telefones da marca, que confirmam uma ficha encontrada pelo nome. */
export async function siteMaps(site: string): Promise<{ refs: MapsRef[]; phones: string[] }> {
  if (!site) return { refs: [], phones: [] };
  const root = /^https?:/i.test(site) ? site : `https://${site}`;
  let home: URL;
  try { home = new URL(root); } catch { return { refs: [], phones: [] }; }
  const first = await html(root), inner = new Set<string>();
  for (const m of first.matchAll(/href=["']([^"'#]+)["']/gi)) {
    try {
      const u = new URL(m[1], home);
      if (u.hostname.replace(/^www\./, "") === home.hostname.replace(/^www\./, "") && WHERE.test(u.pathname) && !/\.\w{2,4}$/.test(u.pathname)) inner.add(u.origin + u.pathname);
    } catch { /* ligação inválida */ }
  }
  const next = [...inner].sort((a, b) => Number(/contact/i.test(b)) - Number(/contact/i.test(a)) || a.length - b.length).slice(0, 4);
  const text = [first, ...(await Promise.all(next.map((u) => html(u))))].join("\n");
  const found = [...new Set([...text.matchAll(LINK)].map((m) => clean(m[0])))].slice(0, 15);
  const refs = new Map<string, MapsRef>();
  for (const ref of (await Promise.all(found.map(expand))).map(mapsRef)) if (ref && (!refs.has(ref.url) || ref.sure)) refs.set(ref.url, ref);
  return { refs: [...refs.values()], phones: [...new Set([...text.matchAll(/href=["']tel:([^"']+)["']/gi)].map((m) => decodeURIComponent(m[1])))].slice(0, 12) };
}
