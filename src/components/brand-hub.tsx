"use client";
import Link from "next/link";
import { Fragment, useMemo } from "react";
import { ArrowUpRight, BarChart3, CalendarDays, Users } from "lucide-react";
import { useStore } from "@/lib/store";
import { AutoText } from "./brief";
import { PillarsSection } from "./brand-strategy";
import { GoalsSection, KickoffChecklist } from "./goals";
import { ChannelStrategy, RhythmPlanner } from "./strategy-builder";
import { Placeholder } from "./analytics";
import { analyse, insights } from "@/lib/analytics";
import { publicAsPosts } from "@/lib/public-posts";
import { summarise } from "@/lib/panorama-data";
import { addDays, dayMonth, today } from "@/lib/format";
import { fmt } from "@/lib/metrics";
import { BRAND_FIELDS } from "@/lib/constants";
import { fieldValue, setField } from "@/lib/brand";
import type { Brand, BrandField } from "@/lib/types";

const PLAN: BrandField[] = ["goals", "positioning", "strategy", "frequency", "hashtags", "opportunities"];

function Field({ brand, k, save }: { brand: Brand; k: BrandField; save: (b: Brand) => void }) {
  const f = BRAND_FIELDS.find((x) => x.key === k)!;
  return (
    <Fragment>
      <div className="k">{f.label.replace(/ \(.*\)$/, "")}</div>
      <div className="v"><AutoText value={fieldValue(brand, k)} editable placeholder={f.label} onCommit={(v) => save(setField(brand, k, v))} /></div>
    </Fragment>
  );
}

/**
 * Estratégia de comunicação da marca. Junta o que vem das outras páginas (desempenho, concorrentes, calendário)
 * com o que a equipa decide. É também o que o Claude lê quando trabalha nesta marca.
 */
export function StrategyHub({ brand, save }: { brand: Brand; save: (b: Brand) => void }) {
  const { db } = useStore();
  const to = today(), from = addDays(to, -29);
  const posts = useMemo(() => [...db.posts, ...publicAsPosts(db.competitor_posts, brand.id, db.posts)], [db.posts, db.competitor_posts, brand.id]);
  const a = useMemo(() => analyse(posts, db.stats, { brandId: brand.id, from, to }), [posts, db.stats, brand.id, from, to]);
  const ins = useMemo(() => insights(a, brand), [a, brand]);
  const accounts = db.competitors.filter((c) => c.brand_id === brand.id);
  const { rows } = useMemo(() => summarise(accounts, db.competitor_posts.filter((p) => p.brand_id === brand.id)), [accounts, db.competitor_posts, brand.id]);
  const own = rows.filter((r) => r.kind === "marca");
  const rivals = rows.filter((r) => r.kind !== "marca");
  const ownAvg = own.length ? Math.round(own.reduce((s, r) => s + r.avgInteractions, 0) / own.length) : null;
  const rivalAvg = rivals.length ? Math.round(rivals.reduce((s, r) => s + r.avgInteractions, 0) / rivals.length) : null;
  const panorama = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "panorama").sort((x, y) => y.created_at.localeCompare(x.created_at))[0]?.data;

  const mine = db.posts.filter((p) => p.brand_id === brand.id);
  const next = mine.filter((p) => p.date >= to && p.date <= addDays(to, 30));
  const done = mine.filter((p) => p.status === "Publicado" || (p.date && p.date < to)).sort((x, y) => y.date.localeCompare(x.date));
  const missing = brand.pillars.filter((pl) => !next.some((p) => p.pillar === pl));
  const byFormat = Object.entries(mine.reduce<Record<string, number>>((m, p) => ({ ...m, [p.format]: (m[p.format] ?? 0) + 1 }), {})).sort((x, y) => y[1] - x[1]);
  const maxF = Math.max(1, ...byFormat.map((x) => x[1]));

  const working = [...(panorama?.working ?? []).map((x) => ({ t: x.title, src: "Panorama" })), ...ins.well.slice(0, 3).map((t) => ({ t, src: "Desempenho" }))];
  const notWorking = [...(panorama?.not_working ?? []).map((x) => ({ t: x.title, src: "Panorama" })), ...ins.bad.slice(0, 3).map((t) => ({ t, src: "Desempenho" }))];

  const plan = PLAN.filter((k) => k !== "goals" || fieldValue(brand, "goals"));
  return (
    <div className="col" style={{ gap: 16 }}>
      <KickoffChecklist brand={brand} />
      <div className="hub-cards">
        <Link href="/desempenho" className="hub-card">
          <span className="hub-ic"><BarChart3 /></span>
          <span className="small muted">Desempenho · 30 dias</span>
          <b className="hub-num">{a.hasData ? fmt(a.now.interactions) : "–"}</b>
          <span className="small">{a.hasData ? `interações em ${a.now.posts} ${a.now.posts === 1 ? "publicação" : "publicações"}` : "interações (sem dados ainda)"}</span>
          <ArrowUpRight className="hub-go" />
        </Link>
        <Link href="/concorrentes" className="hub-card">
          <span className="hub-ic"><Users /></span>
          <span className="small muted">Concorrentes · {accounts.filter((c) => c.kind !== "marca").length} acompanhados</span>
          <b className="hub-num">{ownAvg !== null && rivalAvg !== null ? `${fmt(ownAvg)} vs ${fmt(rivalAvg)}` : "–"}</b>
          <span className="small">interações por publicação, a marca vs a média dos concorrentes</span>
          <ArrowUpRight className="hub-go" />
        </Link>
        <Link href="/calendario" className="hub-card">
          <span className="hub-ic"><CalendarDays /></span>
          <span className="small muted">Calendário · próximos 30 dias</span>
          <b className="hub-num">{next.length}</b>
          <span className="small">{next.length === 1 ? "publicação planeada" : "publicações planeadas"}{missing.length ? ` · sem ${missing.join(", ")}` : ""}</span>
          <ArrowUpRight className="hub-go" />
        </Link>
      </div>

      <ChannelStrategy brand={brand} save={save} />

      <GoalsSection brand={brand} />

      <div className="grid g2" style={{ alignItems: "start" }}>
        <div className="card pad col" style={{ gap: 10 }}>
          <div className="section-title"><h2>O que está a funcionar</h2></div>
          {working.length ? (
            <ul className="learn ok">{working.map((x) => <li key={x.t}><span>{x.t}</span><em>{x.src}</em></li>)}</ul>
          ) : <Placeholder kind="text" note="Aparece com os dados de desempenho e o panorama" />}
          <span className="lbl" style={{ marginTop: 6 }}>Notas da equipa</span>
          <AutoText value={fieldValue(brand, "working")} editable placeholder="O que já sabemos que resulta com esta marca" onCommit={(v) => save(setField(brand, "working", v))} />
        </div>
        <div className="card pad col" style={{ gap: 10 }}>
          <div className="section-title"><h2>O que não está a funcionar</h2></div>
          {notWorking.length ? (
            <ul className="learn no">{notWorking.map((x) => <li key={x.t}><span>{x.t}</span><em>{x.src}</em></li>)}</ul>
          ) : <Placeholder kind="text" note="Aparece com os dados de desempenho e o panorama" />}
          <span className="lbl" style={{ marginTop: 6 }}>Notas da equipa</span>
          <AutoText value={fieldValue(brand, "notworking")} editable placeholder="O que já não vale a pena repetir" onCommit={(v) => save(setField(brand, "notworking", v))} />
        </div>
      </div>

      <div className="card pad">
        <div className="section-title"><h2>Plano de comunicação</h2><span className="tiny muted">o que decidimos para esta marca</span></div>
        <div className="kv">{plan.map((k) => <Field key={k} brand={brand} k={k} save={save} />)}</div>
      </div>

      <PillarsSection brand={brand} save={save} />

      <RhythmPlanner brand={brand} save={save} />

      <div className="grid g2" style={{ alignItems: "start" }}>
        <div className="card pad">
          <div className="section-title"><h2>O que já foi feito</h2><span className="spacer" /><Link className="small muted linklike" href="/calendario">Ver no calendário</Link></div>
          {done.length === 0 ? <Placeholder kind="text" note="Aparece quando houver publicações passadas" /> : (
            <div className="done-list">
              {done.slice(0, 6).map((p) => (
                <Link key={p.id} href={`/publicacao/${p.id}`} className="done-row">
                  <span className="tiny muted" style={{ width: 54 }}>{p.date ? dayMonth(p.date) : "—"}</span>
                  <span className="ellipsis" style={{ flex: 1 }}>{p.title}</span>
                  <span className="tiny muted">{p.pillar || p.format}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
        <div className="card pad">
          <div className="section-title"><h2>Formatos usados</h2><span className="tiny muted">todas as publicações da marca</span></div>
          {byFormat.length === 0 ? <Placeholder kind="hbars" /> : (
            <div className="col" style={{ gap: 8 }}>
              {byFormat.map(([f, n]) => (
                <div key={f} className="row small" style={{ gap: 10 }}>
                  <span style={{ width: 110 }}>{f}</span>
                  <div className="bar-h" style={{ flex: 1 }}><i style={{ width: `${(n / maxF) * 100}%` }} /></div>
                  <span className="num muted">{n}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
