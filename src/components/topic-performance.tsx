"use client";
import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { hasResults } from "@/lib/metrics";
import { median, stratOf, themePoints } from "@/lib/strategy";
import { scorePosts } from "@/lib/outliers";
import type { Brand, Post } from "@/lib/types";
import { Help, Placeholder } from "./analytics";
import { RING } from "./estrategia/pilares";

type Row = { name: string; n: number; ratio: number | null; source: string; color: string };
const num = (v: number | null | undefined) => v ?? 0;
const inter = (p: Post) => num(p.likes) + num(p.comments) + num(p.saves) + num(p.shares);
const verdict = (r: number | null, n: number) => (r === null || n < 2 ? { label: "Dados insuficientes", tone: "" } : r >= 1.2 ? { label: "Funciona bem", tone: "t-sage" } : r <= 0.8 ? { label: "Fica abaixo", tone: "t-rose" } : { label: "Na média", tone: "" });
const x = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;

/**
 * Desempenho por pilar de conteúdo e por tema: mediana das interações de cada grupo face à mediana da conta.
 * Pilares: publicações do calendário com resultados (90 dias) e, sem elas, as publicações públicas agrupadas na auditoria.
 * Temas: os temas encontrados na Estratégia, medidos nas publicações públicas da marca.
 */
export function TopicPerformance({ brand }: { brand: Brand }) {
  const { db } = useStore();
  const { pillars, themes } = useMemo(() => {
    const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    const done = db.posts.filter((p) => p.brand_id === brand.id && p.date >= since && hasResults(p));
    const med = median(done.map(inter));
    let pillars: Row[] = brand.pillars.map((name, i) => {
      const list = done.filter((p) => p.pillar === name);
      return { name, n: list.length, ratio: list.length && med > 0 ? median(list.map(inter)) / med : null, source: "Calendário", color: RING[i % RING.length] };
    });
    const audit = stratOf(brand).audit;
    if (!pillars.some((r) => r.n >= 2) && audit?.pillars.length) {
      const scored = new Map(scorePosts(db.competitor_posts.filter((p) => p.brand_id === brand.id)).map((s) => [s.post.id, s]));
      pillars = audit.pillars.map((p, i) => {
        const r = p.posts.map((id) => scored.get(id)?.ratio).filter((v): v is number => !!v && v > 0);
        return { name: p.name, n: r.length, ratio: r.length ? median(r) : null, source: "Publicações públicas", color: RING[i % RING.length] };
      });
    }
    const themes: Row[] = themePoints(db, brand).map((t, i) => ({ name: t.theme.name, n: t.count, ratio: t.mineResponse, source: "Publicações públicas", color: RING[i % RING.length] }));
    return { pillars, themes };
  }, [db, brand]);

  const Table = ({ rows, empty }: { rows: Row[]; empty: string }) => {
    const ok = rows.filter((r) => r.ratio !== null);
    if (!ok.length) return <Placeholder kind="hbars" note={empty} />;
    const max = Math.max(2, ...ok.map((r) => r.ratio ?? 0));
    const sorted = rows.slice().sort((a, b) => (b.ratio ?? -1) - (a.ratio ?? -1));
    return (
      <div className="topic-rows">
        {sorted.map((r) => {
          const v = verdict(r.ratio, r.n);
          return (
            <div key={r.name} className="topic-row">
              <span className="sw" style={{ background: r.color }} aria-hidden />
              <div className="col" style={{ gap: 2, minWidth: 0 }}><b className="small">{r.name}</b><span className="tiny muted">{r.n} {r.n === 1 ? "publicação" : "publicações"}</span></div>
              <span className="topic-track" aria-label={r.ratio === null ? "sem dados" : `${x(r.ratio)} a mediana da conta`}>
                <em style={{ left: `${(1 / max) * 100}%` }} />
                {r.ratio !== null && <i style={{ width: `${Math.min(r.ratio / max, 1) * 100}%`, background: r.color }} />}
              </span>
              <b className="small topic-x">{r.ratio === null ? "–" : x(r.ratio)}</b>
              <span className={`chip ${v.tone}`}>{v.label}</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="grid g2">
      <div className="card pad col" style={{ gap: 12 }}>
        <div className="section-title"><h2>Desempenho por pilar de conteúdo</h2><Help label="desempenho por pilar" text="Mediana das interações das publicações de cada pilar, a dividir pela mediana da conta. 1,0× é o habitual; acima funciona melhor, abaixo fica aquém." /><span className="spacer" /><span className="tiny muted">{pillars[0]?.source === "Publicações públicas" ? "publicações públicas" : "últimos 90 dias"}</span></div>
        <Table rows={pillars} empty="Aparece quando houver publicações com resultados em cada pilar" />
      </div>
      <div className="card pad col" style={{ gap: 12 }}>
        <div className="section-title"><h2>Desempenho por tema</h2><Help label="desempenho por tema" text="Temas identificados na Estratégia, medidos nas publicações públicas da marca face à mediana da própria conta." /></div>
        <Table rows={themes} empty="Aparece depois de identificar os temas na Auditoria da marca" />
      </div>
    </div>
  );
}
