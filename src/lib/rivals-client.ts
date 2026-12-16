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
/** Rondas de pesquisa: setor, produtos, setor mais largo. */
const ROUNDS = 3;

export { isRival };

/** Texto guardado em `why`: o porquê do modelo e as provas medidas. */
export const whyWithEvidence = (x: FoundRival) => (x.evidence?.length ? `${x.why} Provas: ${x.evidence.join("; ")}.` : x.why);

type Plan = { sector: string; related: string[] } & Record<string, unknown>;
type Candidate = { handle: string; src: string[] };
type Checked = { handle: string; related: string[] } & Record<string, unknown>;
export type Step = "rever" | "plano" | "pesquisa" | "confirmar" | "avaliar";

/**
 * Procura concorrentes nas redes, etapa a etapa (cada etapa é um pedido curto ao servidor) e em rondas:
 * ronda 1 pelo setor, ronda 2 pelos produtos, ronda 3 pelo setor mais largo, até haver `want` concorrentes novos.
 * Cada ronda junta também as contas que o Instagram sugere a partir das concorrentes já confirmadas.
 */
export async function discoverRivals(brand: Brand, exclude: string[], want = RIVALS_TARGET, onStep?: (s: Step, round: number) => void): Promise<FoundRival[]> {
  onStep?.("plano", 1);
  const { plan } = await postApi<{ plan: Plan }>("/api/discover", { phase: "plan", brand });
  const out: FoundRival[] = [];
  const seen = new Set(exclude.map((x) => x.toLowerCase()));
  let related: string[] = [];
  for (let round = 1; round <= ROUNDS && out.length < want; round++) {
    onStep?.("pesquisa", round);
    const s = await postApi<{ candidates: Candidate[]; adPages: string[]; fbFound: string[] }>("/api/discover", { phase: "search", brand, plan, round, exclude: [...seen], related }).catch(() => ({ candidates: [], adPages: [], fbFound: [] }));
    const cands = s.candidates.filter((c) => !seen.has(c.handle));
    cands.forEach((c) => seen.add(c.handle));
    if (!cands.length) continue;
    onStep?.("confirmar", round);
    // Duas levas de 20 em paralelo (cada uma abre os perfis públicos com o país)
    const batches = [cands.slice(0, 20), cands.slice(20, 40)].filter((b) => b.length);
    const verified = await Promise.all(batches.map((b) => postApi<{ checked: Checked[] }>("/api/discover", { phase: "verify", brand, plan, candidates: b }).catch(() => ({ checked: [] as Checked[] }))));
    const checked = verified.flatMap((v) => v.checked);
    if (!checked.length) continue;
    onStep?.("avaliar", round);
    const j = await postApi<{ competitors: FoundRival[] }>("/api/discover", { phase: "judge", brand, plan, checked, adPages: s.adPages, fbFound: s.fbFound }).catch(() => ({ competitors: [] as FoundRival[] }));
    for (const r of j.competitors) if (!out.some((x) => x.instagram === r.instagram)) out.push(r);
    // Ronda seguinte: as sugeridas pelo Instagram a partir das que passaram
    const ok = new Set(j.competitors.map((r) => r.instagram));
    related = checked.filter((c) => ok.has(c.handle)).flatMap((c) => c.related).filter((h) => !seen.has(h)).slice(0, 20);
  }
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
  const have = new Set([...(review?.have ?? []), ...mine.map((c) => c.name.toLowerCase()), ...mine.map((c) => igHandle(c.instagram)).filter(Boolean), ...removed.map((r) => r.toLowerCase())]);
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
