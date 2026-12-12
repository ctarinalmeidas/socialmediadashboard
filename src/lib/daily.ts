import "server-only";
/**
 * Atualização diária (cron da Vercel, uma vez por dia no plano gratuito): publicações públicas,
 * anúncios ativos e comentários novos da marca e dos concorrentes. Pensada para caber no crédito
 * gratuito do Apify: poucos anúncios por conta e comentários só das publicações dos últimos 3 dias.
 */
import { admin } from "./server";
import { metaAds, publicComments, type MetaAd, type PublicComment } from "./apify";
import { syncBrand } from "./social-sync";

const id = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const adLibrary = (name: string, country: string) => `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${country || "PT"}&q=${encodeURIComponent(name)}&search_type=keyword_unordered`;

export interface RefreshResult { at: string; posts: number; ads: number; comments: number; errors: string[] }

export async function refreshBrand(brandId: string, opts: { adsPerAccount?: number } = {}): Promise<RefreshResult> {
  const sb = admin();
  const at = new Date().toISOString();
  const errors: string[] = [];
  const { data: brand } = await sb.from("brands").select("id, name, country").eq("id", brandId).maybeSingle();
  if (!brand) throw new Error("Marca não encontrada.");

  // 1. Publicações públicas (marca e concorrentes).
  let posts = 0;
  try { const r = await syncBrand(brandId); posts = r.posts; errors.push(...r.errors); } catch (e) { errors.push(`Publicações: ${e instanceof Error ? e.message : "erro"}`); }

  // 2. Anúncios ativos na Meta Ad Library.
  const { data: accounts } = await sb.from("competitors").select("name, facebook, kind").eq("brand_id", brandId);
  const ads: MetaAd[] = [];
  const adErrors: { account: string; message: string }[] = [];
  const list = (accounts ?? []).slice(0, 8);
  for (let i = 0; i < list.length; i += 3) {
    const batch = list.slice(i, i + 3);
    const res = await Promise.allSettled(batch.map((a) => (a.facebook ? metaAds(a.name, a.facebook, false, opts.adsPerAccount ?? 5) : metaAds(a.name, adLibrary(a.name, brand.country), true, opts.adsPerAccount ?? 5))));
    res.forEach((r, j) => (r.status === "fulfilled" ? ads.push(...r.value) : adErrors.push({ account: batch[j].name, message: r.reason instanceof Error ? r.reason.message : "erro" })));
  }
  if (list.length && (ads.length || adErrors.length < list.length)) {
    await sb.from("insights").insert({ id: id("in_"), brand_id: brandId, kind: "ads", data: { ads, errors: adErrors, fetched_at: at, auto: true }, sources: ads.map((a) => a.libraryUrl), created_at: at });
  } else if (adErrors.length) errors.push(`Anúncios: ${adErrors[0].message}`);

  // 3. Comentários das publicações da marca dos últimos 3 dias, juntos aos já guardados.
  let comments = 0;
  const since = new Date(Date.now() - 3 * 86400000).toISOString();
  const { data: recent } = await sb.from("competitor_posts").select("url, platform").eq("competitor_id", `self-${brandId}`).gte("posted_at", since).limit(8);
  if (recent?.length) {
    try {
      const r = await publicComments(recent.filter((p) => p.url), 20);
      errors.push(...r.errors);
      const { data: prev } = await sb.from("insights").select("data").eq("brand_id", brandId).eq("kind", "comments").order("created_at", { ascending: false }).limit(1).maybeSingle();
      const old = ((prev?.data as { comments?: PublicComment[] } | null)?.comments ?? []);
      const seen = new Set(old.map((c) => `${c.post_url}|${c.text}`));
      const fresh = r.comments.filter((c) => !seen.has(`${c.post_url}|${c.text}`));
      comments = fresh.length;
      if (fresh.length) await sb.from("insights").insert({ id: id("in_"), brand_id: brandId, kind: "comments", data: { comments: [...fresh, ...old].slice(0, 400), errors: r.errors, fetched_at: at, auto: true }, sources: [], created_at: at });
    } catch (e) { errors.push(`Comentários: ${e instanceof Error ? e.message : "erro"}`); }
  }

  const result = { at, posts, ads: ads.length, comments, errors };
  await sb.from("insights").insert({ id: id("in_"), brand_id: brandId, kind: "refresh", data: result, sources: [], created_at: at });
  return result;
}

/** Todas as marcas, começando pelas que estão há mais tempo sem atualizar; para antes do limite de tempo da função. */
export async function refreshAll(budgetMs = 270000): Promise<Record<string, RefreshResult | { error: string } | { skipped: true }>> {
  const t0 = Date.now();
  const sb = admin();
  const { data: brands } = await sb.from("brands").select("id");
  const { data: last } = await sb.from("insights").select("brand_id, created_at").eq("kind", "refresh").order("created_at", { ascending: false }).limit(200);
  const when = new Map<string, string>();
  for (const r of last ?? []) if (!when.has(r.brand_id)) when.set(r.brand_id, r.created_at);
  const order = (brands ?? []).map((b) => b.id).sort((a, b) => (when.get(a) ?? "").localeCompare(when.get(b) ?? ""));
  const out: Record<string, RefreshResult | { error: string } | { skipped: true }> = {};
  for (const b of order) {
    if (Date.now() - t0 > budgetMs * 0.5) { out[b] = { skipped: true }; continue; }
    try { out[b] = await refreshBrand(b); } catch (e) { out[b] = { error: e instanceof Error ? e.message : "erro" }; }
  }
  return out;
}
