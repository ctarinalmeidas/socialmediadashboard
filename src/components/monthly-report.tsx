"use client";
/** Relatório mensal privado: arquivo por mês e relatório (pedido da Cat a 22/12). Só tons de cinza e preto. Contas em `src/lib/monthly-report.ts`. */
import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { ChevronLeft, ChevronRight, Download, Lock } from "lucide-react";
import { useStore } from "@/lib/store";
import { addDays, dayMonth, parseDate } from "@/lib/format";
import { fmt, pct } from "@/lib/metrics";
import { buildReport, closeDate, dueMonths, lisbonDay, monthOnly, monthRange, monthTitle, reportRow, reportsOf, shiftMonth, type MonthlyReport, type ReportDay, type ReportKpi, type ReportPost } from "@/lib/monthly-report";
import type { Brand } from "@/lib/types";
import { Media } from "./ui";

const n1 = (n: number) => n.toLocaleString("pt-PT", { maximumFractionDigits: 1 });
const signed = (n: number, d = 0) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("pt-PT", { maximumFractionDigits: d })}`;
const times = (r: number) => `${n1(r)}×`;
const plural = (n: number, one: string, many: string) => `${fmt(n)} ${n === 1 ? one : many}`;

/** Relatórios gravados da marca e o mês em curso, calculado no momento e nunca gravado. */
export function useReports(brand: Brand | null) {
  const { db, ready, upsert } = useStore();
  const today = lisbonDay(new Date());
  const saved = useMemo(() => (brand ? reportsOf(db.insights, brand.id) : []), [db.insights, brand]);
  const running = useMemo(() => (brand && ready ? buildReport({ ...db, brand }, today.slice(0, 7), today) : null), [db, brand, ready, today]);
  // O cron das 7h00 grava-os; se um mês terminado faltar (falha do cron ou modo demonstração), grava-se ao abrir.
  const tried = useRef(new Set<string>());
  useEffect(() => {
    if (!brand || !ready) return;
    for (const m of dueMonths(brand.created_at, new Map(saved.map((r) => [r.month, true])), today)) {
      const key = `${brand.id}|${m}`;
      if (tried.current.has(key)) continue;
      tried.current.add(key);
      upsert("insights", reportRow(brand.id, buildReport({ ...db, brand }, m, today)));
    }
  }, [brand, ready, saved, db, today, upsert]);
  return { saved, running, today };
}

/* ---------- Arquivo ---------- */
export function ReportArchive({ brand }: { brand: Brand }) {
  const { saved, running } = useReports(brand);
  const all = [...(running ? [{ r: running, live: true }] : []), ...saved.filter((r) => r.month !== running?.month).map((r) => ({ r, live: false }))];
  const years = [...new Set(all.map((x) => x.r.month.slice(0, 4)))];
  return (
    <div className="mr">
      {years.map((y) => (
        <section key={y} aria-labelledby={`mr-${y}`}>
          <h2 id={`mr-${y}`} className="mr-year">{y}</h2>
          <div className="mr-months">
            {all.filter((x) => x.r.month.startsWith(y)).map(({ r, live }) => {
              const v = (key: string) => r.kpis.find((k) => k.key === key)?.value ?? null;
              const covers = [...r.top, ...r.low].slice(0, 4);
              return (
                <Link key={r.month} href={`/relatorios/${r.month}`} className="mr-card mr-month">
                  <span className="mr-month-h"><b>{cap(monthOnly(r.month))}</b><span>{state(r, live)}</span></span>
                  <span className="mr-covers" aria-hidden>
                    {[0, 1, 2, 3].map((i) => covers[i] ? <Cover key={i} p={covers[i]} /> : <span key={i} className="mr-cover" />)}
                  </span>
                  <span className="mr-month-f">{plural(v("posts") ?? 0, "publicação", "publicações")}{v("interactions") !== null && `, ${plural(v("interactions")!, "interação", "interações")}`}</span>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const state = (r: MonthlyReport, live: boolean) => (live ? "Em curso" : r.closed ? "Fechado" : `Fecha a ${dayMonth(closeDate(r.month))}`);

/** Capa em tons de cinza quando não há imagem. */
function Cover({ p }: { p: Pick<ReportPost, "cover" | "kind" | "id"> }) {
  return p.cover ? <Media url={p.cover} kind={p.kind} seed={p.id} className="mr-cover" /> : <span className="mr-cover" />;
}

/* ---------- Relatório de um mês ---------- */
export function ReportView({ brand, month }: { brand: Brand; month: string }) {
  const { saved, running } = useReports(brand);
  const live = running?.month === month;
  const r = live ? running : saved.find((x) => x.month === month);
  useEffect(() => {
    const t = document.title;
    document.title = `${brand.name}, ${monthTitle(month)}`;
    return () => { document.title = t; };
  }, [brand.name, month]);
  const has = (m: string) => m === running?.month || saved.some((x) => x.month === m);
  const older = shiftMonth(month, -1), newer = shiftMonth(month, 1);

  const head = (
    <header className="mr-head">
      <div>
        <Link href="/relatorios" className="mr-back no-print"><ChevronLeft size={15} aria-hidden /> Todos os meses</Link>
        <h1>{monthTitle(month)}</h1>
        <p><Lock size={13} aria-hidden /> {brand.name}, relatório interno</p>
      </div>
      <div className="row no-print" style={{ gap: 8 }}>
        {has(older) && <Link className="btn icon-btn" href={`/relatorios/${older}`} aria-label={monthTitle(older)}><ChevronLeft /></Link>}
        {has(newer) && <Link className="btn icon-btn" href={`/relatorios/${newer}`} aria-label={monthTitle(newer)}><ChevronRight /></Link>}
        {r && <button className="btn primary" onClick={() => window.print()}><Download /> Exportar PDF</button>}
      </div>
    </header>
  );
  if (!r) return <div className="mr">{head}<div className="mr-card"><h2>Sem relatório deste mês</h2><p className="mr-sub">Os relatórios começam no mês em que a marca entrou no painel.</p></div></div>;

  const before = monthOnly(older);
  const maxF = Math.max(1, ...r.formats.map((f) => f.perPost));
  const bench = r.bench.filter((b) => b.rate !== null).sort((a, b) => b.rate! - a.rate!);
  const maxB = Math.max(0.01, ...bench.map((b) => b.rate!));
  const me = bench.findIndex((b) => b.self);
  const mix = [{ l: "Gostos", v: r.mix.likes }, { l: "Comentários", v: r.mix.comments }, { l: "Partilhas", v: r.mix.shares }].filter((x) => x.v > 0);
  const total = mix.reduce((s, x) => s + x.v, 0);
  const open = r.notes.filter((n) => n.state === "aberta").length, closed = r.notes.filter((n) => n.state === "concluida").length;

  return (
    <article className="mr">
      {head}
      <section className="mr-card mr-lead" aria-label="Resumo">
        <p>{r.summary}</p>
        <div className="mr-kpis">{r.kpis.map((k) => <Kpi key={k.key} k={k} before={before} />)}</div>
      </section>

      {r.goals.length > 0 && (
        <Block title="Objetivos" sub="Valor no mês face ao alvo">
          <Bars rows={r.goals.map((g) => ({ l: g.name, s: g.due ? `até ${dayMonth(g.due)}` : "", v: g.value === null ? "Por medir" : `${g.unit === "%" ? pct(g.value) : fmt(g.value)} de ${g.unit === "%" ? pct(g.target) : fmt(g.target)}`, w: g.progress ?? 0, on: true }))} />
        </Block>
      )}

      <div className="mr-two">
        <Block title="Calendário do mês" sub={r.calendar.planned ? `${plural(r.calendar.planned, "publicação planeada", "publicações planeadas")} no painel` : undefined}><Calendar r={r} /></Block>
        <Block title="Publicações do mês" sub={r.low.length ? "As 3 com mais interações e as 2 com menos" : "As que tiveram mais interações"}>
          {r.top.length ? <ul className="mr-posts">{[...r.top, ...r.low].map((p) => <PostRow key={p.id} p={p} />)}</ul> : <p className="mr-sub">Sem resultados recolhidos neste mês.</p>}
        </Block>
      </div>

      {total > 0 && (
        <div className="mr-two">
          <Block title="Evolução das interações" sub="Acumulado do mês"><Growth r={r} before={before} /></Block>
          <Block title="Tipo de interações" sub={`${fmt(total)} no total`}>
            <Bars rows={mix.map((x, i) => ({ l: x.l, s: pct((x.v / total) * 100), v: fmt(x.v), w: x.v / total, on: i === 0 }))} />
          </Block>
        </div>
      )}

      {(r.formats.length > 0 || bench.length > 1) && (
        <div className="mr-two">
          {r.formats.length > 0 && (
            <Block title="O que funcionou" sub="Interações medianas por publicação, por formato">
              <Bars rows={r.formats.map((f, i) => ({ l: f.name, s: plural(f.n, "publicação", "publicações"), v: fmt(Math.round(f.perPost)), w: f.perPost / maxF, on: i === 0 }))} />
              {r.content.length > 0 && <Lines rows={r.content.map((c) => ({ l: c.name, s: `${c.ask}, ${plural(c.n, "publicação", "publicações")}`, v: `${times(c.ratio)} o habitual` }))} />}
            </Block>
          )}
          {bench.length > 1 && (
            <Block title="Face aos concorrentes" sub={`Taxa de interação do mês${me >= 0 ? `, ${me + 1}.ª de ${bench.length} contas` : ""}`}>
              <Bars rows={bench.slice(0, 7).map((b) => ({ l: b.name, s: `${n1(b.perWeek)} por semana`, v: pct(b.rate!), w: b.rate! / maxB, on: b.self }))} />
            </Block>
          )}
        </div>
      )}

      {r.networks.length > 1 && (
        <Block title="Por rede">
          <div className="tscroll"><table className="mr-table">
            <thead><tr><th>Rede</th><th>Seguidores</th><th>No mês</th><th>Publicações</th><th>Interações</th></tr></thead>
            <tbody>{r.networks.map((n) => <tr key={n.platform}><td>{n.platform}</td><td>{n.followers ? fmt(n.followers) : "–"}</td><td>{n.growth === null ? "–" : signed(n.growth) || "0"}</td><td>{n.posts}</td><td>{fmt(n.interactions)}</td></tr>)}</tbody>
          </table></div>
        </Block>
      )}

      {(r.trends.length > 0 || r.notes.length > 0) && (
        <div className="mr-two">
          {r.trends.length > 0 && <Block title="Tendências do mês" sub="Sinais do nicho que mais mudaram"><Lines rows={r.trends.map((t) => ({ l: t.label, s: `${t.source}. ${t.metric}`, v: `${signed(t.change)}%` }))} /></Block>}
          {r.notes.length > 0 && (
            <Block title="Notas do mês" sub={[closed && plural(closed, "concluída", "concluídas"), open && `${fmt(open)} em aberto`].filter(Boolean).join(", ") || undefined}>
              <Lines rows={r.notes.slice(0, 6).map((n) => ({ l: n.title, v: n.state === "concluida" ? "Concluída" : n.state === "aberta" ? "Em aberto" : "Informação" }))} />
              {r.notes.length > 6 && <p className="mr-sub">Mais {r.notes.length - 6} na página Notas.</p>}
            </Block>
          )}
        </div>
      )}

      {r.next.length > 0 && (
        <section className="mr-next" aria-labelledby="mr-next-h">
          <h2 id="mr-next-h">Para {monthOnly(newer)}</h2>
          <div>{r.next.map((n) => <div key={n.title}><h3>{n.title}</h3><p>{n.basis}</p></div>)}</div>
        </section>
      )}

      <p className="mr-foot">
        {live ? "Mês em curso, com os dados de agora. O relatório fica guardado no dia 1." : r.closed ? "Relatório fechado. Os números já não mudam." : `Os números atualizam até ${dayMonth(closeDate(month))}, para as últimas publicações terem uma semana de resultados. Depois ficam fixos.`}
        {!r.compared && ` Sem comparação com ${before}: não há publicações recolhidas desde o início desse mês.`}
        {" "}Taxa de interação = interações ÷ seguidores da rede.
      </p>
    </article>
  );
}

function Block({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return <section className="mr-card"><div><h2>{title}</h2>{sub && <p className="mr-sub">{sub}</p>}</div>{children}</section>;
}

function Kpi({ k, before }: { k: ReportKpi; before: string }) {
  const show = (v: number) => (k.unit === "%" ? pct(v) : fmt(v));
  let d = "";
  if (k.value !== null && k.prev !== null) {
    const diff = k.value - k.prev;
    if (k.delta === "pct") d = k.prev ? `${signed(Math.round((diff / k.prev) * 100))}%` : "";
    else if (k.delta === "pts") d = `${signed(Math.round(diff * 10) / 10, 1)} pts`;
    else d = signed(diff);
    if (d && Math.round(diff * 10) === 0) d = "Igual";
  }
  return <div><span>{k.label}</span><strong>{k.value === null ? "–" : show(k.value)}</strong><span>{d && <><b>{d}</b> {d === "Igual" ? "a" : "face a"} {before}</>}</span></div>;
}

function Bars({ rows }: { rows: { l: string; s: string; v: string; w: number; on: boolean }[] }) {
  return <ul className="mr-bars">{rows.map((r, i) => <li key={`${r.l}-${i}`}><div><span>{r.l} <small>{r.s}</small></span><b>{r.v}</b></div><i aria-hidden><i className={r.on ? "on" : ""} style={{ width: r.w > 0 ? `${Math.max(1, r.w * 100)}%` : 0 }} /></i></li>)}</ul>;
}
function Lines({ rows }: { rows: { l: string; s?: string; v: string }[] }) {
  return <ul className="mr-lines">{rows.map((r, i) => <li key={`${r.l}-${i}`}><span>{r.l}{r.s && <small>{r.s}</small>}</span><b>{r.v}</b></li>)}</ul>;
}

function PostRow({ p }: { p: ReportPost }) {
  const body = <><Cover p={p} /><span className="mr-post-t"><b>{p.title}</b><small>{[p.format, p.platform, dayMonth(p.date)].filter(Boolean).join(", ")}</small></span><span className="mr-post-n"><b>{fmt(p.interactions)}</b>{p.ratio !== null && <small>{times(p.ratio)} a mediana</small>}</span></>;
  return <li>{/^https?:/.test(p.url) ? <a href={p.url} target="_blank" rel="noreferrer">{body}</a> : <div>{body}</div>}</li>;
}

function Calendar({ r }: { r: MonthlyReport }) {
  const { from, to } = monthRange(r.month);
  const pad = (parseDate(from).getDay() + 6) % 7;
  const days = Array.from({ length: Number(to.slice(8)) }, (_, i) => addDays(from, i));
  const by = new Map<string, ReportDay[]>();
  for (const d of r.calendar.days) by.set(d.date, [...(by.get(d.date) ?? []), d]);
  return (
    <>
      <div className="mr-cal" aria-hidden>{["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map((d) => <span key={d}>{d}</span>)}</div>
      <ol className="mr-cal">
        {days.map((d, i) => {
          const l = by.get(d) ?? [], first = l.find((x) => x.done) ?? l[0];
          const label = l.length ? `${dayMonth(d)}: ${l.map((x) => `${x.title}${x.done ? "" : " (não saiu)"}`).join("; ")}` : dayMonth(d);
          return (
            <li key={d} title={l.length ? label : undefined} aria-label={label} className={first ? (first.done ? (l.some((x) => !x.done) ? "done late" : "done") : "missed") : ""} style={i === 0 ? { gridColumnStart: pad + 1 } : undefined}>
              {first?.done && first.cover && <Media url={first.cover} kind={first.kind} seed={first.id} className="mr-cal-img" />}
              <span>{Number(d.slice(8))}</span>{l.length > 1 && <em>+{l.length - 1}</em>}
            </li>
          );
        })}
      </ol>
      <p className="mr-sub">{plural(r.calendar.published, "publicada", "publicadas")}{r.calendar.missed > 0 && `, ${plural(r.calendar.missed, "planeada que não saiu", "planeadas que não saíram")} (a tracejado)`}</p>
    </>
  );
}

function Growth({ r, before }: { r: MonthlyReport; before: string }) {
  const W = 480, H = 190, L = 40, B = 22, T = 10;
  const len = Math.max(Number(monthRange(r.month).to.slice(8)), r.growth.prev.length);
  const top = Math.max(1, ...r.growth.cur, ...r.growth.prev);
  const X = (i: number) => L + (i / (len - 1)) * (W - L - 6), Y = (v: number) => T + (1 - v / top) * (H - T - B);
  const path = (s: number[]) => s.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const { cur, prev } = r.growth, now = monthOnly(r.month);
  return (
    <div className="mr-growth">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${now}: ${fmt(cur[cur.length - 1] ?? 0)} interações${prev.length ? `; ${before}: ${fmt(prev[prev.length - 1])}` : ""}`}>
        {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W} y1={Y(top * f)} y2={Y(top * f)} stroke="#ececef" /><text x={L - 7} y={Y(top * f) + 4} fontSize="11" fill="#6e6e73" textAnchor="end">{fmt(Math.round(top * f))}</text></g>)}
        {prev.length > 0 && <path d={path(prev)} fill="none" stroke="#a1a1a6" strokeWidth="1.6" strokeDasharray="4 5" />}
        <path d={path(cur)} fill="none" stroke="#1d1d1f" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        <text x={L} y={H - 4} fontSize="11" fill="#6e6e73">dia 1</text><text x={W - 4} y={H - 4} fontSize="11" fill="#6e6e73" textAnchor="end">dia {len}</text>
      </svg>
      <p className="mr-sub"><i className="cur" /> {cap(now)}{prev.length > 0 && <><i className="prev" /> {cap(before)}</>}</p>
    </div>
  );
}
