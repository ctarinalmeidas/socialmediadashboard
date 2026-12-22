"use client";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "./store";
import { isLive, postApi } from "./api-client";
import { uid } from "./format";
import { BATCH_VERSION, newAds, radarTagsFor, type RadarData } from "./radar-shared";
import type { Brand } from "./types";
import { monitoredKw } from "./keywords-shared";
import { baselineRadar } from "./trend-signals";
import type { TrendsData } from "@/app/api/trends/route";
import type { MetaAd } from "@/components/paid-media";

/** Dias até as tendências se refazerem sozinhas. */
export const RADAR_EVERY = 1;

/**
 * Tendências da marca: o último registo (insights kind = 'radar') e os anúncios novos dos concorrentes.
 * Sem registo ou com mais de 20 horas, recolhe sozinho (uma vez por sessão). O cron das 7h00 também as refaz.
 */
export function useRadar(brand: Brand) {
  const { db, upsert } = useStore();
  const rows = useMemo(() => db.insights.filter((i) => i.brand_id === brand.id && i.kind === "radar").sort((a, b) => b.created_at.localeCompare(a.created_at)), [db.insights, brand.id]);
  const saved = rows[0];
  const data = saved?.data as unknown as RadarData | undefined;
  /** Recolhas anteriores (3 ou mais dias antes) para o estado de cada sinal. */
  const base = useMemo(() => baselineRadar(rows), [rows]);
  const adsRow = useMemo(() => db.insights.filter((i) => i.brand_id === brand.id && i.kind === "ads").sort((a, b) => b.created_at.localeCompare(a.created_at))[0], [db.insights, brand.id]);
  const ads = useMemo(() => newAds(((adsRow?.data as unknown as { ads?: MetaAd[] })?.ads ?? []), brand.name), [adsRow, brand.name]);
  const trends = useMemo(() => db.insights.filter((i) => i.brand_id === brand.id && i.kind === "trends").sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.data as unknown as Partial<TrendsData> | undefined, [db.insights, brand.id]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const kwAt = (brand.strat as { keywords?: { at?: string } } | undefined)?.keywords?.at ?? "";
  const stale = !saved || Date.now() - new Date(saved.created_at).getTime() > RADAR_EVERY * 20 * 3600000 || (!!kwAt && kwAt > saved.created_at) || (data?.bd_v !== BATCH_VERSION && !!data);
  const pending = data?.pending?.length ?? 0;

  useEffect(() => {
    const flag = `smd-radar-${brand.id}-${kwAt}-v${BATCH_VERSION}`;
    if (!stale || !isLive || busy || sessionStorage.getItem(flag)) return;
    sessionStorage.setItem(flag, "1");
    setBusy(true); setErr("");
    const posts = db.competitor_posts.filter((p) => p.brand_id === brand.id);
    postApi<RadarData>("/api/radar", {
      brand,
      ...radarTagsFor(brand, posts, trends?.terms ?? []),
      keywords: monitoredKw(brand),
      ads: ads.slice(0, 10).map((a) => ({ pageName: a.pageName, body: a.body, started: a.started })),
      rising: (trends?.trends ?? []).flatMap((t) => t.rising.map((r) => r.query)).slice(0, 10),
    })
      .then((r) => upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "radar", data: r as never, sources: [], created_at: r.fetched_at }))
      .catch((e) => setErr(e instanceof Error ? e.message : "Não foi possível atualizar as tendências. Será feita nova tentativa na próxima atualização automática."))
      .finally(() => setBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale, brand.id, kwAt]);

  // Os pedidos do Bright Data correm em segundo plano: com a página aberta, vão-se buscar de minuto a minuto (no máximo 15 vezes).
  useEffect(() => {
    if (!isLive || !pending || !saved || busy) return;
    let stop = false, tries = 0, timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stop || tries++ >= 15) return;
      const r = await postApi<{ data: RadarData | null }>("/api/radar/collect", { brand }).catch(() => null);
      if (stop) return;
      if (r?.data) { void upsert("insights", { ...saved, data: r.data as never }); return; } // o efeito recomeça com os que faltam
      timer = setTimeout(tick, 60_000);
    };
    timer = setTimeout(tick, 5000);
    return () => { stop = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.id, pending, busy, brand.id]);

  return { data, base, pending, ads, trends, busy, err, at: saved?.created_at };
}
