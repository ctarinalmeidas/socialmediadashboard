"use client";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import type { Audit, AuditAreaId, AuditChange } from "@/lib/types";
import type { StepId } from "./shared";

export const AREAS: Record<AuditAreaId, { label: string; step: StepId; stepLabel: string }> = {
  perfil: { label: "Perfil e biografia", step: "objetivos", stepLabel: "Objetivos e metas" },
  voz: { label: "Tom de voz", step: "voz", stepLabel: "Tom de voz" },
  publico: { label: "Público-alvo", step: "publico", stepLabel: "Público-alvo" },
  pilares: { label: "Pilares de conteúdo", step: "pilares", stepLabel: "Pilares de conteúdo" },
  formatos: { label: "Formatos e canais", step: "tipo", stepLabel: "Tipo de conteúdo" },
  conversao: { label: "Conversão", step: "objetivos", stepLabel: "Objetivos e metas" },
};
const LEVEL = { baixo: 1, medio: 2, alto: 3 } as const;
const quadrant = (c: AuditChange) => (LEVEL[c.impact] >= 2 && LEVEL[c.effort] <= 1 ? "Ganho rápido" : LEVEL[c.impact] >= 2 ? "Projeto" : LEVEL[c.effort] <= 1 ? "Se houver tempo" : "Não compensa");

/** Mudanças propostas: impacto vs. esforço; cada uma aceita-se, adia-se ou marca-se como feita. */
export function ChangesBoard({ audit, decisions, decide, go }: { audit: Audit; decisions: Record<string, string>; decide: (id: string, v: "aceite" | "depois" | "feito") => void; go?: (s: StepId) => void }) {
  const [only, setOnly] = useState<AuditAreaId | "">("");
  const list = audit.changes.filter((c) => !only || c.area === only)
    .sort((a, b) => LEVEL[b.impact] - LEVEL[a.impact] || LEVEL[a.effort] - LEVEL[b.effort]);
  const counts = { aceite: 0, feito: 0, depois: 0 } as Record<string, number>;
  for (const v of Object.values(decisions)) if (v) counts[v] = (counts[v] ?? 0) + 1;
  return (
    <section className="strat-block">
      <div className="strat-block-h">
        <h3>Mudanças recomendadas</h3>
        <span className="tiny muted">{counts.aceite} aceites · {counts.feito} feitas · {counts.depois} para depois</span>
        <span className="spacer" />
        <div className="seg-btns" role="group" aria-label="Filtrar por área">
          <button className={`btn sm ${!only ? "primary" : ""}`} aria-pressed={!only} onClick={() => setOnly("")}>Todas</button>
          {(Object.keys(AREAS) as AuditAreaId[]).filter((k) => audit.changes.some((c) => c.area === k)).map((k) => (
            <button key={k} className={`btn sm ${only === k ? "primary" : ""}`} aria-pressed={only === k} onClick={() => setOnly(k)}>{AREAS[k].label}</button>
          ))}
        </div>
      </div>
      <div className="change-list">
        {list.map((c) => {
          const d = decisions[c.id];
          return (
            <article key={c.id} className={`change ${d ? `is-${d}` : ""}`}>
              <div className="change-tag">
                <span className={`chip ${quadrant(c) === "Ganho rápido" ? "t-sage" : quadrant(c) === "Projeto" ? "t-sky" : "t-sand"}`}>{quadrant(c)}</span>
                <span className="tiny muted">impacto {c.impact === "medio" ? "médio" : c.impact} · esforço {c.effort === "medio" ? "médio" : c.effort}</span>
              </div>
              <div className="col" style={{ gap: 4, minWidth: 0 }}>
                <b className="small">{c.change}</b>
                <span className="small muted">{c.why}</span>
                <span className="small"><b>Primeiro passo:</b> {c.how}</span>
              </div>
              <div className="change-act">
                <span className="tiny muted">{AREAS[c.area]?.label}</span>
                <div className="seg-btns" role="group" aria-label="Decisão">
                  <button className={`btn sm ${d === "aceite" ? "primary" : ""}`} aria-pressed={d === "aceite"} onClick={() => decide(c.id, "aceite")}>Aceitar</button>
                  <button className={`btn sm ${d === "feito" ? "primary" : ""}`} aria-pressed={d === "feito"} onClick={() => decide(c.id, "feito")}>Feito</button>
                  <button className={`btn sm ${d === "depois" ? "primary" : ""}`} aria-pressed={d === "depois"} onClick={() => decide(c.id, "depois")}>Depois</button>
                </div>
                {d === "aceite" && go && <button className="btn ghost sm" onClick={() => go(AREAS[c.area].step)}>Abrir {AREAS[c.area].stepLabel} <ArrowRight /></button>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
