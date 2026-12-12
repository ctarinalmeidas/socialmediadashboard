"use client";
import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { strategySignals, stratOf } from "@/lib/strategy";
import type { Brand } from "@/lib/types";
import { goalStatus, useMeasured } from "../goals";
import { AREAS } from "./auditoria";
import { AXES } from "./voz";
import { RING } from "./pilares";
import type { StepId } from "./shared";

export type Seg = { label: string; value: number; color: string };
const GOOD = "#8fc0a0", MID = "#e8a27c", BAD = "#d98e9b", NONE = "rgba(118,118,128,.22)";
const scoreColor = (n: number) => (n >= 4 ? GOOD : n <= 2 ? BAD : MID);
const pt = (n: number, d = 1) => n.toFixed(d).replace(".", ",");

/** Anel de segmentos com texto ao centro: a mesma linguagem visual em todos os passos. */
export function Ring({ segs, size = 170, center, sub, label }: { segs: Seg[]; size?: number; center?: string; sub?: string; label: string }) {
  const total = segs.reduce((a, s) => a + s.value, 0) || 1;
  const gap = segs.length > 1 ? 0.8 : 0;
  let acc = 0;
  return (
    <svg className="ring" width={size} height={size} viewBox="0 0 42 42" role="img" aria-label={label}>
      <circle cx="21" cy="21" r="15.9" fill="none" stroke="rgba(118,118,128,.12)" strokeWidth="5.5" />
      {segs.map((s, i) => {
        const len = Math.max((s.value / total) * 100 - gap, 0.01);
        const el = <circle key={i} cx="21" cy="21" r="15.9" fill="none" stroke={s.color} strokeWidth="5.5" strokeDasharray={`${len} ${100 - len}`} strokeDashoffset={25 - acc} />;
        acc += (s.value / total) * 100;
        return el;
      })}
      {center && <text x="21" y={sub ? "21.4" : "22.6"} textAnchor="middle" fontSize="6.2" fontWeight="650" fill="#1d1d1f">{center}</text>}
      {sub && <text x="21" y="26.4" textAnchor="middle" fontSize="2.6" fill="#6e6e73">{sub}</text>}
    </svg>
  );
}

/** Linha da lista ao lado do anel: cor, nome, valor e uma linha de detalhe. */
export function HeroItem({ color, name, value, detail, children }: { color: string; name: string; value?: React.ReactNode; detail?: string; children?: React.ReactNode }) {
  return (
    <div className="hero-item">
      <span className="sw" style={{ background: color }} aria-hidden />
      <div className="col" style={{ gap: 3, minWidth: 0, flex: 1 }}>
        <span className="hero-item-h"><b>{name}</b>{value !== undefined && <span className="muted">{value}</span>}</span>
        {detail && <span className="small muted">{detail}</span>}
        {children}
      </div>
    </div>
  );
}

function Hero({ ring, children, lead }: { ring: React.ReactNode; children: React.ReactNode; lead?: string }) {
  return (
    <div className="hero">
      {lead && <p className="hero-lead">{lead}</p>}
      <div className="hero-body">
        <div className="hero-ring">{ring}</div>
        <div className="hero-list">{children}</div>
      </div>
    </div>
  );
}

/**
 * Cabeçalho visual de cada passo (anel e lista com cores), igual no resumo e por cima das ferramentas.
 * Sem dados do passo não mostra nada.
 */
export function StepHero({ step, brand }: { step: StepId; brand: Brand }) {
  const { db } = useStore();
  const st = stratOf(brand);
  const measure = useMeasured(brand);
  const signals = useMemo(() => (step === "adaptar" ? strategySignals(brand, db).filter((s) => !st.handled?.[s.id]) : []), [step, brand, db, st.handled]);

  if (step === "auditoria" && st.audit) {
    const a = st.audit;
    const avg = a.areas.reduce((x, y) => x + y.score, 0) / Math.max(a.areas.length, 1);
    return (
      <Hero lead={a.oneLiner} ring={<Ring segs={a.areas.map((x) => ({ label: AREAS[x.area]?.label ?? x.area, value: 1, color: scoreColor(x.score) }))} center={pt(avg)} sub="média de 5" label={`Nota média ${pt(avg)} de 5`} />}>
        {a.areas.map((x) => <HeroItem key={x.area} color={scoreColor(x.score)} name={AREAS[x.area]?.label ?? x.area} value={`${x.score} de 5`} detail={x.verdict} />)}
      </Hero>
    );
  }

  if (step === "publico") {
    const personas = (brand.personas ?? []).filter((p) => p.name);
    if (!personas.length) return null;
    const pr = (id: string) => st.reach?.[id]?.priority ?? "secundario";
    const COL = { primario: GOOD, secundario: MID, fora: NONE } as const;
    const W = { primario: 3, secundario: 2, fora: 1 } as const;
    const order = { primario: 0, secundario: 1, fora: 2 } as const;
    const sorted = personas.slice().sort((a, b) => order[pr(a.id)] - order[pr(b.id)]);
    const prim = personas.filter((p) => pr(p.id) === "primario").length;
    return (
      <Hero ring={<Ring segs={sorted.map((p) => ({ label: p.name, value: W[pr(p.id)], color: COL[pr(p.id)] }))} center={String(personas.length)} sub={prim ? `${prim} ${prim === 1 ? "prioritário" : "prioritários"}` : "segmentos"} label={`${personas.length} segmentos de público`} />}>
        {sorted.map((p) => {
          const where = (st.reach?.[p.id]?.where ?? []).filter((w) => w.on);
          return (
            <HeroItem key={p.id} color={COL[pr(p.id)]} name={p.name} value={pr(p.id) === "primario" ? "Prioritário" : pr(p.id) === "fora" ? "Fora por agora" : "Secundário"} detail={p.job || p.description}>
              {where.length > 0 && <span className="row wrap" style={{ gap: 4 }}>{where.slice(0, 4).map((w) => <span key={w.value} className="chip">{w.value}</span>)}</span>}
            </HeroItem>
          );
        })}
      </Hero>
    );
  }

  if (step === "voz") {
    const traits = st.traits ?? (brand.voice_traits ?? []).map((t) => ({ trait: t.trait, not: "", example: t.example }));
    const target = st.voice?.target ?? [];
    const today = st.voice?.measured.find((m) => m.kind === "marca")?.axes ?? (st.audit?.voicePosts?.length === 4 ? st.audit.voicePosts : null);
    if (!traits.length && target.length !== 4) return null;
    return (
      <div className="hero voice-hero">
        {traits.length > 0 && (
          <div className="voice-traits">
            {traits.map((t, i) => (
              <div key={t.trait} className="voice-trait" style={{ ["--c" as string]: RING[i % RING.length] }}>
                <b>{t.trait}</b>
                {t.not && <span className="small muted">{t.not}</span>}
                {t.example && <span className="small voice-ex">&ldquo;{t.example}&rdquo;</span>}
              </div>
            ))}
          </div>
        )}
        {target.length === 4 && (
          <div className="voice-scales">
            {AXES.map(([a, b], i) => (
              <div key={a} className="voice-scale">
                <span className={target[i] < 50 ? "on" : ""}>{a}</span>
                <span className="voice-track">
                  {today && <i className="now" style={{ left: `${today[i]}%` }} title={`Hoje: ${today[i]}`} />}
                  <i className="goal" style={{ left: `${target[i]}%` }} title={`Alvo: ${target[i]}`} />
                </span>
                <span className={target[i] > 50 ? "on" : ""}>{b}</span>
              </div>
            ))}
            <div className="row tiny muted" style={{ gap: 14 }}>
              <span className="legend-dot"><i className="goal" /> Tom pretendido</span>
              {today && <span className="legend-dot"><i className="now" /> Tom atual nas legendas</span>}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (step === "pilares") {
    const items = brand.pillars.map((n, i) => ({ name: n, share: brand.pillar_details.find((d) => d.name === n)?.share ?? 0, d: brand.pillar_details.find((d) => d.name === n)?.description ?? "", color: RING[i % RING.length] }));
    if (!items.length) return null;
    const total = items.reduce((a, i) => a + i.share, 0);
    return (
      <Hero ring={<Ring segs={items.map((p) => ({ label: p.name, value: p.share || 0.001, color: p.color }))} center={`${total}%`} sub={total === 100 ? `${items.length} pilares` : "a soma deve dar 100%"} label={`Divisão dos pilares: ${items.map((i) => `${i.name} ${i.share}%`).join(", ")}`} />}>
        {items.map((p) => <HeroItem key={p.name} color={p.color} name={p.name} value={`${p.share}%`} detail={p.d} />)}
      </Hero>
    );
  }

  if (step === "redes") {
    const ch = (brand.channels ?? []).filter((c) => c.role !== "fora").sort((a, b) => (a.role === "foco" ? -1 : 1) - (b.role === "foco" ? -1 : 1));
    if (!ch.length) return null;
    const total = ch.reduce((a, c) => a + (c.perWeek ?? 0), 0);
    return (
      <Hero ring={<Ring segs={ch.map((c, i) => ({ label: c.platform, value: c.perWeek || 0.001, color: RING[i % RING.length] }))} center={String(total)} sub="publicações por semana" label={`${total} publicações por semana`} />}>
        {ch.map((c, i) => (
          <HeroItem key={c.platform} color={RING[i % RING.length]} name={c.platform} value={c.perWeek ? `${c.perWeek} por semana` : "Frequência por definir"} detail={c.role === "foco" ? "Canal principal" : "Canal de manutenção"}>
            {c.why && <span className="tiny muted">{c.why}</span>}
          </HeroItem>
        ))}
      </Hero>
    );
  }

  if (step === "objetivos") {
    const goals = db.goals.filter((g) => g.brand_id === brand.id);
    if (!goals.length) return null;
    return (
      <div className="goal-rings">
        {goals.map((g) => {
          const cur = g.metric ? measure(g.metric, g.platform ?? "") : g.current;
          const base = g.baseline ?? 0;
          const pc = cur === null ? 0 : Math.max(0, Math.min(100, ((cur - base) / Math.max(g.target - base, 1)) * 100));
          const s = goalStatus(g, cur);
          const col = s.tone === "ok" ? GOOD : s.tone === "bad" ? BAD : s.tone === "warn" ? MID : NONE;
          return (
            <article key={g.id} className="goal-ring">
              <Ring size={112} segs={[{ label: "feito", value: pc || 0.001, color: col }, { label: "falta", value: 100 - pc, color: "transparent" }]} center={cur === null ? "–" : `${Math.round(pc)}%`} label={`${g.name}: ${s.label}`} />
              <div className="col" style={{ gap: 3, minWidth: 0 }}>
                <span className="sum-h">{g.kind || "Objetivo"}</span>
                <b>{g.name}</b>
                <span className="small muted">{cur === null ? "Por medir" : `${cur.toLocaleString("pt-PT")} de ${g.target.toLocaleString("pt-PT")}`}{g.unit ? ` ${g.unit}` : ""}{g.due ? `, até ${new Date(g.due).toLocaleDateString("pt-PT")}` : ""}</span>
                <span className="chip" style={{ alignSelf: "flex-start" }}>{s.label}</span>
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  if (step === "adaptar") {
    const by = new Map<string, number>();
    signals.forEach((s) => by.set(s.source, (by.get(s.source) ?? 0) + 1));
    const segs = [...by.entries()].map(([k, v], i) => ({ label: k, value: v, color: RING[i % RING.length] }));
    return (
      <Hero ring={<Ring segs={segs.length ? segs : [{ label: "", value: 1, color: GOOD }]} center={String(signals.length)} sub={signals.length === 1 ? "sinal por tratar" : "sinais por tratar"} label={`${signals.length} sinais por tratar`} />}>
        {segs.length ? segs.map((s) => <HeroItem key={s.label} color={s.color} name={s.label} value={s.value} detail={`${s.value === 1 ? "Sinal" : "Sinais"} com origem em ${s.label.toLowerCase()}`} />)
          : <HeroItem color={GOOD} name="Estratégia em dia" detail="Não há sinais por tratar a partir do calendário, dos resultados, dos concorrentes ou do público." />}
      </Hero>
    );
  }
  return null;
}
