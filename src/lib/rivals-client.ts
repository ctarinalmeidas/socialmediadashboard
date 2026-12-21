"use client";
import { postApi } from "./api-client";
import { fbUrl, igHandle, isRival, ttHandle } from "./handles";
import { uid } from "./format";
import type { Brand, Competitor } from "./types";

export interface FoundRival {
  name: string; instagram: string; tiktok: string; facebook: string; website: string; why: string; source?: string;
  followers?: number | null; picture?: string; category?: string;
  evidence?: string[]; country?: "confirmado" | "provável";
}

/** Número de concorrentes acompanhados com redes que o painel procura manter. */
export const RIVALS_TARGET = 6;
/** De quanto em quanto tempo o painel volta a procurar concorrentes (dias). */
export const RIVALS_EVERY = 30;
/** Versão da regra de seleção: ao subir, a lista de cada marca é revista uma vez (2 = mercado e conteúdo sobre o produto, 20/12). */
export const RIVALS_RULE = 2;
/** Rondas de pesquisa pelos sites: produtos do núcleo, mais produtos, nicho e setor. */
const ROUNDS = 3;

export { isRival };

/** Texto guardado em `why`: o porquê do modelo e as provas medidas. */
export const whyWithEvidence = (x: FoundRival) => (x.evidence?.length ? `${x.why} Provas: ${x.evidence.join("; ")}.` : x.why);

type Plan = { sector: string; related: string[] } & Record<string, unknown>;
type Candidate = { handle: string; src: string[] };
type Checked = { handle: string; related: string[] } & Record<string, unknown>;
export type Step = "rever" | "plano" | "pesquisa" | "confirmar" | "avaliar";
/** Contagem de cada passo do método de procura (mostrada em Concorrentes > Encontrar concorrentes). */
export interface Tally { keywords: string[]; searched: number; withSocials: number; confirmed: number; approved: number }
export const emptyTally = (): Tally => ({ keywords: [], searched: 0, withSocials: 0, confirmed: 0, approved: 0 });

type SiteHit = { domain: string; score?: number; proof?: string[] } & Record<string, unknown>;
type SiteFound = { domain: string } & Record<string, unknown>;

/**
 * Primeiro pelo mercado (`rival-market.ts`): quem aparece e anuncia no Google nas pesquisas de compra, quem está no Shopping
 * e nas mesmas prateleiras das lojas, e os anunciantes do nicho. Depois, se faltarem, como a equipa faz à mão: pesquisa no Google frases do nicho (a partir do núcleo das palavras-chave),
 * abre os sites que aparecem e fica só com os que têm redes ligadas, partilham o nicho, são do país e publicam.
 * Cada etapa é um pedido curto ao servidor. Rondas: 1 e 2 pelos produtos do núcleo, 3 pelo nicho e setor.
 * Só se ainda faltarem concorrentes corre a procura antiga pelas contas do Instagram.
 */
export async function discoverRivals(brand: Brand, exclude: string[], want = RIVALS_TARGET, onStep?: (s: Step, round: number) => void, tally: Tally = emptyTally()): Promise<FoundRival[]> {
  onStep?.("plano", 1);
  const { plan } = await postApi<{ plan: Plan }>("/api/discover", { phase: "plan", brand });
  tally.keywords = ((plan.core as string[] | undefined) ?? []).slice(0, 8);
  const out: FoundRival[] = [];
  const seen = new Set(exclude.map((x) => x.toLowerCase()));
  const keep = (list: FoundRival[]) => { for (const r of list) if (!out.some((x) => (r.instagram && x.instagram === r.instagram) || (r.facebook && x.facebook === r.facebook) || x.name.toLowerCase() === r.name.toLowerCase())) out.push(r); };
  const call = <T,>(body: Record<string, unknown>, empty: T) => postApi<T>("/api/discover", { brand, plan, ...body }).catch(() => empty);
  /** Sites → redes no site → conta aberta com publicações sobre o produto → juízo. Devolve os aceites. */
  const throughSites = async (sites: SiteHit[], round: number) => {
    const fresh = sites.filter((x) => !seen.has(x.domain));
    fresh.forEach((x) => seen.add(x.domain));
    tally.searched += fresh.length;
    if (!fresh.length) return;
    onStep?.("confirmar", round);
    const batches = [fresh.slice(0, 10), fresh.slice(10, 20), fresh.slice(20, 30)].filter((b) => b.length);
    const read = await Promise.all(batches.map((b) => call<{ found: SiteFound[] }>({ phase: "sitecheck", sites: b }, { found: [] })));
    const found = read.flatMap((r) => r.found).filter((f) => !seen.has(String(f.instagram ?? "")));
    tally.withSocials += found.length;
    if (!found.length) return;
    const conf = await Promise.all([found.slice(0, 12), found.slice(12, 24)].filter((b) => b.length).map((b) => call<{ checked: Checked[] }>({ phase: "confirm", found: b }, { checked: [] })));
    const checked = conf.flatMap((c) => c.checked);
    tally.confirmed += checked.length;
    if (!checked.length) return;
    onStep?.("avaliar", round);
    const j = await call<{ competitors: FoundRival[] }>({ phase: "judge", checked }, { competitors: [] });
    keep(j.competitors);
    j.competitors.forEach((r) => r.instagram && seen.add(r.instagram));
  };

  // 0. Pelo mercado: quem disputa as mesmas pesquisas no Google (orgânico, anúncios, Shopping) e quem está nas mesmas prateleiras.
  onStep?.("pesquisa", 0);
  const m = await call<{ sites: SiteHit[]; shelves: unknown[]; shop: unknown[]; advertisers: string[]; tagOwners: string[] }>({ phase: "market", exclude: [...seen] }, { sites: [], shelves: [], shop: [], advertisers: [], tagOwners: [] });
  const shelf = m.shelves.length || m.shop.length || m.advertisers.length ? await call<{ names: { name: string }[] }>({ phase: "shelf", shelves: m.shelves, shop: m.shop, advertisers: m.advertisers }, { names: [] }) : { names: [] };
  const named = shelf.names.filter((n) => !seen.has(n.name.toLowerCase()));
  const viaNames = named.length ? await call<{ sites: SiteHit[] }>({ phase: "names", names: named, exclude: [...seen] }, { sites: [] }) : { sites: [] };
  // Um site que está nas pesquisas E nas prateleiras junta as provas das duas vias.
  const merged = new Map<string, SiteHit>();
  for (const s of [...m.sites, ...viaNames.sites]) {
    const cur = merged.get(s.domain);
    merged.set(s.domain, cur ? { ...cur, score: Number(cur.score) + Number(s.score), proof: [...new Set([...((cur.proof as string[]) ?? []), ...((s.proof as string[]) ?? [])])] } : s);
  }
  await throughSites([...merged.values()].sort((a, b) => Number(b.score) - Number(a.score)), 0);

  for (let round = 1; round <= ROUNDS && out.length < want; round++) {
    onStep?.("pesquisa", round);
    const { sites } = await call<{ sites: SiteHit[] }>({ phase: "sites", round, exclude: [...seen] }, { sites: [] });
    await throughSites(sites, round);
  }

  // Reserva: contas do Instagram pelo setor (sugeridas, pesquisa de contas, anunciantes), só se faltarem concorrentes.
  let related: string[] = [];
  for (let round = 1; round <= 2 && out.length < want; round++) {
    onStep?.("pesquisa", ROUNDS + round);
    const s = await call<{ candidates: Candidate[]; adPages: string[]; fbFound: string[] }>({ phase: "search", round, exclude: [...seen], related, tagOwners: round === 1 ? m.tagOwners : [] }, { candidates: [], adPages: [], fbFound: [] });
    const cands = s.candidates.filter((c) => !seen.has(c.handle));
    cands.forEach((c) => seen.add(c.handle));
    tally.searched += cands.length; tally.withSocials += cands.length;
    if (!cands.length) continue;
    onStep?.("confirmar", ROUNDS + round);
    const verified = await Promise.all([cands.slice(0, 20), cands.slice(20, 40)].filter((b) => b.length).map((b) => call<{ checked: Checked[] }>({ phase: "verify", candidates: b }, { checked: [] })));
    const checked = verified.flatMap((v) => v.checked);
    tally.confirmed += checked.length;
    if (!checked.length) continue;
    onStep?.("avaliar", ROUNDS + round);
    const j = await call<{ competitors: FoundRival[] }>({ phase: "judge", checked, adPages: s.adPages, fbFound: s.fbFound }, { competitors: [] });
    keep(j.competitors);
    const ok = new Set(j.competitors.map((r) => r.instagram));
    related = checked.filter((c) => ok.has(c.handle)).flatMap((c) => c.related).filter((h) => !seen.has(h)).slice(0, 20);
  }
  tally.approved = out.length;
  return out;
}

/**
 * Garante concorrentes com redes: primeiro revê os que já existem (redes dos que só têm nome, país dos que têm Instagram),
 * depois procura até haver `RIVALS_TARGET` com redes. Os que já existem ficam; contas retiradas pela equipa não voltam.
 */
export async function findAndTrackRivals(
  brand: Brand,
  current: Competitor[],
  upsert: (table: "competitors", row: Competitor) => Promise<void>,
  removed: string[] = [],
  onStep?: (s: Step, round: number) => void,
): Promise<number> {
  onStep?.("rever", 0);
  const review = await postApi<{ valid: number; have: string[] }>("/api/discover", { phase: "review", brand_id: brand.id }).catch(() => null);
  const mine = current.filter((c) => c.brand_id === brand.id && c.kind !== "marca");
  const valid = review?.valid ?? mine.filter(isRival).length;
  const room = RIVALS_TARGET - valid;
  if (room <= 0) return 0;
  const have = new Set([...(review?.have ?? []), ...mine.map((c) => c.name.toLowerCase()), ...mine.map((c) => igHandle(c.instagram)).filter(Boolean), ...removed.map((r) => r.toLowerCase()), ...mine.map((c) => (c.website ?? "").toLowerCase().replace(/^https?:\/\/(www\.)?/, "").split("/")[0]).filter(Boolean)]);
  const found = await discoverRivals(brand, [...have], room, onStep);
  let added = 0;
  for (const x of found) {
    if (added >= room) break;
    if (!x.instagram && !x.facebook) continue;
    if (have.has(x.name.toLowerCase()) || have.has(igHandle(x.instagram))) continue;
    // Um concorrente só com nome e o mesmo nome do encontrado: completa-o em vez de duplicar
    const bare = mine.find((c) => !c.instagram && !c.facebook && !c.tiktok && c.name.toLowerCase() === x.name.toLowerCase());
    await upsert("competitors", {
      ...(bare ?? { id: uid("c_"), brand_id: brand.id, notes: "", followers: null, tiktok_followers: null, media_count: null, synced_at: "", created_at: new Date().toISOString() }),
      kind: "concorrente",
      name: x.name, instagram: igHandle(x.instagram), tiktok: ttHandle(x.tiktok), facebook: x.facebook ? fbUrl(x.facebook) : "", website: x.website ?? "",
      why: whyWithEvidence(x), sync_error: "",
    } as Competitor);
    have.add(x.name.toLowerCase());
    added++;
  }
  return added;
}

/* ---------- Reserva de concorrentes (Cat, 21/12 14:33) ----------
 * Cerca de 20 alternativas por marca, encontradas sempre pelos mesmos passos (`discoverRivals`). A página mostra 6;
 * quando a equipa retira uma (×), a seguinte ocupa o lugar. Guardada em `insights` id `rivalpool-<marca>` (`kind = 'rivalpool'`).
 */
export const POOL_SIZE = 20;
export const POOL_VISIBLE = 6;
export const POOL_EVERY = 30;
export interface RivalPool { at: string; tally: Tally; items: FoundRival[] }

/** Corre o método de procura até juntar `POOL_SIZE` concorrentes aprovados. Não acompanha nenhum: a equipa escolhe. */
export async function buildRivalPool(brand: Brand, exclude: string[], onStep?: (s: Step, round: number) => void): Promise<RivalPool> {
  const tally = emptyTally();
  const items = await discoverRivals(brand, exclude, POOL_SIZE, onStep, tally);
  return { at: new Date().toISOString(), tally, items: items.filter((x) => x.instagram || x.facebook || x.tiktok) };
}
