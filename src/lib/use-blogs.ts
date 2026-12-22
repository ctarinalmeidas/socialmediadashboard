"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "./store";
import { isLive, postApi } from "./api-client";
import { BLOGS_ID, blogPrefs, pendingArticles, type BlogsData, type BlogsUpdate } from "./blogs-shared";
import { activeKw } from "./keywords-shared";
import type { Brand } from "./types";

/** Pedidos seguidos por atualização: cada um lê até 8 artigos. */
const RUNS = 5;

/**
 * Blogs da marca. Não se atualizam sozinhos (pedido da Cat a 22/12): só quando a equipa carrega em "Atualizar artigos".
 * Exceção: a primeira recolha de uma marca, ou artigos que ficaram por ler a meio, seguem ao abrir a página (uma vez por sessão).
 * Os dados chegam pelo Realtime.
 */
export function useBlogs(brand: Brand) {
  const { db } = useStore();
  const data = useMemo(() => db.insights.find((i) => i.id === BLOGS_ID(brand.id))?.data as unknown as BlogsData | undefined, [db.insights, brand.id]);
  const hasKw = activeKw(brand, ["nucleo", "nicho"]).length > 0;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const running = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  /** Devolve quantos artigos novos ficaram prontos; null se não correu ou falhou. */
  const run = useCallback(async (update?: BlogsUpdate): Promise<number | null> => {
    if (running.current) return null;
    running.current = true;
    setBusy(true); setErr("");
    let added = 0;
    try {
      for (let i = 0; i < RUNS && alive.current; i++) {
        const r = await postApi<{ added: number; pending: number }>("/api/blogs", { brand_id: brand.id, update: i ? undefined : update });
        added += r.added;
        if (!r.pending) break;
      }
      return added;
    } catch (e) { setErr(e instanceof Error ? e.message : "Não foi possível atualizar os blogs."); return null; }
    finally { running.current = false; setBusy(false); }
  }, [brand.id]);

  const unfinished = !data || pendingArticles(data, blogPrefs(brand)).length > 0;
  useEffect(() => {
    if (!isLive || !hasKw || !unfinished || running.current) return;
    const k = `smd-blogs-${brand.id}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    void run();
  }, [brand.id, hasKw, unfinished, run]);

  return { data, busy, err, hasKw, run };
}
