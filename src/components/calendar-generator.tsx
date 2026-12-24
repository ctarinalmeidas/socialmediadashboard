"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarPlus, ChevronDown, ExternalLink, Minus, Plus, RotateCcw } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool, savedTool } from "@/lib/use-tool";
import { addDays, dayMonth, monthName, parseDate, toISODate, today, uid, weekStart, weekday } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { FORMATS, PLATFORMS } from "@/lib/constants";
import { INTENT_LABEL } from "@/lib/content-mix";
import { pieceNote } from "@/lib/piece-text";
import { verified } from "@/lib/overview";
import { cadenceOf, defaultPeriod, EVIDENCE_SOURCES, factsText, planFacts, planSlots, type Fact, type FactSource, type Slot } from "@/lib/plan-facts";
import type { Brand, Post } from "@/lib/types";
import { ToolStatus } from "./tool-ui";
import { FormatIcon, PlatformIcon } from "./platform-icon";
import { Media } from "./ui";
import { usedBy } from "@/lib/idea-bank";

type Item = { slot: string; format: string; title: string; sub?: string; hook: string; concept: string; cta: string; intent: string; basis: string[]; why: string };
type Direction = { theme: string; basis: string[]; weeks: { week: number; focus: string; basis: string[] }[]; avoid: { text: string; basis: string[] }[] };
type Out = { direction: Direction; items: Item[] };
/** O que fica guardado: a resposta e a fotografia dos lugares e factos usados (para voltar a abrir igual). */
type Saved = Out & { slots: Slot[]; facts: Fact[]; from: string; to: string };
type Row = Item & { s: Slot; facts: Fact[]; grounded: boolean; date: string };

const SOURCES: FactSource[] = ["Estratégia", "Auditoria", "Analítica", "Concorrentes", "Tendências", "Público", "Produtos", "Datas", "Ideias"];
const SOURCE_HREF: Partial<Record<FactSource, string>> = { Estratégia: "/estrategia", Auditoria: "/marca#diagnostico", Analítica: "/analitica", Concorrentes: "/concorrentes", Tendências: "/tendencias", Público: "/estrategia?passo=publico", Produtos: "/marca?tab=produtos" };
const SOURCE_TONE: Record<FactSource, string> = { Estratégia: "ink", Auditoria: "rose", Analítica: "sage", Concorrentes: "peach", Tendências: "sky", Público: "rose", Produtos: "peach", Datas: "ink", Ideias: "sage" };

/**
 * Gerar calendário (pedido da Cat a 16/12): propostas para o mês construídas a partir da estratégia, da auditoria,
 * da Analítica (testes estatísticos), dos concorrentes e das tendências do nicho. Cada proposta mostra os factos
 * em que se apoia; sem facto de desempenho, concorrência, tendência ou público, não fica marcada.
 * Nada entra no calendário sem a pessoa rever: as escolhidas ficam como "Ideia".
 */
export function CalendarGenerator({ brand }: { brand: Brand }) {
  const { db, upsert, toast } = useStore();
  const router = useRouter();
  const now = today();
  const t = useTool<Out>("calendario");
  const saved = savedTool<Saved>(db.insights, brand.id, "calendario");

  const periods = useMemo(() => {
    const base = parseDate(now);
    const list = [0, 1, 2].map((k) => {
      const m = new Date(base.getFullYear(), base.getMonth() + k, 1);
      const from = toISODate(m), to = toISODate(new Date(m.getFullYear(), m.getMonth() + 1, 0));
      return { key: from.slice(0, 7), label: monthName(m.getMonth()), from: from < now ? addDays(now, 1) : from, to };
    }).filter((p) => p.from <= p.to);
    return list;
  }, [now]);
  const def = defaultPeriod(now);
  const [period, setPeriod] = useState(() => periods.find((p) => p.to === def.to) ?? periods[0]);

  const cadence = useMemo(() => cadenceOf(brand, db, now), [brand, db, now]);
  const [perWeek, setPerWeek] = useState<Record<string, number>>(() => Object.fromEntries(cadence.map((c) => [c.platform, c.perWeek])));
  useEffect(() => { setPerWeek((p) => ({ ...Object.fromEntries(cadence.map((c) => [c.platform, c.perWeek])), ...p })); }, [cadence]);
  const [notes, setNotes] = useState("");
  const [openSrc, setOpenSrc] = useState<FactSource | null>(null);

  const facts = useMemo(() => planFacts(brand, db, period.from, period.to, now), [brand, db, period, now]);
  const slots = useMemo(() => planSlots(brand, db, period.from, period.to, perWeek), [brand, db, period, perWeek]);
  const bySource = useMemo(() => SOURCES.map((s) => ({ s, list: facts.filter((f) => f.source === s) })), [facts]);
  const evidence = facts.filter((f) => EVIDENCE_SOURCES.includes(f.source)).length;

  // Resultado a mostrar: o acabado de gerar ou o último guardado.
  const [result, setResult] = useState<Saved | null>(saved?.out ?? null);
  useEffect(() => { if (!result && saved?.out) setResult(saved.out); }, [saved?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    const lines = slots.map((s) => `${s.id} · ${s.date} · ${weekday(s.date)} · ${s.platform} · ${s.pillar || "pilar livre"} · ${s.format || "formato livre"}${s.series ? ` · rubrica “${s.series}”` : ""}${s.reactive ? " · reativo" : ""}`).join("\n");
    const out = await t.run({ brand, from: period.from, to: period.to, slots: lines, facts: factsText(facts), notes });
    if (!out) return;
    const snap: Saved = { ...out, slots, facts, from: period.from, to: period.to };
    setResult(snap);
    upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "tool", data: { tool: "calendario", out: snap } as unknown as never, sources: [], created_at: new Date().toISOString() });
  };

  return (
    <div className="gc col">
      <div className="page-head">
        <div className="col" style={{ gap: 4 }}>
          <Link href="/calendario" className="tiny muted linklike row" style={{ gap: 4 }}><ArrowLeft size={13} /> Calendário</Link>
          <h1>Gerar calendário</h1>
        </div>
      </div>

      {result ? (
        <Proposals brand={brand} r={result} onRedo={() => { setResult(null); t.reset(); }} onDone={(posts, ideas) => {
          for (const p of posts) upsert("posts", p);
          for (const [id, post] of ideas) { const i = db.ideas.find((x) => x.id === id); if (i) upsert("ideas", usedBy(i, post)); }
          toast(`${posts.length} ${posts.length === 1 ? "publicação ficou" : "publicações ficaram"} no calendário como Ideia.`);
          router.push("/calendario");
        }} />
      ) : (
        <>
          <section className="card pad col gc-setup" style={{ gap: 18 }} aria-labelledby="gc-period">
            <div className="col" style={{ gap: 8 }}>
              <h2 id="gc-period" className="gc-h">Período</h2>
              <div className="row wrap" style={{ gap: 8 }}>
                {periods.map((p) => (
                  <button key={p.key} className={`chip gc-pill ${p.key === period.key ? "on" : ""}`} aria-pressed={p.key === period.key} onClick={() => setPeriod(p)}>
                    {p.label.charAt(0).toUpperCase() + p.label.slice(1)}{p.from !== `${p.key}-01` ? ` · a partir de ${dayMonth(p.from)}` : ""}
                  </button>
                ))}
              </div>
            </div>

            <div className="col" style={{ gap: 8 }}>
              <h2 className="gc-h">Cadência por rede</h2>
              {cadence.length === 0 ? (
                <p className="small muted" style={{ margin: 0 }}>A marca ainda não tem redes. Junte os links em <Link className="linklike" href="/marca">Marca</Link>.</p>
              ) : (
                <div className="gc-cad">
                  {cadence.map((c) => (
                    <div key={c.platform} className="gc-cad-row">
                      <PlatformIcon name={c.platform} size={16} />
                      <span className="small" style={{ minWidth: 76 }}>{c.platform}</span>
                      <div className="gc-step" role="group" aria-label={`Publicações por semana no ${c.platform}`}>
                        <button className="btn ghost icon-btn sm" aria-label="Menos uma" onClick={() => setPerWeek((p) => ({ ...p, [c.platform]: Math.max(0, (p[c.platform] ?? 0) - 1) }))}><Minus size={13} /></button>
                        <b className="small" aria-live="polite">{perWeek[c.platform] ?? 0}</b>
                        <button className="btn ghost icon-btn sm" aria-label="Mais uma" onClick={() => setPerWeek((p) => ({ ...p, [c.platform]: Math.min(7, (p[c.platform] ?? 0) + 1) }))}><Plus size={13} /></button>
                      </div>
                      <span className="tiny muted">
                        por semana · {c.from === "estrategia" ? "da estratégia" : c.from === "ritmo" ? `ritmo atual da marca: ${String(c.observed).replace(".", ",")} por semana` : "sem histórico: mínimo"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <span className="tiny muted">{slots.length} {slots.length === 1 ? "lugar" : "lugares"} no período{slots.some((s) => s.reactive) ? `, ${slots.filter((s) => s.reactive).length} reativos (${brand.reactive ?? 20}% da estratégia)` : ""}. Dias que já têm publicação na mesma rede ficam de fora.{brand.pillars.length ? " Os pilares seguem a divisão da estratégia." : ""}</span>
            </div>

            <div className="col" style={{ gap: 10 }}>
              <h2 className="gc-h">Em que se baseia</h2>
              <div className="gc-sources">
                {bySource.filter((x) => x.s !== "Datas" && x.s !== "Ideias").map(({ s, list }) => (
                  <SourceTile key={s} source={s} list={list} open={openSrc === s} toggle={() => setOpenSrc(openSrc === s ? null : s)} />
                ))}
              </div>
              {openSrc && (
                <ul className={`gc-src-list rise t-${SOURCE_TONE[openSrc]}`} aria-label={`Dados de ${openSrc}`}>
                  {bySource.find((x) => x.s === openSrc)?.list.map((f) => <li key={f.id} className="small">{f.text}</li>)}
                </ul>
              )}
              {bySource.filter((x) => (x.s === "Datas" || x.s === "Ideias") && x.list.length).map(({ s, list }) => (
                <span key={s} className="tiny muted">{s === "Datas" ? `Datas-chave no período: ${list.map((f) => f.label).join(", ")}.` : `${list.length} ${list.length === 1 ? "ideia" : "ideias"} por usar no banco.`}</span>
              ))}
            </div>

            <label className="col" style={{ gap: 6 }}>
              <span className="gc-h">Notas para este período <span className="tiny muted" style={{ fontWeight: 400 }}>(opcional)</span></span>
              <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Lançamentos, eventos, pedidos do cliente" />
            </label>

            <div className="row wrap" style={{ gap: 12 }}>
              <button className="btn primary" disabled={t.busy || !slots.length || evidence === 0} onClick={run}>
                <CalendarPlus className={t.busy ? "spin" : ""} /> Gerar {slots.length} {slots.length === 1 ? "proposta" : "propostas"}
              </button>
              {evidence === 0 && <span className="small muted">Ainda não há dados de desempenho, concorrentes, tendências ou público para esta marca. Sem eles, o calendário seria genérico.</span>}
              {!brand.pillars.length && evidence > 0 && <span className="small muted">Sem pilares definidos na <Link className="linklike" href="/estrategia?passo=pilares">Estratégia</Link>, o pilar fica livre.</span>}
            </div>
            <ToolStatus t={t} busyText="A cruzar os dados e a montar o mês. Demora 1 a 2 minutos." />
          </section>
          {saved && <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setResult(saved.out)}>Abrir a última proposta ({dayMonth(saved.at.slice(0, 10))})</button>}
        </>
      )}
    </div>
  );
}

function SourceTile({ source, list, open, toggle }: { source: FactSource; list: Fact[]; open: boolean; toggle: () => void }) {
  const empty = !list.length;
  return (
    <div className={`gc-src t-${SOURCE_TONE[source]}${empty ? " off" : ""}${open ? " on" : ""}`}>
      <button className="gc-src-head" onClick={toggle} disabled={empty} aria-expanded={open}>
        <span className="gc-src-n">{list.length}</span>
        <span className="small">{source}</span>
        {!empty && <ChevronDown size={13} className={open ? "rot" : ""} aria-hidden />}
      </button>
      {empty ? (
        SOURCE_HREF[source] ? <Link className="tiny muted linklike" href={SOURCE_HREF[source]!}>Sem dados</Link> : <span className="tiny muted">Sem dados</span>
      ) : <span className="tiny muted">{open ? "Ocultar" : "Ver os dados"}</span>}
    </div>
  );
}

function Proposals({ brand, r, onRedo, onDone }: { brand: Brand; r: Saved; onRedo: () => void; onDone: (p: Post[], ideas: [string, string][]) => void }) {
  const factMap = useMemo(() => new Map(r.facts.map((f) => [f.id, f])), [r.facts]);
  const allText = useMemo(() => r.facts.map((f) => f.text).join(" "), [r.facts]);
  // Ganchos e conceitos podem contar coisas ("3 formas de…", "5 slides"): números pequenos passam; métricas não.
  const small = `${allText} 1 2 3 4 5 6 7 8 9 10`;
  const slotMap = useMemo(() => new Map(r.slots.map((s) => [s.id, s])), [r.slots]);
  const factsOf = (ids: string[]) => [...new Set(ids)].map((id) => factMap.get(id.trim())).filter(Boolean) as Fact[];

  // Validação: só factos que existem, números que existem nos factos, um item por lugar.
  const initial = useMemo<Row[]>(() => {
    const seen = new Set<string>();
    return r.items.flatMap((i) => {
      const s = slotMap.get(i.slot);
      if (!s || seen.has(i.slot)) return [];
      seen.add(i.slot);
      // O pilar do lugar vem da estratégia: o facto do pilar entra sempre, mesmo que o modelo não o cite.
      const pillarFact = r.facts.find((f) => f.source === "Estratégia" && f.pillar && f.pillar === s.pillar);
      const facts = factsOf([...(pillarFact ? [pillarFact.id] : []), ...i.basis]);
      const grounded = facts.some((f) => EVIDENCE_SOURCES.includes(f.source));
      const fmt = s.format || (FORMATS.includes(i.format) ? i.format : "Carrossel");
      return [{ ...i, s, facts, grounded, date: s.date, format: fmt, why: verified(i.why, allText), concept: verified(i.concept, small), hook: verified(i.hook, small), sub: verified(i.sub ?? "", small) }];
    }).sort((a, b) => (a.date + a.s.platform).localeCompare(b.date + b.s.platform));
  }, [r]); // eslint-disable-line react-hooks/exhaustive-deps

  const [rows, setRows] = useState<Row[]>(initial);
  const [off, setOff] = useState<Set<string>>(() => new Set(initial.filter((x) => !x.grounded).map((x) => x.slot)));
  const edit = (slot: string, p: Partial<Row>) => setRows((l) => l.map((x) => (x.slot === slot ? { ...x, ...p } : x)));
  const chosen = rows.filter((x) => !off.has(x.slot));

  const weeks = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const x of rows) m.set(weekStart(x.date), [...(m.get(weekStart(x.date)) ?? []), x]);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);
  const d = r.direction;

  const toPosts = (): Post[] => chosen.map((x) => {
    const basis = x.facts.map((f) => `• ${f.source}: ${f.text}`).join("\n");
    return {
      ...emptyPost(uid("p_"), brand.id, x.date),
      title: x.title,
      format: x.format,
      platforms: [PLATFORMS.includes(x.s.platform) ? x.s.platform : "Instagram"],
      pillar: brand.pillars.includes(x.s.pillar) ? x.s.pillar : "",
      intent: x.intent, reactive: x.s.reactive,
      objective: x.why,
      concept: [pieceNote(x.title, x.sub), x.concept, x.cta && `Chamada à ação: ${x.cta}`, basis && `Com base em:\n${basis}`].filter(Boolean).join("\n\n"),
      caption: x.hook,
    };
  });

  return (
    <div className="col" style={{ gap: 16 }}>
      <section className="card pad col gc-dir rise" style={{ gap: 12 }} aria-labelledby="gc-dir-h">
        <div className="row" style={{ gap: 8 }}>
          <h2 id="gc-dir-h" className="gc-h">Direção do mês</h2>
          <span className="tiny muted">{dayMonth(r.from)} a {dayMonth(r.to)}</span>
          <span className="spacer" />
          <button className="btn ghost sm" onClick={onRedo}><RotateCcw size={13} /> Gerar de novo</button>
        </div>
        {d.theme && <p className="gc-theme">{verified(d.theme, allText)}</p>}
        <Basis facts={factsOf(d.basis)} />
        {d.weeks.length > 0 && (
          <ol className="gc-weeks">
            {d.weeks.map((w) => (
              <li key={w.week}><span className="gc-wk">Semana {w.week}</span><span className="small">{verified(w.focus, allText)}</span><Basis facts={factsOf(w.basis)} compact /></li>
            ))}
          </ol>
        )}
        {d.avoid.length > 0 && (
          <div className="col" style={{ gap: 6 }}>
            <span className="tiny muted">A reduzir</span>
            {d.avoid.map((a, i) => <div key={i} className="row wrap" style={{ gap: 6 }}><span className="small">{verified(a.text, allText)}</span><Basis facts={factsOf(a.basis)} compact /></div>)}
          </div>
        )}
      </section>

      {weeks.map(([w, list]) => (
        <section key={w} className="col" style={{ gap: 8 }} aria-label={`Semana de ${dayMonth(w)}`}>
          <h3 className="gc-week-h">Semana de {dayMonth(w)}</h3>
          {list.map((x) => <ProposalCard key={x.slot} x={x} on={!off.has(x.slot)} toggle={() => setOff((s) => { const n = new Set(s); if (n.has(x.slot)) n.delete(x.slot); else n.add(x.slot); return n; })} edit={(p) => edit(x.slot, p)} min={r.from} max={r.to} />)}
        </section>
      ))}

      <div className="gc-bar">
        <span className="small muted">{chosen.length} de {rows.length} escolhidas. Ficam no calendário como Ideia, com os dados no briefing.</span>
        <span className="spacer" />
        <button className="btn primary" disabled={!chosen.length} onClick={() => { const posts = toPosts(); const ideas = new Map<string, string>(); chosen.forEach((x, k) => x.facts.forEach((f) => { if (f.idea && !ideas.has(f.idea)) ideas.set(f.idea, posts[k].id); })); onDone(posts, [...ideas]); }}><CalendarPlus /> Pôr {chosen.length} no calendário</button>
      </div>
    </div>
  );
}

function ProposalCard({ x, on, toggle, edit, min, max }: { x: Row; on: boolean; toggle: () => void; edit: (p: Partial<Row>) => void; min: string; max: string }) {
  const dd = parseDate(x.date);
  return (
    <article className={`gc-card${on ? "" : " off"}`}>
      <label className="gc-check"><input type="checkbox" checked={on} onChange={toggle} aria-label={`Incluir “${x.title}”`} /></label>
      <div className="gc-date">
        <span className="wd">{weekday(x.date).slice(0, 3)}</span>
        <span className="d">{dd.getDate()}</span>
        <input type="date" className="gc-date-in" value={x.date} min={min} max={max} onChange={(e) => e.target.value && edit({ date: e.target.value })} aria-label="Mudar o dia" />
      </div>
      <div className="col" style={{ gap: 6, minWidth: 0, flex: 1 }}>
        <div className="row wrap" style={{ gap: 6 }}>
          <span className="gc-meta"><PlatformIcon name={x.s.platform} size={13} /> {x.s.platform}</span>
          <span className="gc-meta"><FormatIcon format={x.format} /> {x.format}</span>
          {x.s.pillar && <span className="chip">{x.s.pillar}</span>}
          {x.intent && <span className="tiny muted">{INTENT_LABEL[x.intent] ?? x.intent}</span>}
          {x.s.reactive && <span className="chip t-peach">Reativo</span>}
        </div>
        <input className="gc-title" value={x.title} onChange={(e) => edit({ title: e.target.value })} aria-label="Título" />
        <input className="gc-sub" value={x.sub ?? ""} onChange={(e) => edit({ sub: e.target.value })} placeholder="Frase que acompanha o título" aria-label="Frase que acompanha o título na peça" />
        <textarea className="gc-hook" rows={1} value={x.hook} onChange={(e) => edit({ hook: e.target.value })} aria-label="Primeira linha da legenda" />
        {x.concept && <p className="small muted" style={{ margin: 0 }}>{x.concept}{x.cta ? ` Chamada à ação: ${x.cta}` : ""}</p>}
        {x.grounded ? (
          <>
            {x.why && <p className="tiny" style={{ margin: 0 }}>{x.why}</p>}
            <Basis facts={x.facts} />
          </>
        ) : (
          <p className="tiny late-ink" style={{ margin: 0 }}>Sem dado de desempenho, concorrência, tendência ou público que sustente esta proposta. Fica fora, a não ser que a escolha.</p>
        )}
      </div>
    </article>
  );
}

/** Pílulas com os factos citados; cada uma abre o facto completo, com a imagem e a ligação quando existem. */
function Basis({ facts, compact }: { facts: Fact[]; compact?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!facts.length) return null;
  const f = facts.find((x) => x.id === open);
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row wrap gc-basis" style={{ gap: 6 }}>
        {!compact && <span className="tiny muted">Com base em</span>}
        {facts.map((x) => (
          <button key={x.id} className={`gc-fact t-${SOURCE_TONE[x.source]}${open === x.id ? " on" : ""}`} aria-expanded={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)} title={x.text}>
            <span className="gc-fact-src">{x.source}</span> {x.label}
          </button>
        ))}
      </div>
      {f && (
        <div className="gc-fact-open rise">
          {f.img && <Media url={f.img} seed={f.id} className="gc-fact-img" />}
          <div className="col" style={{ gap: 4, minWidth: 0 }}>
            <span className="small">{f.text}</span>
            <div className="row wrap" style={{ gap: 10 }}>
              {f.href && <Link className="tiny linklike" href={f.href}>Ver em {f.source}</Link>}
              {f.url && <a className="tiny linklike row" style={{ gap: 3 }} href={f.url} target="_blank" rel="noopener noreferrer">Abrir publicação <ExternalLink size={11} /></a>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
