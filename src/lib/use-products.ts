"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "./store";
import { isLive, postApi } from "./api-client";
import { refreshKeywords } from "./use-keywords";
import { stratOf } from "./strategy";
import { PRODUCTS_ID, pendingProducts, productPrefs, type Catalog, type ProductsData, type ProductsUpdate } from "./products-shared";
import type { Brand } from "./types";

/** Pedidos seguidos por atualização: cada um lê páginas durante cerca de 3 minutos. */
const RUNS = 6;

/** Recolhe os produtos no servidor e guarda o resumo na marca. `latest` dá a marca tal como está no fim da recolha, que pode demorar minutos. */
export async function refreshProducts(latest: () => Brand, save: (b: Brand) => void | Promise<void>, update?: ProductsUpdate, alive: () => boolean = () => true): Promise<{ brand: Brand; added: number }> {
  const id = latest().id;
  let added = 0;
  let next = latest();
  let before = Infinity;
  if (typeof sessionStorage !== "undefined") sessionStorage.setItem(`smd-products-${id}`, "1");
  for (let i = 0; i < RUNS && alive(); i++) {
    const r = await postApi<{ added: number; pending: number; catalog: Catalog }>("/api/products", { brand_id: id, update: i ? undefined : update });
    added += r.added;
    const b = latest();
    next = { ...b, strat: { ...stratOf(b), catalog: r.catalog } };
    await save(next);
    if (!r.pending || r.pending >= before) break;
    before = r.pending;
  }
  return { brand: next, added };
}

/**
 * Produtos da marca. A primeira recolha, ou páginas que ficaram por ler, seguem ao abrir o separador (uma vez por sessão);
 * depois, só com "Atualizar produtos" ou ao acrescentar um link. Com produtos novos, as palavras-chave refazem-se a partir deles.
 */
export function useProducts(brand: Brand) {
  const { db, upsert } = useStore();
  const data = useMemo(() => db.insights.find((i) => i.id === PRODUCTS_ID(brand.id))?.data as unknown as ProductsData | undefined, [db.insights, brand.id]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const running = useRef(false);
  const alive = useRef(true);
  const last = useRef(brand);
  last.current = brand;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  /** Devolve quantos produtos novos entraram; null se não correu ou falhou. */
  const run = useCallback(async (update?: ProductsUpdate): Promise<number | null> => {
    if (running.current) return null;
    running.current = true;
    setBusy(true); setErr("");
    const id = last.current.id;
    // Mudar de marca a meio: a recolha para, para nunca guardar os produtos de uma marca noutra.
    const ok = () => alive.current && last.current.id === id;
    const start = last.current;
    const latest = () => (last.current.id === id ? last.current : start);
    const save = async (b: Brand) => { if (ok()) { last.current = b; await upsert("brands", b); } };
    try {
      const { added } = await refreshProducts(latest, save, update, ok);
      if (added && ok()) await refreshKeywords(latest(), save, latest).catch(() => undefined);
      return added;
    } catch (e) { setErr(e instanceof Error ? e.message : "Não foi possível ler os produtos."); return null; }
    finally { running.current = false; setBusy(false); }
  }, [upsert]);

  const hasSite = !!brand.links?.site;
  const unfinished = !data || pendingProducts(data, productPrefs(brand)).length > 0;
  useEffect(() => {
    if (!isLive || !unfinished || running.current || (!hasSite && !data)) return;
    const k = `smd-products-${brand.id}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand.id, hasSite, unfinished, run]);

  return { data, busy, err, hasSite, run };
}
