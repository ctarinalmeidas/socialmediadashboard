"use client";
import Link from "next/link";
import { useState } from "react";
import { Freshness } from "@/components/freshness";
import { useStore } from "@/lib/store";
import { CompetitorsSection } from "@/components/brand-strategy";
import { Seg } from "@/components/ui";
import { PaidMedia } from "@/components/paid-media";
import { RivalsOrganic } from "@/components/rivals";

/**
 * Análise de concorrentes. Os dados chegam sozinhos (auditoria inicial e atualização diária às 6h00);
 * o único botão é "Atualizar dados". A gestão das contas acompanhadas fica no fim, fechada.
 */
export default function CompetitorsPage() {
  const { brand } = useStore();
  const [view, setView] = useState<"organico" | "pago">("organico");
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

      <details className="card pad fold">
        <summary><b>Contas acompanhadas</b> <span className="tiny muted">juntar ou retirar concorrentes</span></summary>
        <div style={{ marginTop: 14 }}><CompetitorsSection brand={brand} /></div>
      </details>
    </>
  );
}
