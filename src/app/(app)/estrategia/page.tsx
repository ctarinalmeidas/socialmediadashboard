"use client";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Pencil, Printer } from "lucide-react";
import { useStore } from "@/lib/store";
import { strategySignals, stratOf } from "@/lib/strategy";
import type { Brand } from "@/lib/types";
import { Auditoria } from "@/components/estrategia/auditoria";
import type { StepId } from "@/components/estrategia/shared";
import { StepSummary } from "@/components/estrategia/summary";
import { Publico } from "@/components/estrategia/publico";
import { Voz } from "@/components/estrategia/voz";
import { Pilares } from "@/components/estrategia/pilares";
import { StepHero } from "@/components/estrategia/hero";
import { Oportunidades } from "@/components/estrategia/oportunidades";
import { Redes } from "@/components/estrategia/redes";
import { Objetivos } from "@/components/estrategia/objetivos";
import { Adaptar } from "@/components/estrategia/adaptar";

const STEPS: { id: StepId; label: string; hint: string }[] = [
  { id: "auditoria", label: "Auditoria da marca", hint: "Diagnóstico da presença atual da marca, a partir do site, das redes e das publicações públicas." },
  { id: "publico", label: "Público-alvo", hint: "Segmentos de público por ordem de prioridade e os canais para chegar a cada um." },
  { id: "voz", label: "Tom de voz", hint: "A forma como a marca escreve: tom, traços de personalidade e vocabulário." },
  { id: "pilares", label: "Pilares de conteúdo", hint: "Os temas recorrentes da marca e o peso de cada um no calendário." },
  { id: "redes", label: "Canais e frequência de publicação", hint: "Redes sociais prioritárias, número de publicações por semana e distribuição pelos dias." },
  { id: "objetivos", label: "Objetivos e metas", hint: "Indicadores de sucesso, com o valor de partida e a meta a atingir." },
  { id: "adaptar", label: "Revisão de resultados", hint: "Recomendações de melhoria com base no calendário, nos resultados, nos concorrentes e no público." },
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
  const [editing, setEditing] = useState<Partial<Record<StepId, boolean>>>({});
  const done = useMemo<Record<StepId, boolean>>(() => {
    if (!brand) return { auditoria: false, publico: false, voz: false, pilares: false, redes: false, objetivos: false, adaptar: false };
    const st = stratOf(brand);
    return {    auditoria: !!st.audit || !!st.auditSkip,
    publico: (brand.personas ?? []).some((p) => p.name),
    voz: !!st.voice?.target?.length || !!brand.words_use,
    pilares: brand.pillars.length >= 3 && brand.pillar_details.filter((d) => brand.pillars.includes(d.name)).reduce((a, d) => a + (d.share ?? 0), 0) === 100,
    redes: (brand.channels ?? []).some((c) => c.role === "foco") && (brand.rhythm ?? []).length > 0,
    objetivos: db.goals.some((g) => g.brand_id === brand.id),
    adaptar: false,
  };
  }, [brand, db.goals]);
  // Um passo que ainda não estava feito quando se entrou fica aberto nas ferramentas até se pedir o resumo.
  useEffect(() => { if (!brand) return; setEditing((e) => (e[step] === undefined ? { ...e, [step]: !done[step] } : e)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [step, brand?.id]);
  const signals = useMemo(() => (brand ? strategySignals(brand, db).length : 0), [brand, db]);

  if (!brand) return (
    <div className="card pad col" style={{ gap: 8 }}>
      <h1 style={{ margin: 0 }}>Estratégia</h1>
      <p className="small muted" style={{ margin: 0 }}>Escolhe uma marca no menu para construir a estratégia.</p>
    </div>
  );
  const save = (b: Brand) => upsert("brands", b);

  const cur = STEPS.find((s) => s.id === step)!;
  const summary = done[step] && step !== "adaptar" && !editing[step];
  const idx = STEPS.indexOf(cur);

  return (
    <>
      <div className="page-head">
        <div><h1>Estratégia</h1></div>
        <span className="spacer" />
        <button className="btn" onClick={() => window.print()}><Printer /> Exportar PDF</button>
      </div>

      <div className="strat-layout">
        <nav className="strat-rail" aria-label="Etapas da estratégia">
          {STEPS.map((s, i) => (
            <button key={s.id} className={`rail-step ${step === s.id ? "on" : ""} ${done[s.id] ? "done" : ""}`} aria-current={step === s.id ? "step" : undefined} onClick={() => setStep(s.id)}>
              <span className="step-n" aria-hidden>{done[s.id] ? <Check size={12} /> : i + 1}</span>
              <span className="col" style={{ gap: 1, minWidth: 0 }}>
                <span className="rail-l">{s.label}</span>
                <span className="rail-s">{s.id === "adaptar" ? (signals ? `${signals} ${signals === 1 ? "recomendação" : "recomendações"} por tratar` : "Sem recomendações pendentes") : done[s.id] ? "Concluído" : "Por definir"}</span>
              </span>
            </button>
          ))}
        </nav>
        <section className="card pad strat-main" aria-labelledby="passo-h">
          <div className="strat-head">
            <div className="col" style={{ gap: 4, minWidth: 0 }}>
              <span className="strat-kicker">Etapa {idx + 1} de {STEPS.length}</span>
              <h2 id="passo-h" className="strat-title">{cur.label}</h2>
              <p className="strat-hint">{cur.hint}</p>
            </div>
            {done[step] && step !== "adaptar" && (
              summary
                ? <button className="btn" onClick={() => setEditing({ ...editing, [step]: true })}><Pencil /> Rever com dados</button>
                : <button className="btn ghost" onClick={() => setEditing({ ...editing, [step]: false })}>Ver resumo</button>
            )}
          </div>
          {summary && <StepSummary step={step} brand={brand} />}
          {!summary && (step === "publico" || step === "redes" || step === "objetivos") && <StepHero step={step} brand={brand} />}
          {!summary && step === "auditoria" && <Auditoria brand={brand} save={save} go={setStep} />}
          {!summary && step === "publico" && <Publico brand={brand} save={save} />}
          {!summary && step === "voz" && <Voz brand={brand} save={save} />}
          {!summary && step === "pilares" && <Pilares brand={brand} save={save} />}
          {!summary && step === "redes" && <Redes brand={brand} save={save} />}
          {!summary && step === "objetivos" && <Objetivos brand={brand} save={save} />}
          {step === "adaptar" && <Adaptar brand={brand} save={save} />}
          {step === "auditoria" && <div className="col">{<Oportunidades brand={brand} save={save} />}</div>}
          <div className="row strat-nav">
            {idx > 0 && <button className="btn ghost" onClick={() => setStep(STEPS[idx - 1].id)}><ArrowLeft /> Voltar a {STEPS[idx - 1].label}</button>}
            <span className="spacer" />
            {idx < STEPS.length - 1 && <button className="btn primary" onClick={() => setStep(STEPS[idx + 1].id)}>Avançar para {STEPS[idx + 1].label} <ArrowRight /></button>}
          </div>
        </section>
      </div>
    </>
  );
}
