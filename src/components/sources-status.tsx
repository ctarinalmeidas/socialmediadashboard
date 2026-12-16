"use client";
/**
 * Uso das fontes de dados das redes no mês (crédito do Apify e registos do Bright Data), em duas barras.
 * Lido uma vez a cada 10 minutos.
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

/**
 * Duas barras de uso das APIs (pedido da Cat a 16/12, sem avisos em texto): crédito do Apify gasto no mês
 * e registos do Bright Data usados no mês. Só aparecem as fontes ligadas.
 */
export function SourcesBars() {
  const s = useSources();
  if (!s) return null;
  const bars: { name: string; pct: number; label: string; title: string }[] = [];
  const c = s.apify.credit;
  if (s.apify.ready && c) {
    const used = Math.max(0, Math.min(1, c.limit ? c.used / c.limit : 1));
    bars.push({ name: "Apify", pct: s.apify.out ? 1 : used, label: `${usd(c.used)} de ${usd(c.limit)}`, title: c.resets ? `Renova a ${day(c.resets)}` : "Crédito do mês" });
  }
  if (s.brightdata.ready && s.brightdata.left != null) {
    const total = s.brightdata.monthly ?? 5000;
    const used = Math.max(0, total - s.brightdata.left);
    bars.push({ name: "Bright Data", pct: Math.min(1, used / total), label: `${used.toLocaleString("pt-PT")} de ${total.toLocaleString("pt-PT")} registos`, title: "Registos grátis do mês" });
  }
  if (!bars.length) return null;
  return (
    <div className="api-bars" aria-label="Uso das fontes de dados este mês">
      {bars.map((b) => (
        <div key={b.name} className="api-bar" title={b.title}>
          <span className="api-name">{b.name}</span>
          <span className="api-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(b.pct * 100)} aria-label={`${b.name}: ${Math.round(b.pct * 100)}% usado`}><i className={b.pct >= 0.85 ? "hi" : ""} style={{ width: `${Math.max(2, b.pct * 100)}%` }} /></span>
          <span className="api-num">{b.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Compatibilidade: a página das Tendências usa este nome. */
export const SourcesStatus = SourcesBars;
