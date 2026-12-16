import "server-only";
import { admin } from "./server";
import { facebook, facebookPages, instagram, instagramDeep, tiktok } from "./apify";
import { fbKey, fbUrl, igHandle, ttHandle } from "./handles";
import type { Brand, Competitor, CompetitorPost } from "./types";
import { persistPostMedia } from "./persist-media";
import { resolveBare } from "./rivals-review";
import { secondsLeft } from "./apify";
import { bdFacebook, bdInstagram, brightdataReady } from "./brightdata";
import { metaInstagram } from "./meta-ig";

/** Garante que a própria marca tem uma conta acompanhada (kind = "marca"), a partir dos links da ficha. */
export async function ensureSelf(brand: Brand): Promise<Competitor | null> {
  const ig = igHandle(brand.links?.instagram || brand.handle);
  const tt = ttHandle(brand.links?.tiktok);
  const fb = brand.links?.facebook ? fbUrl(brand.links.facebook) : "";
  if (!ig && !tt && !fb) return null;
  const sb = admin();
  const id = `self-${brand.id}`;
  const { data } = await sb.from("competitors").select("*").eq("id", id).maybeSingle();
  const row = { id, brand_id: brand.id, kind: "marca", name: brand.name, instagram: ig, tiktok: tt, facebook: fb, website: brand.links?.site ?? "" };
  if (data) await sb.from("competitors").update(row).eq("id", id);
  else await sb.from("competitors").insert({ ...row, notes: "", why: "", created_at: new Date().toISOString() });
  return { ...(data ?? {}), ...row } as Competitor;
}

/** Atualiza as publicações públicas da marca e dos concorrentes. Uma chamada ao Apify por rede. */
export interface SyncOpts {
  /** Auditoria inicial: mais publicações por conta (Instagram até 50 da marca e 20 dos concorrentes, Facebook 30 e 10). */
  deep?: boolean;
  /** Facebook dos concorrentes (no dia a dia só às segundas-feiras, para caber no crédito gratuito do Apify). */
  fbRivals?: boolean;
}

export async function syncBrand(brandId: string, opts: SyncOpts = {}) {
  const sb = admin();
  const { data: brand } = await sb.from("brands").select("*").eq("id", brandId).maybeSingle();
  if (!brand) throw new Error("Marca não encontrada.");
  await ensureSelf(brand as Brand);
  const { data } = await sb.from("competitors").select("*").eq("brand_id", brandId);
  const list = (data ?? []) as Competitor[];
  const now = new Date().toISOString();
  const errors: string[] = [];

  // Concorrentes só com nome: o painel procura e confirma as redes sozinho (`resolveBare`); sem redes passam a "pendente".
  // Só se recolhem publicações da marca e dos concorrentes confirmados (pendentes e excluídos de outro país ficam de fora).
  {
    const { data: log } = await sb.from("insights").select("data").eq("id", `rivals-${brandId}`).maybeSingle();
    const checked = (((log?.data ?? {}) as { checked?: Record<string, string> }).checked ?? {});
    const r = await resolveBare(brand as Brand, list, checked, 3).catch(() => ({ tried: 0, found: [] }));
    if (r.tried) await sb.from("insights").upsert({ id: `rivals-${brandId}`, brand_id: brandId, kind: "rivals", data: { checked }, sources: [], created_at: now });
  }
  const tracked = list.filter((c) => c.kind === "marca" || c.kind === "concorrente");
  list.length = 0; list.push(...tracked);

  const byIg = new Map(list.filter((c) => c.instagram).map((c) => [igHandle(c.instagram), c]));
  const byTt = new Map(list.filter((c) => c.tiktok).map((c) => [ttHandle(c.tiktok), c]));
  const fbList = list.filter((c) => c.facebook && (opts.deep || opts.fbRivals !== false || c.kind === "marca"));
  const byFb = new Map(fbList.map((c) => [fbKey(c.facebook), c]));
  const fbSend = (c: Competitor) => fbUrl(c.facebook);

  const rows: CompetitorPost[] = [];
  const updates = new Map<string, Partial<Competitor>>();
  const up = (id: string, p: Partial<Competitor>) => updates.set(id, { ...(updates.get(id) ?? {}), ...p });

  const self = list.find((c) => c.kind === "marca");
  const fbSelf = fbList.filter((c) => c.kind === "marca"), fbOthers = fbList.filter((c) => c.kind !== "marca");
  // Instagram oficial primeiro (grátis, contas profissionais); o Apify só recolhe as contas que a Meta não devolve.
  const igAll = [...byIg.keys()];
  const isSelf = (h: string) => byIg.get(h)?.kind === "marca";
  const official = await Promise.allSettled([
    metaInstagram(igAll.filter(isSelf), opts.deep ? 50 : 12),
    metaInstagram(igAll.filter((h) => !isSelf(h)), opts.deep ? 20 : 12),
  ]);
  const viaMeta = new Set<string>();
  for (const o of official) {
    if (o.status === "rejected") { errors.push(o.reason instanceof Error ? o.reason.message : "Instagram oficial falhou"); continue; }
    for (const pr of o.value.profiles) { const c = byIg.get(pr.handle); if (c) { viaMeta.add(pr.handle); up(c.id, { followers: pr.followers, media_count: pr.posts }); } }
    for (const p of o.value.posts) { const c = byIg.get(p.handle); if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now }); }
  }
  const igRest = igAll.filter((h) => !viaMeta.has(h));

  const [ig, tt, fbA, fbB, deepIg, pages] = await Promise.allSettled([
    instagram(igRest),
    tiktok([...byTt.keys()]),
    facebook(fbSelf.map(fbSend), opts.deep ? 30 : 6),
    facebook(fbOthers.map(fbSend), opts.deep ? 10 : 5),
    opts.deep ? Promise.all([instagramDeep(igRest.filter(isSelf), 50), instagramDeep(igRest.filter((h) => !isSelf(h)), 20).catch(() => [])]).then(([a, b]) => [...a, ...b]) : Promise.resolve([]),
    facebookPages((opts.deep ? fbList : fbSelf).map(fbSend)),
  ]);
  const fb: PromiseSettledResult<{ posts: Awaited<ReturnType<typeof facebook>>["posts"] }> =
    fbA.status === "rejected" && fbB.status === "rejected" ? fbA : { status: "fulfilled", value: { posts: [...(fbA.status === "fulfilled" ? fbA.value.posts : []), ...(fbB.status === "fulfilled" ? fbB.value.posts : [])] } };
  if (deepIg.status === "fulfilled") for (const p of deepIg.value) { const c = byIg.get(p.handle); if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now }); }
  else errors.push(`Instagram (histórico): ${deepIg.reason instanceof Error ? deepIg.reason.message : "falhou"}`);
  const fbFollowers = new Map<string, number>();
  if (pages.status === "fulfilled") for (const pg of pages.value) { const c = byFb.get(fbKey(pg.url)); if (c && pg.followers != null) fbFollowers.set(c.id, pg.followers); }

  if (ig.status === "fulfilled") {
    for (const pr of ig.value.profiles) { const c = byIg.get(pr.handle); if (c) up(c.id, { followers: pr.followers, media_count: pr.posts }); }
    for (const p of ig.value.posts) { const c = byIg.get(p.handle); if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now }); }
  } else errors.push(ig.reason instanceof Error ? ig.reason.message : "Instagram falhou");
  if (tt.status === "fulfilled") {
    for (const pr of tt.value.profiles) { const c = byTt.get(pr.handle); if (c) up(c.id, { tiktok_followers: pr.followers }); }
    for (const p of tt.value.posts) { const c = byTt.get(p.handle); if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now }); }
  } else errors.push(tt.reason instanceof Error ? tt.reason.message : "TikTok falhou");
  if (fb.status === "fulfilled") {
    for (const p of fb.value.posts) {
      const h = fbKey(p.handle);
      const key = byFb.has(h) ? h : [...byFb.keys()].find((k) => !k.includes("profile.php") && !h.includes("profile.php") && (h.startsWith(k + "/") || k.startsWith(h + "/"))) ?? (byFb.size === 1 ? [...byFb.keys()][0] : "");
      const c = byFb.get(key);
      if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now });
    }
  } else errors.push(fb.reason instanceof Error ? fb.reason.message : "Facebook falhou");

  // Terceira fonte: o Bright Data recolhe as contas que o Apify não trouxe (falha, conta não devolvida ou sem publicações).
  if (brightdataReady && secondsLeft() > 75) {
    const gotIg = new Set(rows.filter((r) => r.platform === "Instagram").map((r) => r.handle));
    const missIg = [...byIg.keys()].filter((h) => !gotIg.has(h)).slice(0, 8);
    const gotFb = new Set(rows.filter((r) => r.platform === "Facebook").map((r) => r.competitor_id));
    const missFb = fbList.filter((c) => !gotFb.has(c.id)).slice(0, 6);
    const [bi, bf] = await Promise.allSettled([bdInstagram(missIg, opts.deep ? 30 : 12), bdFacebook(missFb.map(fbSend), opts.deep ? 20 : 8)]);
    if (bi.status === "fulfilled") {
      for (const pr of bi.value.profiles) { const c = byIg.get(pr.handle); if (c) up(c.id, { followers: pr.followers, media_count: pr.posts }); }
      for (const p of bi.value.posts) { const c = byIg.get(p.handle); if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now }); }
      if (bi.value.posts.length || bi.value.profiles.length) errors.splice(0, errors.length, ...errors.filter((e) => !/instagram/i.test(e)));
    } else if (missIg.length) errors.push(bi.reason instanceof Error ? bi.reason.message : "Bright Data (Instagram) falhou");
    if (bf.status === "fulfilled") {
      for (const p of bf.value.posts) {
        const i = missFb.findIndex((c) => fbKey(fbSend(c)) === fbKey(p.handle));
        const c = i >= 0 ? missFb[i] : missFb.length === 1 ? missFb[0] : undefined;
        if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now });
      }
      for (const f of bf.value.followers) { const c = missFb.find((x) => fbKey(fbSend(x)) === fbKey(f.url)); if (c && !fbFollowers.has(c.id)) fbFollowers.set(c.id, f.followers); }
      if (bf.value.posts.length) errors.splice(0, errors.length, ...errors.filter((e) => !/facebook/i.test(e)));
    } else if (missFb.length) errors.push(bf.reason instanceof Error ? bf.reason.message : "Bright Data (Facebook) falhou");
  }

  // A mesma publicação pode vir do perfil e do histórico: fica a versão com mais dados.
  const uniq = new Map<string, CompetitorPost>();
  for (const r of rows) { const o = uniq.get(r.id); if (!o || (r.views ?? -1) > (o.views ?? -1) || (r.likes ?? -1) > (o.likes ?? -1)) uniq.set(r.id, { ...o, ...r }); }
  rows.length = 0; rows.push(...uniq.values());
  // Imagens: cópia guardada no painel (as das redes expiram e nem sempre se deixam mostrar noutro site).
  if (rows.length) {
    const { data: prev } = await sb.from("competitor_posts").select("id, media_url").in("id", rows.map((r) => r.id));
    const known = new Map((prev ?? []).map((p) => [p.id as string, p.media_url as string]));
    const kept = await persistPostMedia(rows, known, opts.deep ? 200 : 80);
    rows.length = 0; rows.push(...kept);
    await sb.from("competitor_posts").upsert(rows);
  }
  const err = errors.join(" · ").slice(0, 300);
  for (const c of list) await sb.from("competitors").update({ ...(updates.get(c.id) ?? {}), synced_at: now, sync_error: updates.has(c.id) ? "" : err }).eq("id", c.id);

  // seguidores da própria marca, um registo por dia e rede, para o Desempenho
  const mine = updates.get(`self-${brandId}`);
  const fbSelfFollowers = self ? fbFollowers.get(self.id) : undefined;
  const day = now.slice(0, 10);
  const stats = [
    mine?.followers != null ? { id: `pub-${brandId}-ig-${day}`, brand_id: brandId, platform: "Instagram", date: day, followers: mine.followers, created_at: now } : null,
    mine?.tiktok_followers != null ? { id: `pub-${brandId}-tt-${day}`, brand_id: brandId, platform: "TikTok", date: day, followers: mine.tiktok_followers, created_at: now } : null,
    fbSelfFollowers != null ? { id: `pub-${brandId}-fb-${day}`, brand_id: brandId, platform: "Facebook", date: day, followers: fbSelfFollowers, created_at: now } : null,
  ].filter((x): x is NonNullable<typeof x> => x !== null);
  if (stats.length) await sb.from("stats").upsert(stats);

  return { accounts: list.length, posts: rows.length, errors };
}
