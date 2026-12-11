"use client";
import { Fragment, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, List } from "lucide-react";
import { useStore } from "@/lib/store";
import { Media, Seg, StatusChip } from "@/components/ui";
import { FormatIcon, PlatformIcon } from "@/components/platform-icon";
import { addDays, dayMonth, daysUntil, monthName, parseDate, today, toISODate, uid, weekLabel, weekStart, weekday } from "@/lib/format";
import { coverOf } from "@/lib/posts";
import { emptyPost } from "@/lib/seed";
import type { Approval, Post } from "@/lib/types";
import { useSendForApproval, useTeamDecide } from "@/lib/send-approval";
import { DecisionBox } from "@/components/decision";
import { ShareButton } from "@/components/share-button";
import { MessageCircle, Send } from "lucide-react";


type Filter = "todas" | "espera" | "alteracoes" | "rejeitadas";
const FILTERS: Record<Exclude<Filter, "todas">, (p: Post) => boolean> = {
  espera: (p) => p.status === "Para aprovação",
  alteracoes: (p) => p.status === "Alterações pedidas",
  rejeitadas: (p) => p.status === "Rejeitado",
};

function firstLine(s: string, n = 70) {
  const t = s.split("\n")[0];
  return t.length > n ? t.slice(0, n).trim() + "…" : t;
}

export default function CalendarPage() {
  const { visiblePosts, db, brandOf, brandId, upsert } = useStore();
  const router = useRouter();
  const send = useSendForApproval();
  const decide = useTeamDecide();
  const [filter, setFilter] = useState<Filter>("todas");
  const [view, setView] = useState<"lista" | "mes">("lista");
  const [past, setPast] = useState(false);
  const [cursor, setCursor] = useState(() => {
    const t = parseDate(today());
    return new Date(t.getFullYear(), t.getMonth(), 1);
  });

  const listPosts = useMemo(
    () => visiblePosts.filter((p) => p.date && (filter !== "todas" ? FILTERS[filter](p) : past || p.date >= weekStart(today()))),
    [visiblePosts, past, filter],
  );
  const undated = visiblePosts.filter((p) => !p.date);

  const weeks = useMemo(() => {
    const m = new Map<string, Post[]>();
    for (const p of listPosts) {
      const w = weekStart(p.date);
      m.set(w, [...(m.get(w) ?? []), p]);
    }
    return [...m.entries()];
  }, [listPosts]);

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
          <p>Planeia, envia para aprovação e acompanha os comentários do cliente, tudo aqui.</p>
        </div>
        <span className="spacer" />
        {view === "lista" && (
          <label className="row small muted" style={{ cursor: "pointer" }}>
            <input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} /> Mostrar semanas passadas
          </label>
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

      {view === "lista" && (
        <div className="row wrap" style={{ gap: 8 }}>
          <Seg value={filter} onChange={setFilter} options={[
            { v: "todas", label: "Todas" },
            ...(([
              ["espera", "À espera do cliente"],
              ["alteracoes", "Com alterações"],
              ["rejeitadas", "Rejeitadas"],
            ] as const).map(([v, label]) => {
              const n = visiblePosts.filter(FILTERS[v]).length;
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
                  <h3>Sem publicações planeadas</h3>
                  <p>Cria a primeira com “Nova publicação”, ou ativa “Mostrar semanas passadas”.</p>
                </>
              ) : (
                <>
                  <h3>Nada aqui</h3>
                  <p>Não há publicações com esta resposta.</p>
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
                  <th style={{ width: 290 }}>Aprovação</th>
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
        <MonthView cursor={cursor} setCursor={setCursor} posts={visiblePosts} onCreate={createOn} />
      )}

      {undated.length > 0 && (
        <div className="card pad">
          <div className="section-title"><h2>Sem data</h2><span className="muted small">{undated.length}</span></div>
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
          <td colSpan={5}>{weekLabel(week)}</td>
        </tr>
        {posts.map((p) => {
          const d = parseDate(p.date);
          const cover = coverOf(p, db.versions);
          return (
            <tr key={p.id} className="post" onClick={() => router.push(`/publicacao/${p.id}`)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && router.push(`/publicacao/${p.id}`)}>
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
                  <Media url={cover?.url} kind={cover?.kind} seed={p.id} className="thumb" />
                  <div className="col" style={{ gap: 8 }}>
                    <div className="post-title">{p.title || "Sem título"}</div>
                    <div className="row wrap" style={{ gap: 6 }}>
                      <StatusChip status={p.status} />
                      {p.pillar && <span className="small muted">{p.pillar}</span>}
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
              <td onClick={(e) => e.stopPropagation()} style={{ cursor: "default" }}>
                <ApprovalCell post={p} comments={db.comments.filter((c) => c.post_id === p.id && c.role !== "sistema").length} onSend={() => send(p)} onDecide={(v, t) => decide(p, v, t)} onOpen={() => router.push(`/publicacao/${p.id}?tab=final`)} />
              </td>
            </tr>
          );
        })}
      </Fragment>
    );
  }
}

function MonthView({ cursor, setCursor, posts, onCreate }: { cursor: Date; setCursor: (d: Date) => void; posts: Post[]; onCreate: (d: string) => void }) {
  const router = useRouter();
  const { brandOf } = useStore();
  const start = weekStart(toISODate(cursor));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const t = today();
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
            <div key={d} className={`cell ${out ? "out" : ""} ${d === t ? "today" : ""}`} onClick={() => onCreate(d)} title="Clicar para criar uma publicação neste dia">
              <span className="n">{parseDate(d).getDate()}</span>
              {list.map((p) => (
                <button key={p.id} className="ev" onClick={(e) => { e.stopPropagation(); router.push(`/publicacao/${p.id}`); }}>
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

function ApprovalCell({ post, comments, onSend, onDecide, onOpen }: { post: Post; comments: number; onSend: () => void; onDecide: (v: Approval, t: string) => void | Promise<void>; onOpen: () => void }) {
  const late = post.status === "Para aprovação" && post.approve_by && daysUntil(post.approve_by) < 0;
  return (
    <div className="col" style={{ gap: 6, alignItems: "flex-start" }}>
      {BEFORE.includes(post.status) ? (
        <button className="btn sm" onClick={onSend}><Send /> Enviar para aprovação</button>
      ) : (
        <>
          {post.status === "Para aprovação" && (
            <span className={`tiny ${late ? "late-ink" : "muted"}`}>
              À espera do cliente{post.approve_by ? ` · até ${dayMonth(post.approve_by)}` : ""}
            </span>
          )}
          <DecisionBox post={post} who="equipa" compact onDecide={onDecide} />
          {(post.status === "Alterações pedidas" || post.status === "Rejeitado") && (
            <button className="btn sm" onClick={onSend}><Send /> Reenviar</button>
          )}
        </>
      )}
      {comments > 0 && (
        <button className="row tiny muted linklike" onClick={onOpen}><MessageCircle size={13} /> {comments} {comments === 1 ? "comentário" : "comentários"}</button>
      )}
    </div>
  );
}
