import "server-only";
import { admin } from "./server";
import { facebook, instagram, tiktok } from "./apify";
import { fbUrl, igHandle, ttHandle } from "./handles";
import type { Brand, Competitor, CompetitorPost } from "./types";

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
export async function syncBrand(brandId: string) {
  const sb = admin();
  const { data: brand } = await sb.from("brands").select("*").eq("id", brandId).maybeSingle();
  if (!brand) throw new Error("Marca não encontrada.");
  await ensureSelf(brand as Brand);
  const { data } = await sb.from("competitors").select("*").eq("brand_id", brandId);
  const list = (data ?? []) as Competitor[];
  const now = new Date().toISOString();
  const errors: string[] = [];

  const byIg = new Map(list.filter((c) => c.instagram).map((c) => [igHandle(c.instagram), c]));
  const byTt = new Map(list.filter((c) => c.tiktok).map((c) => [ttHandle(c.tiktok), c]));
  const byFb = new Map(list.filter((c) => c.facebook).map((c) => [fbUrl(c.facebook).toLowerCase().replace(/\/$/, ""), c]));

  const rows: CompetitorPost[] = [];
  const updates = new Map<string, Partial<Competitor>>();
  const up = (id: string, p: Partial<Competitor>) => updates.set(id, { ...(updates.get(id) ?? {}), ...p });

  const [ig, tt, fb] = await Promise.allSettled([instagram([...byIg.keys()]), tiktok([...byTt.keys()]), facebook([...byFb.keys()])]);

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
      const key = [...byFb.keys()].find((k) => p.handle.startsWith(k) || k.startsWith(p.handle.replace(/\/$/, ""))) ?? (byFb.size === 1 ? [...byFb.keys()][0] : "");
      const c = byFb.get(key);
      if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now });
    }
  } else errors.push(fb.reason instanceof Error ? fb.reason.message : "Facebook falhou");

  if (rows.length) await sb.from("competitor_posts").upsert(rows);
  const err = errors.join(" · ").slice(0, 300);
  for (const c of list) await sb.from("competitors").update({ ...(updates.get(c.id) ?? {}), synced_at: now, sync_error: updates.has(c.id) ? "" : err }).eq("id", c.id);

  // seguidores da própria marca, um registo por dia e rede, para o Desempenho
  const self = updates.get(`self-${brandId}`);
  const day = now.slice(0, 10);
  const stats = [
    self?.followers != null ? { id: `pub-${brandId}-ig-${day}`, brand_id: brandId, platform: "Instagram", date: day, followers: self.followers, created_at: now } : null,
    self?.tiktok_followers != null ? { id: `pub-${brandId}-tt-${day}`, brand_id: brandId, platform: "TikTok", date: day, followers: self.tiktok_followers, created_at: now } : null,
  ].filter((x): x is NonNullable<typeof x> => x !== null);
  if (stats.length) await sb.from("stats").upsert(stats);

  return { accounts: list.length, posts: rows.length, errors };
}
