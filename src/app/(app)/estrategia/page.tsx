"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import { useStore } from "@/lib/store";
import { savedTool } from "@/lib/use-tool";
import { stratOf } from "@/lib/strategy";
import { boardStats, changesBetween, commit, hintsFor, monthEffect, pillarRows, snapshotOf, withShare, type BuilderArea, type Hint } from "@/lib/builder";
import { today, uid } from "@/lib/format";
import type { Brand, StrategySnapshot, StrategyState } from "@/lib/types";
import type { StepId } from "@/components/estrategia/shared";
import { NeedData, saveStrat } from "@/components/estrategia/shared";
import { LaneBoard, PillarBoard, Rail } from "@/components/estrategia/construtor";
import { Publico } from "@/components/estrategia/publico";
import { Voz } from "@/components/estrategia/voz";
import { Competition } from "@/components/estrategia/diagnostico";
import { Pilares } from "@/components/estrategia/pilares";
import { StepHero } from "@/components/estrategia/hero";
import { Objetivos } from "@/components/estrategia/objetivos";
import { Adaptar, useGoalSignals, useTune } from "@/components/estrategia/adaptar";
import { ChangesBoard } from "@/components/estrategia/mudancas";

type Area = BuilderArea | "adaptar";
const TABS: { id: Area; label: string }[] = [
  { id: "pilares", label: "Pilares" }, { id: "voz", label: "Tom de voz" }, { id: "tipo", label: "Tipo de conteúdo" }, { id: "visual", label: "Linha gráfica" },
  { id: "publico", label: "Público-alvo" }, { id: "objetivos", label: "Objetivos" }, { id: "adaptar", label: "Revisão de resultados" },
];
/** Ligações antigas. A auditoria passou para a Marca. */
const ALIAS: Record<string, Area> = { redes: "objetivos" };
const TO_BRAND = new Set(["auditoria", "diagnostico"]);

/** Estratégia: constrói-se a partir da auditoria (na Marca) e dos dados das outras páginas, num rascunho que se guarda em versões. */
export default function StrategyPage() {
  const { brand } = useStore();
  if (!brand) return (
    <div className="card pad col" style={{ gap: 8 }}>
      <h1 style={{ margin: 0 }}>Estratégia</h1>
      <p className="small muted" style={{ margin: 0 }}>A estratégia constrói-se marca a marca. Escolha uma marca no menu.</p>
    </div>
  );
  return <Builder key={brand.id} brand={brand} />;
}

function Builder({ brand }: { brand: Brand }) {
  const { db, upsert, toast } = useStore();
  const router = useRouter(), now = today();
  const [area, setAreaState] = useState<Area>("pilares");
  const setArea = (a: Area) => { setAreaState(a); const u = new URL(location.href); u.searchParams.set("passo", a); history.replaceState(null, "", u); };
  const go = (s: StepId) => { setArea((ALIAS[s] ?? s) as Area); window.scrollTo({ top: 0, behavior: "smooth" }); };
  useEffect(() => {
    const read = () => {
      const q = new URLSearchParams(location.search), raw = q.get("passo") ?? "";
      if (TO_BRAND.has(raw)) return router.replace(`/marca${q.get("auto") === "1" ? "?auto=1" : ""}`);
      const a = ALIAS[raw] ?? raw;
      if (TABS.some((t) => t.id === a)) setAreaState(a as Area);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = (b: Brand) => upsert("brands", b);
  const st = stratOf(brand);
  const stats = useMemo(() => boardStats(brand, db, now), [brand, db, now]);
  const base = useMemo(() => snapshotOf(brand, stats), [brand, stats]);
  // O rascunho guarda só as partes mexidas: o resto acompanha a marca e os dados.
  const [edit, setEdit] = useState<Partial<StrategySnapshot>>({});
  const [applied, setApplied] = useState<Set<string>>(new Set());
  // O rascunho mantém-se ao mudar de página, até ser guardado ou reposto.
  const key = `smd-draft-${brand.id}`;
  useEffect(() => { try { const d = JSON.parse(sessionStorage.getItem(key) ?? "null"); if (d) { setEdit(d.edit ?? {}); setApplied(new Set(d.applied ?? [])); } } catch {} }, [key]);
  useEffect(() => { try { if (Object.keys(edit).length) sessionStorage.setItem(key, JSON.stringify({ edit, applied: [...applied] })); } catch {} }, [key, edit, applied]);
  const draft: StrategySnapshot = { ...base, ...edit };
  const put = (p: Partial<StrategySnapshot>) => setEdit((e) => ({ ...e, ...p }));
  const changes = changesBetween(base, draft);

  const map = savedTool<{ map?: Parameters<typeof pillarRows>[3] }>(db.insights, brand.id, "pilares")?.out.map;
  const names = [...new Set([...base.pillars, ...draft.pillars].map((p) => p.name))].join("|");
  const rows = useMemo(() => pillarRows(brand, db, names ? names.split("|") : [], map, now), [brand, db, names, map, now]);
  const tune = useTune(brand), goals = useGoalSignals(brand);
  const four = (a: number[] | undefined) => (a?.length === 4 ? a : null);
  const mine = four(st.voice?.measured?.find((m) => m.kind === "marca")?.axes) ?? four(st.audit?.voicePosts);
  const hints = hintsFor({ brand, db, base, rows, stats, mine, site: four(st.audit?.voiceSite), tune: tune.saved ? { id: tune.saved.id, suggestions: tune.tune?.suggestions ?? [] } : undefined, goals });
  const month = monthEffect(brand, db, draft.pillars, now), was = monthEffect(brand, db, base.pillars, now);

  const handle = (patch: StrategyState["handled"]) => saveStrat(brand, save, { handled: { ...(st.handled ?? {}), ...patch } });
  const decide = (id: string, v: "aceite" | "depois" | "feito") => { const cur = st.changes ?? {}; saveStrat(brand, save, { changes: { ...cur, [id]: cur[id] === v ? undefined! : v } }); };
  const onHint = (h: Hint) => {
    if (h.next) { setEdit(h.next(draft)); setApplied((s) => new Set(s).add(h.id)); }
    else if (h.change) { decide(h.change, "aceite"); toast("Mudança aceite. Passa a orientar as propostas de conteúdo."); }
    else handle({ [h.id]: "apply" });
  };
  const reset = () => { sessionStorage.removeItem(key); setEdit({}); setApplied(new Set()); };
  const store = () => {
    // As sugestões aplicadas ficam tratadas, para não voltarem com os mesmos dados.
    save(commit(brand, base, draft, new Date().toISOString(), () => uid("v_"), Object.fromEntries([...applied].map((id) => [id, "apply" as const]))));
    reset();
    toast("Nova versão da estratégia guardada.");
  };
  const onShare = (pillar: string, value: number) => { put({ pillars: withShare(draft.pillars, pillar, value) }); toast(`${pillar} a ${value}% no rascunho. Falta guardar a versão.`); go("pilares"); };
  const count = (a: Area) => (a === "adaptar" ? 0 : hints.filter((h) => h.area === a && !applied.has(h.id)).length);

  const areaHints = area === "adaptar" ? [] : hints.filter((h) => h.area === area);
  // Sem nada para mostrar ao lado, as ferramentas ocupam a largura toda.
  const quiet = area === "adaptar" || (!areaHints.length && (area === "publico" || area === "objetivos"));
  const rail = !quiet || changes.length > 0 || !!st.versions?.length;

  return (
    <div className="es">
      <div className="page-head"><h1>Estratégia</h1><span className="spacer" /><button className="btn" onClick={() => window.print()}><Printer /> Exportar PDF</button></div>
      <nav className="es-tabs" aria-label="Áreas da estratégia">
        {TABS.map((t) => <button key={t.id} type="button" aria-current={area === t.id ? "page" : undefined} onClick={() => setArea(t.id)}>{t.label}{count(t.id) > 0 && <span aria-label={`${count(t.id)} sugestões`}>{count(t.id)}</span>}</button>)}
      </nav>
      {!st.audit && <div className="es-note"><span>Sem auditoria da marca. As sugestões desta página baseiam-se apenas nas publicações recolhidas.</span><Link className="btn sm" href="/marca">Abrir a Marca</Link></div>}
      <div className={`es-cols${rail ? "" : " full"}`}>
        <div className="es-main">
          {area === "pilares" && <>
            <PillarBoard list={draft.pillars} rows={rows} month={month.rows} onChange={(pillars) => put({ pillars })} />
            <details className="es-card es-more"><summary><h2>Mapa, concorrentes e propostas de pilares</h2></summary><Pilares brand={brand} save={save} draft={draft.pillars} onDraft={(pillars) => put({ pillars })} /></details>
            <details className="es-card es-more"><summary><h2>Temas das publicações e comparação com concorrentes</h2></summary><Competition brand={brand} save={save} go={go} /></details>
          </>}
          {area === "voz" && <div className="es-tool"><Voz brand={brand} save={save} tone={draft.tone} onTone={(tone) => put({ tone })} /></div>}
          {area === "tipo" && (draft.mix.length || stats.mix.length
            ? <LaneBoard title="Que conteúdo reforçar, manter ou reduzir" lanes={["mais", "manter", "menos"]} items={draft.mix} stats={stats.mix} onChange={(mix) => put({ mix })} add="Outro tipo de conteúdo" foot={`Objetivo e formato das publicações dos últimos ${stats.days} dias, na marca e nos concorrentes.`} />
            : <NeedData text="O quadro parte das publicações lidas na Analítica. Ainda não há publicações suficientes." href="/analitica" cta="Abrir a Analítica" />)}
          {area === "visual" && <>
            {draft.visual.length || stats.visual.length
              ? <LaneBoard title="Que imagens usar, testar ou evitar" lanes={["usar", "testar", "evitar"]} items={draft.visual} stats={stats.visual} onChange={(visual) => put({ visual })} add="Outra regra gráfica" foot={`O que mostram as imagens das publicações dos últimos ${stats.days} dias.`} />
              : <NeedData text="O quadro parte das imagens lidas na Analítica. Ainda não há publicações suficientes." href="/analitica" cta="Abrir a Analítica" />}
            {(brand.visual || brand.palette.length > 0 || brand.fonts) && (
              <section className="es-card">
                <h2>Linha visual da marca</h2>
                {brand.visual && <p className="es-text">{brand.visual}</p>}
                {brand.fonts && <p className="es-text">Tipografia: {brand.fonts}</p>}
                {brand.palette.length > 0 && <div className="es-pal">{brand.palette.map((c) => <span key={c}><i style={{ background: c }} />{c}</span>)}</div>}
              </section>
            )}
          </>}
          {area === "publico" && <div className="es-tool"><StepHero step="publico" brand={brand} /><Publico brand={brand} save={save} /></div>}
          {area === "objetivos" && <div className="es-tool"><StepHero step="objetivos" brand={brand} /><Objetivos brand={brand} save={save} /></div>}
          {area === "adaptar" && <>
            <div className="es-tool"><Adaptar brand={brand} save={save} tune={tune} onShare={onShare} /></div>
            {st.audit && st.audit.changes.length > 0 && <div className="es-tool"><ChangesBoard audit={st.audit} decisions={st.changes ?? {}} decide={decide} go={go} /></div>}
          </>}
        </div>
        {rail && <Rail key={area} quiet={quiet} hints={areaHints} applied={applied} onHint={onHint} onSkip={(h) => handle({ [h.id]: "skip" })}
          effect={area === "pilares" ? { total: month.total, rows: month.rows.map((r) => ({ ...r, was: was.rows.find((w) => w.name === r.name)?.n ?? null })) } : null}
          changes={changes} onSave={store} onReset={reset} versions={st.versions ?? []} onRestore={(v) => { setEdit(v.data); setApplied(new Set()); toast(`${v.label} no rascunho. Falta guardar.`); }} />}
      </div>
    </div>
  );
}
