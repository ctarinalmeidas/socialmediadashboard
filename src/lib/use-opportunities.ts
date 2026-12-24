"use client";
import { useEffect, useMemo } from "react";
import { useStore } from "./store";
import { useTool } from "./use-tool";
import { buildEvidence } from "./evidence";
import { parseGsc } from "./gsc";
import { isLive } from "./api-client";
import { isRival } from "./handles";
import { stratOf } from "./strategy";
import { uid } from "./format";
import type { Brand } from "./types";

/**
 * Oportunidades de conteúdo no mercado (Google Trends, perguntas do público, Reddit, Meta Ad Library, avaliações e Search Console).
 * Fazem parte do Brainstorm de Ideias, em "Público e pesquisa" (Cat, 23/12). A pesquisa refaz-se sozinha todas as semanas.
 */
export function useOpportunities(brand: Brand) {
  const { db, upsert, toast } = useStore();
  const t = useTool<{ opportunities: { url: string }[] }>("oportunidades");
  const ev = useMemo(() => buildEvidence(db, brand), [db, brand]);
  const last = (kind: string) => db.insights.filter((i) => i.brand_id === brand.id && i.kind === kind).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const saved = last("oportunidades"), gsc = last("gsc");
  const stale = !saved || Date.now() - new Date(saved.created_at).getTime() > 7 * 86400000;
  useEffect(() => {
    const flag = `smd-opps-${brand.id}`;
    if (!stale || !isLive || t.busy || !ev.counts.public || sessionStorage.getItem(flag)) return;
    sessionStorage.setItem(flag, "1");
    void (async () => {
      const r = await t.run({ brand, evidence: ev.text, rivals: db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)).map((c) => c.name).join(", ") });
      if (r) upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "oportunidades", data: r as unknown as never, sources: r.opportunities.map((o) => o.url).filter(Boolean), created_at: new Date().toISOString() });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale, ev.counts.public, brand.id]);

  const importGsc = async (files: FileList | null) => {
    if (!files?.length) return;
    const rows = (await Promise.all([...files].map(async (f) => parseGsc(await f.text())))).flat();
    if (!rows.length) return toast("Não foi possível ler o ficheiro. O formato aceite é o CSV exportado em Search Console, Desempenho, Exportar.");
    await upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "gsc", data: { rows } as unknown as never, sources: [], created_at: new Date().toISOString() });
    toast(`Search Console importado: ${rows.length} linhas.`);
  };
  const st = stratOf(brand), opps = st.opps ?? {};
  const discarded = Object.values(opps).filter((v) => v === "descartada").length;
  const put = (next: typeof opps) => upsert("brands", { ...brand, strat: { ...st, opps: next } });
  return {
    busy: t.busy, at: saved?.created_at ?? "", gscAt: gsc?.created_at ?? "", importGsc, discarded,
    discard: (key: string) => put({ ...opps, [key]: "descartada" }),
    restore: () => put(Object.fromEntries(Object.entries(opps).filter(([, v]) => v !== "descartada"))),
  };
}
