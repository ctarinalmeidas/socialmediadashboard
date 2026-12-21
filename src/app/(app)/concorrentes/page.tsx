"use client";
import Link from "next/link";
import { useState } from "react";
import { Freshness } from "@/components/freshness";
import { useStore } from "@/lib/store";
import { CompetitorsSection } from "@/components/brand-strategy";
import { Seg } from "@/components/ui";
import { PaidMedia } from "@/components/paid-media";
import { RivalsOrganic } from "@/components/rivals";
import { RivalSuggestions } from "@/components/competitive";
import { suggestions } from "@/lib/competitive";
import { stratOf } from "@/lib/strategy";
import type { RadarData } from "@/lib/radar-shared";

/**
 * Análise de concorrentes. Os dados chegam sozinhos (auditoria inicial e atualização diária às 6h00);
 * o único botão é "Atualizar dados". Orgânico: Resumo, Comparação, O que funciona, Oportunidades, Publicações;
 * no fim as Sugestões de concorrentes (contas do nicho vistas nas Tendências) e os concorrentes acompanhados, fechados.
 */
export default function CompetitorsPage() {
  const { brand, db } = useStore();
  const [view, setView] = useState<"organico" | "pago">("organico");
  const radar = brand ? db.insights.filter((i) => i.brand_id === brand.id && i.kind === "radar").sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.data as unknown as RadarData | undefined : undefined;
  const sugs = brand ? suggestions(radar, db.competitors.filter((c) => c.brand_id === brand.id), stratOf(brand).rivalsRemoved ?? [], brand.name) : [];
  if (!brand) return <div className="empty"><h3>Escolhe uma marca</h3><Link className="btn" href="/">Voltar</Link></div>;

  return (
    <>
      <div className="page-head">
        <div><h1>Análise de concorrentes</h1></div>
        <span className="spacer" />
        <Seg value={view} onChange={setView} options={[{ v: "organico" as const, label: "Orgânico" }, { v: "pago" as const, label: "Paid Media" }]} />
      </div>
      <Freshness brand={brand} />

      {view === "pago" ? <PaidMedia brand={brand} /> : <RivalsOrganic brand={brand} />}

      {view === "organico" && <RivalSuggestions list={sugs} brand={brand} />}

      <details className="card pad fold">
        <summary><b>Concorrentes acompanhados</b> <span className="tiny muted">como foi encontrado cada um, juntar ou retirar</span></summary>
        <div style={{ marginTop: 14 }}><CompetitorsSection brand={brand} /></div>
      </details>
    </>
  );
}
