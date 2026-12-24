import "server-only";
/**
 * Recolha dos comentários das redes e das avaliações do Google (regras em `feedback-shared.ts`). O Bright Data vai primeiro, porque o plano
 * gratuito dele chega para isto; o Apify completa quando falha ou não traz nada. Tudo o que entra foi escrito por alguém: nada passa pelo modelo.
 */
import { admin } from "./server";
import { apifyCanSpend, mapsPlaces, mapsReviews, publicComments, secondsLeft } from "./apify";
import { bdComments, bdLeft, bdPlaces, bdReviews, bdSpend, bdTake } from "./brightdata";
import { COMMENTS_ID, commentsOf, FB_POST, IG_POST, isBrandAuthor, isBrandPlace, mergeComments, ownPlaces, reviewsUrl, type CommentsData, type PlaceHit, type PublicComment } from "./feedback-shared";
import { siteMaps } from "./maps-link";
import type { Brand, BrandLinks, Insight } from "./types";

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
  // As fichas que o próprio site indica vêm primeiro: não gastam recolhas e são as que a marca escolheu mostrar.
  const own = !link && !known.length ? await siteMaps(brand.links.site ?? "").catch(() => ({ refs: [], phones: [] })) : { refs: [], phones: [] };
  const refs = own.refs.filter((r) => r.sure || !r.name || isBrandPlace(brand.name, r.name)).slice(0, 3);
  // Sem nome no endereço, só conta depois de a leitura dizer de quem é a ficha.
  const named = refs.filter((r) => r.sure || r.name).map((r): PlaceHit => ({ id: r.id, name: r.name || brand.name, url: r.url, website: "", rating: null, count: null, address: "" }));
  if (!bd && !ap) { errors.push("Google: sem recolhas disponíveis este mês."); return { reviews: [], places: known.length ? known : named, done: false }; }
  try {
    let places = known;
    if (refs.length) {
      const sure = new Set(refs.filter((r) => r.sure).map((r) => r.id));
      const got = await either([[bd, () => bdReviews(refs.map((r) => r.url), PER_PLACE)], [ap, () => mapsReviews(refs.map((r) => r.url), PER_PLACE)]], (x) => !x.reviews.length).catch((e) => { errors.push(`Google: ${why(e)}`); return null; });
      const mine = (got?.places ?? []).filter((p) => sure.has(p.id) || isBrandPlace(brand.name, p.name)), names = new Set(mine.map((p) => p.name));
      if (mine.length) return { reviews: got!.reviews.filter((r) => names.has(r.place ?? "")), places: mine, done: true };
      if (named.length) return { reviews: [], places: named, done: !!got };
    }
    if (!link && !known.length) {
      // A pesquisa por nome acerta melhor no Apify, que devolve a ordem do próprio Google Maps.
      const country = brand.country || "PT", none = (l: PlaceHit[]) => !ownPlaces(brand, l, own.phones).length;
      const hits = await either<PlaceHit[]>([[ap, () => mapsPlaces(brand.name, country)], [bd, () => bdPlaces(brand.name, country)]], none);
      if (!hits) return { reviews: [], places: known, done: false };
      places = ownPlaces(brand, hits, own.phones);
      if (!places.length) return { reviews: [], places: [], done: true };
    }
    // O link guardado pela auditoria é o da ficha principal: as outras lojas da marca continuam a contar.
    const typed = !!link && !known.some((p) => p.url === link);
    const urls = typed ? [link] : places.map((p) => p.url);
    const got = await either([[bd, () => bdReviews(urls, PER_PLACE)], [ap, () => mapsReviews(urls, PER_PLACE)]], (x) => !x.reviews.length);
    if (!got) return { reviews: [], places, done: false };
    const fresh = new Map(got.places.map((p) => [p.id, p]));
    return { reviews: got.reviews, places: typed ? got.places : places.map((p) => { const f = fresh.get(p.id); return f ? { ...p, rating: f.rating ?? p.rating, count: f.count ?? p.count } : p; }), done: true };
  } catch (e) { errors.push(`Google: ${why(e)}`); return { reviews: [], places: known, done: false }; }
}

/** Guarda em Ligações o Google Maps e as avaliações da ficha principal, a mais avaliada. Um link posto pela equipa fica como está. */
async function saveLinks(brandId: string, places: PlaceHit[]): Promise<Pick<BrandLinks, "google" | "googleReviews"> | undefined> {
  const sb = admin(), { data } = await sb.from("brands").select("links").eq("id", brandId).maybeSingle();
  const now = (data?.links ?? {}) as BrandLinks, main = (now.google && places.find((p) => p.url === now.google)) || [...places].sort((a, b) => (b.count ?? 0) - (a.count ?? 0))[0];
  const add: Pick<BrandLinks, "google" | "googleReviews"> = { google: now.google || main.url, googleReviews: now.googleReviews || reviewsUrl(main.id) || undefined };
  if (add.google !== now.google || add.googleReviews !== now.googleReviews) await sb.from("brands").update({ links: { ...now, ...add } }).eq("id", brandId);
  return add;
}

/** Recolhe e guarda. `sinceDays` = 0 lê as publicações mais comentadas da amostra; as avaliações do Google só se releem quando `reviews`. */
export async function collectFeedback(brandId: string, o: { sinceDays?: number; reviews?: boolean } = {}): Promise<CommentsData & { added: number; links?: Pick<BrandLinks, "google" | "googleReviews"> }> {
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
  const links = g?.places.length ? await saveLinks(brandId, g.places) : undefined;
  await bdSpend(brandId, bdTake()).catch(() => undefined);
  const before = old?.comments ?? [];
  // As avaliações guardadas de uma ficha que já não é a da marca saem com ela.
  const urls = new Set((g?.places ?? []).map((p) => p.url)), names = new Set((g?.places ?? []).map((p) => p.name));
  const kept = g?.done && g.places.length ? before.filter((c) => c.platform !== "Google" || urls.has(c.post_url) || names.has(c.place ?? "")) : before;
  const comments = mergeComments([...s, ...(g?.reviews ?? [])], kept);
  const data: CommentsData = {
    comments, errors: [...new Set(errors)], fetched_at: at, places: g ? g.places : old?.places,
    googleAt: g?.done ? at : old?.googleAt, fullAt: o.sinceDays ? old?.fullAt : at, linkAt: g?.done ? at : old?.linkAt,
  };
  const { error } = await sb.from("insights").upsert({ id: COMMENTS_ID(brandId), brand_id: brandId, kind: "comments", data, sources: [], created_at: at });
  if (error) throw new Error(error.message);
  return { ...data, links, added: Math.max(0, comments.length - kept.length) };
}
