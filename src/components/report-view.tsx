"use client";
import { ArrowDownRight, ArrowUpRight, Check, CircleAlert, ListChecks } from "lucide-react";
import { dayMonth } from "@/lib/format";
import { fmt, pct } from "@/lib/metrics";
import type { Brand, Report } from "@/lib/types";
import { BrandAvatar } from "./ui";

function Points({ text, icon, tone }: { text: string; icon: React.ReactNode; tone: string }) {
  const items = text.split("\n").map((s) => s.trim()).filter(Boolean);
  if (!items.length) return <p className="small muted">Nada a assinalar.</p>;
  return (
    <ul className={`report-points ${tone}`}>
      {items.map((t, i) => <li key={i}><span className="ic">{icon}</span><span>{t}</span></li>)}
    </ul>
  );
}

/** O relatório tal como o cliente o vê. */
export function ReportView({ report: r, brand, demo }: { report: Report; brand?: Brand | null; demo?: boolean }) {
  return (
    <article className="report card">
      <header className="report-head">
        <BrandAvatar brand={brand} size="lg" />
        <div className="col" style={{ gap: 2 }}>
          <span className="tiny muted">Relatório de redes sociais · {brand?.name}</span>
          <h2 style={{ fontSize: 22 }}>{dayMonth(r.period_from)} a {dayMonth(r.period_to)}</h2>
        </div>
      </header>
      {demo && <div className="demo-note"><b>Dados fictícios</b><span>Marca de exemplo, números inventados para demonstração.</span></div>}
      <div className="report-kpis">
        {r.kpis.map((k) => (
          <div key={k.label} className="report-kpi">
            <span className="tiny muted">{k.label}</span>
            <b>{k.value}</b>
            {k.delta && k.up !== null ? <span className={`delta ${k.up === false ? "down" : ""}`}>{k.up === false ? <ArrowDownRight /> : <ArrowUpRight />}{k.delta}</span> : <span className="tiny muted">{k.delta === "igual" ? "igual ao período anterior" : "sem comparação"}</span>}
          </div>
        ))}
      </div>
      <div className="grid g3 report-cols">
        <section><h3>O que está a correr bem</h3><Points text={r.going_well} tone="ok" icon={<Check />} /></section>
        <section><h3>O que está a correr menos bem</h3><Points text={r.going_badly} tone="no" icon={<CircleAlert />} /></section>
        <section><h3>Próximos passos</h3><Points text={r.next_steps} tone="next" icon={<ListChecks />} /></section>
      </div>
      {r.top.length > 0 && (
        <section>
          <h3>Publicações em destaque</h3>
          <table className="data-table" style={{ marginTop: 8 }}>
            <thead><tr><th>Publicação</th><th>Formato</th><th className="n">Alcance</th><th className="n">Interação</th></tr></thead>
            <tbody>
              {r.top.map((t, i) => (
                <tr key={i}><td><b>{t.title}</b><div className="tiny muted">{dayMonth(t.date)}</div></td><td>{t.format}</td><td className="n">{t.reach === null ? "–" : fmt(t.reach)}</td><td className="n">{t.engagement === null ? "–" : pct(t.engagement)}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <p className="tiny muted">Interação = (gostos + comentários + guardados + partilhas) ÷ alcance. Comparações com o período anterior de igual duração.</p>
    </article>
  );
}
