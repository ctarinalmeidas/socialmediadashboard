"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, Check, Pencil, Sparkles, Wand2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { buildEvidence } from "@/lib/evidence";
import { uid } from "@/lib/format";
import { ToolStatus, Pick } from "./tool-ui";
import { BrandResearch } from "./brand-research";
import { BrandLinksCard } from "./brand-links";
import { AudienceSection, JourneySection, PillarsSection, VoiceSection } from "./brand-strategy";
import { AudienceSignals } from "./audience-signals";
import { ProfileEssence, profileOf } from "./brand-profile";
import { ChannelStrategy, RhythmPlanner, channelsOf } from "./strategy-builder";
import { KeywordsSection, RepurposeRules } from "./content-system";
import { IdeaLab, SourcesLog } from "./idea-lab";
import { GoalsSection, KickoffChecklist } from "./goals";
import { AutoText } from "./brief";
import type { Brand, ChannelPlan, Persona, PillarDetail, RhythmSlot, VoiceTrait } from "@/lib/types";

type P = { brand: Brand; save: (b: Brand) => void };
const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

function useEvidence(brand: Brand) {
  const { db } = useStore();
  return useMemo(() => buildEvidence(db, brand), [db, brand]);
}

/** Um passo do percurso: o que decide, o que já está decidido, a ferramenta que propõe e o editor à mão (fechado). */
function Step({ n, id, title, question, done, summary, tool, editor, defaultOpen }: { n: number; id: string; title: string; question: string; done: boolean; summary: React.ReactNode; tool?: React.ReactNode; editor?: React.ReactNode; defaultOpen?: boolean }) {
  const [edit, setEdit] = useState(!!defaultOpen);
  return (
    <section className={`card pad step ${done ? "done" : ""}`} id={id} aria-labelledby={`${id}-h`}>
      <div className="step-head">
        <span className="step-num" aria-hidden>{done ? <Check size={14} /> : n}</span>
        <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
          <h2 id={`${id}-h`}>{title}</h2>
          <span className="small muted">{question}</span>
        </div>
        {editor && <button className="btn ghost sm" aria-expanded={edit} onClick={() => setEdit(!edit)}><Pencil /> {edit ? "Fechar" : "Editar à mão"}</button>}
      </div>
      <div className="step-summary">{summary}</div>
      {tool}
      {edit && editor && <div className="step-editor col rise" style={{ gap: 16 }}>{editor}</div>}
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <span className="small faint">{children}</span>;

/**
 * Estratégia da marca como percurso: diagnóstico, público, posicionamento e voz, pilares, redes e ritmo, objetivos.
 * Cada passo tem uma ferramenta que propõe a partir da evidência guardada; a pessoa escolhe o que aplica.
 * O ciclo fecha em "Afinar com os resultados".
 */
export function StrategyPath({ brand, save, auto }: P & { auto?: boolean }) {
  const ev = useEvidence(brand);
  return (
    <div className="col" style={{ gap: 14 }}>
      <EvidenceBar counts={ev.counts} />
      <Diagnosis brand={brand} save={save} auto={auto} />
      <AudienceStep brand={brand} save={save} evidence={ev.text} />
      <PositionStep brand={brand} save={save} evidence={ev.text} />
      <PillarsStep brand={brand} save={save} evidence={ev.text} />
      <ChannelsStep brand={brand} save={save} evidence={ev.text} />
      <GoalsStep brand={brand} />
      <PlanStep brand={brand} />
      <Tune brand={brand} save={save} evidence={ev.text} />
    </div>
  );
}

function EvidenceBar({ counts }: { counts: ReturnType<typeof buildEvidence>["counts"] }) {
  const items: [boolean, string][] = [
    [counts.research, counts.research ? "pesquisa da marca feita" : "sem pesquisa da marca"],
    [counts.rivals > 0, `${counts.rivals} ${counts.rivals === 1 ? "concorrente" : "concorrentes"}`],
    [counts.public > 0, `${counts.public} publicações públicas da marca`],
    [counts.results > 0, `${counts.results} com resultados`],
    [counts.feedback > 0, `${counts.feedback} respostas do cliente`],
  ];
  return (
    <div className="evidence-bar" role="note">
      <span className="small"><b>O que o Claude usa para propor:</b></span>
      {items.map(([ok, l]) => <span key={l} className={`chip ${ok ? "t-sage" : ""}`}>{ok ? "✓" : "○"} {l}</span>)}
      <span className="tiny muted">Quanto mais evidência, melhores as propostas. Sem ela, o Claude marca o que é hipótese.</span>
    </div>
  );
}

function Diagnosis({ brand, save, auto }: P & { auto?: boolean }) {
  const { db } = useStore();
  const pr = profileOf(brand);
  const set = (p: Partial<typeof pr>) => save({ ...brand, profile: { ...pr, ...p } });
  const research = db.brand_intel.some((i) => i.brand_id === brand.id);
  const rivals = db.competitors.filter((c) => c.brand_id === brand.id && c.kind !== "marca");
  return (
    <Step n={1} id="diagnostico" title="Diagnóstico" question="Quem é a marca e onde está hoje, face aos concorrentes?" done={research && rivals.length > 0}
      summary={
        <div className="col" style={{ gap: 8 }}>
          <div className="row wrap" style={{ gap: 6 }}>
            <span className={`chip ${research ? "t-sage" : ""}`}>{research ? "✓ Pesquisa feita" : "○ Pesquisa por fazer"}</span>
            <Link href="/concorrentes" className={`chip ${rivals.length ? "t-sage" : ""}`}>{rivals.length ? `✓ ${rivals.length} concorrentes` : "○ Sem concorrentes"} <ArrowRight size={12} /></Link>
          </div>
          <div className="kv">
            <div className="k">Maior oportunidade</div><div className="v"><AutoText editable label="Maior oportunidade" value={pr.opportunity ?? ""} placeholder="Aparece ao aplicar a proposta do passo 3, ou escreve" onCommit={(opportunity) => set({ opportunity })} /></div>
            <div className="k">Maior ameaça</div><div className="v"><AutoText editable label="Maior ameaça" value={pr.threat ?? ""} placeholder="O que um concorrente faz melhor" onCommit={(threat) => set({ threat })} /></div>
          </div>
        </div>
      }
      tool={<><BrandLinksCard brand={brand} save={save} bare /><BrandResearch brand={brand} auto={auto} /></>}
      editor={<KickoffChecklist brand={brand} />}
    />
  );
}

/* ---------- 2. Público ---------- */
type Seg = { name: string; age: string; role: "decide" | "segue" | "ambos"; description: string; job: string; needs: string; pains: string; objections: string; beliefs: string; channels: string; language: string; confirmed: boolean; basis: string };

function AudienceStep({ brand, save, evidence }: P & { evidence: string }) {
  const t = useTool<{ summary: string; segments: Seg[]; gaps: string[] }>("publico");
  const { toast } = useStore();
  const segs = (brand.personas ?? []).filter((p) => p.name);
  const apply = (chosen: Seg[]) => {
    const list = [...(brand.personas ?? [])];
    for (const s of chosen) {
      const p: Persona = { id: uid("ps"), name: s.name, age: s.age, description: s.description, needs: s.needs, pains: s.pains, channels: s.channels, role: s.role, job: s.job, objections: s.objections, beliefs: s.beliefs, language: s.language, source: s.basis, evidence: s.confirmed ? "confirmado" : "" };
      const i = list.findIndex((x) => x.name.trim().toLowerCase() === s.name.trim().toLowerCase());
      if (i >= 0) list[i] = { ...p, id: list[i].id }; else list.push(p);
    }
    save({ ...brand, personas: list });
    t.reset();
    toast(`${chosen.length} ${chosen.length === 1 ? "segmento aplicado" : "segmentos aplicados"}.`);
  };
  return (
    <Step n={2} id="publico" title="Público" question="Para quem falamos, o que essas pessoas querem e o que as faz hesitar?" done={segs.length > 0}
      summary={segs.length ? (
        <div className="row wrap" style={{ gap: 6 }}>{segs.map((s) => <span key={s.id} className="chip">{s.name}{s.evidence === "confirmado" ? "" : " · hipótese"}</span>)}<span className="tiny muted">{(brand.signals ?? []).length} sinais do público guardados</span></div>
      ) : <Empty>Sem segmentos. O Claude propõe-os a partir da pesquisa e dos comentários reais.</Empty>}
      tool={
        <div className="col" style={{ gap: 10 }}>
          <button className="btn sm" style={{ alignSelf: "flex-start" }} disabled={t.busy} onClick={() => t.run({ brand, evidence })}><Sparkles className={t.busy ? "spin" : ""} /> {segs.length ? "Rever segmentos com o Claude" : "Propor segmentos"}</button>
          <ToolStatus t={t} />
          {t.data && (
            <div className="col rise" style={{ gap: 8 }}>
              {t.data.summary && <p className="small" style={{ margin: 0 }}>{t.data.summary}</p>}
              <Pick items={t.data.segments} keyOf={(s) => s.name} onApply={apply} render={(s) => (
                <>
                  <b className="small">{s.name} {s.age && <span className="muted">· {s.age}</span>} {!s.confirmed && <span className="chip t-peach">hipótese</span>}</b>
                  <span className="small">{s.description}</span>
                  <span className="tiny muted">Quer: {s.job} · Impede: {s.pains} · Hesita: {s.objections}</span>
                  <span className="tiny faint">Base: {s.basis}</span>
                </>
              )} />
              {t.data.gaps.length > 0 && <div className="tiny muted">Falta saber: {t.data.gaps.join(" · ")}</div>}
            </div>
          )}
        </div>
      }
      editor={<><AudienceSection brand={brand} save={save} /><AudienceSignals brand={brand} save={save} /><section className="col" style={{ gap: 12 }}><h3>Customer journey</h3><JourneySection brand={brand} save={save} /></section></>}
    />
  );
}

/* ---------- 3. Posicionamento e voz ---------- */
type Pos = { oneLiner: string; wedge: string; wedgeWhy: string; pov: string[]; proof: string[]; voice: { trait: string; description: string; example: string }[]; words_use: string; words_avoid: string; noClaims: string[]; basis: string };
type PosItem = { k: string; label: string; value: string };

function PositionStep({ brand, save, evidence }: P & { evidence: string }) {
  const t = useTool<Pos>("posicionamento");
  const { toast } = useStore();
  const pr = profileOf(brand);
  const traits = (brand.voice_traits ?? []).filter((v) => v.trait);
  const items: PosItem[] = t.data ? [
    { k: "oneLiner", label: "A marca numa frase", value: t.data.oneLiner },
    { k: "wedge", label: "Ângulo para ganhar", value: `${t.data.wedge}${t.data.wedgeWhy ? `\nPorquê: ${t.data.wedgeWhy}` : ""}` },
    { k: "pov", label: "Ponto de vista", value: t.data.pov.join("\n") },
    { k: "proof", label: "Provas", value: t.data.proof.join("\n") },
    ...t.data.voice.map((v, i) => ({ k: `voice${i}`, label: `Voz: ${v.trait}`, value: `${v.description}\nEx.: “${v.example}”` })),
    { k: "words_use", label: "Palavras a usar", value: t.data.words_use },
    { k: "words_avoid", label: "Palavras a evitar", value: t.data.words_avoid },
    { k: "noClaims", label: "Nunca afirmar", value: t.data.noClaims.join("\n") },
  ].filter((x) => x.value.trim()) : [];
  const apply = (chosen: PosItem[]) => {
    const d = t.data!;
    const has = (k: string) => chosen.some((c) => c.k === k);
    const voice: VoiceTrait[] = d.voice.filter((_, i) => has(`voice${i}`)).map((v) => ({ id: uid("vt"), trait: v.trait, description: v.description, example: v.example }));
    save({
      ...brand,
      wedge: has("wedge") ? d.wedge : brand.wedge,
      positioning: has("wedge") && !brand.positioning ? d.wedge : brand.positioning,
      words_use: has("words_use") ? d.words_use : brand.words_use,
      words_avoid: has("words_avoid") ? d.words_avoid : brand.words_avoid,
      voice_traits: voice.length ? [...(brand.voice_traits ?? []).filter((x) => !voice.some((v) => v.trait.toLowerCase() === x.trait.toLowerCase())), ...voice] : brand.voice_traits,
      profile: {
        ...pr,
        oneLiner: has("oneLiner") ? d.oneLiner : pr.oneLiner,
        pov: has("pov") ? d.pov : pr.pov,
        proof: has("proof") ? d.proof : pr.proof,
        noClaims: has("noClaims") ? d.noClaims : pr.noClaims,
        opportunity: has("wedge") && !pr.opportunity ? d.wedgeWhy : pr.opportunity,
      },
    });
    t.reset();
    toast("Posicionamento e voz atualizados.");
  };
  return (
    <Step n={3} id="posicionamento" title="Posicionamento e voz" question="Porque é que nos escolhem e como falamos?" done={!!pr.oneLiner && traits.length > 0}
      summary={(pr.oneLiner || brand.wedge || traits.length) ? (
        <div className="col" style={{ gap: 4 }}>
          {pr.oneLiner && <span className="lead-text small">{pr.oneLiner}</span>}
          {brand.wedge && <span className="small"><b>Ângulo:</b> {brand.wedge}</span>}
          {traits.length > 0 && <div className="row wrap" style={{ gap: 6 }}>{traits.map((v) => <span key={v.id} className="chip">{v.trait}</span>)}</div>}
        </div>
      ) : <Empty>Por definir. O Claude compara a marca com os concorrentes e propõe o ângulo e a voz, com exemplos de frases.</Empty>}
      tool={
        <div className="col" style={{ gap: 10 }}>
          <button className="btn sm" style={{ alignSelf: "flex-start" }} disabled={t.busy} onClick={() => t.run({ brand, evidence })}><Sparkles className={t.busy ? "spin" : ""} /> {pr.oneLiner ? "Rever com o Claude" : "Propor posicionamento e voz"}</button>
          <ToolStatus t={t} />
          {t.data && <div className="col rise" style={{ gap: 6 }}><Pick items={items} keyOf={(x) => x.k} onApply={apply} render={(x) => <><b className="small">{x.label}</b><span className="small pre">{x.value}</span></>} />{t.data.basis && <span className="tiny faint">Base: {t.data.basis}</span>}</div>}
        </div>
      }
      editor={<><ProfileEssence brand={brand} save={save} /><section className="col" style={{ gap: 12 }}><h3>Voz</h3><VoiceSection brand={brand} save={save} /></section></>}
    />
  );
}

/* ---------- 4. Pilares ---------- */
type Pil = { name: string; description: string; share: number; intent: string; segment: string; goal: string; formats: string; examples: string[]; why: string };

function PillarsStep({ brand, save, evidence }: P & { evidence: string }) {
  const t = useTool<{ summary: string; pillars: Pil[]; signature: string }>("pilares");
  const { toast } = useStore();
  const det = (n: string) => (brand.pillar_details ?? []).find((d) => d.name === n);
  const [mode, setMode] = useState<"substituir" | "juntar">("substituir");
  const apply = (chosen: Pil[]) => {
    const details: PillarDetail[] = chosen.map((p) => ({
      name: p.name, share: p.share,
      description: `${p.description}\nServe: ${p.segment} · ${p.goal} · intenção ${p.intent}${p.formats ? ` · formatos: ${p.formats}` : ""}${p.name === t.data?.signature ? " · pilar de assinatura" : ""}`,
      examples: p.examples.join("\n"),
    }));
    if (mode === "substituir") save({ ...brand, pillars: details.map((d) => d.name), pillar_details: details });
    else save({ ...brand, pillars: [...brand.pillars, ...details.map((d) => d.name).filter((n) => !brand.pillars.includes(n))], pillar_details: [...(brand.pillar_details ?? []).filter((d) => !details.some((x) => x.name === d.name)), ...details] });
    t.reset();
    toast("Pilares aplicados. O equilíbrio do calendário passa a usá-los.");
  };
  return (
    <Step n={4} id="pilares" title="Pilares de conteúdo" question="Sobre o que publicamos, e em que proporção?" done={brand.pillars.length >= 3}
      summary={brand.pillars.length ? (
        <div className="row wrap" style={{ gap: 6 }}>{brand.pillars.map((p) => <span key={p} className="chip">{p}{det(p)?.share != null ? ` · ${det(p)!.share}%` : ""}</span>)}</div>
      ) : <Empty>Sem pilares. O Claude propõe 3 a 5, cada um ligado a um segmento do público e a um objetivo, com exemplos.</Empty>}
      tool={
        <div className="col" style={{ gap: 10 }}>
          <button className="btn sm" style={{ alignSelf: "flex-start" }} disabled={t.busy} onClick={() => t.run({ brand, evidence, current: brand.pillars.map((p) => `${p}: ${det(p)?.description ?? ""}`).join("\n") })}><Sparkles className={t.busy ? "spin" : ""} /> {brand.pillars.length ? "Rever pilares com o Claude" : "Propor pilares"}</button>
          <ToolStatus t={t} />
          {t.data && (
            <div className="col rise" style={{ gap: 8 }}>
              {t.data.summary && <p className="small" style={{ margin: 0 }}>{t.data.summary}</p>}
              {brand.pillars.length > 0 && (
                <div className="seg" role="radiogroup" aria-label="Como aplicar" style={{ alignSelf: "flex-start" }}>
                  <button role="radio" aria-checked={mode === "substituir"} onClick={() => setMode("substituir")}>Substituir os atuais</button>
                  <button role="radio" aria-checked={mode === "juntar"} onClick={() => setMode("juntar")}>Juntar aos atuais</button>
                </div>
              )}
              <Pick items={t.data.pillars} keyOf={(p) => p.name} onApply={apply} render={(p) => (
                <>
                  <b className="small">{p.name} <span className="muted">· {p.share}% · {p.intent}</span> {p.name === t.data?.signature && <span className="chip t-sage">assinatura</span>}</b>
                  <span className="small">{p.description}</span>
                  <span className="tiny muted">Serve {p.segment} · {p.goal}{p.formats ? ` · ${p.formats}` : ""}</span>
                  <span className="tiny">Ex.: {p.examples.join(" · ")}</span>
                  <span className="tiny faint">Porquê: {p.why}</span>
                </>
              )} />
            </div>
          )}
        </div>
      }
      editor={<><PillarsSection brand={brand} save={save} /><KeywordsSection brand={brand} save={save} /><IdeaLab brand={brand} /><SourcesLog brand={brand} save={save} /></>}
    />
  );
}

/* ---------- 5. Redes e ritmo ---------- */
type Red = { channels: { platform: string; role: "foco" | "manter" | "fora"; perWeek: number; why: string }[]; rhythm: { day: number; platform: string; pillar: string; format: string; series: string }[]; reactive: number; summary: string };

function ChannelsStep({ brand, save, evidence }: P & { evidence: string }) {
  const t = useTool<Red>("redes");
  const { toast } = useStore();
  const [cap, setCap] = useState(4);
  const ch = channelsOf(brand).filter((c) => c.role !== "fora");
  const rh = brand.rhythm ?? [];
  const apply = () => {
    const d = t.data!;
    const channels: ChannelPlan[] = d.channels.map((c) => ({ platform: c.platform, role: c.role, perWeek: c.perWeek || null, why: c.why }));
    const rhythm: RhythmSlot[] = d.rhythm.filter((s) => s.day >= 0 && s.day <= 6).map((s) => ({ id: uid("rs"), day: s.day, platform: s.platform, pillar: brand.pillars.includes(s.pillar) ? s.pillar : "", format: s.format, series: s.series }));
    save({ ...brand, channels, rhythm, reactive: d.reactive });
    t.reset();
    toast("Redes e ritmo aplicados. O calendário mostra os espaços por preencher.");
  };
  return (
    <Step n={5} id="redes" title="Redes e ritmo" question="Onde estamos, com que frequência, e o que sai em cada dia?" done={ch.length > 0 && rh.length > 0}
      summary={ch.length ? (
        <div className="col" style={{ gap: 4 }}>
          <div className="row wrap" style={{ gap: 6 }}>{ch.map((c) => <span key={c.platform} className={`chip ${c.role === "foco" ? "t-sage" : ""}`}>{c.platform} · {c.role}{c.perWeek ? ` · ${c.perWeek}/sem.` : ""}</span>)}</div>
          {rh.length > 0 && <span className="tiny muted">{rh.length} publicações por semana no ritmo · {brand.reactive ?? 20}% livre para o reativo</span>}
        </div>
      ) : <Empty>Por definir. Dizes quanto a equipa consegue fazer por semana e o Claude propõe as redes e o ritmo.</Empty>}
      tool={
        <div className="col" style={{ gap: 10 }}>
          <div className="row wrap" style={{ gap: 10 }}>
            <label className="row small" style={{ gap: 6 }}>Capacidade da equipa <input className="input sm" type="number" min={1} max={30} value={cap} onChange={(e) => setCap(Math.max(1, Number(e.target.value) || 1))} style={{ width: 64 }} /> publicações por semana</label>
            <button className="btn sm" disabled={t.busy || !brand.pillars.length} onClick={() => t.run({ brand, evidence, capacity: cap })}><Sparkles className={t.busy ? "spin" : ""} /> Propor redes e ritmo</button>
          </div>
          {!brand.pillars.length && <span className="tiny muted">Define primeiro os pilares (passo 4): o ritmo distribui-os pela semana.</span>}
          <ToolStatus t={t} />
          {t.data && (
            <div className="col rise" style={{ gap: 8 }}>
              {t.data.summary && <p className="small" style={{ margin: 0 }}>{t.data.summary}</p>}
              <ul className="plain-list small">{t.data.channels.map((c) => <li key={c.platform}><b>{c.platform}</b> · {c.role}{c.perWeek ? ` · ${c.perWeek}/semana` : ""} <span className="muted">· {c.why}</span></li>)}</ul>
              <div className="rhythm-mini">{DAYS.map((d, i) => <div key={d}><b className="tiny">{d}</b>{t.data!.rhythm.filter((s) => s.day === i).map((s, j) => <span key={j} className="tiny">{s.platform} · {s.format}<br /><span className="muted">{s.series || s.pillar}</span></span>)}</div>)}</div>
              <span className="tiny muted">{t.data.reactive}% livre para tendências e momentos.</span>
              <div className="row"><span className="spacer" /><button className="btn primary sm" onClick={apply}><Check /> Aplicar redes e ritmo</button></div>
            </div>
          )}
        </div>
      }
      editor={<><ChannelStrategy brand={brand} save={save} /><RhythmPlanner brand={brand} save={save} /><RepurposeRules brand={brand} save={save} /></>}
    />
  );
}

/* ---------- 6. Objetivos ---------- */
function GoalsStep({ brand }: { brand: Brand }) {
  const { db } = useStore();
  const n = db.goals.filter((g) => g.brand_id === brand.id).length;
  return (
    <Step n={6} id="objetivos" title="Objetivos e KPIs" question="Como sabemos que está a resultar?" done={n > 0}
      summary={<GoalsSection brand={brand} />} />
  );
}

/* ---------- 7. Plano ---------- */
function PlanStep({ brand }: { brand: Brand }) {
  const { db } = useStore();
  const ready = brand.pillars.length > 0 && (brand.rhythm ?? []).length > 0;
  const next = db.posts.filter((p) => p.brand_id === brand.id && p.date >= new Date().toISOString().slice(0, 10)).length;
  return (
    <section className="card pad step plan-step" aria-labelledby="plan-h">
      <div className="step-head">
        <span className="step-num" aria-hidden>7</span>
        <div className="col" style={{ gap: 2, flex: 1 }}>
          <h2 id="plan-h">Plano de conteúdo</h2>
          <span className="small muted">{ready ? `Com os pilares e o ritmo definidos, o Claude planeia o mês no calendário. ${next} publicações já planeadas.` : "Fica disponível quando houver pilares (passo 4) e ritmo (passo 5)."}</span>
        </div>
        <Link className={`btn ${ready ? "primary" : ""} sm`} href="/calendario?planear=1"><Wand2 /> Planear o mês</Link>
      </div>
    </section>
  );
}

/* ---------- Afinar ---------- */
type Sug = { area: string; title: string; evidence: string; change: string; confidence: string; action: { kind: string; pillar: string; share: number; text: string } };
type TuneOut = { summary: string; working: { title: string; evidence: string }[]; notWorking: { title: string; evidence: string }[]; suggestions: Sug[]; test: { hypothesis: string; variable: string; how: string; measure: string } };
const AREA: Record<string, [string, string]> = {
  publico: ["Público", "#publico"], posicionamento: ["Posicionamento", "#posicionamento"], voz: ["Voz", "#posicionamento"], pilares: ["Pilares", "#pilares"],
  formatos: ["Formatos", "#redes"], copy: ["Copy", "#posicionamento"], grafismo: ["Grafismo", "/marca?tab=ficha#referencias"], redes: ["Redes", "#redes"], ritmo: ["Ritmo", "#redes"],
};

function Tune({ brand, save, evidence }: P & { evidence: string }) {
  const { db, upsert, toast } = useStore();
  const t = useTool<TuneOut>("afinar");
  const saved = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "afinar").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const out = t.data ?? (saved?.data as unknown as TuneOut | undefined);
  const [applied, setApplied] = useState<Set<number>>(new Set());
  const run = async () => {
    const r = await t.run({ brand, evidence });
    if (r) upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "afinar", data: r as unknown as never, sources: [], created_at: new Date().toISOString() });
  };
  const act = (s: Sug, i: number) => {
    const a = s.action;
    if (a.kind === "percentagem_pilar" && brand.pillars.includes(a.pillar)) {
      const det = brand.pillar_details ?? [];
      const cur = det.find((d) => d.name === a.pillar) ?? { name: a.pillar, description: "", share: null, examples: "" };
      save({ ...brand, pillar_details: [...det.filter((d) => d.name !== a.pillar), { ...cur, share: a.share }] });
    } else if (a.kind === "evitar_palavras") save({ ...brand, words_avoid: [brand.words_avoid, a.text].filter(Boolean).join(", ") });
    else if (a.kind === "usar_palavras") save({ ...brand, words_use: [brand.words_use, a.text].filter(Boolean).join(", ") });
    else if (a.kind === "nota_funciona") save({ ...brand, working: [brand.working, `• ${a.text}`].filter(Boolean).join("\n") });
    else if (a.kind === "nota_nao_funciona") save({ ...brand, notworking: [brand.notworking, `• ${a.text}`].filter(Boolean).join("\n") });
    else return;
    setApplied((x) => new Set(x).add(i));
    toast("Mudança aplicada.");
  };
  return (
    <section className="card pad step tune" id="afinar" aria-labelledby="afinar-h">
      <div className="step-head">
        <span className="step-num" aria-hidden>↻</span>
        <div className="col" style={{ gap: 2, flex: 1 }}>
          <h2 id="afinar-h">Afinar com os resultados</h2>
          <span className="small muted">O Claude lê os resultados, o que o cliente respondeu nas aprovações e as contas públicas, e propõe o que mudar em cada área.{saved ? ` Última leitura: ${saved.created_at.slice(0, 10)}.` : ""}</span>
        </div>
        <button className="btn sm" disabled={t.busy} onClick={run}><Sparkles className={t.busy ? "spin" : ""} /> {out ? "Ler de novo" : "Ler resultados"}</button>
      </div>
      <ToolStatus t={t} busyText="A ler resultados, respostas do cliente e concorrentes. Demora 1 a 2 minutos." />
      {out && (
        <div className="col rise" style={{ gap: 14 }}>
          {out.summary && <p className="small" style={{ margin: 0 }}>{out.summary}</p>}
          <div className="grid g2" style={{ alignItems: "start" }}>
            <div className="col" style={{ gap: 6 }}><b className="small">O que está a funcionar</b><ul className="learn ok">{out.working.map((x) => <li key={x.title}><span>{x.title}</span><em>{x.evidence}</em></li>)}</ul></div>
            <div className="col" style={{ gap: 6 }}><b className="small">O que não está a funcionar</b><ul className="learn no">{out.notWorking.map((x) => <li key={x.title}><span>{x.title}</span><em>{x.evidence}</em></li>)}</ul></div>
          </div>
          <div className="col" style={{ gap: 8 }}>
            <b className="small">O que mudar</b>
            {out.suggestions.map((s, i) => {
              const [label, href] = AREA[s.area] ?? [s.area, "#"];
              const can = s.action.kind !== "nenhuma";
              return (
                <div key={i} className="sugg">
                  <div className="row wrap" style={{ gap: 6 }}><span className="chip">{label}</span><b className="small">{s.title}</b><span className={`tiny ${s.confidence === "forte" ? "" : "muted"}`}>evidência {s.confidence}</span></div>
                  <span className="small">{s.change}</span>
                  <span className="tiny faint">Porquê: {s.evidence}</span>
                  <div className="row" style={{ gap: 8 }}>
                    {can && <button className="btn sm" disabled={applied.has(i)} onClick={() => act(s, i)}>{applied.has(i) ? <><Check /> Aplicada</> : "Aplicar"}</button>}
                    {href.startsWith("#") ? <a className="btn ghost sm" href={href}>Ir para {label.toLowerCase()} <ArrowRight /></a> : <Link className="btn ghost sm" href={href}>Ir para {label.toLowerCase()} <ArrowRight /></Link>}
                  </div>
                </div>
              );
            })}
          </div>
          {out.test?.hypothesis && (
            <div className="sugg test">
              <b className="small">Teste para as próximas duas semanas</b>
              <span className="small">{out.test.hypothesis}</span>
              <span className="tiny muted">Muda só: {out.test.variable} · Como: {out.test.how} · Mede: {out.test.measure}</span>
            </div>
          )}
        </div>
      )}
      <details className="cap-check">
        <summary>Notas da equipa sobre o que funciona e o que não</summary>
        <div className="grid g2" style={{ marginTop: 8 }}>
          <AutoText value={brand.working} editable placeholder="O que já sabemos que resulta com esta marca" onCommit={(working) => save({ ...brand, working })} />
          <AutoText value={brand.notworking} editable placeholder="O que já não vale a pena repetir" onCommit={(notworking) => save({ ...brand, notworking })} />
        </div>
      </details>
    </section>
  );
}

