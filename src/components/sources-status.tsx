"use client";
/**
 * Que fonte está a recolher os dados das redes: crédito do Apify no mês e, quando acaba, a fonte de reserva (Bright Data).
 * Uma linha simples; lida uma vez a cada 10 minutos.
 */
import { useEffect, useState } from "react";
import { isLive, postApi } from "@/lib/api-client";

export interface SourcesState {
  apify: { ready: boolean; out: boolean; credit: { used: number; limit: number; left: number; share: number; resets: string } | null };
  brightdata: { ready: boolean };
}
const KEY = "smd-sources";
const usd = (v: number) => `${v.toLocaleString("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
const day = (d: string) => { const t = new Date(d); return Number.isNaN(t.getTime()) ? "" : t.toLocaleDateString("pt-PT", { day: "numeric", month: "long" }); };

export function useSources(): SourcesState | null {
  const [s, setS] = useState<SourcesState | null>(null);
  useEffect(() => {
    if (!isLive) return;
    try { const c = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { at: number; v: SourcesState } | null; if (c && Date.now() - c.at < 600_000) { setS(c.v); return; } } catch { /* sem cache */ }
    postApi<SourcesState>("/api/sources", {}).then((v) => { setS(v); sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), v })); }).catch(() => undefined);
  }, []);
  return s;
}

/** Frase com a fonte em uso. */
export function sourcesLine(s: SourcesState): { text: string; warn: boolean } {
  const c = s.apify.credit;
  const resets = c?.resets ? ` O crédito renova a ${day(c.resets)}.` : "";
  if (!s.apify.ready) return { text: s.brightdata.ready ? "Fonte das redes: Bright Data (falta a chave do Apify)." : "Sem fonte das redes ligada: falta a chave do Apify.", warn: true };
  if (s.apify.out) return { text: s.brightdata.ready ? `Apify sem crédito este mês: o Instagram e o Facebook vêm do Bright Data; o TikTok fica com a última recolha.${resets}` : `Apify sem crédito este mês: ficam os últimos dados recolhidos. Para continuar a recolher, falta ligar o Bright Data (grátis).${resets}`, warn: true };
  if (c) return { text: `Fonte das redes: Apify, ${usd(c.left)} de ${usd(c.limit)} por gastar este mês.${c.share < 0.25 ? " Abaixo de 25%: os concorrentes atualizam-se à segunda-feira." : ""}${s.brightdata.ready ? " Reserva: Bright Data." : ""}`, warn: c.share < 0.25 };
  return { text: `Fonte das redes: Apify${s.brightdata.ready ? ", com o Bright Data de reserva" : ""}.`, warn: false };
}

export function SourcesStatus() {
  const s = useSources();
  if (!s) return null;
  const l = sourcesLine(s);
  return <p className={`tiny ${l.warn ? "late-ink" : "faint"}`} style={{ margin: 0 }} role="status">{l.text}</p>;
}
