"use client";
import { stratOf } from "@/lib/strategy";
import type { Brand } from "@/lib/types";
import { StepHero } from "./hero";
import type { StepId } from "./shared";

const DAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

/**
 * Vista de resumo de um passo já decidido: o anel e a lista do passo, e o pouco que falta ver.
 * As ferramentas abrem com "Rever com dados".
 */
export function StepSummary({ step, brand }: { step: StepId; brand: Brand }) {
  const st = stratOf(brand);
  const hero = <StepHero step={step} brand={brand} />;

  if (step === "auditoria") {
    if (!st.audit) return <p className="hero-lead">Auditoria dispensada: esta marca já chegou com estratégia definida.</p>;
    const accepted = st.audit.changes.filter((c) => st.changes?.[c.id] === "aceite");
    return (
      <div className="sum">
        {hero}
        {accepted.length > 0 && (
          <div className="sum-list">
            <span className="sum-h">Mudanças aceites por concretizar</span>
            {accepted.map((c) => <div key={c.id} className="sum-row"><b className="small">{c.change}</b><span className="tiny muted">{c.how}</span></div>)}
          </div>
        )}
      </div>
    );
  }

  if (step === "voz") {
    const words = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
    return (
      <div className="sum">
        {hero}
        {(brand.words_use || brand.words_avoid) && (
          <div className="col" style={{ gap: 8 }}>
            <span className="sum-h">Palavras a usar e a evitar</span>
            <div className="row wrap" style={{ gap: 6 }}>
              {words(brand.words_use).map((w) => <span key={"u" + w} className="chip t-sage">{w}</span>)}
              {words(brand.words_avoid).map((w) => <span key={"a" + w} className="chip t-rose"><s>{w}</s></span>)}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (step === "redes") {
    const rhythm = brand.rhythm ?? [];
    return (
      <div className="sum">
        {hero}
        {rhythm.length > 0 && (
          <div className="col" style={{ gap: 8 }}>
            <span className="sum-h">Semana-tipo</span>
            <div className="sum-week">
              {DAYS.map((d, i) => (
                <div key={d} className="sum-day">
                  <span className="tiny muted">{d}</span>
                  {rhythm.filter((r) => r.day === i).map((r) => <span key={r.id} className="sum-slot"><b className="tiny">{r.pillar}</b><span className="tiny muted">{r.format}, {r.platform}</span></span>)}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }
  return <div className="sum">{hero}</div>;
}
