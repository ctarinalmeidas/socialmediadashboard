"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { ConfirmButton, Modal } from "@/components/ui";
import { addDays, dayMonth, daysUntil, monthName, parseDate, today, uid } from "@/lib/format";
import { fmt } from "@/lib/metrics";
import type { Goal } from "@/lib/types";

const pctOf = (g: Goal) => (g.target ? Math.max(0, Math.min(100, Math.round(((g.current ?? 0) / g.target) * 100))) : 0);

function GoalModal({ onClose, initial }: { onClose: () => void; initial?: Goal }) {
  const { db, brandId, upsert } = useStore();
  const [f, setF] = useState<Goal>(initial ?? { id: uid("g_"), brand_id: brandId !== "all" ? brandId : db.brands[0]?.id ?? "", name: "", current: null, target: 0, unit: "", due: "", description: "", created_at: new Date().toISOString() });
  const set = (p: Partial<Goal>) => setF((x) => ({ ...x, ...p }));
  return (
    <Modal onClose={onClose}>
      <form className="col" style={{ padding: 24, gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (f.name.trim() && f.target > 0) { upsert("goals", f); onClose(); } }}>
        <h2>{initial ? "Editar objetivo" : "Novo objetivo"}</h2>
        <label className="field"><span>Objetivo</span><input className="input" autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Chegar aos 20.000 seguidores no Instagram" /></label>
        <div className="grid g2" style={{ gap: 12 }}>
          <label className="field"><span>Marca</span><select className="select" value={f.brand_id} onChange={(e) => set({ brand_id: e.target.value })}>{db.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="field"><span>Prazo</span><input className="input" type="date" value={f.due} onChange={(e) => set({ due: e.target.value })} /></label>
          <label className="field"><span>Valor atual</span><input className="input" inputMode="numeric" value={f.current ?? ""} onChange={(e) => set({ current: e.target.value === "" ? null : Number(e.target.value) })} /></label>
          <label className="field"><span>Meta</span><input className="input" inputMode="numeric" value={f.target || ""} onChange={(e) => set({ target: Number(e.target.value) || 0 })} /></label>
          <label className="field"><span>Unidade</span><input className="input" value={f.unit} onChange={(e) => set({ unit: e.target.value })} placeholder="seguidores, pessoas, €…" /></label>
        </div>
        <label className="field"><span>Notas</span><textarea className="textarea" value={f.description} onChange={(e) => set({ description: e.target.value })} /></label>
        <div className="row"><span className="spacer" /><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" type="submit">Guardar</button></div>
      </form>
    </Modal>
  );
}

export default function GoalsPage() {
  const { db, brandId, brandOf, upsert, remove } = useStore();
  const [edit, setEdit] = useState<Goal | "new" | null>(null);
  const goals = db.goals.filter((g) => brandId === "all" || g.brand_id === brandId).sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));

  // linha temporal: do mês passado até 6 meses depois (ou até ao último prazo)
  const t = today();
  const s = parseDate(t); s.setDate(1); s.setMonth(s.getMonth() - 1);
  const e = new Date(s); e.setMonth(e.getMonth() + 7);
  const lastDue = goals.map((g) => g.due).filter(Boolean).sort().at(-1);
  if (lastDue && parseDate(lastDue) >= e) { const d = parseDate(lastDue); e.setTime(new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()); }
  const pos = (d: string) => Math.max(0, Math.min(100, ((parseDate(d).getTime() - s.getTime()) / (e.getTime() - s.getTime())) * 100));
  const months: Date[] = [];
  for (const m = new Date(s); m < e; m.setMonth(m.getMonth() + 1)) months.push(new Date(m));

  return (
    <>
      <div className="page-head">
        <div><h1>Objetivos</h1><p>As metas de cada marca e quão perto estão. O valor atual atualiza-se à mão até haver ligação às redes.</p></div>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setEdit("new")}><Plus /> Novo objetivo</button>
      </div>

      {goals.some((g) => g.due) && (
        <div className="card pad">
          <div className="section-title"><h2>Linha temporal</h2></div>
          <div style={{ position: "relative", paddingTop: 8 }}>
            <div className="row" style={{ gap: 0 }}>{months.map((m) => <div key={m.toISOString()} className="tiny muted" style={{ flex: 1, borderLeft: "1px solid var(--line)", paddingLeft: 6 }}>{monthName(m.getMonth()).slice(0, 3)}</div>)}</div>
            <div style={{ position: "absolute", top: 0, bottom: 0, left: `${pos(t)}%`, width: 2, background: "#ff5e3a", borderRadius: 2 }} title="Hoje" />
            <div className="col" style={{ gap: 8, marginTop: 12 }}>
              {goals.filter((g) => g.due).map((g) => (
                <div key={g.id} style={{ position: "relative", height: 26 }}>
                  <div title={`${g.name} · ${dayMonth(g.due)}`} style={{ position: "absolute", left: `${Math.min(pos(addDays(t, 0)), pos(g.due))}%`, width: `${Math.abs(pos(g.due) - pos(t))}%`, minWidth: 8, height: 22, borderRadius: 8, background: "var(--peach)", display: "flex", alignItems: "center", padding: "0 8px", fontSize: 12, whiteSpace: "nowrap", overflow: "hidden" }}>
                    {g.name}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {goals.length === 0 && <div className="card empty"><h3>Sem objetivos</h3><p>Define metas com número, unidade e prazo.</p></div>}
      <div className="grid g2">
        {goals.map((g) => {
          const b = brandOf(g.brand_id);
          const p = pctOf(g);
          const left = g.due ? daysUntil(g.due) : null;
          return (
            <div key={g.id} className="card pad col" style={{ gap: 10 }}>
              <div className="row" style={{ alignItems: "flex-start" }}>
                <div className="col" style={{ gap: 2, flex: 1 }}>
                  <span className="tiny muted"><span className="dot" style={{ background: b?.color, marginRight: 6 }} />{b?.name}{g.due ? ` · até ${dayMonth(g.due)}` : " · prazo por definir"}</span>
                  <b style={{ fontSize: 16 }}>{g.name}</b>
                </div>
                <button className="btn ghost sm" onClick={() => setEdit(g)}>Editar</button>
                <ConfirmButton className="btn ghost sm icon-btn" confirmLabel="Apagar?" onConfirm={() => remove("goals", g.id)}><Trash2 /></ConfirmButton>
              </div>
              <div className="row" style={{ alignItems: "baseline", gap: 6 }}>
                <span style={{ fontSize: 28, fontWeight: 600, letterSpacing: "-0.03em" }}>{g.current === null ? "–" : fmt(g.current)}</span>
                <span className="muted">de {fmt(g.target)} {g.unit}</span>
                <span className="spacer" />
                <b>{g.current === null ? "" : `${p}%`}</b>
              </div>
              <div className="progress" style={{ height: 8 }}><i style={{ width: `${p}%` }} /></div>
              <div className="row small muted">
                <span>{g.description}</span>
                <span className="spacer" />
                {left !== null && <span style={{ color: left < 0 ? "var(--rose-ink)" : undefined }}>{left < 0 ? `terminou há ${-left} dias` : `faltam ${left} dias`}</span>}
              </div>
              <form className="row" onSubmit={(ev) => { ev.preventDefault(); const v = Number(new FormData(ev.currentTarget).get("v")); if (isFinite(v)) upsert("goals", { ...g, current: v }); ev.currentTarget.reset(); }}>
                <input name="v" className="input" inputMode="numeric" placeholder="Atualizar valor atual" style={{ maxWidth: 220 }} />
                <button className="btn sm" type="submit">Atualizar</button>
              </form>
            </div>
          );
        })}
      </div>
      {edit && <GoalModal onClose={() => setEdit(null)} initial={edit === "new" ? undefined : edit} />}
    </>
  );
}
