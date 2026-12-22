import "server-only";
import { admin } from "./server";
import { facebook, facebookPages, instagram, instagramDeep, tiktok } from "./apify";
import { fbKey, fbUrl, igHandle, liKey, liUrl, ttHandle, xHandle } from "./handles";
import { siteLinkedinX } from "./find-socials";
import type { Brand, Competitor, CompetitorPost } from "./types";
import { persistPostMedia } from "./persist-media";
import { resolveBare } from "./rivals-review";
import { secondsLeft } from "./apify";
import { BD_MONTHLY, bdFacebook, bdInstagram, bdLeft, bdLinkedin, bdSpend, bdTake, bdX, brightdataReady } from "./brightdata";

/** LinkedIn e X de cada conta acompanhada (em `insights` `socials-<marca>`, sem migração), com os seguidores. */
interface ExtraSocials { linkedin?: string; x?: string; li_followers?: number; x_followers?: number; checked?: string }
import { apifyCredit } from "./apify";
import { backupFetch, cacheGet, cachePut, type Got, type Net, type Want } from "./social-backup";

/** Garante que a própria marca tem uma conta acompanhada (kind = "marca"), a partir dos links da ficha. */
export async function ensureSelf(brand: Brand): Promise<Competitor | null> {
  const ig = igHandle(brand.links?.instagram || brand.handle);
  const tt = ttHandle(brand.links?.tiktok);
  const fb = brand.links?.facebook ? fbUrl(brand.links.facebook) : "";
  if (!ig && !tt && !fb && !brand.links?.linkedin && !brand.links?.x) return null;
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
  // Poupar crédito: com menos de um quarto do crédito do mês, os concorrentes só se atualizam às segundas-feiras
  // (a marca continua todos os dias). Sem crédito nenhum, o Apify salta e as outras fontes tentam todas as contas.
  const credit = opts.deep ? null : await apifyCredit();
  const lean = !!credit && !credit.out && credit.share < 0.25 && new Date().getUTCDay() !== 1;
  list.length = 0; list.push(...tracked);
  // O modo leve só trava o Apify: o Bright Data tem o seu próprio ritmo (ver em baixo).
  const apifyFor = (c: Competitor) => !lean || c.kind === "marca";
  // Auditoria repetida: as contas com publicações recolhidas nos últimos 3 dias não voltam a ser lidas em profundidade.
  const fresh = new Set<string>();
  if (opts.deep) {
    const since = new Date(Date.now() - 3 * 86400000).toISOString();
    const { data: recent } = await sb.from("competitor_posts").select("competitor_id").eq("brand_id", brandId).gte("fetched_at", since).limit(2000);
    const count = new Map<string, number>();
    for (const r of recent ?? []) count.set(r.competitor_id, (count.get(r.competitor_id) ?? 0) + 1);
    for (const [id, k] of count) if (k >= 15) fresh.add(id);
  }

  const byIg = new Map(list.filter((c) => c.instagram).map((c) => [igHandle(c.instagram), c]));
  const byTt = new Map(list.filter((c) => c.tiktok).map((c) => [ttHandle(c.tiktok), c]));
  const fbList = list.filter((c) => c.facebook && (opts.deep || opts.fbRivals !== false || c.kind === "marca"));
  const byFb = new Map(fbList.map((c) => [fbKey(c.facebook), c]));
  const fbSend = (c: Competitor) => fbUrl(c.facebook);

  const rows: CompetitorPost[] = [];
  const updates = new Map<string, Partial<Competitor>>();
  const up = (id: string, p: Partial<Competitor>) => updates.set(id, { ...(updates.get(id) ?? {}), ...p });

  const self = list.find((c) => c.kind === "marca");
  const fbFollowers = new Map<string, number>();
  const fbSelf = fbList.filter((c) => c.kind === "marca"), fbOthers = fbList.filter((c) => c.kind !== "marca");

  // LinkedIn e X: a marca vem da ficha; os concorrentes, do que o site deles aponta (lido uma vez a cada 30 dias).
  const extraId = `socials-${brandId}`;
  const { data: extraRow } = await sb.from("insights").select("data").eq("id", extraId).maybeSingle();
  const extra = (((extraRow?.data ?? {}) as { accounts?: Record<string, ExtraSocials> }).accounts ?? {});
  let extraChanged = false;
  const b = brand as Brand;
  if (self) { extra[self.id] = { ...(extra[self.id] ?? {}), linkedin: b.links?.linkedin ? liUrl(b.links.linkedin) : "", x: xHandle(b.links?.x) }; extraChanged = true; }
  const month = 30 * 86400000;
  for (const c of list.filter((c) => c.kind !== "marca" && c.website && Date.now() - Date.parse(extra[c.id]?.checked ?? "1970") > month).slice(0, 3)) {
    if (secondsLeft() < 150) break;
    const f = await siteLinkedinX(c.website).catch(() => ({ linkedin: "", x: "" }));
    extra[c.id] = { ...(extra[c.id] ?? {}), linkedin: extra[c.id]?.linkedin || f.linkedin, x: extra[c.id]?.x || f.x, checked: now };
    extraChanged = true;
  }
  const liList = list.filter((c) => extra[c.id]?.linkedin);
  const xList = list.filter((c) => extra[c.id]?.x);

  // 1) Bright Data primeiro (Instagram, Facebook, LinkedIn, X), dentro dos registos que sobram no mês.
  //    A marca todos os dias; os concorrentes na auditoria, às segundas-feiras e, com mais de metade do mês por gastar,
  //    também às quintas. Nos outros dias, se houver crédito, o Apify atualiza-os.
  const bdBudget = brightdataReady && secondsLeft() > 90 ? await bdLeft().catch(() => 0) : 0;
  const wd = new Date().getUTCDay();
  const rivalsToday = !!opts.deep || wd === 1 || (wd === 4 && bdBudget >= BD_MONTHLY / 2);
  const igPer = (c: Competitor) => (opts.deep ? (c.kind === "marca" ? 30 : 20) : c.kind === "marca" ? 8 : 6);
  const fbPer = (c: Competitor) => (opts.deep ? (c.kind === "marca" ? 20 : 10) : c.kind === "marca" ? 6 : 5);
  const liDays = (c: Competitor) => (opts.deep ? 90 : c.kind === "marca" ? 4 : 10);
  const ttPer = () => (opts.deep ? 12 : 8);

  // 0) O que cada conta deve trazer hoje, por rede. O que já foi recolhido nas últimas horas vem da cache
  //    (`social-backup.ts`) e não volta a gastar registos nem crédito; o que nenhuma fonte principal trouxer
  //    passa no fim pelas reservas gratuitas.
  const wanted: { c: Competitor; w: Want }[] = [];
  for (const c of list) {
    const brandAcc = c.kind === "marca";
    const today = brandAcc || rivalsToday || apifyFor(c);
    if (c.instagram && today && !(opts.deep && fresh.has(c.id))) wanted.push({ c, w: { net: "ig", key: igHandle(c.instagram), per: igPer(c), brand: brandAcc } });
    if (c.tiktok && apifyFor(c)) wanted.push({ c, w: { net: "tt", key: ttHandle(c.tiktok), per: ttPer(), brand: brandAcc } });
    if (fbList.includes(c) && today) wanted.push({ c, w: { net: "fb", key: fbSend(c), per: fbPer(c), brand: brandAcc } });
    if (extra[c.id]?.linkedin && (brandAcc || rivalsToday)) wanted.push({ c, w: { net: "li", key: liUrl(extra[c.id].linkedin!), per: opts.deep ? 20 : 5, brand: brandAcc } });
    if (extra[c.id]?.x && (brandAcc || rivalsToday)) wanted.push({ c, w: { net: "x", key: extra[c.id].x!, per: 10, brand: brandAcc } });
  }
  const PLAT: Record<Net, string> = { ig: "Instagram", tt: "TikTok", fb: "Facebook", li: "LinkedIn", x: "X" };
  const covered = { ig: new Set<string>(), fb: new Set<string>(), tt: new Set<string>(), li: new Set<string>(), x: new Set<string>() };
  /** Junta o que uma fonte (cache ou reserva) trouxe para uma conta e rede. */
  const apply = (c: Competitor, net: Net, g: Got) => {
    for (const p of g.posts) rows.push({ ...p, handle: net === "li" ? liKey(extra[c.id]?.linkedin) : p.handle, competitor_id: c.id, brand_id: brandId, fetched_at: now });
    if (g.posts.length) covered[net].add(c.id);
    if (g.followers == null) return;
    if (net === "ig") up(c.id, { followers: g.followers, ...(g.mediaCount != null ? { media_count: g.mediaCount } : {}) });
    else if (net === "tt") up(c.id, { tiktok_followers: g.followers });
    else if (net === "fb") fbFollowers.set(c.id, g.followers);
    else { extra[c.id] = { ...extra[c.id], [net === "li" ? "li_followers" : "x_followers"]: g.followers }; extraChanged = true; }
  };
  const fromCache = new Set<string>();
  await Promise.all(wanted.map(async ({ c, w }) => {
    const g = await cacheGet(w).catch(() => null);
    if (g?.posts.length) { apply(c, w.net, g); fromCache.add(`${w.net}:${c.id}`); }
  }));
  const cachedNet = (net: Net, c: Competitor) => fromCache.has(`${net}:${c.id}`);

  type Job = { net: "ig" | "fb" | "li" | "x"; c: Competitor; cost: number };
  const jobs: Job[] = [];
  for (const c of list) {
    if (c.kind !== "marca" && !rivalsToday) continue;
    if (c.instagram && !(opts.deep && fresh.has(c.id)) && !cachedNet("ig", c)) jobs.push({ net: "ig", c, cost: 1 + igPer(c) });
    if (fbList.includes(c) && !cachedNet("fb", c)) jobs.push({ net: "fb", c, cost: fbPer(c) });
    if (extra[c.id]?.linkedin && !cachedNet("li", c)) jobs.push({ net: "li", c, cost: opts.deep ? 20 : 5 });
    if (extra[c.id]?.x && !cachedNet("x", c)) jobs.push({ net: "x", c, cost: 1 });
  }
  jobs.sort((a, z) => Number(z.c.kind === "marca") - Number(a.c.kind === "marca"));
  const plan: Job[] = [];
  let planned = 0;
  for (const j of jobs) if (planned + j.cost <= bdBudget) { plan.push(j); planned += j.cost; }
  const pick = (net: Job["net"], brandOnly?: boolean) => plan.filter((j) => j.net === net && (brandOnly === undefined || (j.c.kind === "marca") === brandOnly)).map((j) => j.c);
  const bdErr: string[] = [];
  if (plan.length) {
    const igB = pick("ig", true), igR = pick("ig", false), fbB = pick("fb", true), fbR = pick("fb", false);
    const liC = pick("li"), xC = pick("x");
    const [bi1, bi2, bf1, bf2, bl, bx] = await Promise.allSettled([
      bdInstagram(igB.map((c) => igHandle(c.instagram)), igB[0] ? igPer(igB[0]) : 0),
      bdInstagram(igR.map((c) => igHandle(c.instagram)), igR[0] ? igPer(igR[0]) : 0),
      bdFacebook(fbB.map(fbSend), fbB[0] ? fbPer(fbB[0]) : 0),
      bdFacebook(fbR.map(fbSend), fbR[0] ? fbPer(fbR[0]) : 0),
      // LinkedIn: um pedido por janela de datas (a marca e os concorrentes olham para trás de forma diferente).
      Promise.all([...new Set(liC.map(liDays))].map((d) => bdLinkedin(liC.filter((c) => liDays(c) === d).map((c) => liUrl(extra[c.id].linkedin!)), d)))
        .then((rs) => ({ posts: rs.flatMap((r) => r.posts), followers: rs.flatMap((r) => r.followers) })),
      bdX(xC.map((c) => extra[c.id].x!)),
    ]);
    await bdSpend(brandId, bdTake()).catch(() => undefined);
    for (const bi of [bi1, bi2]) {
      if (bi.status === "rejected") { bdErr.push(bi.reason instanceof Error ? bi.reason.message : "Bright Data (Instagram) falhou"); continue; }
      for (const pr of bi.value.profiles) { const c = byIg.get(pr.handle); if (c) up(c.id, { followers: pr.followers, media_count: pr.posts }); }
      for (const p of bi.value.posts) { const c = byIg.get(p.handle); if (c) { rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now }); covered.ig.add(c.id); } }
    }
    for (const [bf, sent] of [[bf1, fbB], [bf2, fbR]] as const) {
      if (bf.status === "rejected") { bdErr.push(bf.reason instanceof Error ? bf.reason.message : "Bright Data (Facebook) falhou"); continue; }
      for (const p of bf.value.posts) {
        const c = sent.find((x) => fbKey(fbSend(x)) === fbKey(p.handle)) ?? (sent.length === 1 ? sent[0] : undefined);
        if (c) { rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now }); covered.fb.add(c.id); }
      }
      for (const f of bf.value.followers) { const c = sent.find((x) => fbKey(fbSend(x)) === fbKey(f.url)); if (c) fbFollowers.set(c.id, f.followers); }
    }
    if (bl.status === "fulfilled") {
      const byLi = (u: string) => liC.find((c) => liKey(extra[c.id].linkedin) === liKey(u)) ?? (liC.length === 1 ? liC[0] : undefined);
      for (const p of bl.value.posts) { const c = byLi(p.handle); if (c) rows.push({ ...p, handle: liKey(extra[c.id].linkedin), competitor_id: c.id, brand_id: brandId, fetched_at: now }); }
      for (const f of bl.value.followers) { const c = byLi(f.url); if (c) { extra[c.id] = { ...extra[c.id], li_followers: f.followers }; extraChanged = true; } }
    } else if (liC.length) bdErr.push(bl.reason instanceof Error ? `LinkedIn: ${bl.reason.message}` : "LinkedIn falhou");
    if (bx.status === "fulfilled") {
      for (const pr of bx.value.profiles) { const c = xC.find((x) => extra[x.id].x === pr.handle); if (c && pr.followers != null) { extra[c.id] = { ...extra[c.id], x_followers: pr.followers }; extraChanged = true; } }
      for (const p of bx.value.posts) { const c = xC.find((x) => extra[x.id].x === p.handle) ?? (xC.length === 1 ? xC[0] : undefined); if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now }); }
    } else if (xC.length) bdErr.push(bx.reason instanceof Error ? `X: ${bx.reason.message}` : "X falhou");
  } else if (brightdataReady && bdBudget <= 0 && jobs.length) errors.push(`Bright Data: os ${BD_MONTHLY} registos grátis do mês acabaram; segue o Apify.`);
  if (extraChanged) await sb.from("insights").upsert({ id: extraId, brand_id: brandId, kind: "socials", data: { accounts: extra }, sources: [], created_at: now });
  if (liList.length + xList.length && !brightdataReady) errors.push("LinkedIn e X precisam do Bright Data (falta a chave).");

  // 2) Apify: o TikTok sempre; Instagram e Facebook só das contas que o Bright Data não trouxe.
  const igLeft = [...byIg.keys()].filter((h) => !covered.ig.has(byIg.get(h)!.id) && apifyFor(byIg.get(h)!));
  const fbSelfLeft = fbSelf.filter((c) => !covered.fb.has(c.id)), fbOthersLeft = fbOthers.filter((c) => !covered.fb.has(c.id) && apifyFor(c));
  const ttKeys = [...byTt.keys()].filter((h) => !covered.tt.has(byTt.get(h)!.id) && apifyFor(byTt.get(h)!));
  if (lean && igLeft.length + fbOthersLeft.length + ttKeys.length < byIg.size + fbOthers.length + byTt.size) errors.push("Crédito do Apify abaixo de 25%: os concorrentes atualizam-se à segunda-feira.");
  const [ig, tt, fbA, fbB, deepIg, pages] = await Promise.allSettled([
    instagram(igLeft),
    tiktok(ttKeys),
    facebook(fbSelfLeft.map(fbSend), opts.deep ? 30 : 6),
    facebook(fbOthersLeft.map(fbSend), opts.deep ? 10 : 5),
    opts.deep ? Promise.all([instagramDeep(igLeft.filter((h) => byIg.get(h)?.kind === "marca" && !fresh.has(byIg.get(h)!.id)), 50), instagramDeep(igLeft.filter((h) => byIg.get(h)?.kind !== "marca" && !fresh.has(byIg.get(h)!.id)), 20).catch(() => [])]).then(([a, b]) => [...a, ...b]) : Promise.resolve([]),
    facebookPages((opts.deep ? fbList : fbSelf).filter((c) => !fbFollowers.has(c.id)).map(fbSend)),
  ]);
  const fb: PromiseSettledResult<{ posts: Awaited<ReturnType<typeof facebook>>["posts"] }> =
    fbA.status === "rejected" && fbB.status === "rejected" ? fbA : { status: "fulfilled", value: { posts: [...(fbA.status === "fulfilled" ? fbA.value.posts : []), ...(fbB.status === "fulfilled" ? fbB.value.posts : [])] } };
  if (deepIg.status === "fulfilled") for (const p of deepIg.value) { const c = byIg.get(p.handle); if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now }); }
  else if (igLeft.length) errors.push(`Instagram (histórico): ${deepIg.reason instanceof Error ? deepIg.reason.message : "falhou"}`);
  if (pages.status === "fulfilled") for (const pg of pages.value) { const c = byFb.get(fbKey(pg.url)); if (c && pg.followers != null && !fbFollowers.has(c.id)) fbFollowers.set(c.id, pg.followers); }

  if (ig.status === "fulfilled") {
    for (const pr of ig.value.profiles) { const c = byIg.get(pr.handle); if (c) up(c.id, { followers: pr.followers, media_count: pr.posts }); }
    for (const p of ig.value.posts) { const c = byIg.get(p.handle); if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now }); }
  } else if (igLeft.length) errors.push(ig.reason instanceof Error ? ig.reason.message : "Instagram falhou");
  if (tt.status === "fulfilled") {
    for (const pr of tt.value.profiles) { const c = byTt.get(pr.handle); if (c) up(c.id, { tiktok_followers: pr.followers }); }
    for (const p of tt.value.posts) { const c = byTt.get(p.handle); if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now }); }
  } else if (ttKeys.length) errors.push(tt.reason instanceof Error ? tt.reason.message : "TikTok falhou");
  if (fb.status === "fulfilled") {
    for (const p of fb.value.posts) {
      const h = fbKey(p.handle);
      const key = byFb.has(h) ? h : [...byFb.keys()].find((k) => !k.includes("profile.php") && !h.includes("profile.php") && (h.startsWith(k + "/") || k.startsWith(h + "/"))) ?? (byFb.size === 1 ? [...byFb.keys()][0] : "");
      const c = byFb.get(key);
      if (c) rows.push({ ...p, competitor_id: c.id, brand_id: brandId, fetched_at: now });
    }
  } else if (fbSelfLeft.length + fbOthersLeft.length) errors.push(fb.reason instanceof Error ? fb.reason.message : "Facebook falhou");
  // 3) Cache do que as fontes principais trouxeram e reservas gratuitas para as contas que ficaram sem nada.
  {
    const got = new Map<string, CompetitorPost[]>();
    for (const r of rows) { const k = `${r.platform}:${r.competitor_id}`; got.set(k, [...(got.get(k) ?? []), r]); }
    const followersOf = (c: Competitor, net: Net): number | null => {
      const u = updates.get(c.id);
      return (net === "ig" ? u?.followers : net === "tt" ? u?.tiktok_followers : net === "fb" ? fbFollowers.get(c.id) : net === "li" ? extra[c.id]?.li_followers : extra[c.id]?.x_followers) ?? null;
    };
    const missing: { c: Competitor; w: Want }[] = [];
    for (const x of wanted) {
      if (cachedNet(x.w.net, x.c)) continue;
      const posts = got.get(`${PLAT[x.w.net]}:${x.c.id}`) ?? [];
      if (posts.length) {
        const strip = posts.map(({ competitor_id: _c, brand_id: _b, fetched_at: _f, ...p }) => p);
        await cachePut(x.w, { posts: strip, followers: followersOf(x.c, x.w.net), mediaCount: x.w.net === "ig" ? updates.get(x.c.id)?.media_count ?? null : null, provider: "principal" }).catch(() => undefined);
      } else missing.push(x);
    }
    if (missing.length) {
      const back = await backupFetch(missing.map((m) => m.w)).catch(() => []);
      for (const { want, got: g } of back) {
        const m = missing.find((x) => x.w === want);
        if (m) apply(m.c, want.net, g);
      }
      await bdSpend(brandId, bdTake()).catch(() => undefined);
      if (back.length) { if (extraChanged) await sb.from("insights").upsert({ id: extraId, brand_id: brandId, kind: "socials", data: { accounts: extra }, sources: [], created_at: now }); }
    }
  }

  // Erros do Bright Data só contam se o Apify também não trouxe essa rede.
  for (const e of bdErr) {
    const net = /linkedin/i.test(e) ? "LinkedIn" : /^X:/.test(e) ? "X" : /facebook/i.test(e) ? "Facebook" : "Instagram";
    if (!rows.some((r) => r.platform === net)) errors.push(e);
  }

  // A mesma publicação pode vir do perfil e do histórico: fica a versão com mais dados.
  const uniq = new Map<string, CompetitorPost>();
  for (const r of rows) { const o = uniq.get(r.id); if (!o || (r.views ?? -1) > (o.views ?? -1) || (r.likes ?? -1) > (o.likes ?? -1)) uniq.set(r.id, { ...o, ...r }); }
  rows.length = 0; rows.push(...uniq.values());
  // Imagens: cópia guardada no painel (as das redes expiram e nem sempre se deixam mostrar noutro site).
  if (rows.length) {
    const known = new Map<string, string>();
    for (let i = 0; i < rows.length; i += 100) {
      const { data: prev } = await sb.from("competitor_posts").select("id, media_url").in("id", rows.slice(i, i + 100).map((r) => r.id));
      for (const p of prev ?? []) known.set(p.id as string, p.media_url as string);
    }
    const kept = await persistPostMedia(rows, known, opts.deep ? 200 : 80);
    rows.length = 0; rows.push(...kept);
    const { error: saveError } = await sb.from("competitor_posts").upsert(rows);
    if (saveError) throw new Error(`Não foi possível guardar as publicações recolhidas: ${saveError.message}`);
  }
  // Sem crédito, cada rede repete a mesma mensagem: fica uma só, e só se nenhuma outra fonte trouxe dados.
  const dedup = [...new Set(errors)];
  if (rows.length) for (let i = dedup.length - 1; i >= 0; i--) if (/sem crédito/i.test(dedup[i]) && dedup.length > 0) dedup[i] = "Apify sem crédito este mês: os dados vieram das outras fontes.";
  errors.splice(0, errors.length, ...new Set(dedup));
  const err = errors.filter((e) => !/Crédito do Apify abaixo/.test(e)).join(" · ").slice(0, 300);
  for (const c of list) await sb.from("competitors").update({ ...(updates.get(c.id) ?? {}), synced_at: now, sync_error: updates.has(c.id) ? "" : err }).eq("id", c.id);

  // seguidores da própria marca, um registo por dia e rede, para o Desempenho
  const mine = updates.get(`self-${brandId}`);
  const fbSelfFollowers = self ? fbFollowers.get(self.id) : undefined;
  const day = now.slice(0, 10);
  const stats = [
    mine?.followers != null ? { id: `pub-${brandId}-ig-${day}`, brand_id: brandId, platform: "Instagram", date: day, followers: mine.followers, created_at: now } : null,
    mine?.tiktok_followers != null ? { id: `pub-${brandId}-tt-${day}`, brand_id: brandId, platform: "TikTok", date: day, followers: mine.tiktok_followers, created_at: now } : null,
    fbSelfFollowers != null ? { id: `pub-${brandId}-fb-${day}`, brand_id: brandId, platform: "Facebook", date: day, followers: fbSelfFollowers, created_at: now } : null,
    self && extra[self.id]?.li_followers != null ? { id: `pub-${brandId}-li-${day}`, brand_id: brandId, platform: "LinkedIn", date: day, followers: extra[self.id].li_followers!, created_at: now } : null,
    self && extra[self.id]?.x_followers != null ? { id: `pub-${brandId}-x-${day}`, brand_id: brandId, platform: "X", date: day, followers: extra[self.id].x_followers!, created_at: now } : null,
  ].filter((x): x is NonNullable<typeof x> => x !== null);
  if (stats.length) await sb.from("stats").upsert(stats);

  // Seguidores dos concorrentes, um registo por dia (Concorrentes > Visão geral e Por concorrente; Cat, 21/12).
  // O histórico começa no dia em que a conta passa a ser acompanhada: não há fonte gratuita para os dias anteriores.
  const snap: Record<string, { ig?: number; tt?: number; fb?: number }> = {};
  for (const c of list) {
    if (c.kind !== "concorrente" && c.kind !== "marca") continue;
    const u = updates.get(c.id) ?? {};
    const ig = u.followers ?? c.followers ?? undefined, tt = u.tiktok_followers ?? c.tiktok_followers ?? undefined, fbv = fbFollowers.get(c.id);
    if (ig != null || tt != null || fbv != null) snap[c.id] = { ...(ig != null ? { ig } : {}), ...(tt != null ? { tt } : {}), ...(fbv != null ? { fb: fbv } : {}) };
  }
  if (Object.keys(snap).length) {
    const id = `followers-${brandId}`;
    const { data: prevF } = await sb.from("insights").select("data").eq("id", id).maybeSingle();
    const days = { ...(((prevF?.data as { days?: Record<string, typeof snap> } | null)?.days) ?? {}) };
    days[day] = { ...(days[day] ?? {}), ...snap };
    const keep = Object.keys(days).sort().slice(-400);
    await sb.from("insights").upsert({ id, brand_id: brandId, kind: "followers", data: { days: Object.fromEntries(keep.map((d) => [d, days[d]])) }, sources: [], created_at: now });
  }

  return { accounts: list.length, posts: rows.length, errors };
}
