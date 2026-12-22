"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useStore } from "./store";
import { isLive, postApi } from "./api-client";
import { BLOGS_ID, blogPrefs, pendingArticles, type BlogsData } from "./blogs-shared";
import { activeKw } from "./keywords-shared";
import type { Brand } from "./types";

const RUNS = 5;

/**
 * Blogs da marca. Recolhe sozinho ao abrir a página quando não há recolha ou tem mais de 20 horas, e continua a ler
 * os artigos em falta (no máximo 5 pedidos por sessão). O cron das 7h00 também atualiza. Os dados chegam pelo Realtime.
 */
export function useBlogs(brand: Brand) {
  const { db } = useStore();
  const data = useMemo(() => db.insights.find((i) => i.id === BLOGS_ID(brand.id))?.data as unknown as BlogsData | undefined, [db.insights, brand.id]);
  const hasKw = activeKw(brand, ["nucleo", "nicho"]).length > 0;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const kwAt = brand.strat?.keywords?.at ?? "";
  const stale = !data || Date.now() - new Date(data.at).getTime() > 20 * 3600000 || kwAt > data.at;
  const pending = left ?? pendingArticles(data, blogPrefs(brand)).length;

  const run = useCallback(async (force = false) => {
    setBusy(true); setErr("");
    try { setLeft((await postApi<{ pending: number }>("/api/blogs", { brand_id: brand.id, force })).pending); }
    catch (e) { setErr(e instanceof Error ? e.message : "Não foi possível atualizar os blogs."); }
    finally { setBusy(false); }
  }, [brand.id]);

  useEffect(() => { setLeft(null); setErr(""); }, [brand.id]);

  useEffect(() => {
    if (!isLive || !hasKw || busy || err || !(left === null ? stale || pending : pending)) return;
    const k = `smd-blogs-${brand.id}-${kwAt}`;
    const n = Number(sessionStorage.getItem(k) ?? 0);
    if (n >= RUNS) return;
    sessionStorage.setItem(k, String(n + 1));
    void run();
  }, [brand.id, hasKw, busy, err, stale, pending, left, kwAt, run]);

  return { data, busy, err, hasKw, run };
}
