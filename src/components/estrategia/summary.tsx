"use client";
import { useStore } from "@/lib/store";
import { stratOf } from "@/lib/strategy";
import type { Brand } from "@/lib/types";
import { PlatformIcon } from "../platform-icon";
import { AREAS } from "./auditoria";
import { AXES } from "./voz";
import { PillarRing, RING } from "./pilares";
import { Score, type StepId } from "./shared";

const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const tone = (v: number) => { const i = Math.round(v); return i; };

/**
 * Vista de resumo de um passo já decidido: o que a marca tem hoje, limpo e sem ferramentas.
 * As ferramentas abrem com "Rever com dados".
 */
export function StepSummary({ step, brand }: { step: StepId; brand: Brand }) {
  const { db } = useStore();
  const st = stratOf(brand);

  if (step === "auditoria") {
    if (!st.audit) return <p className="sum-lead">Auditoria dispensada: esta marca já chegou com estratégia definida.</p>;
    const a = st.audit;
    const avg = a.areas.reduce((x, y) => x + y.score, 0) / Math.max(a.areas.length, 1);
    const accepted = a.changes.filter((c) => st.changes?.[c.id] === "aceite");
    return (
      <div className="sum">
        <div className="sum-hero">
          <div className="audit-total"><b>{avg.toFixed(1).replace(".", ",")}</b><span className="tiny muted">de 5</span></div>
          <p className="sum-lead">{a.oneLiner}</p>
        </div>
        <div className="sum-areas">
          {a.areas.map((x) => <div key={x.area} className="sum-area"><span className="small">{AREAS[x.area]?.label}</span><Score n={x.score} /></div>)}
        </div>
        {accepted.length > 0 && (
          <div className="sum-list">
            <span className="sum-h">Mudanças aceites por fazer</span>
            {accepted.map((c) => <div key={c.id} className="sum-row"><b className="small">{c.change}</b><span className="tiny muted">{c.how}</span></div>)}
          </div>
        )}
      </div>
    );
  }

  if (step === "publico") {
    const personas = (brand.personas ?? []).filter((p) => p.name);
    const order = { primario: 0, secundario: 1, fora: 2 } as const;
    const sorted = personas.slice().sort((a, b) => order[st.reach?.[a.id]?.priority ?? "secundario"] - order[st.reach?.[b.id]?.priority ?? "secundario"]);
    return (
      <div className="sum-cards">
        {sorted.map((p) => {
          const r = st.reach?.[p.id];
          const where = (r?.where ?? []).filter((w) => w.on);
          return (
            <article key={p.id} className={`sum-card pr-${r?.priority ?? "secundario"}`}>
              <span className="sum-h">{r?.priority === "primario" ? "Primário" : r?.priority === "fora" ? "Fora por agora" : "Secundário"}</span>
              <b>{p.name}</b>
              <span className="small muted">{p.job || p.description}</span>
              {where.length > 0 && <div className="row wrap" style={{ gap: 4 }}>{where.slice(0, 5).map((w) => <span key={w.value} className="chip">{w.value}</span>)}</div>}
            </article>
          );
        })}
      </div>
    );
  }

  if (step === "voz") {
    const traits = st.traits ?? (brand.voice_traits ?? []).map((t) => ({ trait: t.trait, not: "", example: t.example }));
    const target = st.voice?.target ?? [];
    const words = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
    return (
      <div className="sum">
        {traits.length > 0 && (
          <div className="sum-traits">
            {traits.map((t) => <div key={t.trait} className="sum-trait"><b>{t.trait}</b>{t.not && <span className="small muted">{t.not}</span>}{t.example && <span className="small">&ldquo;{t.example}&rdquo;</span>}</div>)}
          </div>
        )}
        {target.length === 4 && (
          <div className="sum-axes">
            {AXES.map(([a, b], i) => (
              <div key={a} className="mini-axis"><span>{a}</span><span className="mini-track"><i style={{ left: `${tone(target[i])}%` }} /></span><span>{b}</span></div>
            ))}
          </div>
        )}
        {(brand.words_use || brand.words_avoid) && (
          <div className="row wrap" style={{ gap: 6 }}>
            {words(brand.words_use).map((w) => <span key={"u" + w} className="chip t-sage">{w}</span>)}
            {words(brand.words_avoid).map((w) => <span key={"a" + w} className="chip t-rose"><s>{w}</s></span>)}
          </div>
        )}
      </div>
    );
  }

  if (step === "pilares") {
    const items = brand.pillars.map((n) => ({ name: n, share: brand.pillar_details.find((d) => d.name === n)?.share ?? 0, d: brand.pillar_details.find((d) => d.name === n)?.description ?? "" }));
    return (
      <div className="sum-ring">
        <PillarRing items={items} size={170} />
        <div className="col" style={{ gap: 12, flex: 1, minWidth: 0 }}>
          {items.map((p, i) => (
            <div key={p.name} className="sum-pillar">
              <span className="sw" style={{ background: RING[i % RING.length] }} aria-hidden />
              <div className="col" style={{ gap: 2, minWidth: 0 }}><span><b>{p.name}</b> <span className="muted">{p.share}%</span></span>{p.d && <span className="small muted">{p.d}</span>}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (step === "redes") {
    const ch = (brand.channels ?? []).filter((c) => c.role !== "fora").sort((a, b) => (a.role === "foco" ? -1 : 1) - (b.role === "foco" ? -1 : 1));
    const rhythm = brand.rhythm ?? [];
    const total = ch.reduce((a, c) => a + (c.perWeek ?? 0), 0);
    return (
      <div className="sum">
        <div className="sum-nets">
          {ch.map((c) => (
            <div key={c.platform} className={`sum-net ${c.role}`}>
              <PlatformIcon name={c.platform} size={18} />
              <b>{c.platform}</b>
              <span className="tiny muted">{c.role === "foco" ? "Aposta principal" : "Manter"}</span>
              <span className="sum-big">{c.perWeek ?? "–"}<span className="tiny muted"> por semana</span></span>
            </div>
          ))}
          <div className="sum-net total"><span className="tiny muted">Total</span><span className="sum-big">{total}<span className="tiny muted"> por semana</span></span></div>
        </div>
        {rhythm.length > 0 && (
          <div className="sum-week">
            {DAYS.map((d, i) => (
              <div key={d} className="sum-day">
                <span className="tiny muted">{d}</span>
                {rhythm.filter((r) => r.day === i).map((r) => <span key={r.id} className="sum-slot"><b className="tiny">{r.pillar}</b><span className="tiny muted">{r.format} · {r.platform}</span></span>)}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (step === "objetivos") {
    const goals = db.goals.filter((g) => g.brand_id === brand.id);
    return (
      <div className="sum-cards">
        {goals.map((g) => (
          <article key={g.id} className="sum-card">
            <span className="sum-h">{g.kind || "Objetivo"}</span>
            <b>{g.name}</b>
            <span className="small muted">Alvo {g.target.toLocaleString("pt-PT")}{g.unit ? ` ${g.unit}` : ""}{g.due ? ` até ${g.due}` : ""}</span>
          </article>
        ))}
      </div>
    );
  }
  return null;
}
