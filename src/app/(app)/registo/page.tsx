"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { addDays, longDate, parseDate, today, toISODate } from "@/lib/format";

export default function LogPage() {
  const { db, brandId, brandOf } = useStore();
  const router = useRouter();
  const [day, setDay] = useState(today());
  const entries = useMemo(() => db.log.filter((l) => brandId === "all" || l.brand_id === brandId), [db.log, brandId]);
  const byDay = useMemo(() => {
    const m = new Map<string, typeof entries>();
    for (const l of entries) { const k = toISODate(new Date(l.created_at)); m.set(k, [...(m.get(k) ?? []), l]); }
    return m;
  }, [entries]);
  const days = Array.from({ length: 30 }, (_, i) => addDays(today(), -i));
  const list = [...(byDay.get(day) ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <>
      <div className="page-head"><div><h1>Registo diário</h1></div></div>
      <div className="row" style={{ gap: 8, overflowX: "auto", paddingBottom: 4 }}>
        {days.map((d) => {
          const n = byDay.get(d)?.length ?? 0;
          const x = parseDate(d);
          return (
            <button key={d} className="card" aria-pressed={d === day} onClick={() => setDay(d)}
              style={{ padding: "10px 12px", minWidth: 78, textAlign: "center", cursor: "pointer", flex: "none", background: d === day ? "var(--ink)" : undefined, color: d === day ? "#fff" : undefined }}>
              <div style={{ fontSize: 20, fontWeight: 600 }}>{x.getDate()}</div>
              <div className="tiny" style={{ opacity: 0.7 }}>{["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][x.getDay()]}</div>
              <div className="tiny" style={{ marginTop: 4, opacity: n ? 1 : 0.5 }}>{n} {n === 1 ? "alteração" : "alterações"}</div>
            </button>
          );
        })}
      </div>
      <div className="card pad">
        <div className="section-title"><h2>{longDate(day)}</h2></div>
        {list.length === 0 && <p className="muted">Nada registado neste dia.</p>}
        {list.map((l) => {
          const t = new Date(l.created_at);
          const b = brandOf(l.brand_id);
          const go = l.post_id && db.posts.some((p) => p.id === l.post_id);
          return (
            <div key={l.id} className="list-row" style={{ cursor: go ? "pointer" : "default" }} role={go ? "link" : undefined} tabIndex={go ? 0 : undefined}
              onClick={() => go && router.push(`/publicacao/${l.post_id}`)} onKeyDown={(e) => go && e.key === "Enter" && router.push(`/publicacao/${l.post_id}`)}>
              <span className="small muted" style={{ width: 44, fontVariantNumeric: "tabular-nums" }}>{String(t.getHours()).padStart(2, "0")}:{String(t.getMinutes()).padStart(2, "0")}</span>
              <span style={{ flex: 1 }}>{l.text}</span>
              {b && <span className="chip"><span className="dot" style={{ background: b.color }} />{b.name}</span>}
              <span className="small muted">{l.by}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}
