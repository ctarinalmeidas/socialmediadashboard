import "server-only";
/**
 * Recolha dos comentários das redes e das avaliações do Google (regras em `feedback-shared.ts`). O Bright Data vai primeiro, porque o plano
 * gratuito dele chega para isto; o Apify completa quando falha ou não traz nada. Tudo o que entra foi escrito por alguém: nada passa pelo modelo.
 */
import { admin } from "./server";
import { apifyCanSpend, mapsPlaces, mapsReviews, publicComments, secondsLeft } from "./apify";
import { bdComments, bdLeft, BdPending, bdPlaces, bdResume, bdReviews, bdSpend, bdTake, commentRows, placeRows, reviewRows } from "./brightdata";
import { COMMENTS_ID, commentsOf, FB_POST, FEEDBACK_RULE, IG_POST, isBrandAuthor, isBrandPlace, mergeComments, ownPlaces, reviewsUrl, type CommentsData, type FeedbackJob, type FeedbackSource, type PlaceHit, type PublicComment } from "./feedback-shared";
import { siteMaps } from "./maps-link";
import type { Brand, BrandLinks, Insight } from "./types";

/** Registos do Bright Data que ficam sempre para as publicações. */
const RESERVE = 600;
const POSTS = 12, PER_POST = 15, PER_PLACE = 60;
const why = (e: unknown) => (e instanceof Error ? e.message : "sem resposta");

type Out = { errors: string[]; jobs: FeedbackJob[]; read: Partial<Record<FeedbackSource, string>> };
const NONE_LEFT = "as recolhas gratuitas deste mês acabaram.";
const now = () => new Date().toISOString();

async function social(brand: Brand, sinceDays: number, out: Out, skip: Set<string>): Promise<PublicComment[]> {
  let q = admin().from("competitor_posts").select("url, platform, comments, posted_at").eq("competitor_id", `self-${brand.id}`).order("posted_at", { ascending: false }).limit(200);
  if (sinceDays) q = q.gte("posted_at", new Date(Date.now() - sinceDays * 86400000).toISOString());
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const own = isBrandAuthor(brand);
  const one = async (net: "Instagram" | "Facebook"): Promise<PublicComment[]> => {
    if (skip.has(net)) return [];
    const mine = (data ?? []).filter((p) => p.platform === net && p.url && (net === "Instagram" ? IG_POST : FB_POST).test(p.url));
    // As mais comentadas; quando a rede não disse quantos comentários tem, conta a data. A contagem nem sempre vem: se todas disserem zero, confirma-se nas últimas.
    const some = mine.filter((p) => p.comments !== 0), posts = (some.length || sinceDays ? some : mine).sort((a, b) => (b.comments ?? 0) - (a.comments ?? 0)).slice(0, POSTS);
    if (!posts.length) return [];
    let failed = "", asked = false;
    if ((await bdLeft()) > RESERVE) {
      asked = true;
      try {
        const r = await bdComments(net, posts.map((p) => p.url), PER_POST, own);
        if (r.length) { out.read[net] = now(); return r; }
      } catch (e) {
        if (e instanceof BdPending) { out.jobs.push({ id: e.id, at: now(), what: net }); return []; }
        failed = why(e);
      }
    }
    if (secondsLeft() > 60 && (await apifyCanSpend(0.1))) {
      const r = await publicComments(posts, PER_POST, own);
      out.errors.push(...r.errors);
      if (!r.errors.length) out.read[net] = now();
      return r.comments;
    }
    if (failed || !asked) out.errors.push(`${net}: ${failed || NONE_LEFT}`);
    else out.read[net] = now();
    return [];
  };
  return (await Promise.all([one("Instagram"), one("Facebook")])).flat();
}

type Found = { reviews: PublicComment[]; places: PlaceHit[]; done: boolean };

/** `hits`: as fichas de uma procura que só acabou em segundo plano. */
async function google(brand: Brand, known: PlaceHit[], out: Out, hits?: PlaceHit[]): Promise<Found> {
  const link = brand.links.google?.trim() ?? "", bd = (await bdLeft()) > RESERVE, ap = await apifyCanSpend(0.1);
  // Cada passo tenta uma fonte e, se ela falhar ou vier vazia, a outra. Um pedido em segundo plano não se repete na outra fonte.
  const either = async <T,>(list: ([boolean, () => Promise<T>])[], empty: (x: T) => boolean): Promise<T | null> => {
    let last: T | null = null, err: unknown = null;
    for (const [ok, run] of list) {
      if (!ok || secondsLeft() < 60) continue;
      try { last = await run(); if (!empty(last)) return last; } catch (e) { if (e instanceof BdPending) throw e; err = e; }
    }
    if (!last && err) throw err;
    return last;
  };
  // As fichas que o próprio site indica vêm primeiro: não gastam recolhas e são as que a marca escolheu mostrar.
  const own = !link && !known.length ? await siteMaps(brand.links.site ?? "").catch(() => ({ refs: [], phones: [] })) : { refs: [], phones: [] };
  const refs = hits ? [] : own.refs.filter((r) => r.sure || !r.name || isBrandPlace(brand.name, r.name)).slice(0, 3);
  // Sem nome no endereço, só conta depois de a leitura dizer de quem é a ficha.
  const named = refs.filter((r) => r.sure || r.name).map((r): PlaceHit => ({ id: r.id, name: r.name || brand.name, url: r.url, website: "", rating: null, count: null, address: "" }));
  let places = known.length ? known : named;
  if (!bd && !ap) { out.errors.push(`Google: ${NONE_LEFT}`); return { reviews: [], places, done: false }; }
  let job: Pick<FeedbackJob, "what" | "all" | "sure"> = { what: "Google" };
  const read = (urls: string[]) => either([[bd, () => bdReviews(urls, PER_PLACE)], [ap, () => mapsReviews(urls, PER_PLACE)]], (x) => !x.reviews.length);
  try {
    if (refs.length) {
      const sure = refs.filter((r) => r.sure).map((r) => r.id);
      job = { what: "Google", sure };
      const got = await read(refs.map((r) => r.url)).catch((e) => { if (e instanceof BdPending) throw e; out.errors.push(`Google: ${why(e)}`); return null; });
      const mine = got ? ownReviews(brand, got, job) : null;
      if (mine?.places.length) return { ...mine, done: true };
      if (named.length) return { reviews: [], places: named, done: !!got };
    }
    if (!link && !known.length) {
      // A pesquisa por nome acerta melhor no Apify, que devolve a ordem do próprio Google Maps.
      const country = brand.country || "PT", none = (l: PlaceHit[]) => !ownPlaces(brand, l, own.phones).length;
      job = { what: "fichas" };
      const list = hits ?? await either<PlaceHit[]>([[ap, () => mapsPlaces(brand.name, country)], [bd, () => bdPlaces(brand.name, country)]], none);
      if (!list) return { reviews: [], places: known, done: false };
      places = ownPlaces(brand, list, own.phones);
      if (!places.length) return { reviews: [], places: [], done: true };
    }
    // O link guardado pela auditoria é o da ficha principal: as outras lojas da marca continuam a contar.
    const typed = !!link && !known.some((p) => p.url === link);
    const urls = typed ? [link] : places.map((p) => p.url);
    job = { what: "Google", all: true };
    const got = await read(urls);
    if (!got) return { reviews: [], places, done: false };
    return { reviews: got.reviews, places: typed ? got.places : withRatings(places, got.places), done: true };
  } catch (e) {
    if (e instanceof BdPending) out.jobs.push({ id: e.id, at: now(), ...job });
    else out.errors.push(`Google: ${why(e)}`);
    return { reviews: [], places, done: false };
  }
}

const withRatings = (places: PlaceHit[], fresh: PlaceHit[]) => places.map((p) => { const f = fresh.find((x) => (p.id && x.id === p.id) || x.url === p.url); return f ? { ...p, id: p.id || f.id, rating: f.rating ?? p.rating, count: f.count ?? p.count, address: p.address || f.address } : p; });
/** Das fichas lidas, só as da marca, com as avaliações delas. */
function ownReviews(brand: Brand, got: { reviews: PublicComment[]; places: PlaceHit[] }, job: Pick<FeedbackJob, "all" | "sure">) {
  const places = got.places.filter((p) => job.all || job.sure?.includes(p.id) || isBrandPlace(brand.name, p.name)), names = new Set(places.map((p) => p.name));
  return { places, reviews: got.reviews.filter((r) => names.has(r.place ?? "")) };
}

/** Vai buscar o que ficou em segundo plano. Um pedido com mais de um dia já não se espera. */
async function resume(brand: Brand, jobs: FeedbackJob[], known: PlaceHit[], out: Out): Promise<{ social: PublicComment[]; google: Found | null }> {
  const said: PublicComment[] = [];
  let g: Found | null = null;
  await Promise.all(jobs.filter((j) => Date.now() - Date.parse(j.at) < 86400000).map(async (j) => {
    try {
      const rows = await bdResume(j.id);
      if (!rows) { out.jobs.push(j); return; }
      if (j.what === "fichas") g = await google(brand, [], out, placeRows(rows));
      else if (j.what === "Google") {
        const got = ownReviews(brand, reviewRows(rows), j);
        g = { reviews: got.reviews, places: known.length ? withRatings(known, got.places) : got.places, done: true };
      } else { said.push(...commentRows(j.what, rows, isBrandAuthor(brand))); out.read[j.what] = now(); }
    } catch (e) { out.errors.push(`${j.what === "fichas" ? "Google" : j.what}: ${why(e)}`); }
  }));
  return { social: said, google: g };
}

/** Os comentários que vêm com as publicações do Instagram, numa linha à parte: `commentsOf` junta-as todas. */
export async function keepPostComments(brandId: string, said: (PublicComment & { handle: string; author: string })[]) {
  const sb = admin(), id = `${COMMENTS_ID(brandId)}-publicacoes`;
  const [{ data: brand }, { data: row }] = await Promise.all([sb.from("brands").select("name, links").eq("id", brandId).maybeSingle(), sb.from("insights").select("data").eq("id", id).maybeSingle()]);
  if (!brand) return;
  const own = isBrandAuthor({ name: brand.name, links: brand.links ?? {} });
  const fresh = said.filter((c) => !own(c.author)).map(({ handle: _h, author: _a, ...c }): PublicComment => c);
  const comments = mergeComments(fresh, (row?.data as CommentsData | undefined)?.comments ?? []);
  if (comments.length) await sb.from("insights").upsert({ id, brand_id: brandId, kind: "comments", data: { comments, errors: [], fetched_at: now() }, sources: [], created_at: now() });
}

/** Guarda em Ligações o Google Maps e as avaliações da ficha principal, a mais avaliada. Um link posto pela equipa fica como está. */
async function saveLinks(brandId: string, places: PlaceHit[]): Promise<Pick<BrandLinks, "google" | "googleReviews"> | undefined> {
  const sb = admin(), { data } = await sb.from("brands").select("links").eq("id", brandId).maybeSingle();
  const cur = (data?.links ?? {}) as BrandLinks, main = (cur.google && places.find((p) => p.url === cur.google)) || [...places].sort((a, b) => (b.count ?? 0) - (a.count ?? 0))[0];
  const add: Pick<BrandLinks, "google" | "googleReviews"> = { google: cur.google || main.url, googleReviews: cur.googleReviews || reviewsUrl(main.id) || undefined };
  if (add.google !== cur.google || add.googleReviews !== cur.googleReviews) await sb.from("brands").update({ links: { ...cur, ...add } }).eq("id", brandId);
  return add;
}

/** Recolhe e guarda. `sinceDays` = 0 lê as publicações mais comentadas da amostra; as avaliações do Google só se releem quando `reviews`. `only` vai buscar apenas o que ficou em segundo plano. */
export async function collectFeedback(brandId: string, o: { sinceDays?: number; reviews?: boolean; only?: boolean } = {}): Promise<CommentsData & { added: number; links?: Pick<BrandLinks, "google" | "googleReviews"> }> {
  const sb = admin(), at = now(), out: Out = { errors: [], jobs: [], read: {} };
  const [{ data: brand }, { data: rows }] = await Promise.all([
    sb.from("brands").select("*").eq("id", brandId).maybeSingle(),
    sb.from("insights").select("id, brand_id, kind, data, created_at").eq("brand_id", brandId).eq("kind", "comments").order("created_at", { ascending: false }).limit(30),
  ]);
  if (!brand) throw new Error("Marca não encontrada.");
  const b = { ...brand, links: brand.links ?? {} } as Brand, old = commentsOf((rows ?? []) as Insight[], brandId);
  const back = old?.pending?.length ? await resume(b, old.pending, old.places ?? [], out) : { social: [], google: null };
  const waiting = new Set(out.jobs.map((j) => (j.what === "fichas" ? "Google" : j.what)));
  const [s, g2] = o.only ? [[] as PublicComment[], null] : await Promise.all([
    social(b, o.sinceDays ?? 0, out, waiting).catch((e) => { out.errors.push(`Comentários: ${why(e)}`); return [] as PublicComment[]; }),
    o.reviews && !waiting.has("Google") && !back.google ? google(b, old?.places ?? [], out) : Promise.resolve(null),
  ]);
  const g = g2 ?? back.google;
  const links = g?.places.length ? await saveLinks(brandId, g.places) : undefined;
  await bdSpend(brandId, bdTake()).catch(() => undefined);
  const before = old?.comments ?? [];
  // As avaliações guardadas de uma ficha que já não é a da marca saem com ela.
  const urls = new Set((g?.places ?? []).map((p) => p.url)), names = new Set((g?.places ?? []).map((p) => p.name));
  const kept = g?.done && g.places.length ? before.filter((c) => c.platform !== "Google" || urls.has(c.post_url) || names.has(c.place ?? "")) : before;
  const comments = mergeComments([...s, ...back.social, ...(g?.reviews ?? [])], kept);
  const data: CommentsData = {
    comments, errors: [...new Set([...(o.only ? (old?.errors ?? []).filter((e) => !(e.startsWith("Google:") ? g?.done : out.read[e.split(":")[0] as FeedbackSource])) : []), ...out.errors])], fetched_at: at, places: g ? g.places : old?.places,
    googleAt: g?.done ? at : old?.googleAt, fullAt: o.sinceDays || o.only ? old?.fullAt : at, linkAt: g?.done ? at : old?.linkAt,
    pending: out.jobs, read: { ...old?.read, ...out.read, ...(g?.done ? { Google: at } : {}) }, rule: o.sinceDays || o.only ? old?.rule : FEEDBACK_RULE,
  };
  const { error } = await sb.from("insights").upsert({ id: COMMENTS_ID(brandId), brand_id: brandId, kind: "comments", data, sources: [], created_at: at });
  if (error) throw new Error(error.message);
  return { ...data, links, added: Math.max(0, comments.length - kept.length) };
}
