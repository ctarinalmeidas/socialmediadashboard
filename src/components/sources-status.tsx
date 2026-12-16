"use client";
/**
 * Que fonte está a recolher os dados das redes: crédito do Apify no mês e, quando acaba, a fonte de reserva (Bright Data).
 * Uma linha simples; lida uma vez a cada 10 minutos.
 */
import { useEffect, useState } from "react";
import { isLive, postApi } from "@/lib/api-client";

export interface SourcesState {
  apify: { ready: boolean; out: boolean; credit: { used: number; limit: number; left: number; share: number; resets: string } | null };
  brightdata: { ready: boolean; left?: number | null; monthly?: number };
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
  const resets = c?.resets ? ` O crédito do Apify renova a ${day(c.resets)}.` : "";
  const bd = s.brightdata;
  const num = (v: number) => v.toLocaleString("pt-PT");
  const apifyPart = !s.apify.ready ? "o TikTok precisa da chave do Apify" : s.apify.out ? `o Apify está sem crédito, por isso o TikTok fica com a última recolha.${resets}` : c ? `o TikTok e a reserva vêm do Apify (${usd(c.left)} de ${usd(c.limit)} por gastar).` : "o TikTok e a reserva vêm do Apify.";
  if (bd.ready) {
    const left = bd.left ?? null, total = bd.monthly ?? 5000;
    if (left !== null && left <= 0) return { text: `Bright Data: os ${num(total)} registos grátis do mês acabaram; Instagram e Facebook passam ao Apify e LinkedIn e X esperam pelo próximo mês. ${apifyPart[0].toUpperCase()}${apifyPart.slice(1)}`, warn: true };
    const part = left !== null ? `, ${num(left)} de ${num(total)} registos por usar este mês` : "";
    return { text: `Fonte das redes: Bright Data para Instagram, Facebook, LinkedIn e X${part}; ${apifyPart}`, warn: (left !== null && left < total * 0.15) || s.apify.out };
  }
  if (!s.apify.ready) return { text: "Sem fonte das redes ligada: faltam as chaves do Bright Data e do Apify.", warn: true };
  if (s.apify.out) return { text: `Apify sem crédito este mês: ficam os últimos dados recolhidos. Para continuar a recolher, falta ligar o Bright Data (grátis).${resets}`, warn: true };
  if (c) return { text: `Fonte das redes: Apify, ${usd(c.left)} de ${usd(c.limit)} por gastar este mês.${c.share < 0.25 ? " Abaixo de 25%: os concorrentes atualizam-se à segunda-feira." : ""} LinkedIn e X precisam do Bright Data.`, warn: c.share < 0.25 };
  return { text: "Fonte das redes: Apify. LinkedIn e X precisam do Bright Data.", warn: false };
}

export function SourcesStatus() {
  const s = useSources();
  if (!s) return null;
  const l = sourcesLine(s);
  return <p className={`tiny ${l.warn ? "late-ink" : "faint"}`} style={{ margin: 0 }} role="status">{l.text}</p>;
}
