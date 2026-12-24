/**
 * O que as pessoas dizem da marca (Cat, 24/12): comentários do Instagram e do Facebook e avaliações do Google, tal como foram escritos.
 * Guardado em `insights` id `comments-<marca>` (`kind = 'comments'`, sem migração). Nunca se guarda quem escreveu. Sem servidor nem React.
 */
import type { Brand, Insight } from "./types";

export type FeedbackSource = "Instagram" | "Facebook" | "Google";
export interface PublicComment {
  text: string; platform: FeedbackSource;
  /** A publicação comentada ou a ficha avaliada. */
  post_url: string; date: string; likes: number | null;
  /** Só nas avaliações do Google. */
  stars?: number | null; place?: string;
}
export interface PlaceHit { id: string; name: string; url: string; website: string; rating: number | null; count: number | null; address: string; phone?: string }
export interface CommentsData {
  comments: PublicComment[]; errors: string[]; fetched_at: string;
  /** Fichas da marca no Google, com a nota e o total de avaliações. */
  places?: PlaceHit[];
  /** Última leitura das avaliações e do conjunto das publicações (a leitura diária só vê as dos últimos dias). */
  googleAt?: string; fullAt?: string;
  /** Última procura da ficha com o link guardado em Ligações. */
  linkAt?: string;
  pending?: FeedbackJob[];
  /** Quando cada origem respondeu pela última vez, com ou sem comentários. */
  read?: Partial<Record<FeedbackSource, string>>;
  rule?: number;
}

/** Uma recolha do Bright Data que ainda não acabou: demora mais do que um pedido da Vercel e vai buscar-se depois. */
export interface FeedbackJob {
  id: string; at: string; what: FeedbackSource | "fichas";
  /** Avaliações: fichas já confirmadas (`all`), ou só as que o botão de avaliação do site indica (`sure`). As outras têm de ter o nome da marca. */
  all?: boolean; sure?: string[];
}
/** Muda quando a recolha muda de método: cada marca volta a ler-se uma vez, ao abrir o separador. */
export const FEEDBACK_RULE = 2;

/** Marca, no separador do navegador, que a recolha desta marca já correu ou está a correr. */
export const FEEDBACK_KEY = (brandId: string) => `smd-comentarios-${FEEDBACK_RULE}-${brandId}`;
export const COMMENTS_ID = (brandId: string) => `comments-${brandId}`;
export const FEEDBACK_SOURCES: FeedbackSource[] = ["Google", "Instagram", "Facebook"];
export const IG_POST = /instagram\.com\/(?:[^/?#]+\/)?(?:p|reel|reels)\/[^/?#]+/i;
export const FB_POST = /facebook\.com|fb\.watch/i;
const MAX = 400;

/** Um comentário só com emojis, menções ou hashtags não diz nada. */
export const saysSomething = (text: string) => text.replace(/[@#][\p{L}\p{N}._]+/gu, "").replace(/\p{Extended_Pictographic}/gu, "").trim().length >= 3;
const flat = (s: string) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const same = (c: PublicComment) => `${c.platform}|${flat(c.text) || c.text.trim()}|${c.date}`;

/** Junta o novo ao que já havia, sem repetidos, do mais recente para o mais antigo. O que já foi recolhido nunca se perde por uma recolha vazia. */
export function mergeComments(fresh: PublicComment[], old: PublicComment[]): PublicComment[] {
  const seen = new Set<string>(), text = (c: PublicComment) => `${c.platform}|${flat(c.text) || c.text.trim()}`;
  // O mesmo comentário pode vir sem data com a publicação e com data na recolha própria: fica o que tem data.
  const dated = new Set([...fresh, ...old].filter((c) => c.date).map(text));
  const all = [...fresh, ...old].filter((c) => c.date || !dated.has(text(c))).filter((c) => { const k = same(c); if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const n = new Map<string, number>();
  return all.filter((c) => { const k = (n.get(c.platform) ?? 0) + 1; n.set(c.platform, k); return k <= MAX; });
}

/** Tudo o que está guardado da marca, incluindo as recolhas anteriores a haver uma linha única. */
export function commentsOf(insights: Pick<Insight, "id" | "brand_id" | "kind" | "data" | "created_at">[], brandId: string): CommentsData | undefined {
  const rows = insights.filter((i) => i.brand_id === brandId && i.kind === "comments").sort((a, b) => b.created_at.localeCompare(a.created_at)).map((i) => i.data as unknown as CommentsData);
  if (!rows.length) return undefined;
  const main = rows.find((r) => r.places || r.fullAt || r.googleAt || r.rule);
  return { ...rows[0], ...(main ? { places: main.places, googleAt: main.googleAt, fullAt: main.fullAt, linkAt: main.linkAt, pending: main.pending, read: main.read, rule: main.rule, errors: main.errors } : {}), comments: mergeComments([], rows.flatMap((r) => r.comments ?? [])) };
}

const host = (u: string) => { try { return new URL(/^https?:/i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
const sameSite = (a: string, b: string) => !!a && !!b && (a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`));

/**
 * As fichas que são mesmo da marca: o site da ficha é o da marca. Sem nenhuma, só uma ficha com exatamente o mesmo nome, de duas ou mais
 * palavras, e sem outro site (um nome de uma só palavra repete-se facilmente noutro negócio). O telefone que está no site da marca também confirma.
 * Na dúvida não entra nenhuma: avaliações de outra empresa seriam dados falsos.
 */
export function ownPlaces(brand: Pick<Brand, "name" | "links">, hits: PlaceHit[], phones: string[] = []): PlaceHit[] {
  const site = host(brand.links.site ?? ""), name = flat(brand.name);
  const bySite = hits.filter((h) => sameSite(host(h.website), site));
  if (bySite.length) return bySite.slice(0, 4);
  const mine = new Set(phones.map(phoneKey).filter(Boolean)), byPhone = hits.filter((h) => mine.has(phoneKey(h.phone ?? "")));
  if (byPhone.length) return byPhone.slice(0, 4);
  if (!name.includes(" ")) return [];
  const byName = hits.filter((h) => flat(h.name) === name && !host(h.website));
  return byName.length === 1 ? byName : [];
}

/** Os últimos 9 algarismos, para comparar números com e sem indicativo. */
const phoneKey = (p: string) => { const d = p.replace(/\D/g, ""); return d.length >= 9 ? d.slice(-9) : ""; };

/** Uma ficha do Google Maps lida de um endereço. `sure` = é o botão de avaliação da própria marca. */
export interface MapsRef { id: string; name: string; url: string; sure: boolean }

/** Reconhece a ficha num endereço do Google Maps, num mapa incorporado ou num link de avaliação. Uma morada ou uma pesquisa não é uma ficha. */
export function mapsRef(raw: string): MapsRef | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (!/(^|\.)google\.[a-z.]{2,6}$/i.test(u.hostname)) return null;
  const q = u.searchParams, dec = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, " ")).trim(); } catch { return s; } };
  const all = dec(raw), id = q.get("placeid") ?? q.get("query_place_id") ?? all.match(/place_id:([\w-]{20,})/)?.[1] ?? "";
  const fid = q.get("ftid") ?? all.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1] ?? "", cid = q.get("cid") ?? "";
  const place = u.pathname.match(/\/maps\/place\/([^/@]+)/)?.[1] ?? "";
  const name = place ? dec(place) : /\/embed/.test(u.pathname) ? all.match(/!1s0x[0-9a-f]+:0x[0-9a-f]+!2s([^!]+)/i)?.[1] ?? "" : (q.get("q") ?? q.get("query") ?? "").replace(/^place_id:.*/, "").split(",")[0].trim();
  if (id) return { id, name, url: `https://www.google.com/maps/place/?q=place_id:${id}`, sure: /\/local\/(write)?reviews?/.test(u.pathname) };
  if (/^0x[0-9a-f]+:0x[0-9a-f]+$/i.test(fid)) return { id: "", name, url: `https://www.google.com/maps/place/${encodeURIComponent(name || "ficha")}/data=!4m2!3m1!1s${fid}`, sure: false };
  if (/^\d+$/.test(cid)) return { id: "", name, url: `https://www.google.com/maps?cid=${cid}`, sure: false };
  return null;
}

/** O nome da ficha é o da marca: um site também liga a lojas de outros e a moradas. */
export function isBrandPlace(brandName: string, placeName: string): boolean {
  const a = ` ${flat(brandName)} `, b = ` ${flat(placeName)} `;
  return a.trim().length > 2 && b.trim().length > 2 && (b.includes(a) || a.includes(b));
}

/** O endereço das avaliações de uma ficha, quando se conhece o identificador do Google. */
export const reviewsUrl = (placeId: string) => (/^[\w-]{20,}$/.test(placeId) ? `https://search.google.com/local/reviews?placeid=${placeId}` : "");

/** O que dizer de uma origem sem nada para mostrar: a recolher, sem conta, respondeu sem texto, ou não respondeu. */
export function emptyNote(src: FeedbackSource, d: CommentsData | undefined, o: { busy: boolean; links: Brand["links"]; posts: boolean }): string {
  const google = src === "Google", what = google ? "as avaliações do Google" : `os comentários do ${src}`;
  if (o.busy || d?.pending?.some((j) => j.what === src || (google && j.what === "fichas"))) return `A recolher ${what}. Pode demorar alguns minutos.`;
  if (!google && !o.links[src === "Instagram" ? "instagram" : "facebook"]) return `A marca não tem ${src} em Ligações.`;
  const err = d?.errors?.find((e) => e.startsWith(`${src}:`));
  if (err) return /acabaram|crédito/i.test(err) ? `As recolhas gratuitas deste mês acabaram. O painel volta a recolher ${what} no início do próximo mês.` : `A recolha não ficou concluída. O painel volta a tentar na próxima atualização.`;
  if (google) {
    if (d?.places?.length) return d.places.some((p) => p.count) ? "As avaliações recolhidas não têm texto." : "Esta ficha ainda não tem avaliações.";
    return d?.googleAt ? "Sem avaliações do Google: não foi encontrada uma ficha confirmada da marca no Google Maps." : "As avaliações do Google recolhem-se na auditoria.";
  }
  if (d?.read?.[src]) return `As publicações do ${src} recolhidas não têm comentários com texto.`;
  return o.posts ? `Os comentários do ${src} recolhem-se na auditoria.` : `Ainda não há publicações do ${src} recolhidas.`;
}

/** Reconhece quem responde em nome da marca: o @ do Instagram, o endereço da página ou o próprio nome. */
export function isBrandAuthor(brand: Pick<Brand, "name" | "links">): (author: string) => boolean {
  const tail = (u?: string) => (u ?? "").replace(/[?#].*$/, "").replace(/\/+$/, "").split("/").pop()?.replace(/^@/, "") ?? "";
  const mine = new Set([brand.name, tail(brand.links.instagram), tail(brand.links.facebook)].map(flat).filter(Boolean));
  return (author) => mine.has(flat(author));
}
