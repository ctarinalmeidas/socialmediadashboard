import "server-only";
/**
 * Atualização diária (cron da Vercel, uma vez por dia no plano gratuito): publicações públicas,
 * anúncios ativos e comentários novos da marca e dos concorrentes. Pensada para caber no crédito
 * gratuito do Apify: poucos anúncios por conta e comentários só das publicações dos últimos 3 dias.
 */
import { admin } from "./server";
import { metaAds, publicComments, secondsLeft, type MetaAd, type PublicComment } from "./apify";
import { syncBrand } from "./social-sync";
import { persistAdMedia } from "./persist-media";

const id = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const adLibrary = (name: string, country: string) => `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${country || "PT"}&q=${encodeURIComponent(name)}&search_type=keyword_unordered`;

export interface RefreshResult { at: string; posts: number; matched?: number; ads: number; comments: number; errors: string[] }

export async function refreshBrand(brandId: string, opts: { adsPerAccount?: number; full?: boolean } = {}): Promise<RefreshResult> {
  const sb = admin();
  const at = new Date().toISOString();
  const errors: string[] = [];
  const { data: brand } = await sb.from("brands").select("id, name, country").eq("id", brandId).maybeSingle();
  if (!brand) throw new Error("Marca não encontrada.");

  // 1. Publicações públicas (marca e concorrentes).
  let posts = 0;
  // Às segundas-feiras (ou num pedido manual) também o Facebook dos concorrentes e os anúncios; nos outros dias só o essencial.
  const weekly = opts.full || new Date().getUTCDay() === 1;
  try { const r = await syncBrand(brandId, { fbRivals: weekly }); posts = r.posts; errors.push(...r.errors); } catch (e) { errors.push(`Publicações: ${e instanceof Error ? e.message : "erro"}`); }

  // 1b. Calendário: o que estava planeado e já saiu passa a Publicado, com a ligação e os números públicos.
  let matched = 0;
  try { matched = await matchPublished(brandId); } catch (e) { errors.push(`Calendário: ${e instanceof Error ? e.message : "erro"}`); }

  // 2. Anúncios ativos na Meta Ad Library.
  const { data: accounts } = await sb.from("competitors").select("name, facebook, kind").eq("brand_id", brandId);
  const ads: MetaAd[] = [];
  const adErrors: { account: string; message: string }[] = [];
  const { count: adsBefore } = await sb.from("insights").select("id", { count: "exact", head: true }).eq("brand_id", brandId).eq("kind", "ads");
  // Os anúncios são o passo mais lento: só avançam com pelo menos 2 minutos livres (senão ficam para o dia seguinte).
  const list = (weekly || !adsBefore) && secondsLeft() > 120 ? (accounts ?? []).slice(0, 8) : [];
  if ((weekly || !adsBefore) && !list.length && accounts?.length) errors.push("Anúncios: ficaram para a próxima atualização (sem tempo neste pedido).");
  for (let i = 0; i < list.length; i += 3) {
    if (secondsLeft() < 90) { adErrors.push(...list.slice(i).map((a) => ({ account: a.name, message: "ficou para a próxima atualização" }))); break; }
    const batch = list.slice(i, i + 3);
    const res = await Promise.allSettled(batch.map((a) => (a.facebook ? metaAds(a.name, a.facebook, false, opts.adsPerAccount ?? 5) : metaAds(a.name, adLibrary(a.name, brand.country), true, opts.adsPerAccount ?? 5))));
    res.forEach((r, j) => (r.status === "fulfilled" ? ads.push(...r.value) : adErrors.push({ account: batch[j].name, message: r.reason instanceof Error ? r.reason.message : "erro" })));
  }
  if (ads.length) await persistAdMedia(ads);
  if (list.length && (ads.length || adErrors.length < list.length)) {
    await sb.from("insights").insert({ id: id("in_"), brand_id: brandId, kind: "ads", data: { ads, errors: adErrors, fetched_at: at, auto: true }, sources: ads.map((a) => a.libraryUrl), created_at: at });
  } else if (adErrors.length) errors.push(`Anúncios: ${adErrors[0].message}`);

  // 3. Comentários das publicações da marca dos últimos 3 dias, juntos aos já guardados.
  let comments = 0;
  const since = new Date(Date.now() - 3 * 86400000).toISOString();
  const { data: recent } = await sb.from("competitor_posts").select("url, platform").eq("competitor_id", `self-${brandId}`).gte("posted_at", since).limit(8);
  if (recent?.length && secondsLeft() > 60) {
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

  const result = { at, posts, matched, ads: ads.length, comments, errors };
  await sb.from("insights").insert({ id: id("in_"), brand_id: brandId, kind: "refresh", data: result, sources: [], created_at: at });
  return result;
}

const ymd = (iso: string) => iso.slice(0, 10);

/**
 * Liga as publicações do calendário às publicações públicas recolhidas: mesma rede e mesmo dia
 * (ou um dia de diferença, se a hora mudou). Só toca em publicações planeadas e nunca apaga nada.
 * As já publicadas com ligação recebem os números do dia.
 */
export async function matchPublished(brandId: string): Promise<number> {
  const sb = admin();
  const since = new Date(Date.now() - 21 * 86400000).toISOString();
  const { data: pub } = await sb.from("competitor_posts").select("url, platform, posted_at, likes, comments, views, shares").eq("competitor_id", `self-${brandId}`).gte("posted_at", since);
  if (!pub?.length) return 0;
  const { data: planned } = await sb.from("posts").select("id, date, status, platforms, url").eq("brand_id", brandId).gte("date", ymd(since));
  const used = new Set((planned ?? []).map((p) => p.url).filter(Boolean));
  let n = 0;
  for (const p of planned ?? []) {
    const nums = (c: (typeof pub)[number]) => ({ likes: c.likes, comments: c.comments, views: c.views, shares: c.shares, updated_at: new Date().toISOString() });
    if (p.url) {
      const c = pub.find((x) => x.url === p.url);
      if (c) await sb.from("posts").update(nums(c)).eq("id", p.id);
      continue;
    }
    if (["Ideia", "Rejeitado"].includes(p.status) || !p.date) continue;
    const day = new Date(`${p.date}T12:00:00Z`).getTime();
    const c = pub
      .filter((x) => !used.has(x.url) && (p.platforms ?? []).includes(x.platform) && Math.abs(new Date(x.posted_at).getTime() - day) < 36 * 3600000)
      .sort((a, b) => Math.abs(new Date(a.posted_at).getTime() - day) - Math.abs(new Date(b.posted_at).getTime() - day))[0];
    if (!c) continue;
    used.add(c.url);
    await sb.from("posts").update({ status: "Publicado", url: c.url, ...nums(c) }).eq("id", p.id);
    n++;
  }
  return n;
}

/** Todas as marcas, começando pelas que estão há mais tempo sem atualizar; para antes do limite de tempo da função. */
export async function refreshAll(): Promise<Record<string, RefreshResult | { error: string } | { skipped: true }>> {
  const sb = admin();
  const { data: brands } = await sb.from("brands").select("id");
  const { data: last } = await sb.from("insights").select("brand_id, created_at").eq("kind", "refresh").order("created_at", { ascending: false }).limit(200);
  const when = new Map<string, string>();
  for (const r of last ?? []) if (!when.has(r.brand_id)) when.set(r.brand_id, r.created_at);
  const order = (brands ?? []).map((b) => b.id).sort((a, b) => (when.get(a) ?? "").localeCompare(when.get(b) ?? ""));
  const out: Record<string, RefreshResult | { error: string } | { skipped: true }> = {};
  for (const b of order) {
    // Cada marca precisa de cerca de 2 minutos; as que não cabem passam à frente amanhã (ordem por última atualização).
    if (secondsLeft() < 130) { out[b] = { skipped: true }; continue; }
    try { out[b] = await refreshBrand(b); } catch (e) { out[b] = { error: e instanceof Error ? e.message : "erro" }; }
  }
  return out;
}
