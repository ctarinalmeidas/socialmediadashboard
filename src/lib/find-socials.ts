import "server-only";
import { fbPagesIn, googleSearch, igHandlesIn, instagramProfiles } from "./apify";
import type { Competitor } from "./types";

/**
 * Encontra as redes de um concorrente que só tem nome (ou nome e site), sem adivinhar contas:
 * 1. lê o site (as marcas põem os links das redes no rodapé);
 * 2. se faltar alguma rede, pesquisa no Google só no Instagram, no Facebook e no TikTok pelo nome;
 * 3. cada conta do Instagram é confirmada no perfil público (nome, site ou @ têm de bater com a marca).
 * Devolve só o que encontrou com prova; o resto fica vazio.
 */

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const STOP = new Set(["grupo", "group", "lda", "sa", "the", "de", "da", "do", "dos", "das", "e", "and", "oficial", "official", "portugal", "pt"]);
const keyOf = (name: string) => {
  const words = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\(.*?\)/g, " ").split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w));
  return { full: words.join(""), words };
};
/** O texto (um @, um endereço de página ou um nome) refere-se à marca? */
function matches(name: string, text: string, site = ""): boolean {
  const k = keyOf(name);
  const t = norm(text);
  if (!k.full || !t) return false;
  if (t.includes(k.full) || (k.full.length >= 5 && k.full.includes(t) && t.length >= 5)) return true;
  const longWords = k.words.filter((w) => w.length >= 4);
  if (longWords.length >= 2 && longWords.every((w) => t.includes(w))) return true;
  const dom = site.replace(/^https?:\/\/(www\.)?/, "").split(/[/.]/)[0];
  return dom.length >= 4 && t.includes(norm(dom));
}

const TT_SKIP = new Set(["discover", "tag", "music", "foryou", "explore", "live", "about", "legal"]);
function tiktokHandlesIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/tiktok\.com\/@([A-Za-z0-9._]{2,30})/g)) if (!TT_SKIP.has(m[1].toLowerCase())) out.add(m[1].toLowerCase());
  return [...out];
}

async function siteHtml(url: string): Promise<string> {
  const u = url.startsWith("http") ? url : `https://${url}`;
  try {
    const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36" }, signal: AbortSignal.timeout(15000), cache: "no-store" });
    if (r.ok) { const t = await r.text(); if (/instagram\.com|facebook\.com|tiktok\.com/.test(t)) return t; }
  } catch { /* segue para o leitor */ }
  try {
    const r = await fetch(`https://r.jina.ai/${u}`, { headers: { Accept: "text/plain" }, signal: AbortSignal.timeout(25000), cache: "no-store" });
    return r.ok ? await r.text() : "";
  } catch { return ""; }
}

export interface FoundSocials { instagram: string; facebook: string; tiktok: string; website: string; source: string }

export async function findSocials(c: Pick<Competitor, "name" | "website" | "instagram" | "facebook" | "tiktok">, country = "PT"): Promise<FoundSocials> {
  const found: FoundSocials = { instagram: c.instagram || "", facebook: c.facebook || "", tiktok: c.tiktok || "", website: c.website || "", source: "" };
  const name = c.name.replace(/\(teste\)/i, "").trim();

  // 1. Links no site da marca
  if (c.website) {
    const html = await siteHtml(c.website);
    if (!found.instagram) found.instagram = igHandlesIn(html)[0] ?? "";
    if (!found.facebook) found.facebook = fbPagesIn(html)[0] ?? "";
    if (!found.tiktok) found.tiktok = tiktokHandlesIn(html)[0] ?? "";
    if (found.instagram || found.facebook || found.tiktok) found.source = "site";
  }

  // 2. Pesquisa no Google só nas redes, pelo nome
  if (!found.instagram || !found.facebook || !found.tiktok) {
    const q = `"${name}"`;
    const queries = [
      !found.instagram && `site:instagram.com ${q}`,
      !found.facebook && `site:facebook.com ${q}`,
      !found.tiktok && `site:tiktok.com ${q}`,
    ].filter(Boolean) as string[];
    const serps = await googleSearch(queries, country).catch(() => []);
    const res = serps.flatMap((s) => s.organic);
    if (!found.website) {
      const web = res.find((r) => !/instagram|facebook|tiktok|linkedin|youtube|wikipedia/.test(r.url) && matches(name, r.url));
      if (web) found.website = web.url.split("/").slice(0, 3).join("/");
    }
    if (!found.instagram) {
      const cands = new Set<string>();
      for (const r of res) {
        for (const h of igHandlesIn(r.url)) cands.add(h);
        for (const m of r.title.matchAll(/\(@([A-Za-z0-9._]{2,30})\)/g)) cands.add(m[1].toLowerCase());
      }
      const list = [...cands].slice(0, 5);
      const profiles = list.length ? await instagramProfiles(list).catch(() => []) : [];
      const ok = profiles.find((p) => matches(name, p.handle, found.website) || matches(name, p.name, found.website) || (found.website && p.website && norm(p.website).includes(norm(found.website.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]))));
      if (ok) { found.instagram = ok.handle; found.source ||= "pesquisa"; }
    }
    if (!found.facebook) {
      const page = res.flatMap((r) => fbPagesIn(r.url).map((u) => ({ u, title: r.title }))).find((p) => matches(name, p.u.split("/").pop() ?? "") || matches(name, p.title));
      if (page) { found.facebook = page.u; found.source ||= "pesquisa"; }
    }
    if (!found.tiktok) {
      const tt = res.flatMap((r) => tiktokHandlesIn(r.url).map((h) => ({ h, title: r.title }))).find((p) => matches(name, p.h) || matches(name, p.title));
      if (tt) { found.tiktok = tt.h; found.source ||= "pesquisa"; }
    }
  }
  return found;
}
