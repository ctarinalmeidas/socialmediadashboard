"use client";
import Link from "next/link";
import { Fragment, useMemo } from "react";
import { ArrowUpRight, BarChart3, CalendarDays, Users } from "lucide-react";
import { useStore } from "@/lib/store";
import { AutoText } from "./brief";
import { PillarsSection } from "./brand-strategy";
import { GoalsSection, KickoffChecklist } from "./goals";
import { ChannelStrategy, RhythmPlanner, channelsOf } from "./strategy-builder";
import { KeywordsSection, RepurposeRules } from "./content-system";
import { IdeaLab, SourcesLog } from "./idea-lab";
import { profileOf } from "./brand-profile";
import { Placeholder } from "./analytics";
import { analyse, insights } from "@/lib/analytics";
import { publicAsPosts } from "@/lib/public-posts";
import { summarise } from "@/lib/panorama-data";
import { addDays, dayMonth, today } from "@/lib/format";
import { fmt } from "@/lib/metrics";
import { BRAND_FIELDS } from "@/lib/constants";
import { fieldValue, setField } from "@/lib/brand";
import type { Brand, BrandField } from "@/lib/types";

const PLAN: BrandField[] = ["goals", "positioning", "strategy", "frequency", "hashtags", "opportunities"];

function Field({ brand, k, save }: { brand: Brand; k: BrandField; save: (b: Brand) => void }) {
  const f = BRAND_FIELDS.find((x) => x.key === k)!;
  return (
    <Fragment>
      <div className="k">{f.label.replace(/ \(.*\)$/, "")}</div>
      <div className="v"><AutoText value={fieldValue(brand, k)} editable placeholder={f.label} onCommit={(v) => save(setField(brand, k, v))} /></div>
    </Fragment>
  );
}

/**
 * Estratégia de comunicação da marca. Junta o que vem das outras páginas (desempenho, concorrentes, calendário)
 * com o que a equipa decide. É também o que o Claude lê quando trabalha nesta marca.
 */
export function StrategyHub({ brand, save, go }: { brand: Brand; save: (b: Brand) => void; go: (t: string) => void }) {
  const { db } = useStore();
  const to = today(), from = addDays(to, -29);
  const posts = useMemo(() => [...db.posts, ...publicAsPosts(db.competitor_posts, brand.id, db.posts)], [db.posts, db.competitor_posts, brand.id]);
  const a = useMemo(() => analyse(posts, db.stats, { brandId: brand.id, from, to }), [posts, db.stats, brand.id, from, to]);
  const ins = useMemo(() => insights(a, brand), [a, brand]);
  const accounts = db.competitors.filter((c) => c.brand_id === brand.id);
  const { rows } = useMemo(() => summarise(accounts, db.competitor_posts.filter((p) => p.brand_id === brand.id)), [accounts, db.competitor_posts, brand.id]);
  const own = rows.filter((r) => r.kind === "marca");
  const rivals = rows.filter((r) => r.kind !== "marca");
  const ownAvg = own.length ? Math.round(own.reduce((s, r) => s + r.avgInteractions, 0) / own.length) : null;
  const rivalAvg = rivals.length ? Math.round(rivals.reduce((s, r) => s + r.avgInteractions, 0) / rivals.length) : null;
  const panorama = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "panorama").sort((x, y) => y.created_at.localeCompare(x.created_at))[0]?.data;

  const mine = db.posts.filter((p) => p.brand_id === brand.id);
  const next = mine.filter((p) => p.date >= to && p.date <= addDays(to, 30));
  const missing = brand.pillars.filter((pl) => !next.some((p) => p.pillar === pl));

  const working = [...(panorama?.working ?? []).map((x) => ({ t: x.title, src: "Panorama" })), ...ins.well.slice(0, 3).map((t) => ({ t, src: "Desempenho" }))];
  const notWorking = [...(panorama?.not_working ?? []).map((x) => ({ t: x.title, src: "Panorama" })), ...ins.bad.slice(0, 3).map((t) => ({ t, src: "Desempenho" }))];

  const plan = PLAN.filter((k) => k !== "goals" || fieldValue(brand, "goals"));
  return (
    <div className="col" style={{ gap: 16 }}>
      <BrandFlow brand={brand} go={go} />
      <KickoffChecklist brand={brand} />
      <div className="hub-cards">
        <Link href="/desempenho" className="hub-card">
          <span className="hub-ic"><BarChart3 /></span>
          <span className="small muted">Desempenho · 30 dias</span>
          <b className="hub-num">{a.hasData ? fmt(a.now.interactions) : "–"}</b>
          <span className="small">{a.hasData ? `interações em ${a.now.posts} ${a.now.posts === 1 ? "publicação" : "publicações"}` : "interações (sem dados ainda)"}</span>
          <ArrowUpRight className="hub-go" />
        </Link>
        <Link href="/concorrentes" className="hub-card">
          <span className="hub-ic"><Users /></span>
          <span className="small muted">Concorrentes · {accounts.filter((c) => c.kind !== "marca").length} acompanhados</span>
          <b className="hub-num">{ownAvg !== null && rivalAvg !== null ? `${fmt(ownAvg)} vs ${fmt(rivalAvg)}` : "–"}</b>
          <span className="small">interações por publicação, a marca vs a média dos concorrentes</span>
          <ArrowUpRight className="hub-go" />
        </Link>
        <Link href="/calendario" className="hub-card">
          <span className="hub-ic"><CalendarDays /></span>
          <span className="small muted">Calendário · próximos 30 dias</span>
          <b className="hub-num">{next.length}</b>
          <span className="small">{next.length === 1 ? "publicação planeada" : "publicações planeadas"}{missing.length ? ` · sem ${missing.join(", ")}` : ""}</span>
          <ArrowUpRight className="hub-go" />
        </Link>
      </div>

      <ChannelStrategy brand={brand} save={save} />
      <Landscape brand={brand} save={save} />

      <GoalsSection brand={brand} />

      <div className="grid g2" style={{ alignItems: "start" }}>
        <div className="card pad col" style={{ gap: 10 }}>
          <div className="section-title"><h2>O que está a funcionar</h2></div>
          {working.length ? (
            <ul className="learn ok">{working.map((x) => <li key={x.t}><span>{x.t}</span><em>{x.src}</em></li>)}</ul>
          ) : <Placeholder kind="text" note="Aparece com os dados de desempenho e o panorama" />}
          <span className="lbl" style={{ marginTop: 6 }}>Notas da equipa</span>
          <AutoText value={fieldValue(brand, "working")} editable placeholder="O que já sabemos que resulta com esta marca" onCommit={(v) => save(setField(brand, "working", v))} />
        </div>
        <div className="card pad col" style={{ gap: 10 }}>
          <div className="section-title"><h2>O que não está a funcionar</h2></div>
          {notWorking.length ? (
            <ul className="learn no">{notWorking.map((x) => <li key={x.t}><span>{x.t}</span><em>{x.src}</em></li>)}</ul>
          ) : <Placeholder kind="text" note="Aparece com os dados de desempenho e o panorama" />}
          <span className="lbl" style={{ marginTop: 6 }}>Notas da equipa</span>
          <AutoText value={fieldValue(brand, "notworking")} editable placeholder="O que já não vale a pena repetir" onCommit={(v) => save(setField(brand, "notworking", v))} />
        </div>
      </div>

      <div className="card pad">
        <div className="section-title"><h2>Plano de comunicação</h2><span className="tiny muted">o que decidimos para esta marca</span></div>
        <div className="kv">{plan.map((k) => <Field key={k} brand={brand} k={k} save={save} />)}</div>
      </div>

    </div>
  );
}

/** Conteúdo: pilares, ritmo, palavras-chave, reaproveitamento, ideias e fontes. Alimenta o calendário e as legendas. */
export function ContentHub({ brand, save }: { brand: Brand; save: (b: Brand) => void }) {
  return (
    <div className="col" style={{ gap: 16 }}>
      <nav className="anchor-nav" aria-label="Secções do conteúdo">
        {[["pilares", "Pilares"], ["rhythm-h", "Ritmo"], ["palavras", "Palavras-chave"], ["reaproveitar", "De rede para rede"], ["ideias", "Ideias"], ["fontes", "Factos e fontes"]].map(([id, l]) => <a key={id} href={`#${id}`}>{l}</a>)}
      </nav>
      <div id="pilares" />
      <PillarsSection brand={brand} save={save} />

      <RhythmPlanner brand={brand} save={save} />
      <KeywordsSection brand={brand} save={save} />
      <RepurposeRules brand={brand} save={save} />
      <IdeaLab brand={brand} />
      <SourcesLog brand={brand} save={save} />

    </div>
  );
}

/**
 * Como tudo se liga: cada separador alimenta o seguinte e o ciclo fecha no desempenho.
 * Mostra o que está definido em cada passo, com o que falta, e leva lá.
 */
export function BrandFlow({ brand, go }: { brand: Brand; go: (t: string) => void }) {
  const { db } = useStore();
  const pr = profileOf(brand);
  const to = today();
  const focus = channelsOf(brand).filter((c) => c.role === "foco").length;
  const goals = db.goals.filter((g) => g.brand_id === brand.id).length;
  const ideas = db.ideas.filter((i) => i.brand_id === brand.id && !i.used).length;
  const next = db.posts.filter((p) => p.brand_id === brand.id && p.date >= to && p.date <= addDays(to, 30)).length;
  const camps = db.projects.filter((p) => p.brand_id === brand.id && p.type !== "Arranque" && p.status !== "Concluído").length;
  const steps: { tab?: string; href?: string; label: string; feeds: string; done: [boolean, string][] }[] = [
    { tab: "identidade", label: "Identidade", feeds: "voz e regras para as legendas", done: [[!!pr.oneLiner, "essência"], [(brand.voice_traits ?? []).length > 0, "voz"], [!!(brand.words_avoid || pr.noClaims?.length || pr.avoid?.length), "guardrails"]] },
    { tab: "publico", label: "Público", feeds: "sinais para as ideias, segmentos para as campanhas", done: [[(brand.personas ?? []).some((p) => p.name), "segmentos"], [(brand.signals ?? []).length > 0, "sinais"]] },
    { tab: "estrategia", label: "Estratégia", feeds: "redes, cadência e metas", done: [[!!brand.objective, "objetivo"], [focus > 0, "redes em foco"], [goals > 0, "KPIs"]] },
    { tab: "conteudo", label: "Conteúdo", feeds: "ritmo e ideias para o calendário", done: [[brand.pillars.length > 0, "pilares"], [(brand.rhythm ?? []).length > 0, "ritmo"], [ideas > 0, `${ideas} ideias`]] },
    { tab: "campanhas", label: "Campanhas", feeds: "peças com data", done: [[camps > 0, camps ? `${camps} ativas` : "nenhuma ativa"]] },
    { href: "/calendario", label: "Calendário", feeds: "aprovação do cliente", done: [[next > 0, `${next} nos próximos 30 dias`]] },
    { href: "/desempenho", label: "Desempenho", feeds: "o que funciona volta à Estratégia", done: [[db.posts.some((p) => p.brand_id === brand.id && p.status === "Publicado"), "resultados"]] },
  ];
  return (
    <nav className="card pad flow" aria-label="Como a estratégia se liga">
      <div className="section-title" style={{ marginBottom: 8 }}><h2>Como tudo se liga</h2><span className="tiny muted">cada passo alimenta o seguinte</span></div>
      <ol className="flow-list">
        {steps.map((s) => {
          const ok = s.done.filter((d) => d[0]).length;
          const body = (
            <>
              <span className={`flow-dot ${ok === s.done.length ? "full" : ok ? "half" : ""}`} aria-hidden />
              <b>{s.label}</b>
              <span className="tiny muted">{s.done.map(([d, l]) => (d ? "✓ " : "○ ") + l).join("  ")}</span>
              <span className="tiny faint">→ {s.feeds}</span>
            </>
          );
          return <li key={s.label}>{s.tab ? <button className="flow-step" onClick={() => go(s.tab!)}>{body}</button> : <Link className="flow-step" href={s.href!}>{body}</Link>}</li>;
        })}
      </ol>
    </nav>
  );
}

/** O que a análise de concorrentes diz para a estratégia: a maior oportunidade e a maior ameaça. */
function Landscape({ brand, save }: { brand: Brand; save: (b: Brand) => void }) {
  const pr = profileOf(brand);
  const set = (p: Partial<typeof pr>) => save({ ...brand, profile: { ...pr, ...p } });
  return (
    <div className="card pad col" style={{ gap: 8 }}>
      <div className="section-title" style={{ marginBottom: 0 }}><h2>Face aos concorrentes</h2><span className="spacer" /><Link className="small muted linklike" href="/concorrentes">Ver fichas dos concorrentes</Link></div>
      <div className="kv">
        <div className="k">Maior oportunidade</div><div className="v"><AutoText editable label="Maior oportunidade" value={pr.opportunity ?? ""} placeholder="O espaço que nenhum concorrente ocupa e esta marca pode ganhar" onCommit={(opportunity) => set({ opportunity })} /></div>
        <div className="k">Maior ameaça</div><div className="v"><AutoText editable label="Maior ameaça" value={pr.threat ?? ""} placeholder="O que um concorrente faz melhor e pode custar público" onCommit={(threat) => set({ threat })} /></div>
      </div>
    </div>
  );
}
