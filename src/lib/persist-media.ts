import "server-only";
/**
 * As imagens das redes (Instagram, Facebook, Meta Ad Library) vêm de servidores que as expiram ao fim de
 * poucos dias e que muitas vezes não deixam outros sites mostrá-las. Por isso copiam-se para o armazenamento
 * "media" do Supabase no momento da recolha, com um nome fixo por publicação ou anúncio, e o painel mostra a cópia.
 */
import { admin, liveServer } from "./server";
import { secondsLeft } from "./apify";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const SOCIAL_CDN = /(fbcdn\.net|cdninstagram\.com|instagram\.f|tiktokcdn|tiktokv|fbsbx\.com)/i;
const safe = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || "x";

let base = "";
/** Endereço público do armazenamento, para saber se uma imagem já é cópia nossa. */
export function storedPrefix(): string {
  if (!liveServer) return "";
  if (!base) base = admin().storage.from("media").getPublicUrl("x").data.publicUrl.replace(/x$/, "");
  return base;
}
export const isStored = (url: string) => Boolean(url) && Boolean(storedPrefix()) && url.startsWith(storedPrefix());
export const needsCopy = (url: string) => Boolean(url) && SOCIAL_CDN.test(url) && !isStored(url);

/** Copia uma imagem para `media/<path>.<ext>`; devolve o endereço público, ou "" se não deu. */
export async function persistImage(url: string, path: string): Promise<string> {
  if (!liveServer || !url) return "";
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Referer: "https://www.facebook.com/" }, signal: AbortSignal.timeout(12000), cache: "no-store" });
    const type = (r.headers.get("content-type") ?? "").split(";")[0];
    if (!r.ok || !type.startsWith("image/")) return "";
    const buf = await r.arrayBuffer();
    if (buf.byteLength < 500) return "";
    const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
    const full = `${path}.${ext}`;
    const sb = admin();
    const { error } = await sb.storage.from("media").upload(full, buf, { contentType: type, upsert: true, cacheControl: "31536000" });
    if (error) return "";
    return sb.storage.from("media").getPublicUrl(full).data.publicUrl;
  } catch { return ""; }
}

/** Corre `jobs` com no máximo `n` em paralelo, e para quando o pedido está a ficar sem tempo. */
export async function pool<T>(jobs: (() => Promise<T>)[], n = 6): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, async () => {
    while (i < jobs.length && secondsLeft() > 25) await jobs[i++]().catch(() => undefined);
  }));
}

/**
 * Publicações recolhidas: troca `media_url` pela cópia guardada. Quando a mesma publicação já tinha cópia
 * (de uma recolha anterior), reaproveita-a em vez de voltar a descarregar.
 */
export async function persistPostMedia<P extends { id: string; media_url: string }>(rows: P[], known: Map<string, string>, max = 120): Promise<P[]> {
  if (!liveServer) return rows;
  const out = rows.map((r) => (needsCopy(r.media_url) && isStored(known.get(r.id) ?? "") ? { ...r, media_url: known.get(r.id)! } : r));
  const todo = out.filter((r) => needsCopy(r.media_url)).slice(0, max);
  await pool(todo.map((r) => async () => {
    const url = await persistImage(r.media_url, `posts/${safe(r.id)}`);
    if (url) r.media_url = url;
  }));
  return out;
}

/** Anúncios: copia o avatar, o criativo e as imagens do catálogo de cada anúncio. */
export async function persistAdMedia<A extends { id: string; avatar: string; image: string; gallery?: string[] }>(ads: A[]): Promise<A[]> {
  if (!liveServer) return ads;
  const jobs: (() => Promise<void>)[] = [];
  for (const a of ads) {
    const id = safe(a.id);
    if (needsCopy(a.image)) jobs.push(async () => { const u = await persistImage(a.image, `ads/${id}`); if (u) a.image = u; });
    if (needsCopy(a.avatar)) jobs.push(async () => { const u = await persistImage(a.avatar, `ads/${id}-avatar`); if (u) a.avatar = u; });
    (a.gallery ?? []).forEach((g, i) => { if (i > 0 && needsCopy(g)) jobs.push(async () => { const u = await persistImage(g, `ads/${id}-${i}`); if (u && a.gallery) a.gallery[i] = u; }); });
  }
  await pool(jobs);
  for (const a of ads) if (a.gallery?.length) a.gallery[0] = a.image || a.gallery[0];
  return ads;
}
