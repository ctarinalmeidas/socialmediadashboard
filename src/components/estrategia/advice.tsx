"use client";
import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, Compass } from "lucide-react";
import { useStore } from "@/lib/store";
import { pillarHealth, strategySignals, HEALTH, type StratSignal } from "@/lib/strategy";
import type { Brand } from "@/lib/types";
import { x1 } from "./shared";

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

/** Pilares na Analítica: peso no plano, meta da Estratégia e resultado. */
export function PillarScore({ brand }: { brand: Brand }) {
  const { db } = useStore();
  const h = useMemo(() => pillarHealth(brand, db.posts), [brand, db.posts]);
  if (!h.length) return null;
  return (
    <section className="card pad" aria-labelledby="pscore-h">
      <div className="section-title" style={{ marginBottom: 8 }}>
        <h2 id="pscore-h">Pilares: meta e resultado</h2>
        <span className="tiny muted">Meta da Estratégia, peso no calendário dos próximos 30 dias e resultado dos últimos 90 dias</span>
        <span className="spacer" />
        <Link href="/estrategia?passo=pilares" className="btn sm ghost">Editar pilares de conteúdo <ArrowRight /></Link>
      </div>
      <div className="health">
        {h.map((p) => (
          <div key={p.name} className="health-row">
            <b className="small">{p.name}</b>
            <span className="health-track"><i style={{ width: `${Math.min(p.plannedShare ?? 0, 100)}%` }} />{p.target !== null && <em style={{ left: `${Math.min(p.target, 100)}%` }} />}</span>
            <span className="small">{p.plannedShare === null ? "–" : `${Math.round(p.plannedShare)}%`} <span className="muted">/ {p.target ?? "–"}%</span></span>
            <span className="small">{x1(p.result)}</span>
            <span className={`chip ${HEALTH[p.state].tone}`}>{HEALTH[p.state].label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
