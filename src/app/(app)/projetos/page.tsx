"use client";
import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { ConfirmButton, Modal, StatusChip } from "@/components/ui";
import { dayMonth, daysUntil, uid } from "@/lib/format";
import type { Project } from "@/lib/types";

const STATUS: Project["status"][] = ["Em curso", "Em dia", "Em risco", "Em pausa", "Concluído"];
const TONE: Record<Project["status"], string> = { "Em curso": "t-sky", "Em dia": "t-sage", "Em risco": "t-rose", "Em pausa": "t-neutral", Concluído: "t-sage" };
const pctOf = (p: Project) => (p.steps.length ? Math.round((p.steps.filter((s) => s.done).length / p.steps.length) * 100) : 0);

function ProjectModal({ onClose, initial }: { onClose: () => void; initial?: Project }) {
  const { db, brandId, upsert } = useStore();
  const [f, setF] = useState<Project>(initial ?? {
    id: uid("pr_"), brand_id: brandId !== "all" ? brandId : db.brands[0]?.id ?? "", name: "", type: "Campanha", status: "Em curso", due: "", description: "", steps: [], created_at: new Date().toISOString(),
  });
  const set = (p: Partial<Project>) => setF((x) => ({ ...x, ...p }));
  return (
    <Modal onClose={onClose}>
      <form className="col" style={{ padding: 24, gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (f.name.trim()) { upsert("projects", f); onClose(); } }}>
        <h2>{initial ? "Editar projeto" : "Novo projeto"}</h2>
        <label className="field"><span>Nome</span><input className="input" autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <div className="grid g2" style={{ gap: 12 }}>
          <label className="field"><span>Marca</span><select className="select" value={f.brand_id} onChange={(e) => set({ brand_id: e.target.value })}>{db.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="field"><span>Tipo</span><input className="input" list="ptypes" value={f.type} onChange={(e) => set({ type: e.target.value })} /><datalist id="ptypes"><option value="Campanha" /><option value="Rubrica" /><option value="Lançamento" /><option value="Evento" /></datalist></label>
          <label className="field"><span>Estado</span><select className="select" value={f.status} onChange={(e) => set({ status: e.target.value as Project["status"] })}>{STATUS.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="field"><span>Prazo</span><input className="input" type="date" value={f.due} onChange={(e) => set({ due: e.target.value })} /></label>
        </div>
        <label className="field"><span>Descrição</span><textarea className="textarea" value={f.description} onChange={(e) => set({ description: e.target.value })} /></label>
        <div className="row"><span className="spacer" /><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" type="submit">Guardar</button></div>
      </form>
    </Modal>
  );
}

function ProjectDetail({ p, onBack }: { p: Project; onBack: () => void }) {
  const { db, upsert, remove, brandOf } = useStore();
  const [step, setStep] = useState("");
  const [editing, setEditing] = useState(false);
  const posts = db.posts.filter((x) => x.project_id === p.id).sort((a, b) => a.date.localeCompare(b.date));
  const nowI = p.steps.findIndex((s) => !s.done);
  const save = (steps: Project["steps"]) => upsert("projects", { ...p, steps });
  return (
    <>
      <div className="row wrap">
        <button className="btn ghost sm" onClick={onBack}><ChevronLeft /> Projetos</button>
        <span className="spacer" />
        <button className="btn sm" onClick={() => setEditing(true)}>Editar</button>
        <ConfirmButton className="btn sm danger" confirmLabel="Apagar projeto?" onConfirm={() => { remove("projects", p.id); onBack(); }}><Trash2 /> Apagar</ConfirmButton>
      </div>
      <div>
        <h1>{p.name}</h1>
        <div className="row wrap small muted" style={{ marginTop: 6 }}>
          <span className={`chip ${TONE[p.status]}`}>{p.status}</span> {p.type} · {brandOf(p.brand_id)?.name}{p.due ? ` · prazo ${dayMonth(p.due)}` : ""}
        </div>
      </div>
      <div className="grid report-editor">
        <div className="card pad col" style={{ gap: 12 }}>
          <div className="row"><h2>Passos</h2><span className="spacer" /><span className="small muted">{pctOf(p)}% concluído</span></div>
          <div className="progress"><i style={{ width: `${pctOf(p)}%` }} /></div>
          <div className="col" style={{ gap: 0 }}>
            {p.steps.map((s, i) => (
              <label key={s.id} className="list-row" style={{ cursor: "pointer" }}>
                <input type="checkbox" checked={s.done} onChange={(e) => save(p.steps.map((x) => (x.id === s.id ? { ...x, done: e.target.checked } : x)))} />
                <span style={{ flex: 1, textDecoration: s.done ? "line-through" : "none", color: s.done ? "var(--muted)" : undefined }}>{s.text}</span>
                {i === nowI && <span className="chip t-peach">Agora</span>}
                <button className="btn ghost sm icon-btn" aria-label="Apagar passo" onClick={(e) => { e.preventDefault(); save(p.steps.filter((x) => x.id !== s.id)); }}><Trash2 /></button>
              </label>
            ))}
          </div>
          <form className="row" onSubmit={(e) => { e.preventDefault(); if (step.trim()) { save([...p.steps, { id: uid("st"), text: step.trim(), done: false }]); setStep(""); } }}>
            <input className="input" value={step} onChange={(e) => setStep(e.target.value)} placeholder="Novo passo" />
            <button className="btn" type="submit">Adicionar</button>
          </form>
        </div>
        <div className="card pad col" style={{ gap: 10 }}>
          <h2>Sobre</h2>
          <p className="pre muted">{p.description || "Sem descrição."}</p>
          <h3 style={{ marginTop: 8 }}>Publicações ligadas</h3>
          {posts.length === 0 && <p className="small muted">Liga publicações a este projeto em “Detalhes da publicação”.</p>}
          {posts.map((x) => (
            <Link key={x.id} href={`/publicacao/${x.id}`} className="list-row">
              <div className="col" style={{ gap: 0, flex: 1 }}><b className="small">{x.title}</b><span className="tiny muted">{dayMonth(x.date)} · {x.format}</span></div>
              <StatusChip status={x.status} />
            </Link>
          ))}
        </div>
      </div>
      {editing && <ProjectModal onClose={() => setEditing(false)} initial={p} />}
    </>
  );
}

export default function ProjectsPage() {
  const { db, brandId, brandOf } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const list = db.projects.filter((p) => brandId === "all" || p.brand_id === brandId);
  const current = list.find((p) => p.id === open);
  if (current) return <ProjectDetail p={current} onBack={() => setOpen(null)} />;
  const brands = [...new Set(list.map((p) => p.brand_id))];
  return (
    <>
      <div className="page-head">
        <div><h1>Projetos</h1><p>Cada campanha ou rubrica ativa, e o próximo passo.</p></div>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setAdding(true)}><Plus /> Novo projeto</button>
      </div>
      {list.length === 0 && <div className="card empty"><h3>Sem projetos</h3><p>Cria campanhas, rubricas ou lançamentos e divide-os em passos.</p></div>}
      {brands.map((bid) => {
        const b = brandOf(bid);
        const ps = list.filter((p) => p.brand_id === bid).sort((a, c) => Number(a.status === "Concluído") - Number(c.status === "Concluído") || (a.due || "z").localeCompare(c.due || "z"));
        return (
          <div key={bid} className="col" style={{ gap: 10 }}>
            {brandId === "all" && <div className="row"><span className="dot" style={{ background: b?.color }} /><h2 style={{ fontSize: 15 }}>{b?.name}</h2></div>}
            <div className="grid g3">
              {ps.map((p) => {
                const next = p.steps.find((s) => !s.done);
                const late = p.due && daysUntil(p.due) < 0 && p.status !== "Concluído";
                return (
                  <button key={p.id} className="card" style={{ padding: 16, textAlign: "left", cursor: "pointer", display: "flex", flexDirection: "column", gap: 8 }} onClick={() => setOpen(p.id)}>
                    <div className="row"><b style={{ flex: 1, fontSize: 15 }}>{p.name}</b>{p.due && <span className={`chip ${late ? "t-rose" : ""}`}>{dayMonth(p.due)}</span>}</div>
                    <div className="row small muted" style={{ gap: 6 }}><span className={`chip ${TONE[p.status]}`}>{p.status}</span>{p.type}</div>
                    {next && <span className="small">Próximo passo: {next.text}</span>}
                    <div className="progress"><i style={{ width: `${pctOf(p)}%` }} /></div>
                    <span className="tiny muted">{pctOf(p)}% concluído · {p.steps.filter((s) => s.done).length} de {p.steps.length} passos</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      {adding && <ProjectModal onClose={() => setAdding(false)} />}
    </>
  );
}
