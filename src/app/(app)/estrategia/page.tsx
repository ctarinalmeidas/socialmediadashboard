"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, Printer } from "lucide-react";
import { useStore } from "@/lib/store";
import { strategySignals, stratOf } from "@/lib/strategy";
import type { Brand } from "@/lib/types";
import { Auditoria, AREAS } from "@/components/estrategia/auditoria";
import type { StepId } from "@/components/estrategia/shared";
import { Publico } from "@/components/estrategia/publico";
import { Voz, AXES } from "@/components/estrategia/voz";
import { Pilares, PillarRing } from "@/components/estrategia/pilares";
import { Redes } from "@/components/estrategia/redes";
import { Objetivos } from "@/components/estrategia/objetivos";
import { Adaptar } from "@/components/estrategia/adaptar";

const STEPS: { id: StepId; label: string }[] = [
  { id: "auditoria", label: "Auditoria" },
  { id: "publico", label: "Público" },
  { id: "voz", label: "Voz" },
  { id: "pilares", label: "Pilares" },
  { id: "redes", label: "Redes e ritmo" },
  { id: "objetivos", label: "Objetivos" },
  { id: "adaptar", label: "Adaptar" },
];
/** Links antigos: ?passo=diagnostico passa a auditoria. */
const ALIAS: Record<string, StepId> = { diagnostico: "auditoria" };

/**
 * Página Estratégia: começa pela auditoria da marca (links do site e das redes, dados públicos)
 * e constrói-se cada parte a partir dela: público, voz, pilares, redes e ritmo, objetivos, adaptar.
 */
export default function StrategyPage() {
  const { brand, db, upsert } = useStore();
  const [step, setStepState] = useState<StepId>("auditoria");
  const setStep = (s: StepId) => { setStepState(s); const u = new URL(location.href); u.searchParams.set("passo", s); history.replaceState(null, "", u); window.scrollTo({ top: 0, behavior: "smooth" }); };
  useEffect(() => {
    const read = () => { const raw = new URLSearchParams(location.search).get("passo") ?? ""; const p = ALIAS[raw] ?? raw; if (STEPS.some((s) => s.id === p)) setStepState(p as StepId); };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const signals = useMemo(() => (brand ? strategySignals(brand, db).length : 0), [brand, db]);

  if (!brand) return (
    <div className="card pad col" style={{ gap: 8 }}>
      <h1 style={{ margin: 0 }}>Estratégia</h1>
      <p className="small muted" style={{ margin: 0 }}>Escolhe uma marca no menu para construir a estratégia.</p>
    </div>
  );
  const save = (b: Brand) => upsert("brands", b);
  const st = stratOf(brand);
  const done: Record<StepId, boolean> = {
    auditoria: !!st.audit,
    publico: (brand.personas ?? []).some((p) => p.name),
    voz: !!st.voice?.target?.length || !!brand.words_use,
    pilares: brand.pillars.length >= 3 && brand.pillar_details.filter((d) => brand.pillars.includes(d.name)).reduce((a, d) => a + (d.share ?? 0), 0) === 100,
    redes: (brand.channels ?? []).some((c) => c.role === "foco") && (brand.rhythm ?? []).length > 0,
    objetivos: db.goals.some((g) => g.brand_id === brand.id),
    adaptar: false,
  };
  const cur = STEPS.find((s) => s.id === step)!;
  const idx = STEPS.indexOf(cur);

  return (
    <>
      <div className="page-head">
        <div><h1>Estratégia</h1></div>
        <span className="spacer" />
        <button className="btn" onClick={() => window.print()}><Printer /> Exportar PDF</button>
      </div>

      <nav className="strat-steps" aria-label="Passos da estratégia">
        {STEPS.map((s, i) => (
          <button key={s.id} className={`strat-step ${step === s.id ? "on" : ""} ${done[s.id] ? "done" : ""}`} aria-current={step === s.id ? "step" : undefined} onClick={() => setStep(s.id)}>
            <span className="tiny">{s.id === "adaptar" ? (signals ? `${signals} sinais` : "Em dia") : done[s.id] ? <><Check size={11} aria-hidden /> Feito</> : `Passo ${i + 1}`}</span>
            <b>{s.label}</b>
          </button>
        ))}
      </nav>

      <div className="strat-layout">
        <section className="card pad strat-main" aria-labelledby="passo-h">
          <h2 id="passo-h" className="strat-title">{cur.label}</h2>
          {step === "auditoria" && <Auditoria brand={brand} save={save} go={setStep} />}
          {step === "publico" && <Publico brand={brand} save={save} />}
          {step === "voz" && <Voz brand={brand} save={save} />}
          {step === "pilares" && <Pilares brand={brand} save={save} />}
          {step === "redes" && <Redes brand={brand} save={save} />}
          {step === "objetivos" && <Objetivos brand={brand} save={save} />}
          {step === "adaptar" && <Adaptar brand={brand} save={save} />}
          <div className="row strat-nav">
            {idx > 0 && <button className="btn" onClick={() => setStep(STEPS[idx - 1].id)}>← {STEPS[idx - 1].label}</button>}
            <span className="spacer" />
            {idx < STEPS.length - 1 && <button className="btn primary" onClick={() => setStep(STEPS[idx + 1].id)}>{STEPS[idx + 1].label} →</button>}
          </div>
        </section>
        <OnePage brand={brand} go={setStep} signals={signals} />
      </div>
    </>
  );
}

/** A estratégia numa página: o resumo que se vai construindo, sempre à vista. */
function OnePage({ brand, go, signals }: { brand: Brand; go: (s: StepId) => void; signals: number }) {
  const { db } = useStore();
  const st = stratOf(brand);
  const personas = (brand.personas ?? []).filter((p) => p.name);
  const voice = st.voice;
  const pillars = brand.pillars.map((n) => ({ name: n, share: brand.pillar_details.find((d) => d.name === n)?.share ?? 0 }));
  const ch = (brand.channels ?? []).filter((c) => c.role !== "fora");
  const goals = db.goals.filter((g) => g.brand_id === brand.id);
  const attack = Object.entries(st.stance ?? {}).filter(([, v]) => v === "atacar").map(([k]) => k);
  const Sec = ({ s, label, children }: { s: StepId; label: string; children: React.ReactNode }) => (
    <button className="one-sec" onClick={() => go(s)}><span className="one-h">{label}</span>{children}</button>
  );
  const empty = <span className="tiny faint">por decidir</span>;
  return (
    <aside className="card pad one-page" aria-label="A estratégia numa página">
      <h2 style={{ margin: 0, fontSize: 17 }}>A estratégia numa página</h2>
      {brand.profile?.oneLiner && <p className="one-liner">&ldquo;{brand.profile.oneLiner}&rdquo;</p>}
      {st.audit && <Sec s="auditoria" label="Auditoria"><span className="row wrap" style={{ gap: 6 }}>{st.audit.areas.map((a) => <span key={a.area} className={`chip ${a.score >= 4 ? "t-sage" : a.score <= 2 ? "t-rose" : ""}`}>{AREAS[a.area]?.label ?? a.area} {a.score}/5</span>)}</span>{Object.values(st.changes ?? {}).filter((v) => v === "aceite").length > 0 && <span className="tiny muted">{((n) => `${n} ${n === 1 ? "mudança aceite" : "mudanças aceites"} por fazer`)(Object.values(st.changes ?? {}).filter((v) => v === "aceite").length)}</span>}</Sec>}
      <Sec s="auditoria" label="Onde atacar">{attack.length ? <span className="row wrap" style={{ gap: 4 }}>{attack.map((a) => <span key={a} className="chip t-sage">{a}</span>)}</span> : empty}</Sec>
      <Sec s="publico" label="Público">{personas.length ? <span className="row wrap" style={{ gap: 4 }}>{personas.map((p) => <span key={p.id} className="chip">{p.name}</span>)}</span> : empty}</Sec>
      <Sec s="voz" label="Voz">
        {voice?.target?.length ? (
          <span className="col" style={{ gap: 6, width: "100%" }}>
            {AXES.map(([a, b], i) => (
              <span key={a} className="mini-axis"><span>{a}</span><span className="mini-track"><i style={{ left: `${voice.target[i]}%` }} /></span><span>{b}</span></span>
            ))}
          </span>
        ) : empty}
      </Sec>
      <Sec s="pilares" label="Pilares">
        {pillars.length ? (
          <span className="row" style={{ gap: 10 }}><PillarRing items={pillars} size={84} /><span className="col" style={{ gap: 2 }}>{pillars.map((p) => <span key={p.name} className="tiny">{p.name} {p.share}%</span>)}</span></span>
        ) : empty}
      </Sec>
      <Sec s="redes" label="Redes e ritmo">{ch.length ? <span className="small">{ch.map((c) => `${c.platform} ${c.role}${c.perWeek ? ` ${c.perWeek}×` : ""}`).join(" · ")}</span> : empty}</Sec>
      <Sec s="objetivos" label="Objetivos">{goals.length ? <span className="small">{goals.map((g) => g.name).join(" · ")}</span> : empty}</Sec>
      <button className={`one-signals ${signals ? "has" : ""}`} onClick={() => go("adaptar")}>{signals ? <><b>{signals}</b> {signals === 1 ? "sinal por tratar" : "sinais por tratar"}</> : "Sem sinais por tratar"}</button>
      <Link href="/calendario?planear=1" className="btn primary" style={{ justifyContent: "center" }}>Planear o mês com esta estratégia</Link>
    </aside>
  );
}
