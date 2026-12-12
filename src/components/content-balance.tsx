"use client";
import Link from "next/link";
import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useStore } from "@/lib/store";
import { contentMix, INTENT_LABEL } from "@/lib/content-mix";
import { monthName, toISODate } from "@/lib/format";

const COLORS = ["#f4b892", "#a8cdb4", "#e8a5b4", "#b9c4e4", "#e6d39a", "#c9b3dc"];

/**
 * Equilíbrio do mês: pilares face ao planeado na estratégia, intenções, formatos e espaço reativo,
 * com avisos (promoções seguidas, formatos repetidos). Lê só o que está no calendário.
 */
export function ContentBalance({ brandId, month, setMonth }: { brandId: string; month: Date; setMonth: (d: Date) => void }) {
  const { db, brandOf } = useStore();
  const brand = brandOf(brandId);
  const from = toISODate(new Date(month.getFullYear(), month.getMonth(), 1));
  const to = toISODate(new Date(month.getFullYear(), month.getMonth() + 1, 0));
  const posts = useMemo(() => db.posts.filter((p) => p.brand_id === brandId && p.date >= from && p.date <= to), [db.posts, brandId, from, to]);
  const mix = useMemo(() => (brand ? contentMix(posts, brand) : null), [posts, brand]);
  if (!brand || !mix) return null;
  const color = (i: number) => COLORS[i % COLORS.length];
  const promo = mix.intents.find((i) => i.v === "promover")!;
  return (
    <section className="card pad col balance" style={{ gap: 12 }} aria-labelledby="bal-h">
      <div className="section-title" style={{ marginBottom: 0 }}>
        <h2 id="bal-h">Equilíbrio de <span style={{ textTransform: "capitalize" }}>{monthName(month.getMonth())}</span></h2>
        <span className="muted small">{mix.total} {mix.total === 1 ? "publicação" : "publicações"}</span>
        <span className="spacer" />
        <button className="btn ghost sm icon-btn" aria-label="Mês anterior" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft /></button>
        <button className="btn ghost sm icon-btn" aria-label="Mês seguinte" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight /></button>
      </div>
      {mix.total === 0 ? <p className="small muted" style={{ margin: 0 }}>Sem publicações neste mês. Usa “Planear o mês” para o Claude propor um plano a partir da estratégia.</p> : (
        <>
          {brand.pillars.length > 0 ? (
            <div className="col" style={{ gap: 6 }}>
              <span className="lbl">Pilares <span className="muted">· a marca é o planeado na estratégia</span></span>
              <div className="mix-bar" role="img" aria-label={mix.pillars.map((p) => `${p.name} ${p.pct}%`).join(", ")}>
                {mix.pillars.filter((p) => p.n).map((p) => <i key={p.name} style={{ width: `${p.pct}%`, background: color(brand.pillars.indexOf(p.name)) }} />)}
              </div>
              <div className="mix-legend">
                {mix.pillars.map((p, i) => (
                  <span key={p.name} className="small"><span className="dot" style={{ background: color(i) }} /> {p.name} <b>{p.pct}%</b>{p.target !== null && <span className={Math.abs(p.pct - p.target) >= 20 ? "late-ink" : "muted"}> / {p.target}%</span>}</span>
                ))}
              </div>
            </div>
          ) : <span className="small muted">Sem pilares. <Link className="linklike" href="/marca#pilares">Define-os na Estratégia</Link> para ver o equilíbrio.</span>}
          <div className="row wrap" style={{ gap: 16 }}>
            <div className="col" style={{ gap: 6 }}>
              <span className="lbl">Intenção</span>
              <div className="row wrap" style={{ gap: 6 }}>
                {mix.intents.map((i) => <span key={i.v} className={`chip ${i.v === "promover" && promo.pct > 25 ? "t-rose" : ""}`}>{INTENT_LABEL[i.v]} {i.pct}%</span>)}
                {mix.noIntent > 0 && <span className="chip">Sem intenção · {mix.noIntent}</span>}
              </div>
            </div>
            <div className="col" style={{ gap: 6 }}>
              <span className="lbl">Formatos</span>
              <div className="row wrap" style={{ gap: 6 }}>{mix.formats.map((f) => <span key={f.name} className="chip">{f.name} · {f.n}</span>)}</div>
            </div>
            <div className="col" style={{ gap: 6 }}>
              <span className="lbl">Reativo</span>
              <span className="chip">{mix.reactive.n} lugares · {mix.reactive.pct}% de {mix.reactive.target}%</span>
            </div>
          </div>
          {mix.warnings.length > 0 && <ul className="mix-warn small">{mix.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
        </>
      )}
    </section>
  );
}
