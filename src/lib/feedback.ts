import "server-only";
/**
 * Recolha dos comentários das redes e das avaliações do Google (regras em `feedback-shared.ts`). O Bright Data vai primeiro, porque o plano
 * gratuito dele chega para isto; o Apify completa quando falha ou não traz nada. Tudo o que entra foi escrito por alguém: nada passa pelo modelo.
 */
import { admin } from "./server";
import { apifyCanSpend, mapsPlaces, mapsReviews, publicComments, secondsLeft } from "./apify";
import { bdComments, bdLeft, bdPlaces, bdReviews, bdSpend, bdTake } from "./brightdata";
import { COMMENTS_ID, commentsOf, FB_POST, IG_POST, isBrandAuthor, mergeComments, ownPlaces, type CommentsData, type PlaceHit, type PublicComment } from "./feedback-shared";
import type { Brand, Insight } from "./types";

/** Registos do Bright Data que ficam sempre para as publicações. */
const RESERVE = 600;
const POSTS = 12, PER_POST = 15, PER_PLACE = 60;
const why = (e: unknown) => (e instanceof Error ? e.message : "sem resposta");

async function social(brand: Brand, sinceDays: number, errors: string[]): Promise<PublicComment[]> {
  let q = admin().from("competitor_posts").select("url, platform, comments, posted_at").eq("competitor_id", `self-${brand.id}`).order("posted_at", { ascending: false }).limit(120);
  if (sinceDays) q = q.gte("posted_at", new Date(Date.now() - sinceDays * 86400000).toISOString());
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const own = isBrandAuthor(brand);
  const one = async (net: "Instagram" | "Facebook"): Promise<PublicComment[]> => {
    // As mais comentadas; quando a rede não disse quantos comentários tem, conta a data.
    const posts = (data ?? []).filter((p) => p.platform === net && p.url && p.comments !== 0 && (net === "Instagram" ? IG_POST : FB_POST).test(p.url)).sort((a, b) => (b.comments ?? 0) - (a.comments ?? 0)).slice(0, POSTS);
    if (!posts.length) return [];
    let failed = "";
    if ((await bdLeft()) > RESERVE) {
      try { const r = await bdComments(net, posts.map((p) => p.url), PER_POST, own); if (r.length) return r; } catch (e) { failed = why(e); }
    }
    if (secondsLeft() > 60 && (await apifyCanSpend(0.1))) {
      const r = await publicComments(posts, PER_POST, own);
      errors.push(...r.errors);
      return r.comments;
    }
    if (failed) errors.push(`${net}: ${failed}`);
    return [];
  };
  return (await Promise.all([one("Instagram"), one("Facebook")])).flat();
}

async function google(brand: Brand, known: PlaceHit[], errors: string[]): Promise<{ reviews: PublicComment[]; places: PlaceHit[]; done: boolean }> {
  const link = brand.links.google?.trim() ?? "", bd = (await bdLeft()) > RESERVE, ap = await apifyCanSpend(0.1);
  // Cada passo tenta uma fonte e, se ela falhar ou vier vazia, a outra.
  const either = async <T,>(list: ([boolean, () => Promise<T>])[], empty: (x: T) => boolean): Promise<T | null> => {
    let last: T | null = null, err: unknown = null;
    for (const [ok, run] of list) {
      if (!ok || secondsLeft() < 60) continue;
      try { last = await run(); if (!empty(last)) return last; } catch (e) { err = e; }
    }
    if (!last && err) throw err;
    return last;
  };
  if (!bd && !ap) { errors.push("Google: sem recolhas disponíveis este mês."); return { reviews: [], places: known, done: false }; }
  try {
    let places = known;
    if (!link && !known.length) {
      // A pesquisa por nome acerta melhor no Apify, que devolve a ordem do próprio Google Maps.
      const country = brand.country || "PT", none = (l: PlaceHit[]) => !ownPlaces(brand, l).length;
      const hits = await either<PlaceHit[]>([[ap, () => mapsPlaces(brand.name, country)], [bd, () => bdPlaces(brand.name, country)]], none);
      if (!hits) return { reviews: [], places: known, done: false };
      places = ownPlaces(brand, hits);
      if (!places.length) return { reviews: [], places: [], done: true };
    }
    const urls = link ? [link] : places.map((p) => p.url);
    const got = await either([[bd, () => bdReviews(urls, PER_PLACE)], [ap, () => mapsReviews(urls, PER_PLACE)]], (x) => !x.reviews.length);
    if (!got) return { reviews: [], places, done: false };
    const fresh = new Map(got.places.map((p) => [p.id, p]));
    return { reviews: got.reviews, places: link ? got.places : places.map((p) => { const f = fresh.get(p.id); return f ? { ...p, rating: f.rating ?? p.rating, count: f.count ?? p.count } : p; }), done: true };
  } catch (e) { errors.push(`Google: ${why(e)}`); return { reviews: [], places: known, done: false }; }
}

/** Recolhe e guarda. `sinceDays` = 0 lê as publicações mais comentadas da amostra; as avaliações do Google só se releem quando `reviews`. */
export async function collectFeedback(brandId: string, o: { sinceDays?: number; reviews?: boolean } = {}): Promise<CommentsData & { added: number }> {
  const sb = admin(), at = new Date().toISOString(), errors: string[] = [];
  const [{ data: brand }, { data: rows }] = await Promise.all([
    sb.from("brands").select("*").eq("id", brandId).maybeSingle(),
    sb.from("insights").select("id, brand_id, kind, data, created_at").eq("brand_id", brandId).eq("kind", "comments").order("created_at", { ascending: false }).limit(30),
  ]);
  if (!brand) throw new Error("Marca não encontrada.");
  const b = { ...brand, links: brand.links ?? {} } as Brand, old = commentsOf((rows ?? []) as Insight[], brandId);
  const [s, g] = await Promise.all([
    social(b, o.sinceDays ?? 0, errors).catch((e) => { errors.push(`Comentários: ${why(e)}`); return [] as PublicComment[]; }),
    o.reviews ? google(b, old?.places ?? [], errors) : Promise.resolve(null),
  ]);
  await bdSpend(brandId, bdTake()).catch(() => undefined);
  const before = old?.comments ?? [];
  // As avaliações guardadas de uma ficha que já não é a da marca saem com ela.
  const urls = new Set((g?.places ?? []).map((p) => p.url)), names = new Set((g?.places ?? []).map((p) => p.name));
  const kept = g?.done && g.places.length ? before.filter((c) => c.platform !== "Google" || urls.has(c.post_url) || names.has(c.place ?? "")) : before;
  const comments = mergeComments([...s, ...(g?.reviews ?? [])], kept);
  const data: CommentsData = {
    comments, errors: [...new Set(errors)], fetched_at: at, places: g ? g.places : old?.places,
    googleAt: g?.done ? at : old?.googleAt, fullAt: o.sinceDays ? old?.fullAt : at,
  };
  const { error } = await sb.from("insights").upsert({ id: COMMENTS_ID(brandId), brand_id: brandId, kind: "comments", data, sources: [], created_at: at });
  if (error) throw new Error(error.message);
  return { ...data, added: Math.max(0, comments.length - kept.length) };
}
