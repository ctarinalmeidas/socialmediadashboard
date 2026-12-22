"use client";
import { today } from "@/lib/format";
import { useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { useStore } from "@/lib/store";
import { BrandAvatar } from "./ui";

/** Primeiro ecrã: escolher a marca. Só depois aparece o painel. */
export function BrandPicker({ onPick, onNew }: { onPick: (id: string) => void; onNew: () => void }) {
  const { db } = useStore();
  const [leaving, setLeaving] = useState<string | null>(null);
  const pick = (id: string) => {
    setLeaving(id);
    setTimeout(() => onPick(id), 320);
  };
  const count = (id: string) => db.posts.filter((p) => p.brand_id === id && p.date >= today()).length;
  return (
    <div className={`picker ${leaving ? "leaving" : ""}`}>
      <div className="picker-inner">
        <div className="picker-head">
          <span className="logo-mark" style={{ width: 34, height: 34, borderRadius: 11 }} />
          <h1>Em que marca vamos trabalhar?</h1>
          <p className="muted">Escolhe uma marca para abrir o calendário, a produção e o resto.</p>
        </div>
        <div className="picker-grid">
          {db.brands.map((b, i) => (
            <button key={b.id} className={`pick ${leaving === b.id ? "chosen" : ""}`} style={{ animationDelay: `${80 + i * 60}ms`, ["--c" as string]: b.color }} onClick={() => pick(b.id)}>
              <BrandAvatar brand={b} size="lg" />
              <span className="col" style={{ gap: 2, flex: 1, minWidth: 0, textAlign: "left" }}>
                <b>{b.name}</b>
                <span className="tiny muted ellipsis">{b.placeholder ? "Marca de exemplo" : b.sector || "Ficha por preencher"}</span>
              </span>
              <span className="tiny muted">{count(b.id)} por publicar</span>
              <ArrowRight size={16} className="pick-arrow" />
            </button>
          ))}
          <button className="pick add" style={{ animationDelay: `${80 + db.brands.length * 60}ms` }} onClick={onNew}>
            <span className="avatar lg" style={{ background: "var(--track)", color: "var(--muted)" }}><Plus size={18} /></span>
            <b style={{ flex: 1, textAlign: "left" }}>Nova marca</b>
          </button>
        </div>
      </div>
    </div>
  );
}
