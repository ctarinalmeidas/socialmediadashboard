import "server-only";
/**
 * Logótipo, ícone e imagens da marca, lidos do site público (e a foto de perfil do Instagram, com o Apify).
 * As imagens são copiadas para o armazenamento do painel, para não desaparecerem quando o site muda.
 */
import { admin, liveServer } from "./server";
import { apifyReady, runActor } from "./apify";
import { igHandle } from "./handles";

export interface BrandAssets { logo: string; icon: string; profile: string; images: { url: string; source: string }[]; themeColor: string; site: string; notes: string[] }

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(2).find((x) => x != null) ?? "";
const abs = (u: string, base: string) => { try { return new URL(u.replace(/&amp;/g, "&"), base).toString(); } catch { return ""; } };
const BAD = /(sprite|pixel|spacer|blank|loader|tracking|facebook\.com\/tr|google-analytics|doubleclick|\.gif(\?|$)|data:)/i;

async function fetchImage(url: string): Promise<{ buf: ArrayBuffer; type: string } | null> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !type.startsWith("image/")) return null;
    const buf = await r.arrayBuffer();
    return { buf, type: type.split(";")[0] };
  } catch { return null; }
}

/** Copia para o armazenamento "media" do Supabase; sem Supabase, fica o link original. */
async function keep(url: string, brandId: string, name: string, minBytes = 0): Promise<string> {
  const img = await fetchImage(url);
  if (!img || img.buf.byteLength < minBytes) return "";
  if (!liveServer) return url;
  const ext = img.type.includes("svg") ? "svg" : img.type.includes("png") ? "png" : img.type.includes("webp") ? "webp" : img.type.includes("icon") ? "ico" : "jpg";
  const path = `brands/${brandId}/assets/${name}.${ext}`;
  const sb = admin();
  const { error } = await sb.storage.from("media").upload(path, img.buf, { contentType: img.type, upsert: true });
  if (error) return url;
  return sb.storage.from("media").getPublicUrl(path).data.publicUrl;
}

export async function collectAssets(brandId: string, site: string, instagram: string): Promise<BrandAssets> {
  const out: BrandAssets = { logo: "", icon: "", profile: "", images: [], themeColor: "", site, notes: [] };
  let html = "";
  const base = site ? (/^https?:\/\//i.test(site) ? site : `https://${site}`) : "";
  if (base) {
    try {
      const r = await fetch(base, { headers: { "User-Agent": UA, "Accept-Language": "pt-PT,pt;q=0.9" }, signal: AbortSignal.timeout(20000) });
      html = r.ok ? await r.text() : "";
      if (!r.ok) out.notes.push(`O site respondeu ${r.status}.`);
    } catch { out.notes.push("O site não abriu."); }
  }
  if (html) {
    const tags = (re: RegExp) => html.match(re) ?? [];
    const metas = tags(/<meta\b[^>]*>/gi);
    const meta = (k: string) => metas.map((m) => (attr(m, "property") || attr(m, "name")).toLowerCase() === k ? attr(m, "content") : "").find(Boolean) ?? "";
    out.themeColor = /^#[0-9a-f]{3,8}$/i.test(meta("theme-color")) ? meta("theme-color") : "";

    // Ícone: apple-touch-icon (maior) e depois o favicon.
    const links = tags(/<link\b[^>]*>/gi).filter((l) => /icon/i.test(attr(l, "rel")));
    const size = (l: string) => Number(attr(l, "sizes").split("x")[0]) || (/apple/i.test(attr(l, "rel")) ? 180 : 16);
    const iconSrc = links.sort((a, b) => size(b) - size(a)).map((l) => abs(attr(l, "href"), base)).find(Boolean) || abs("/favicon.ico", base);

    // Logótipo: imagem com "logo" no endereço, no texto alternativo, na classe ou no id.
    const imgs = tags(/<img\b[^>]*>/gi);
    const srcOf = (t: string) => attr(t, "src") || attr(t, "data-src") || attr(t, "srcset").split(/[\s,]+/)[0] || attr(t, "data-srcset").split(/[\s,]+/)[0];
    const logoTag = imgs.find((t) => /logo/i.test([srcOf(t), attr(t, "alt"), attr(t, "class"), attr(t, "id")].join(" ")));
    const logoSrc = logoTag ? abs(srcOf(logoTag), base) : "";

    // Imagens: a de partilha (og:image) e as imagens grandes da página.
    const cands = [meta("og:image"), meta("twitter:image"), ...imgs.filter((t) => t !== logoTag).map(srcOf)]
      .map((u) => abs(u, base)).filter((u) => u && !BAD.test(u) && !/\.svg(\?|$)|icon|logo/i.test(u));
    const uniq = [...new Set(cands)].slice(0, 16);

    const [logo, icon] = await Promise.all([logoSrc ? keep(logoSrc, brandId, "logotipo") : "", iconSrc ? keep(iconSrc, brandId, "icone") : ""]);
    out.logo = logo; out.icon = icon;
    if (!logo) out.notes.push("Não foi encontrado um logótipo identificado no site.");
    const kept = await Promise.all(uniq.map((u, i) => keep(u, brandId, `imagem-${i + 1}`, 15000)));
    out.images = kept.map((url, i) => ({ url, source: uniq[i] })).filter((x) => x.url).slice(0, 10);
  }

  const h = igHandle(instagram);
  if (h && apifyReady) {
    try {
      const it = (await runActor("apify/instagram-profile-scraper", { usernames: [h] }, 120, 1024))[0];
      const pic = String(it?.profilePicUrlHD || it?.profilePicUrl || "");
      if (pic) out.profile = await keep(pic, brandId, "perfil-instagram");
    } catch { out.notes.push("A foto de perfil do Instagram não foi lida."); }
  }
  return out;
}
