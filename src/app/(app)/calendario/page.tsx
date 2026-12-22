"use client";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, List } from "lucide-react";
import { useStore } from "@/lib/store";
import { Media, Seg, StatusChip } from "@/components/ui";
import { FormatIcon, PlatformIcon } from "@/components/platform-icon";
import { addDays, dayMonth, daysUntil, monthName, parseDate, today, toISODate, uid, weekLabel, weekStart, weekday } from "@/lib/format";
import { baseNet, coverOf, variantOf } from "@/lib/posts";
import { emptyPost } from "@/lib/seed";
import type { Approval, Post } from "@/lib/types";
import { useRemindClient, useSendForApproval, useTeamDecide } from "@/lib/send-approval";
import { keyDatesBetween } from "@/lib/key-dates";
import { IdeaBank } from "@/components/ideas";
import { isOpen } from "@/lib/idea-bank";
import { RhythmGaps } from "@/components/rhythm-gaps";
import { DecisionBox } from "@/components/decision";
import { ShareButton } from "@/components/share-button";
import { BellRing, CheckCheck, Lightbulb, MessageCircle, Send, Sparkles, Wand2 } from "lucide-react";
import Link from "next/link";
import { INTENT_LABEL } from "@/lib/content-mix";
import { StrategyAdvice } from "@/components/estrategia/advice";
import { publicAsPosts } from "@/lib/public-posts";
import { fmt } from "@/lib/metrics";


type Filter = "todas" | "espera" | "alteracoes" | "rejeitadas" | "publicadas";
const FILTERS: Record<Exclude<Filter, "todas">, (p: Post) => boolean> = {
  espera: (p) => p.status === "Para aprovação",
  alteracoes: (p) => p.status === "Alterações pedidas",
  rejeitadas: (p) => p.status === "Rejeitado",
  publicadas: (p) => p.status === "Publicado",
};

/** Período da lista. O calendário nunca apaga semanas: as passadas ficam guardadas e abrem-se aqui, da mais recente para a mais antiga. */
type Period = "proximas" | "5" | "9" | "26" | "tudo";
const PERIODS: { v: Period; label: string }[] = [
  { v: "proximas", label: "Esta semana e seguintes" },
  { v: "5", label: "Últimas 5 semanas" },
  { v: "9", label: "Últimos 2 meses" },
  { v: "26", label: "Últimos 6 meses" },
  { v: "tudo", label: "Todo o histórico" },
];

export default function CalendarPage() {
  const { visiblePosts, db, brandOf, brandId, upsert, brand } = useStore();
  const router = useRouter();
  const send = useSendForApproval();
  const decide = useTeamDecide();
  const [filter, setFilter] = useState<Filter>("todas");
  const [view, setView] = useState<"lista" | "mes">("lista");
  const [period, setPeriod] = useState<Period>("proximas");
  const [batch, setBatch] = useState(false);
  const [showDates, setShowDates] = useState(true);
  const remind = useRemindClient();
  // Ligações antigas ("Planear o mês") abrem o Gerar calendário.
  useEffect(() => { if (new URLSearchParams(location.search).get("planear")) router.replace("/calendario/gerar"); }, [router]);
  const waiting = visiblePosts.filter((p) => p.status === "Para aprovação");
  const ready = visiblePosts.filter((p) => BEFORE.includes(p.status) && p.date >= today()).sort((a, b) => a.date.localeCompare(b.date));
  const [cursor, setCursor] = useState(() => {
    const t = parseDate(today());
    return new Date(t.getFullYear(), t.getMonth(), 1);
  });

  // Publicações que saíram nas redes e não estão no calendário (recolhidas todos os dias, sem login).
  const published = useMemo(() => db.brands.filter((b) => brandId === "all" || b.id === brandId).flatMap((b) => publicAsPosts(db.competitor_posts, b.id, db.posts)), [db.brands, db.competitor_posts, db.posts, brandId]);
  const pubIds = useMemo(() => new Set(published.map((p) => p.id)), [published]);
  const allPosts = useMemo(() => (filter === "todas" || filter === "publicadas" ? [...visiblePosts, ...published] : visiblePosts), [visiblePosts, published, filter]);
  const listPosts = useMemo(
    () => {
      const week = weekStart(today());
      const inPeriod = (d: string) => {
        if (period === "proximas") return d >= week;
        if (d > addDays(week, 6)) return false;
        return period === "tudo" || d >= addDays(week, -7 * Number(period));
      };
      // As respostas do cliente por tratar veem-se sempre, seja qual for a data, enquanto não se escolhe um período passado.
      const anyDate = period === "proximas" && filter !== "todas";
      return allPosts.filter((p) => p.date && (filter === "todas" || FILTERS[filter](p)) && (anyDate || inPeriod(p.date)));
    },
    [allPosts, period, filter],
  );
  const undated = visiblePosts.filter((p) => !p.date);

  const weeks = useMemo(() => {
    const m = new Map<string, Post[]>();
    for (const p of [...listPosts].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))) {
      const w = weekStart(p.date);
      m.set(w, [...(m.get(w) ?? []), p]);
    }
    const newestFirst = period !== "proximas" || filter === "publicadas";
    return [...m.entries()].sort((a, b) => (newestFirst ? b[0].localeCompare(a[0]) : a[0].localeCompare(b[0])));
  }, [listPosts, period, filter]);

  const createOn = (date: string) => {
    const b = brandId;
    if (!b) return;
    const p = { ...emptyPost(uid("p_"), b, date), title: "Nova publicação" };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}?editar=1`);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Calendário de conteúdo</h1>
        </div>
        <span className="spacer" />
        {view === "lista" && (
          <select className="select" style={{ width: "auto" }} aria-label="Período" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            {PERIODS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
          </select>
        )}
        <ShareButton label="o calendário" />
        <Seg
          value={view}
          onChange={setView}
          options={[
            { v: "lista", label: <><List /> Lista</> },
            { v: "mes", label: <><CalendarDays /> Mês</> },
          ]}
        />
      </div>

      <div className="row wrap" style={{ gap: 8 }}>
        {brandId !== "all" && <Link className="btn primary sm" href="/calendario/gerar"><Wand2 /> Gerar calendário</Link>}
        {brandId !== "all" && ready.length > 0 && (
          <button className="btn sm" onClick={() => setBatch(!batch)} aria-expanded={batch}><Send /> Enviar várias ao cliente</button>
        )}
        {brandId !== "all" && waiting.length > 0 && (
          <button className="btn sm" onClick={() => remind(waiting)}><BellRing /> Lembrar cliente · {waiting.length}</button>
        )}
        {brand && <a className="btn sm" href="#ideias"><Lightbulb /> Ideias por usar · {db.ideas.filter((i) => i.brand_id === brand.id && isOpen(i)).length}</a>}
        <label className="row small muted" style={{ cursor: "pointer", gap: 6 }}>
          <input type="checkbox" checked={showDates} onChange={(e) => setShowDates(e.target.checked)} /> Datas-chave
        </label>
      </div>
      {batch && <BatchSend posts={ready} onDone={() => setBatch(false)} send={send.many} />}

      {view === "lista" && (
        <div className="row wrap" style={{ gap: 8 }}>
          <Seg value={filter} onChange={setFilter} options={[
            { v: "todas", label: "Todas" },
            ...(([
              ["espera", "Pendentes de aprovação"],
              ["alteracoes", "Com alterações"],
              ["rejeitadas", "Rejeitadas"],
              ["publicadas", "Publicadas"],
            ] as const).map(([v, label]) => {
              const n = (v === "publicadas" ? [...visiblePosts, ...published] : visiblePosts).filter(FILTERS[v]).length;
              return { v, label: n ? `${label} · ${n}` : label };
            })),
          ]} />
        </div>
      )}

      {view === "lista" ? (
        <div className="card" style={{ overflow: "visible" }}>
          {weeks.length === 0 ? (
            <div className="empty">
              {filter === "todas" ? (
                <>
                  <h3>{period === "proximas" ? "Sem publicações planeadas" : "Sem publicações neste período"}</h3>
                  <p>{period === "proximas" ? "As semanas passadas continuam guardadas e abrem-se no período, no topo da página." : "Um período maior mostra as semanas mais antigas."}</p>
                </>
              ) : (
                <>
                  <h3>Nada aqui</h3>
                  <p>Não há publicações com este estado no período escolhido.</p>
                </>
              )}
            </div>
          ) : (
            <table className="cal-table">
              <thead>
                <tr>
                  <th style={{ width: 136 }}>Data</th>
                  <th>Post</th>
                  <th>Legenda</th>
                  <th style={{ width: 170 }}>Formato</th>
                  <th style={{ width: 290 }}>Aprovação e resultados</th>
                </tr>
              </thead>
              <tbody>
                {weeks.map(([w, posts]) => (
                  renderWeek(w, posts)
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <MonthView cursor={cursor} setCursor={setCursor} posts={[...visiblePosts, ...published]} pubIds={pubIds} onCreate={createOn} showDates={showDates} />
      )}

      {brand && <StrategyAdvice brand={brand} sources={["Calendário", "Concorrentes", "Público"]} title="Conselhos da estratégia para o calendário" />}
      {brandId !== "all" && <RhythmGaps brandId={brandId} />}
      {brand && <IdeaBank brand={brand} />}

      {undated.length > 0 && (
        <div className="card pad">
          <div className="section-title"><h2>Publicações sem data</h2><span className="muted small">{undated.length}</span></div>
          {undated.map((p) => (
            <button key={p.id} className="ev" onClick={() => router.push(`/publicacao/${p.id}`)}>
              <span className="dot" style={{ background: brandOf(p.brand_id)?.color }} /> <span className="t">{p.title}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );

  function renderWeek(week: string, posts: Post[]) {
    return (
      <Fragment key={week}>
        <tr className="week">
          <td colSpan={5}>
            {weekLabel(week)}
            {showDates && keyDatesBetween(week, addDays(week, 6)).map((k) => (
              <span key={k.date + k.name} className="key-date"><Sparkles aria-hidden /> {k.name} · {dayMonth(k.date)}</span>
            ))}
          </td>
        </tr>
        {posts.map((p) => {
          const d = parseDate(p.date);
          const ext = pubIds.has(p.id);
          const cover = ext ? (p.refs[0] ? { url: p.refs[0].url, kind: "image" as const } : undefined) : coverOf(p, db.versions);
          const open = () => (ext ? window.open(p.url, "_blank", "noopener") : router.push(`/publicacao/${p.id}`));
          return (
            <tr key={p.id} className={`post${ext ? " published-ext" : ""}`} onClick={open} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && open()}>
              <td>
                <div className="date-tile">
                  <div className="wd">{weekday(p.date)}</div>
                  <div className="d">{d.getDate()}</div>
                  <div className="m">{monthName(d.getMonth())}</div>
                  <div className="h">{p.time || "—"}</div>
                </div>
              </td>
              <td>
                <div className="row" style={{ alignItems: "flex-start", gap: 16 }}>
                  <Media url={cover?.url} kind={cover?.kind} seed={p.id} className={`thumb${thumbTall(p) ? " tall" : ""}`} style={thumbStyle(p)} />
                  <div className="col" style={{ gap: 8 }}>
                    <div className="post-title">{p.title || "Sem título"}</div>
                    <div className="row wrap" style={{ gap: 6 }}>
                      <StatusChip status={p.status} />
                      {ext && <span className="chip">Fora do calendário</span>}
                      {p.reactive && <span className="chip t-peach">Reativo</span>}
                      {p.pillar && <span className="small muted">{p.pillar}</span>}
                      {p.intent && <span className="small muted">· {INTENT_LABEL[p.intent] ?? p.intent}</span>}
                    </div>
                  </div>
                </div>
              </td>
              <td className="hide-m">
                {p.caption ? <div className="caption-clip">“{p.caption}”</div> : <span className="faint">Legenda por escrever</span>}
                {p.hashtags && <div className="hash">{p.hashtags}</div>}
              </td>
              <td className="hide-m">
                <div className="meta-line"><FormatIcon format={p.format} /> {p.format}</div>
                {p.platforms.map((pl) => (
                  <div key={pl} className="meta-line"><PlatformIcon name={pl} /> <span className="muted">{pl}</span></div>
                ))}
              </td>
              {ext || p.status === "Publicado" ? (
                <td><PublishedCell post={p} onUndo={!ext && !p.url ? () => upsert("posts", { ...p, status: "Aprovado" }) : undefined} /></td>
              ) : <td onClick={(e) => e.stopPropagation()} style={{ cursor: "default" }}>
                <ApprovalCell post={p} comments={db.comments.filter((c) => c.post_id === p.id && c.role !== "sistema").length} onSend={() => send(p)} onDecide={(v, t) => decide(p, v, t)} onOpen={() => router.push(`/publicacao/${p.id}?tab=final`)} onPublished={() => upsert("posts", { ...p, status: "Publicado" })} />
              </td>}
            </tr>
          );
        })}
      </Fragment>
    );
  }
}

function PublishedCell({ post, onUndo }: { post: Post; onUndo?: () => void }) {
  const items = [["gostos", post.likes], ["comentários", post.comments], ["visualizações", post.views], ["partilhas", post.shares]].filter(([, v]) => typeof v === "number" && (v as number) > 0) as [string, number][];
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row wrap" style={{ gap: 10 }}>
        {items.length ? items.map(([k, v]) => <span key={k} className="small"><b>{fmt(v)}</b> <span className="muted">{k}</span></span>) : <span className="small muted">Sem números públicos</span>}
      </div>
      {post.url && <a className="tiny muted linklike" href={post.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>Ver na rede</a>}
      {onUndo && <button className="tiny muted linklike" style={{ alignSelf: "flex-start" }} onClick={(e) => { e.stopPropagation(); onUndo(); }}>Anular publicação</button>}
    </div>
  );
}

function MonthView({ cursor, setCursor, posts, pubIds, onCreate, showDates }: { cursor: Date; setCursor: (d: Date) => void; posts: Post[]; pubIds: Set<string>; onCreate: (d: string) => void; showDates: boolean }) {
  const router = useRouter();
  const { brandOf } = useStore();
  const start = weekStart(toISODate(cursor));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const t = today();
  const keys = showDates ? keyDatesBetween(days[0], days[41]) : [];
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row">
        <h2 style={{ textTransform: "capitalize" }}>{monthName(cursor.getMonth())} {cursor.getFullYear()}</h2>
        <span className="spacer" />
        <button className="btn sm" onClick={() => { const n = parseDate(t); setCursor(new Date(n.getFullYear(), n.getMonth(), 1)); }}>Hoje</button>
        <button className="btn sm icon-btn" aria-label="Mês anterior" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}><ChevronLeft /></button>
        <button className="btn sm icon-btn" aria-label="Mês seguinte" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}><ChevronRight /></button>
      </div>
      <div className="month">
        {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => <div key={d} className="dow">{d}</div>)}
        {days.map((d) => {
          const out = parseDate(d).getMonth() !== cursor.getMonth();
          const list = posts.filter((p) => p.date === d);
          return (
            <div key={d} className={`cell ${out ? "out" : ""} ${d === t ? "today" : ""}`}>
              <button className="n cell-add" onClick={() => onCreate(d)} aria-label={`Criar publicação a ${dayMonth(d)}`} title="Criar uma publicação neste dia">{parseDate(d).getDate()}</button>
              {keys.filter((k) => k.date === d).map((k) => <span key={k.name} className={`key-date sm k-${k.kind}`} title={`${k.name} (${k.kind})`}>{k.name}</span>)}
              {list.map((p) => (
                <button key={p.id} className={`ev${p.status === "Publicado" ? " done" : ""}`} onClick={() => (pubIds.has(p.id) ? window.open(p.url, "_blank", "noopener") : router.push(`/publicacao/${p.id}`))} title={p.status === "Publicado" ? "Publicado" : undefined}>
                  <span className="dot" style={{ background: brandOf(p.brand_id)?.color }} />
                  <span className="t">{p.time && <b>{p.time} </b>}{p.title}</span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const BEFORE = ["Ideia", "Briefing", "Em produção", "Revisão interna"];

function ApprovalCell({ post, comments, onSend, onDecide, onOpen, onPublished }: { post: Post; comments: number; onSend: () => void; onPublished: () => void; onDecide: (v: Approval, t: string) => void | Promise<void>; onOpen: () => void }) {
  const late = post.status === "Para aprovação" && post.approve_by && daysUntil(post.approve_by) < 0;
  return (
    <div className="col" style={{ gap: 6, alignItems: "flex-start" }}>
      {BEFORE.includes(post.status) ? (
        <button className="btn sm" onClick={onSend}><Send /> Enviar para aprovação</button>
      ) : (
        <>
          {post.status === "Para aprovação" && (
            <span className={`tiny ${late ? "late-ink" : "muted"}`}>
              Pendente de aprovação do cliente{post.approve_by ? ` · até ${dayMonth(post.approve_by)}` : ""}
            </span>
          )}
          <DecisionBox post={post} who="equipa" compact onDecide={onDecide} />
          {(post.status === "Alterações pedidas" || post.status === "Rejeitado") && (
            <button className="btn sm" onClick={onSend}><Send /> Reenviar</button>
          )}
        </>
      )}
      {/* Publica-se fora do painel: quando o dia chega, marca-se aqui (a recolha diária também o faz sozinha quando encontra a publicação na rede). */}
      {post.date <= today() && !["Ideia", "Rejeitado"].includes(post.status) && (
        <button className="btn sm" onClick={onPublished}><CheckCheck /> Marcar como publicada</button>
      )}
      {comments > 0 && (
        <button className="row tiny muted linklike" onClick={onOpen}><MessageCircle size={13} /> {comments} {comments === 1 ? "comentário" : "comentários"}</button>
      )}
    </div>
  );
}

function BatchSend({ posts, send, onDone }: { posts: Post[]; send: (l: Post[], by?: string) => Promise<void>; onDone: () => void }) {
  const [sel, setSel] = useState<Set<string>>(() => new Set((posts.some((p) => p.status === "Revisão interna") ? posts.filter((p) => p.status === "Revisão interna") : posts).map((p) => p.id)));
  const [by, setBy] = useState(addDays(today(), 2));
  const chosen = posts.filter((p) => sel.has(p.id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <section className="card pad col" style={{ gap: 12 }} aria-labelledby="batch-h">
      <div className="section-title"><h2 id="batch-h">Enviar várias ao cliente</h2><span className="muted small">Um só link e uma só mensagem</span></div>
      <ul className="batch-list">
        {posts.map((p) => (
          <li key={p.id}>
            <label className="row" style={{ gap: 10, cursor: "pointer", flex: 1 }}>
              <input type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} />
              <span className="small muted" style={{ width: 110, whiteSpace: "nowrap" }}>{dayMonth(p.date)}</span>
              <span className="ellipsis" style={{ flex: 1 }}>{p.title || "Sem título"}</span>
              <StatusChip status={p.status} />
            </label>
          </li>
        ))}
      </ul>
      <div className="row wrap" style={{ gap: 10 }}>
        <label className="row small" style={{ gap: 8 }}><span className="muted">Responder até</span><input type="date" className="input sm" style={{ width: "auto" }} value={by} onChange={(e) => setBy(e.target.value)} /></label>
        <span className="spacer" />
        <button className="btn ghost sm" onClick={onDone}>Cancelar</button>
        <button className="btn primary sm" disabled={!chosen.length} onClick={async () => { await send(chosen, by); onDone(); }}><Send /> Enviar {chosen.length} ao cliente</button>
      </div>
    </section>
  );
}

/** Proporção real da publicação (a da rede base: 4:5 num carrossel do Instagram, 1:1 no Facebook, 9:16 em reels e stories). */
function thumbRatio(p: Post): [number, number] {
  const [w, h] = variantOf(p, baseNet(p)).ratio.split(":").map(Number);
  return w && h ? [w, h] : [4, 5];
}
const thumbStyle = (p: Post): React.CSSProperties => { const [w, h] = thumbRatio(p); return { aspectRatio: `${w} / ${h}` }; };
/** Verticais altas (9:16, 2:3) ficam mais estreitas para a linha não crescer demasiado. */
const thumbTall = (p: Post) => { const [w, h] = thumbRatio(p); return w / h < 0.75; };
