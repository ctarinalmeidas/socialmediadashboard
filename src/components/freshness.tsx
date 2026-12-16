"use client";
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import type { Brand } from "@/lib/types";
import { sourcesLine, useSources } from "./sources-status";

type Refresh = { at: string; posts: number; ads: number; comments: number; errors: string[] };

/** Última atualização dos dados públicos da marca (feita todos os dias pela rotina automática) e "Atualizar agora". */
export function useLastRefresh(brandId: string): string {
  const { db } = useStore();
  const r = db.insights.filter((i) => i.brand_id === brandId && i.kind === "refresh").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const synced = db.competitors.filter((c) => c.brand_id === brandId).map((c) => c.synced_at ?? "").sort().at(-1) ?? "";
  return [r?.created_at ?? "", synced].sort().at(-1) ?? "";
}

/** `button`: só a Analítica e os Concorrentes têm o botão de atualizar (a Cat não quer botões espalhados). */
export function Freshness({ brand, button = true }: { brand: Brand; button?: boolean }) {
  const { toast } = useStore();
  const last = useLastRefresh(brand.id);
  const [busy, setBusy] = useState(false);
  const src = useSources();
  const line = src ? sourcesLine(src) : null;
  const old = !last || Date.now() - Date.parse(last) > 36 * 3600000;
  const run = async () => {
    if (!isLive) { toast("A atualização precisa da versão ligada, com a chave gratuita do Apify."); return; }
    setBusy(true);
    try {
      const r = await postApi<Refresh>("/api/refresh", { brand_id: brand.id });
      toast(`Atualizado: ${r.posts} publicações, ${r.ads} anúncios ativos, ${r.comments} comentários novos.${r.errors.length ? ` Avisos: ${r.errors[0]}` : ""}`);
    } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível atualizar."); }
    setBusy(false);
  };
  return (
    <div className={`freshness ${old ? "old" : ""}`} role="status">
      <i aria-hidden />
      <span>{last ? `Dados públicos atualizados a ${new Date(last).toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short" })}` : "Dados públicos ainda não recolhidos"}. Atualização automática todos os dias às 6h00.{line ? <> <span className={line.warn ? "late-ink" : ""}>{line.text}</span></> : null}</span>
      <span className="spacer" />
      {button && <button className="btn sm primary" onClick={run} disabled={busy}><RefreshCw className={busy ? "spin" : ""} /> {busy ? "A atualizar, pode demorar até 4 minutos…" : "Atualizar dados"}</button>}
    </div>
  );
}
