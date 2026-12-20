"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, FlaskConical, RotateCcw, Sparkles, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { isLive } from "@/lib/api-client";
import { buildEvidence } from "@/lib/evidence";
import { addDays, today, uid } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { pillarHealth, strategySignals, stratOf, HEALTH, type StratSignal } from "@/lib/strategy";
import type { Brand } from "@/lib/types";
import { ToolStatus } from "../tool-ui";
import { goalStatus, useMeasured } from "../goals";
import { NeedData, x1, saveStrat, type StepProps } from "./shared";

type Sug = { area: string; title: string; evidence: string; change: string; confidence: string; action: { kind: string; pillar: string; share: number; text: string } };
type TuneOut = { summary: string; working: { title: string; evidence: string }[]; notWorking: { title: string; evidence: string }[]; suggestions: Sug[]; test: { hypothesis: string; variable: string; how: string; measure: string } };
const goLabel = (href: string) => href.startsWith("/calendario") ? "Ver no calendário" : href.startsWith("/analitica") ? "Ver na Analítica" : href.startsWith("/concorrentes") ? "Ver concorrentes" : href.includes("passo=voz") ? "Rever o tom de voz" : href.includes("passo=publico") ? "Rever o público-alvo" : href.includes("passo=pilares") ? "Rever os pilares" : "Abrir";
const SOURCES = ["Todos", "Analítica", "Calendário", "Concorrentes", "Público", "Análise"] as const;

/** Muda a percentagem de um pilar e reparte a diferença pelos outros, para o total continuar a 100. */
export function setShare(brand: Brand, pillar: string, value: number): Brand {
  const det = brand.pillars.map((n) => brand.pillar_details.find((d) => d.name === n) ?? { name: n, description: "", share: null, examples: "" });
  const others = det.filter((d) => d.name !== pillar);
  const rest = others.reduce((a, d) => a + (d.share ?? 0), 0);
  const left = 100 - value;
  const next = det.map((d) => (d.name === pillar ? { ...d, share: value } : { ...d, share: rest ? Math.round(((d.share ?? 0) / rest) * left) : Math.round(left / Math.max(others.length, 1)) }));
  const diff = 100 - next.reduce((a, d) => a + (d.share ?? 0), 0);
  const fix = next.find((d) => d.name !== pillar);
  if (fix) fix.share = (fix.share ?? 0) + diff;
  return { ...brand, pillar_details: [...next, ...brand.pillar_details.filter((d) => !brand.pillars.includes(d.name))] };
}

/**
 * 7 Adaptar (skills analytics, ab-testing, content-audit): todas as semanas, sinais tirados do calendário,
 * da analítica, dos concorrentes e do público. Cada sinal traz a evidência e uma ação: Aplicar mexe na
 * estratégia ou no calendário, Testar cria duas publicações A/B, Ignorar tira-o da lista.
 */
export function Adaptar({ brand, save }: StepProps) {
  const { db, upsert, toast } = useStore();
  const router = useRouter();
  const health = useMemo(() => pillarHealth(brand, db.posts), [brand, db.posts]);
  const measure = useMeasured(brand);
  const ev = useMemo(() => buildEvidence(db, brand), [db, brand]);
  const t = useTool<TuneOut>("afinar");
  const savedTune = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "afinar").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const tune = t.data ?? (savedTune?.data as unknown as TuneOut | undefined);
  const handled = stratOf(brand).handled ?? {};
  const [src, setSrc] = useState<(typeof SOURCES)[number]>("Todos");

  const goalSignals: StratSignal[] = db.goals.filter((g) => g.brand_id === brand.id).map((g) => ({ g, s: goalStatus(g, g.metric ? measure(g.metric, g.platform ?? "") : g.current) }))
    .filter((x) => x.s.tone === "bad" || x.s.tone === "warn")
    .map(({ g, s }) => ({ id: `goal-${g.id}-${today().slice(0, 7)}`, source: "Analítica", title: `${g.name}: ${s.label.toLowerCase()}`, evidence: `Alvo ${g.target} ${g.unit} até ${g.due}.`, proposal: "Ver na Analítica que publicações puxam este número e reforçar esse pilar.", impact: "Analítica, Pilares", action: { kind: "go", href: "/analitica" } }));
  const claudeSignals: StratSignal[] = (tune?.suggestions ?? []).map((s, i) => ({
    id: `claude-${savedTune?.id ?? "novo"}-${i}`, source: "Análise", title: s.title, evidence: s.evidence, proposal: s.change, impact: s.area,
    action: s.action.kind === "percentagem_pilar" && brand.pillars.includes(s.action.pillar) ? { kind: "share", pillar: s.action.pillar, value: s.action.share } : { kind: "go", href: "/estrategia?passo=" + (s.area === "voz" || s.area === "copy" || s.area === "posicionamento" ? "voz" : s.area === "publico" ? "publico" : s.area === "redes" || s.area === "ritmo" || s.area === "formatos" ? "pilares" : "pilares") },
  }));
  const all = [...strategySignals(brand, db), ...goalSignals, ...claudeSignals].filter((s) => !handled[s.id]);
  const shown = all.filter((s) => src === "Todos" || s.source === src);

  const mark = (id: string, v: "apply" | "test" | "skip") => saveStrat(brand, save, { handled: { ...handled, [id]: v } });
  const makeTest = async (s: StratSignal) => {
    const a = s.action.kind === "test" ? s.action : { kind: "test" as const, title: `Teste: ${s.title}`, a: "Versão A", b: "Versão B", pillar: brand.pillars[0] ?? "" };
    const d1 = addDays(today(), 3), d2 = addDays(today(), 10);
    for (const [d, v] of [[d1, a.a], [d2, a.b]] as const) {
      const p = emptyPost(uid("p_"), brand.id, d);
      await upsert("posts", { ...p, title: `${a.title} · ${v}`, pillar: a.pillar, concept: `Teste A/B a partir de: ${s.title}\nMuda só uma coisa: ${v}.\nEvidência: ${s.evidence}`, objective: "Teste" });
    }
    mark(s.id, "test");
    toast("Duas publicações de teste criadas no calendário.");
  };
  const apply = async (s: StratSignal) => {
    const a = s.action;
    if (a.kind === "share") { save({ ...setShare(brand, a.pillar, a.value), strat: { ...stratOf(brand), handled: { ...handled, [s.id]: "apply" } } }); toast(`${a.pillar} passa a ${a.value}%. O Gerar calendário já usa a nova divisão.`); return; }
    if (a.kind === "test") return makeTest(s);
    if (a.kind === "idea") { await upsert("ideas", { id: uid("id"), brand_id: brand.id, title: a.title, source: "Comentários", pillar: a.pillar, format: "", link: a.link, notes: s.evidence, used: false, created_at: new Date().toISOString(), stage: "ideia" }); mark(s.id, "apply"); toast("Ideia criada no banco de ideias."); return; }
    mark(s.id, "apply");
    router.push(a.href);
  };
  const runClaude = async () => {
    const r = await t.run({ brand, evidence: ev.text });
    if (r) upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "afinar", data: r as unknown as never, sources: [], created_at: new Date().toISOString() });
  };
  // Recomendações refeitas sozinhas quando têm mais de uma semana (uma vez por sessão).
  const stale = !savedTune || Date.now() - new Date(savedTune.created_at).getTime() > 7 * 86400000;
  useEffect(() => {
    const flag = `smd-afinar-${brand.id}`;
    if (!stale || !isLive || t.busy || !ev.counts.public || sessionStorage.getItem(flag)) return;
    sessionStorage.setItem(flag, "1");
    void runClaude();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale, ev.counts.public]);

  const off = health.filter((h) => h.state !== "ok" && h.state !== "sem-dados");
  const best = health.filter((h) => h.result !== null).sort((a, b) => (b.result ?? 0) - (a.result ?? 0))[0];

  return (
    <div className="col" style={{ gap: 18 }}>

      <section className="strat-block">
        <div className="strat-block-h"><h3>Desempenho de cada pilar face ao plano</h3><span className="tiny muted">Barra: peso no calendário dos próximos 30 dias. Traço: a meta. Resultado: mediana de interações face à da marca (90 dias).</span></div>
        {!health.length ? <NeedData text="Sem pilares definidos." href="/estrategia?passo=pilares" cta="Escolher pilares" /> : (
          <div className="health">
            {health.map((h) => (
              <div key={h.name} className="health-row">
                <b className="small">{h.name}</b>
                <span className="health-track" aria-label={`${h.name}: ${h.plannedShare === null ? "sem plano" : Math.round(h.plannedShare) + "% no plano"}, meta ${h.target ?? "–"}%`}>
                  <i style={{ width: `${Math.min(h.plannedShare ?? 0, 100)}%` }} />
                  {h.target !== null && <em style={{ left: `${Math.min(h.target, 100)}%` }} />}
                </span>
                <span className="small">{h.plannedShare === null ? "–" : `${Math.round(h.plannedShare)}%`} <span className="muted">/ {h.target ?? "–"}%</span></span>
                <span className="small">{x1(h.result)}</span>
                <span className={`chip ${HEALTH[h.state].tone}`}>{HEALTH[h.state].label}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="strat-block">
        <div className="strat-block-h">
          <h3>Recomendações por tratar</h3><span className="tiny muted">{all.length} {all.length === 1 ? "recomendação" : "recomendações"}</span>
          {savedTune && <span className="tiny muted">· análise de {savedTune.created_at.slice(0, 10)}, refeita todas as semanas</span>}
        </div>
        <ToolStatus t={t} busyText="A ler resultados, respostas do cliente e concorrentes. Demora 1 a 2 minutos." />
        <div className="seg-btns" role="group" aria-label="Filtrar sinais">
          {SOURCES.map((x) => <button key={x} className={`btn sm ${src === x ? "primary" : ""}`} aria-pressed={src === x} onClick={() => setSrc(x)}>{x}{x !== "Todos" ? ` ${all.filter((s) => s.source === x).length}` : ""}</button>)}
        </div>
        {!shown.length ? <NeedData text={all.length ? "Nada nesta fonte." : "Sem sinais por tratar. Aparecem quando o calendário, os resultados ou os concorrentes mostrarem algo fora do sítio."} /> : (
          <div className="signal-grid">
            {shown.map((s) => (
              <article key={s.id} className="signal">
                <div className="row" style={{ gap: 6 }}><span className={`src src-${s.source}`}>{s.source}</span></div>
                <h4>{s.title}</h4>
                <p className="ev small"><b>Evidência:</b> {s.evidence}</p>
                <p className="small" style={{ margin: 0 }}><b>Proposta:</b> {s.proposal}</p>
                <div className="row wrap" style={{ gap: 6, marginTop: "auto" }}>
                  <button className="btn primary sm" onClick={() => apply(s)}>{s.action.kind === "go" ? <>{goLabel(s.action.href)} <ArrowRight /></> : s.action.kind === "test" ? <><FlaskConical /> Criar teste A/B</> : <><Check /> Aplicar</>}</button>
                  {s.action.kind !== "test" && <button className="btn sm" onClick={() => makeTest(s)}><FlaskConical /> Criar teste A/B</button>}
                  <button className="btn ghost sm" onClick={() => mark(s.id, "skip")}><X /> Ignorar</button>
                </div>
              </article>
            ))}
          </div>
        )}
        {Object.keys(handled).length > 0 && <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => saveStrat(brand, save, { handled: {} })}><RotateCcw /> Voltar a mostrar os {Object.keys(handled).length} tratados</button>}
        {tune?.test?.hypothesis && (
          <div className="sugg test">
            <b className="small">Teste sugerido para as próximas duas semanas</b>
            <span className="small">{tune.test.hypothesis}</span>
            <span className="tiny muted">Muda só: {tune.test.variable} · Como: {tune.test.how} · Mede: {tune.test.measure}</span>
          </div>
        )}
      </section>

    </div>
  );
}
