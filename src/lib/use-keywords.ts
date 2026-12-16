"use client";
import { useEffect, useState } from "react";
import { isLive, postApi } from "./api-client";
import { mergeKeywords, keywordsOf, type BrandKeyword, type BrandKeywords } from "./keywords-shared";
import { stratOf } from "./strategy";
import type { Brand } from "./types";

/** Dias até as palavras-chave se refazerem (as escolhas da equipa ficam). */
export const KEYWORDS_EVERY = 30;

/** Extrai as palavras-chave no servidor e guarda-as na marca, juntando-as às escolhas anteriores. Devolve a marca atualizada. */
export async function refreshKeywords(brand: Brand, save: (b: Brand) => void): Promise<Brand> {
  if (typeof sessionStorage !== "undefined") sessionStorage.setItem(`smd-kw-${brand.id}`, "1");
  const r = await postApi<{ list: BrandKeyword[]; sources: string[]; errors: string[]; at: string }>("/api/keywords", { brand_id: brand.id, brand });
  if (!r.list.length) throw new Error(r.errors[0] ?? "Não foi possível ler o site nem as redes da marca.");
  const keywords: BrandKeywords = { list: mergeKeywords(keywordsOf(brand), r.list), at: r.at, sources: r.sources };
  const next = { ...brand, strat: { ...stratOf(brand), keywords } };
  save(next);
  return next;
}

/** Corre sozinha (uma vez por sessão) quando a marca ainda não tem palavras-chave ou têm mais de 30 dias. */
export function useKeywords(brand: Brand, save: (b: Brand) => void, auto = true) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const at = stratOf(brand).keywords?.at;
  const stale = !at || Date.now() - Date.parse(at) > KEYWORDS_EVERY * 864e5;
  const run = () => {
    setBusy(true); setErr("");
    return refreshKeywords(brand, save).catch((e) => { setErr(e instanceof Error ? e.message : "Não foi possível extrair as palavras-chave."); return brand; }).finally(() => setBusy(false));
  };
  useEffect(() => {
    const k = `smd-kw-${brand.id}`;
    if (!auto || !stale || !isLive || busy || sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand.id, stale]);
  return { busy, err, run };
}
