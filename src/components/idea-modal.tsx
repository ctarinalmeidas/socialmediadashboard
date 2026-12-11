"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { Modal } from "./ui";
import { FORMATS } from "@/lib/constants";
import { uid } from "@/lib/format";
import type { Idea, IdeaSource } from "@/lib/types";

export const SOURCES: IdeaSource[] = ["Equipa", "Cliente", "Tendência", "Comentários", "Concorrência", "Claude"];

export function IdeaModal({ onClose, initial }: { onClose: () => void; initial?: Partial<Idea> }) {
  const { db, brandId, upsert } = useStore();
  const [f, setF] = useState<Idea>({
    id: uid("i_"), brand_id: brandId !== "all" ? brandId : db.brands[0]?.id ?? "", title: "", source: "Equipa", pillar: "", format: "Carrossel",
    link: "", notes: "", used: false, created_at: new Date().toISOString(), ...initial,
  });
  const set = (p: Partial<Idea>) => setF((x) => ({ ...x, ...p }));
  const pillars = db.brands.find((b) => b.id === f.brand_id)?.pillars ?? [];
  return (
    <Modal onClose={onClose}>
      <form className="col" style={{ padding: 24, gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (f.title.trim()) { upsert("ideas", { ...f, title: f.title.trim() }); onClose(); } }}>
        <h2>Nova ideia</h2>
        <label className="field"><span>Ideia</span><input className="input" autoFocus value={f.title} onChange={(e) => set({ title: e.target.value })} /></label>
        <div className="grid g2" style={{ gap: 12 }}>
          <label className="field"><span>Marca</span><select className="select" value={f.brand_id} onChange={(e) => set({ brand_id: e.target.value })}>{db.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="field"><span>Origem</span><select className="select" value={f.source} onChange={(e) => set({ source: e.target.value as IdeaSource })}>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="field"><span>Pilar</span><input className="input" list="idea-pillars" value={f.pillar} onChange={(e) => set({ pillar: e.target.value })} /><datalist id="idea-pillars">{pillars.map((p) => <option key={p} value={p} />)}</datalist></label>
          <label className="field"><span>Formato</span><select className="select" value={f.format} onChange={(e) => set({ format: e.target.value })}>{FORMATS.map((x) => <option key={x}>{x}</option>)}</select></label>
        </div>
        <label className="field"><span>Link de referência</span><input className="input" placeholder="https://" value={f.link} onChange={(e) => set({ link: e.target.value })} /></label>
        <label className="field"><span>Notas</span><textarea className="textarea" value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
        <div className="row"><span className="spacer" /><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" type="submit">Guardar</button></div>
      </form>
    </Modal>
  );
}

