"use client";
import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, Compass } from "lucide-react";
import { useStore } from "@/lib/store";
import { strategySignals, type StratSignal } from "@/lib/strategy";
import type { Brand } from "@/lib/types";

/**
 * Conselhos da Estratégia noutras páginas: os sinais por tratar do passo Adaptar, filtrados pela fonte
 * que interessa a cada página. A decisão faz-se sempre na Estratégia.
 */
export function StrategyAdvice({ brand, sources, title = "Conselhos da estratégia", max = 3 }: { brand: Brand; sources?: StratSignal["source"][]; title?: string; max?: number }) {
  const { db } = useStore();
  const list = useMemo(() => strategySignals(brand, db).filter((s) => !sources || sources.includes(s.source)), [brand, db, sources]);
  if (!list.length) return null;
  return (
    <section className="card pad advice" aria-labelledby="advice-h">
      <div className="section-title" style={{ marginBottom: 6 }}>
        <h2 id="advice-h"><Compass size={17} aria-hidden /> {title}</h2>
        <span className="tiny muted">{list.length} por tratar</span>
        <span className="spacer" />
        <Link href="/estrategia?passo=adaptar" className="btn sm">Rever recomendações <ArrowRight /></Link>
      </div>
      <ul className="advice-list">
        {list.slice(0, max).map((s) => (
          <li key={s.id}>
            <span className={`src src-${s.source}`}>{s.source}</span>
            <span className="col" style={{ gap: 2, minWidth: 0 }}><b className="small">{s.title}</b><span className="tiny muted">{s.proposal}</span></span>
          </li>
        ))}
      </ul>
    </section>
  );
}
