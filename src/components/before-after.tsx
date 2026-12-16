"use client";
import { useMemo, useState } from "react";
import { isRival } from "@/lib/handles";
import { Flag, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { addDays, dayMonth, today, uid } from "@/lib/format";
import { median, stratOf } from "@/lib/strategy";
import type { Brand, CompetitorPost } from "@/lib/types";
import { saveStrat } from "./estrategia/shared";
import { Help } from "./analytics";

const inter = (p: CompetitorPost) => (p.likes ?? 0) + (p.comments ?? 0) + (p.shares ?? 0);
const isVideo = (p: CompetitorPost) => /reel|v[ií]deo|video|clip/i.test(p.media_type);
const between = (p: CompetitorPost, from: string, to: string) => { const d = p.posted_at.slice(0, 10); return d >= from && d < to; };
const pct = (a: number | null, b: number | null) => (a == null || b == null || !a ? null : ((b - a) / a) * 100);
const n1 = (v: number | null, suf = "") => (v == null ? "sem dados" : `${v.toLocaleString("pt-PT", { maximumFractionDigits: 1 })}${suf}`);

/**
 * Antes e depois de uma mudança de estratégia: o mesmo número de dias de cada lado da data,
 * com as publicações públicas guardadas todos os dias. Os concorrentes no mesmo período mostram
 * se a mudança foi da marca ou do mercado (época, algoritmo).
 */
export function BeforeAfter({ brand }: { brand: Brand }) {
  const { db, upsert } = useStore();
  const st = stratOf(brand);
  const save = (b: Brand) => upsert("brands", b);
  const marks = useMemo(() => {
    const l = [...(st.milestones ?? [])];
    if (st.auditAt && !l.some((m) => m.date === st.auditAt!.slice(0, 10))) l.push({ id: "audit", date: st.auditAt.slice(0, 10), label: "Auditoria inicial" });
    return l.sort((a, b) => b.date.localeCompare(a.date));
  }, [st.milestones, st.auditAt]);
  const [sel, setSel] = useState(marks[0]?.id ?? "");
  const [adding, setAdding] = useState(false);
  const [date, setDate] = useState(today());
  const [label, setLabel] = useState("");
  const m = marks.find((x) => x.id === sel) ?? marks[0];

  const own = db.competitors.find((c) => c.brand_id === brand.id && c.kind === "marca");
  const rivals = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c));
  const posts = db.competitor_posts.filter((p) => p.brand_id === brand.id);

  const res = useMemo(() => {
    if (!m) return null;
    const since = Math.round((Date.parse(today()) - Date.parse(m.date)) / 86400000);
    const N = Math.max(1, Math.min(30, since));
    const b0 = addDays(m.date, -N), a1 = addDays(m.date, N);
    const mine = posts.filter((p) => p.competitor_id === own?.id);
    const side = (from: string, to: string) => {
      const l = mine.filter((p) => between(p, from, to));
      const med = l.length ? median(l.map(inter)) : null;
      return { n: l.length, perWeek: l.length / (N / 7), med, video: l.length ? (l.filter(isVideo).length / l.length) * 100 : null };
    };
    const before = side(b0, m.date), after = side(m.date, a1);
    const fol = (d: string) => db.stats.filter((s) => s.brand_id === brand.id && s.platform === "Instagram" && s.date <= d).sort((a, b) => b.date.localeCompare(a.date))[0]?.followers ?? null;
    const f0 = fol(m.date), f1 = fol(a1 > today() ? today() : a1);
    const market = (from: string, to: string) => {
      const meds = rivals.map((c) => posts.filter((p) => p.competitor_id === c.id && between(p, from, to)).map(inter)).filter((l) => l.length).map(median);
      return meds.length ? median(meds) : null;
    };
    return { N, since, before, after, f0, f1, mk0: market(b0, m.date), mk1: market(m.date, a1), from: b0, to: a1 };
  }, [m, posts, own, rivals, db.stats, brand.id]);

  const addMark = () => {
    if (!date || !label.trim()) return;
    const id = uid("ms");
    saveStrat(brand, save, { milestones: [...(st.milestones ?? []), { id, date, label: label.trim() }] });
    setSel(id); setAdding(false); setLabel("");
  };
  const drop = (id: string) => saveStrat(brand, save, { milestones: (st.milestones ?? []).filter((x) => x.id !== id) });

  const rows = res ? [
    { k: "Publicações por semana", a: res.before.perWeek, b: res.after.perWeek, suf: "" },
    { k: "Interações medianas por publicação", a: res.before.med, b: res.after.med, suf: "", help: "Gostos, comentários e partilhas públicos. A mediana não se deixa levar por uma publicação fora do normal." },
    { k: "Publicações em vídeo", a: res.before.video, b: res.after.video, suf: " %" },
    { k: "Seguidores no Instagram", a: res.f0, b: res.f1, suf: "" },
    { k: "Mercado: interações medianas dos concorrentes", a: res.mk0, b: res.mk1, suf: "", help: "Se o mercado subiu ou desceu tanto como a marca, a diferença não vem da estratégia." },
  ] : [];

  return (
    <div className="card pad col" style={{ gap: 14 }}>
      <div className="section-title">
        <h2>Antes e depois da mudança de estratégia</h2>
        <span className="tiny muted">Dados públicos atualizados todos os dias e guardados com histórico</span>
        <span className="spacer" />
        <button className="btn sm" onClick={() => setAdding((v) => !v)}><Flag /> Marcar mudança de estratégia</button>
      </div>
      {adding && (
        <div className="row wrap" style={{ gap: 8 }}>
          <input className="input sm" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} aria-label="Data da mudança" />
          <input className="input sm" style={{ flex: 1, minWidth: 220 }} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="O que mudou. Ex.: novos pilares e mais vídeo" aria-label="O que mudou" />
          <button className="btn primary sm" disabled={!label.trim()} onClick={addMark}><Plus /> Guardar a data</button>
        </div>
      )}
      {!marks.length ? (
        <p className="small muted" style={{ margin: 0 }}>Ainda sem datas. A auditoria inicial marca a primeira; cada mudança de estratégia acrescenta outra.</p>
      ) : (
        <>
          <div className="row wrap" style={{ gap: 6 }} role="tablist" aria-label="Mudanças de estratégia">
            {marks.map((x) => (
              <span key={x.id} className="row" style={{ gap: 2 }}>
                <button role="tab" aria-selected={m?.id === x.id} className={`pill-filter ${m?.id === x.id ? "on" : ""}`} onClick={() => setSel(x.id)}>{dayMonth(x.date)} · {x.label}</button>
                {x.id !== "audit" && <button className="btn ghost sm icon-btn" onClick={() => drop(x.id)} aria-label={`Apagar a data ${x.label}`}><Trash2 /></button>}
              </span>
            ))}
          </div>
          {res && (
            <>
              <span className="tiny muted">{res.N} {res.N === 1 ? "dia" : "dias"} antes ({dayMonth(res.from)} a {dayMonth(addDays(m!.date, -1))}) contra {res.N} {res.N === 1 ? "dia" : "dias"} depois ({dayMonth(m!.date)} a {dayMonth(addDays(res.to, -1))}).{res.since < 7 ? " Com menos de 7 dias desde a mudança, a comparação ainda é pouco fiável." : ""}</span>
              <table className="ba-table">
                <thead><tr><th>Indicador</th><th>Antes</th><th>Depois</th><th>Variação</th></tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const d = pct(r.a, r.b);
                    return (
                      <tr key={r.k}>
                        <td><span className="row" style={{ gap: 6 }}>{r.k}{r.help && <Help text={r.help} label={r.k} />}</span></td>
                        <td>{n1(r.a, r.suf)}</td>
                        <td>{n1(r.b, r.suf)}</td>
                        <td className={d == null ? "muted" : d > 0 ? "up" : d < 0 ? "down" : ""}>{d == null ? "sem dados" : `${d > 0 ? "+" : ""}${d.toLocaleString("pt-PT", { maximumFractionDigits: 0 })} %`}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
    </div>
  );
}
