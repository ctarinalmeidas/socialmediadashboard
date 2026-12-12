"use client";
import { useMemo, useState } from "react";
import { Target } from "lucide-react";
import { useStore } from "@/lib/store";
import { addDays, today, uid } from "@/lib/format";
import { fmt, pct } from "@/lib/metrics";
import { AMBITION, accountStats, rivalAverage } from "@/lib/strategy";
import { GOAL_KINDS, GOAL_METRICS, GoalsSection, goalStatus, useMeasured } from "../goals";
import { n1, type StepProps } from "./shared";

/** Métrica principal por objetivo de negócio (skill goals-and-kpis): uma que mexe com o negócio, não de vaidade. */
const BEST: Record<string, string[]> = {
  Notoriedade: ["reach", "views", "followers"],
  "Consideração": ["saves", "eng", "interactions"],
  "Conversão": ["clicks", "saves"],
  "Fidelização": ["interactions", "eng"],
};
const WHY: Record<string, string> = {
  reach: "Quantas pessoas viram. Bom para marcas a nascer.",
  views: "Mede vídeo. Junta com tempo de visualização quando houver.",
  followers: "Métrica de vaidade: só como secundária.",
  eng: "Taxa de interação: compara meses com alcance diferente.",
  interactions: "Gostos, comentários, guardados e partilhas.",
  saves: "Guardados: o conteúdo tem valor para voltar a ver.",
  clicks: "Cliques no link: mais perto da venda.",
  posts: "Constância antes de crescimento.",
};
const DUE = [{ d: 30, l: "1 mês" }, { d: 90, l: "3 meses" }, { d: 180, l: "6 meses" }];

/**
 * 6 Objetivos (skill goals-and-kpis): escolhe o objetivo de negócio, a métrica que o mede
 * (com o valor de agora ao lado) e a ambição. O alvo calcula-se a partir do ponto de partida real.
 */
export function Objetivos({ brand }: StepProps) {
  const { db, upsert, toast } = useStore();
  const measure = useMeasured(brand);
  const goals = db.goals.filter((g) => g.brand_id === brand.id);
  const stats = useMemo(() => accountStats(db, brand.id), [db, brand.id]);
  const own = stats.find((s) => s.kind === "marca");
  const avg = rivalAverage(stats);
  const [kind, setKind] = useState(brand.objective && GOAL_KINDS.includes(brand.objective) ? brand.objective : "Consideração");
  const [metric, setMetric] = useState(BEST[kind][0]);
  const [amb, setAmb] = useState(1);
  const [due, setDue] = useState(90);

  const now = (k: string): number | null => {
    const v = measure(k, "");
    if (v !== null) return v;
    if (k === "followers") return own?.followers ?? null;
    return null;
  };
  const base = now(metric);
  const m = GOAL_METRICS.find((x) => x.key === metric)!;
  const target = base !== null ? (m.unit === "%" ? Math.round(base * (1 + AMBITION[amb].v) * 10) / 10 : Math.ceil(base * (1 + AMBITION[amb].v))) : null;
  const show = (v: number | null) => (v === null ? "–" : m.unit === "%" ? pct(v) : fmt(v));

  const create = () => {
    upsert("goals", { id: uid("g_"), brand_id: brand.id, name: `${m.label.replace(/ \(30 dias\)/, "")}: ${AMBITION[amb].label.toLowerCase()}`, current: null, target: target ?? 0, unit: m.unit, due: addDays(today(), due), description: WHY[metric] ?? "", kind, metric, platform: "", baseline: base, created_at: new Date().toISOString() });
    toast(base === null ? "Objetivo de aprendizagem criado: o primeiro mês mede o ponto de partida." : "Objetivo criado. Aparece no relatório e na Analítica.");
  };

  const off = goals.map((g) => ({ g, s: goalStatus(g, g.metric ? measure(g.metric, g.platform ?? "") : g.current) })).filter((x) => x.s.tone === "bad" || x.s.tone === "warn");

  return (
    <div className="col" style={{ gap: 18 }}>

      <section className="strat-block">
        <div className="strat-block-h"><h3><Target size={16} aria-hidden /> Criar um objetivo</h3><span className="tiny muted">Três cliques: objetivo, métrica e ambição. O alvo sai do valor de agora.</span></div>
        <div className="col" style={{ gap: 6 }}>
          <span className="tiny muted">1. O que a marca quer</span>
          <div className="seg-btns" role="group" aria-label="Objetivo de negócio">
            {GOAL_KINDS.map((k) => <button key={k} className={`btn sm ${kind === k ? "primary" : ""}`} aria-pressed={kind === k} onClick={() => { setKind(k); setMetric(BEST[k][0]); }}>{k}</button>)}
          </div>
        </div>
        <div className="col" style={{ gap: 6 }}>
          <span className="tiny muted">2. Como se mede</span>
          <div className="metric-grid">
            {GOAL_METRICS.filter((x) => BEST[kind].includes(x.key) || x.key === "posts").map((x) => {
              const v = now(x.key);
              return (
                <button key={x.key} className={`metric ${metric === x.key ? "on" : ""}`} aria-pressed={metric === x.key} onClick={() => setMetric(x.key)}>
                  <span className="small"><b>{x.label}</b>{BEST[kind][0] === x.key && <span className="chip t-sage" style={{ marginLeft: 6 }}>recomendada</span>}</span>
                  <span className="metric-v">{v === null ? "por medir" : x.unit === "%" ? pct(v) : fmt(v)}</span>
                  <span className="tiny muted">{WHY[x.key]}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="row wrap" style={{ gap: 18, alignItems: "flex-end" }}>
          <div className="col" style={{ gap: 6 }}>
            <span className="tiny muted">3. Ambição</span>
            <div className="seg-btns" role="group" aria-label="Ambição">
              {AMBITION.map((a, i) => <button key={a.label} className={`btn sm ${amb === i ? "primary" : ""}`} aria-pressed={amb === i} onClick={() => setAmb(i)}>{a.label} {a.note}</button>)}
            </div>
          </div>
          <div className="col" style={{ gap: 6 }}>
            <span className="tiny muted">Prazo</span>
            <div className="seg-btns" role="group" aria-label="Prazo">
              {DUE.map((d) => <button key={d.d} className={`btn sm ${due === d.d ? "primary" : ""}`} aria-pressed={due === d.d} onClick={() => setDue(d.d)}>{d.l}</button>)}
            </div>
          </div>
        </div>
        <div className="goal-preview">
          <div><span className="tiny muted">Agora</span><b>{show(base)}</b></div>
          <span aria-hidden>→</span>
          <div><span className="tiny muted">Alvo</span><b>{base === null ? "medir primeiro" : show(target)}</b></div>
          <span className="small muted" style={{ flex: 1 }}>{base === null ? "Sem dados ainda: fica como objetivo de aprendizagem e o alvo define-se depois do primeiro mês." : `${AMBITION[amb].label}: ${AMBITION[amb].note} em ${DUE.find((d) => d.d === due)!.l}.`}</span>
          <button className="btn primary" onClick={create}>Criar objetivo</button>
        </div>
      </section>

      <GoalsSection brand={brand} />

    </div>
  );
}
