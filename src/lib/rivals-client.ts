"use client";
import { postApi } from "./api-client";
import { fbUrl, igHandle, ttHandle } from "./handles";
import { uid } from "./format";
import type { Brand, Competitor } from "./types";

export interface FoundRival {
  name: string; instagram: string; tiktok: string; facebook: string; website: string; why: string;
  evidence?: string[]; country?: "confirmado" | "provável";
}

/** Número de concorrentes acompanhados com redes que o painel procura manter. */
export const RIVALS_TARGET = 6;
/** De quanto em quanto tempo o painel volta a procurar concorrentes (dias). */
export const RIVALS_EVERY = 30;

/** Texto guardado em `why`: o porquê do modelo e as provas medidas. */
export const whyWithEvidence = (x: FoundRival) => (x.evidence?.length ? `${x.why} Provas: ${x.evidence.join("; ")}.` : x.why);

/**
 * Procura concorrentes nas redes e passa a acompanhar os melhores até haver `RIVALS_TARGET` com redes.
 * Os que já existem ficam; contas retiradas pela equipa não voltam (vão em `exclude`).
 */
export async function findAndTrackRivals(
  brand: Brand,
  current: Competitor[],
  upsert: (table: "competitors", row: Competitor) => Promise<void>,
  removed: string[] = [],
): Promise<number> {
  const mine = current.filter((c) => c.brand_id === brand.id && c.kind !== "marca");
  const withSocial = mine.filter((c) => c.instagram || c.facebook || c.tiktok);
  const room = RIVALS_TARGET - withSocial.length;
  if (room <= 0) return 0;
  const have = new Set([...mine.map((c) => c.name.toLowerCase()), ...mine.map((c) => igHandle(c.instagram)).filter(Boolean), ...removed.map((r) => r.toLowerCase())]);
  const j = await postApi<{ competitors: FoundRival[] }>("/api/discover", { brand, exclude: [...have] });
  let added = 0;
  for (const x of j.competitors) {
    if (added >= room) break;
    if (!x.instagram && !x.facebook) continue;
    if (have.has(x.name.toLowerCase()) || have.has(igHandle(x.instagram))) continue;
    // Um concorrente só com nome e o mesmo nome do encontrado: completa-o em vez de duplicar
    const bare = mine.find((c) => !c.instagram && !c.facebook && !c.tiktok && c.name.toLowerCase() === x.name.toLowerCase());
    await upsert("competitors", {
      ...(bare ?? { id: uid("c_"), brand_id: brand.id, kind: "concorrente", notes: "", followers: null, tiktok_followers: null, media_count: null, synced_at: "", created_at: new Date().toISOString() }),
      name: x.name, instagram: igHandle(x.instagram), tiktok: ttHandle(x.tiktok), facebook: x.facebook ? fbUrl(x.facebook) : "", website: x.website ?? "",
      why: whyWithEvidence(x), sync_error: "",
    } as Competitor);
    have.add(x.name.toLowerCase());
    added++;
  }
  return added;
}
