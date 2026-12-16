"use client";
import { useEffect, useMemo, useState } from "react";
import { stratOf } from "@/lib/strategy";
import { useRouter } from "next/navigation";
import { FileText, Lightbulb, Plus, TrendingUp, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { addDays, today, uid } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { Lines } from "../charts";
import type { StepProps } from "./shared";
import type { TrendsData, TrendIdea } from "@/app/api/trends/route";

const COLORS = ["#e8a27c", "#6fa58a", "#d98e9b", "#7aa7d6", "#c8a46a"];
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/**
 * Tendências e perguntas do público, dentro do painel: Google Trends (12 meses, regiões, pesquisas a subir),
 * sugestões do Google agrupadas por pergunta (como o AlsoAsked) e um relatório de ideias a partir disso.
 * Dados guardados em insights (kind = 'trends'); refeitos todos os dias quando sobra mais de metade do crédito do Apify,
 * senão todas as semanas, e na auditoria completa.
 */
export function Trends({ brand }: StepProps) {
  const { db, upsert, toast } = useStore();
  const router = useRouter();
  const saved = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "trends").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const data = saved?.data as unknown as TrendsData | undefined;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState("");
  const [term, setTerm] = useState("");
  const [wheelTerm, setWheelTerm] = useState("");
  const [prefix, setPrefix] = useState("");

  const fetchTrends = async (terms?: string[], ideas = true, daily = false) => {
    setBusy(true); setErr("");
    try {
      const r = await postApi<TrendsData & { skip?: boolean }>("/api/trends", { brand, terms, ideas, daily });
      if (r.skip) return;
      const merged: TrendsData = ideas || !data ? r : { ...data, terms: r.terms, trends: r.trends, wheels: [...r.wheels, ...data.wheels.filter((w) => !r.wheels.some((x) => x.term === w.term))], fetched_at: r.fetched_at };
      await upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "trends", data: merged as never, sources: [], created_at: new Date().toISOString() });
    } catch (e) { setErr(e instanceof Error ? e.message : "Não foi possível ler as tendências."); }
    finally { setBusy(false); }
  };
  // Sozinho: quando ainda não há dados, têm mais de um dia (só com crédito de sobra) ou de uma semana, ou as palavras-chave da marca mudaram (uma vez por sessão).
  // Os termos vêm do núcleo das palavras-chave (o nome da marca não é palavra-chave).
  const kwAt = stratOf(brand).keywords?.at ?? "";
  const age = saved ? Date.now() - new Date(saved.created_at).getTime() : Infinity;
  const weekly = !saved || age > 7 * 86400000 || (!!kwAt && kwAt > saved.created_at);
  const stale = weekly || age > 20 * 3600000;
  useEffect(() => {
    const flag = `smd-trends-${brand.id}-${kwAt}`;
    if (!stale || !isLive || busy || sessionStorage.getItem(flag)) return;
    sessionStorage.setItem(flag, "1");
    void fetchTrends(undefined, true, !weekly);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale, brand.id, kwAt]);

  const addTerm = (e: React.FormEvent) => {
    e.preventDefault();
    const t = term.trim();
    if (!t || !data) return;
    if (data.terms.length >= 5) { toast("O Google Trends compara até 5 termos. Retire um primeiro."); return; }
    setTerm("");
    void fetchTrends([...data.terms, t], false);
  };
  const dropTerm = (t: string) => { if (data) void fetchTrends(data.terms.filter((x) => x !== t), false); };

  const trends = data?.trends ?? [];
  const color = (t: string) => COLORS[Math.max(0, (data?.terms ?? []).indexOf(t)) % COLORS.length];
  const series = trends.filter((t) => !hidden.has(t.term) && t.timeline.length).map((t) => ({ name: t.term, color: color(t.term), points: t.timeline.map((p) => ({ x: p.date, y: p.value })) }));
  const cur = trends.find((t) => t.term === focus) ?? trends[0];
  const peak = useMemo(() => {
    if (!cur?.timeline.length) return null;
    const byMonth = new Array(12).fill(0).map(() => [] as number[]);
    for (const p of cur.timeline) { const m = Number(p.date.slice(5, 7)) - 1; if (m >= 0) byMonth[m].push(p.value); }
    const avg = byMonth.map((l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0));
    const top = avg.indexOf(Math.max(...avg)), low = avg.indexOf(Math.min(...avg.filter((x) => x > 0)));
    const last = cur.timeline.slice(-4).reduce((a, p) => a + p.value, 0) / Math.min(4, cur.timeline.length);
    const prev = cur.timeline.slice(-8, -4).reduce((a, p) => a + p.value, 0) / Math.max(1, Math.min(4, cur.timeline.length - 4));
    return { top: MONTHS[top], low: MONTHS[low], dir: prev ? Math.round(((last - prev) / prev) * 100) : 0 };
  }, [cur]);
  const wheel = data?.wheels.find((w) => w.term === wheelTerm) ?? data?.wheels[0];
  const group = wheel?.groups.find((g) => g.prefix === prefix) ?? wheel?.groups[0];

  const toIdea = async (title: string, notes: string, format = "") => {
    await upsert("ideas", { id: uid("id"), brand_id: brand.id, title, source: "Tendência", pillar: "", format, link: "", notes, used: false, created_at: new Date().toISOString(), stage: "ideia" });
    toast("Enviada para o banco de ideias do calendário.");
  };
  const toBrief = async (i: TrendIdea) => {
    const p = emptyPost(uid("p_"), brand.id, addDays(today(), 7));
    await upsert("posts", { ...p, title: i.title, pillar: brand.pillars.includes(i.pillar) ? i.pillar : p.pillar, format: i.format || p.format, status: "Briefing", concept: `${i.hook}\n\nPorquê: ${i.why}\nPesquisa: ${i.source}\nQuando: ${i.when}` });
    router.push(`/publicacao/${p.id}?editar=1`);
  };

  return (
    <section className="strat-block trends" aria-labelledby="tr-h">
      <div className="strat-block-h">
        <h3 id="tr-h"><TrendingUp size={16} aria-hidden /> Tendências de pesquisa e perguntas do público</h3>
        {data && <span className="tiny muted">Google, {(brand.country || "PT").toUpperCase()}, últimos 12 meses · dados de {new Date(data.fetched_at).toLocaleDateString("pt-PT")}, refeitos todas as semanas</span>}
      </div>
      {busy && <p className="tool-busy small" role="status"><span className="tool-dot" aria-hidden />A ler o Google Trends e as perguntas mais feitas no Google. Demora cerca de um minuto.</p>}
      {err && <p className="small late-ink" role="alert" style={{ margin: 0 }}>{err}</p>}
      {!data && !busy && <p className="tiny faint" style={{ margin: 0 }}>{isLive ? "As tendências aparecem aqui depois da auditoria completa." : "Disponível com o painel ligado ao Supabase e ao Apify."}</p>}

      {data && (
        <>
          <div className="tr-terms">
            {data.terms.map((t) => (
              <span key={t} className={`tr-chip ${hidden.has(t) ? "off" : ""} ${cur?.term === t ? "on" : ""}`}>
                <button onClick={() => setFocus(t)} aria-pressed={cur?.term === t}><i style={{ background: color(t) }} />{t}</button>
                <button aria-label={hidden.has(t) ? `Mostrar ${t}` : `Esconder ${t}`} title={hidden.has(t) ? "Mostrar no gráfico" : "Esconder do gráfico"} onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(t)) n.delete(t); else n.add(t); return n; })} className="tr-eye">{hidden.has(t) ? "○" : "●"}</button>
                {data.terms.length > 1 && <button aria-label={`Retirar ${t}`} onClick={() => dropTerm(t)} disabled={busy}><X size={11} /></button>}
              </span>
            ))}
            <form onSubmit={addTerm} className="tr-add">
              <input className="input" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Comparar outro termo" aria-label="Comparar outro termo" disabled={busy} />
              <button className="btn sm icon-btn" aria-label="Acrescentar termo" disabled={busy || !term.trim()}><Plus /></button>
            </form>
          </div>

          {series.length ? <Lines series={series} height={220} /> : <p className="tiny faint">O Google Trends não devolveu dados para estes termos.</p>}

          {cur && (
            <div className="tr-cols">
              <div className="tr-card">
                <span className="cmp-h">{cur.term}</span>
                {peak && (
                  <div className="tr-facts">
                    <div><b>{peak.top}</b><span className="tiny muted">mês de mais procura</span></div>
                    <div><b>{peak.low}</b><span className="tiny muted">mês mais calmo</span></div>
                    <div><b className={peak.dir > 0 ? "up" : peak.dir < 0 ? "down" : ""}>{peak.dir > 0 ? "+" : ""}{peak.dir}%</b><span className="tiny muted">últimas 4 semanas</span></div>
                  </div>
                )}
                {cur.regions.length > 0 && (
                  <>
                    <span className="tiny muted">Onde se pesquisa mais</span>
                    <ul className="tr-bars">{cur.regions.slice(0, 6).map((r) => <li key={r.name}><span className="small">{r.name}</span><span className="tr-bar"><i style={{ width: `${r.value}%`, background: color(cur.term) }} /></span><span className="tiny muted">{r.value}</span></li>)}</ul>
                  </>
                )}
              </div>
              <div className="tr-card">
                <span className="cmp-h">A subir</span>
                {cur.rising.length ? (
                  <ul className="tr-list">{cur.rising.slice(0, 8).map((r) => (
                    <li key={r.query}><span className="small">{r.query}</span><span className="chip t-sage">{/^\d+$/.test(r.value) ? `+${r.value}%` : r.value}</span>
                      <button className="btn ghost sm icon-btn" aria-label={`Criar ideia a partir de ${r.query}`} onClick={() => toIdea(`Responder à pesquisa: ${r.query}`, `Pesquisa a subir no Google Trends (${cur.term}).`)}><Lightbulb /></button></li>
                  ))}</ul>
                ) : <span className="tiny faint">Sem pesquisas a subir.</span>}
              </div>
              <div className="tr-card">
                <span className="cmp-h">Mais pesquisadas</span>
                {cur.top.length ? <ul className="tr-bars">{cur.top.slice(0, 8).map((r) => <li key={r.query}><span className="small">{r.query}</span><span className="tr-bar"><i style={{ width: `${r.value}%`, background: color(cur.term) }} /></span><span className="tiny muted">{r.value}</span></li>)}</ul> : <span className="tiny faint">Sem dados.</span>}
              </div>
            </div>
          )}

          {wheel && wheel.groups.length > 0 && (
            <div className="tr-wheel-wrap">
              <div className="row wrap" style={{ gap: 8 }}>
                <span className="cmp-h">O que as pessoas perguntam ao Google</span>
                <span className="spacer" />
                {data.wheels.length > 1 && data.wheels.map((w) => <button key={w.term} className={`btn sm ${wheel.term === w.term ? "primary" : ""}`} aria-pressed={wheel.term === w.term} onClick={() => { setWheelTerm(w.term); setPrefix(""); }}>{w.term}</button>)}
              </div>
              <div className="tr-wheel-grid">
                <div className="tr-wheel" role="group" aria-label={`Perguntas sobre ${wheel.term}`}>
                  <svg viewBox="0 0 100 100" className="tr-wheel-lines" aria-hidden>
                    {wheel.groups.map((g, i) => { const a = -Math.PI / 2 + (i / wheel.groups.length) * Math.PI * 2; return <line key={g.prefix} x1="50" y1="50" x2={50 + Math.cos(a) * 36} y2={50 + Math.sin(a) * 36} />; })}
                  </svg>
                  <span className="tr-core">{wheel.term}</span>
                  {wheel.groups.map((g, i) => {
                    const a = -Math.PI / 2 + (i / wheel.groups.length) * Math.PI * 2;
                    const on = group?.prefix === g.prefix;
                    return (
                      <button key={g.prefix} className={`tr-petal ${on ? "on" : ""}`} style={{ left: `${50 + Math.cos(a) * 36}%`, top: `${50 + Math.sin(a) * 36}%`, width: 44 + g.items.length * 3, height: 44 + g.items.length * 3 }} aria-pressed={on} onClick={() => setPrefix(g.prefix)}>
                        <b>{g.prefix}</b><span>{g.items.length}</span>
                      </button>
                    );
                  })}
                </div>
                {group && (
                  <ul className="tr-questions">
                    {group.items.map((q) => (
                      <li key={q}><span className="small">{q}</span><button className="btn ghost sm" onClick={() => toIdea(q.endsWith("?") ? q : `${q[0].toUpperCase()}${q.slice(1)}?`, `Pergunta feita no Google (sugestões para "${group.prefix} ${wheel.term}").`, "Carrossel")}><Lightbulb /> Ideia</button></li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {(data.youtube ?? []).length > 0 && (
            <div className="col" style={{ gap: 8 }}>
              <span className="cmp-h">O que se procura no YouTube</span>
              <div className="tr-yt">
                {(data.youtube ?? []).map((y) => (
                  <div key={y.term} className="tr-card">
                    <span className="tiny muted">{y.term}</span>
                    <ul className="tr-list">{y.items.slice(0, 6).map((q) => (
                      <li key={q}><span className="small">{q}</span><button className="btn ghost sm icon-btn" aria-label={`Criar ideia a partir de ${q}`} onClick={() => toIdea(`Vídeo: ${q}`, `Pesquisa sugerida pelo YouTube para "${y.term}".`, "Reel")}><Lightbulb /></button></li>
                    ))}</ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.asked.length > 0 && (
            <details className="tr-asked">
              <summary className="cmp-h">Outras perguntas que o Google mostra ({data.asked.length})</summary>
              <ul>{data.asked.map((q) => <li key={q.question}><b className="small">{q.question}</b>{q.answer && <span className="tiny muted">{q.answer}</span>}</li>)}</ul>
            </details>
          )}

          {data.ideas.length > 0 && (
            <div className="col" style={{ gap: 10 }}>
              <span className="cmp-h">Ideias a partir das tendências</span>
              <div className="tr-ideas">
                {data.ideas.map((i) => (
                  <article key={i.title} className="tr-idea">
                    <div className="row wrap" style={{ gap: 6 }}><span className="chip t-peach">{i.format}</span>{i.pillar && <span className="chip">{i.pillar}</span>}<span className="tiny muted">{i.when}</span></div>
                    <b>{i.title}</b>
                    <p className="small" style={{ margin: 0 }}>&ldquo;{i.hook}&rdquo;</p>
                    <span className="tiny muted">Pesquisa: {i.source}</span>
                    <div className="row" style={{ gap: 6, marginTop: "auto" }}>
                      <button className="btn primary sm" onClick={() => toBrief(i)}><FileText /> Criar briefing</button>
                      <button className="btn sm" onClick={() => toIdea(i.title, `${i.hook}\n${i.why}\nPesquisa: ${i.source}\nQuando: ${i.when}`, i.format)}><Lightbulb /> Banco de ideias</button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
          {data.errors?.length > 0 && <p className="tiny muted" style={{ margin: 0 }}>Avisos: {data.errors.join(" · ")}</p>}
        </>
      )}
    </section>
  );
}
