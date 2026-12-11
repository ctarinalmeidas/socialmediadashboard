"use client";
import { ShareButton } from "@/components/share-button";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CalendarClock, ChevronRight, Layers, Link2, MessageCircle, Paperclip } from "lucide-react";
import { useStore } from "@/lib/store";
import { Media } from "@/components/ui";
import { FormatIcon } from "@/components/platform-icon";
import { briefGaps, coverOf, isVideo, versionsOf } from "@/lib/posts";
import { dayMonth, daysUntil } from "@/lib/format";
import type { Post, PostStatus } from "@/lib/types";

const LANES: { key: string; title: string; tone: string; match: (p: Post) => boolean; next?: PostStatus; nextLabel?: string }[] = [
  { key: "brief", title: "Por briefar", tone: "t-sand", match: (p) => p.status === "Ideia" || p.status === "Briefing", next: "Em produção", nextLabel: "Entregar aos criativos" },
  { key: "design", title: "Design", tone: "t-peach", match: (p) => p.status === "Em produção" && !isVideo(p), next: "Revisão interna", nextLabel: "Pronto para revisão" },
  { key: "video", title: "Vídeo", tone: "t-lilac", match: (p) => p.status === "Em produção" && isVideo(p), next: "Revisão interna", nextLabel: "Pronto para revisão" },
  { key: "review", title: "Revisão interna", tone: "t-sky", match: (p) => p.status === "Revisão interna", next: "Para aprovação", nextLabel: "Enviar ao cliente" },
  { key: "client", title: "No cliente", tone: "t-rose", match: (p) => p.status === "Para aprovação" || p.status === "Alterações pedidas" || p.status === "Rejeitado" },
];

export default function ProductionPage() {
  const { visiblePosts, db, brandOf, brandId, upsert, toast } = useStore();
  const router = useRouter();
  const [owner, setOwner] = useState("");
  const owners = [...new Set(visiblePosts.map((p) => p.owner.trim()).filter(Boolean))].sort();
  const active = visiblePosts.filter((p) => LANES.some((l) => l.match(p)) && (!owner || p.owner.trim() === owner));
  const late = active.filter((p) => p.due && daysUntil(p.due) < 0 && ["Briefing", "Em produção"].includes(p.status));
  const thisWeek = active.filter((p) => p.due && daysUntil(p.due) >= 0 && daysUntil(p.due) <= 7);
  const incomplete = active.filter((p) => ["Ideia", "Briefing"].includes(p.status) && briefGaps(p).length > 0);

  const advance = (p: Post, next: PostStatus) => {
    if (next === "Para aprovação") return router.push(`/publicacao/${p.id}`);
    upsert("posts", { ...p, status: next });
    toast(`“${p.title}” passou para ${next}.`);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Produção</h1>
        </div>
        <span className="spacer" />
        {owners.length > 0 && (
          <label className="row small" style={{ gap: 6 }}>
            <span className="muted">Responsável</span>
            <select className="input sm" style={{ width: "auto" }} value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Todos</option>
              {owners.map((o) => <option key={o}>{o}</option>)}
            </select>
          </label>
        )}
        <ShareButton label="a produção" />
      </div>
      <div className="grid g4">
        <div className="kpi peach"><div className="k-label"><Layers /> Em produção</div><div className="k-value">{active.filter((p) => p.status === "Em produção").length}</div><div className="k-sub">{active.filter((p) => p.status === "Em produção" && isVideo(p)).length} em vídeo</div></div>
        <div className="kpi rose"><div className="k-label"><AlertCircle /> Entregas em atraso</div><div className="k-value">{late.length}</div><div className="k-sub">prazo dos criativos passou</div></div>
        <div className="kpi sky"><div className="k-label"><CalendarClock /> Entregas esta semana</div><div className="k-value">{thisWeek.length}</div><div className="k-sub">próximos 7 dias</div></div>
        <div className="kpi sand"><div className="k-label"><Paperclip /> Briefs incompletos</div><div className="k-value">{incomplete.length}</div><div className="k-sub">falta informação</div></div>
      </div>
      <div className="board">
        {LANES.map((lane) => {
          const posts = active.filter(lane.match).sort((a, b) => (a.due || a.date || "9").localeCompare(b.due || b.date || "9"));
          return (
            <section key={lane.key} className="lane">
              <div className="lane-head"><span className={`dot`} style={{ background: `var(--${lane.tone.slice(2)}-ink)` }} /> {lane.title} <span className="n">{posts.length}</span></div>
              {posts.length === 0 && <div className="card empty small" style={{ padding: 20 }}>Vazio</div>}
              {posts.map((p) => {
                const b = brandOf(p.brand_id);
                const gaps = briefGaps(p);
                const cover = coverOf(p, db.versions);
                const nV = versionsOf(p, db.versions).length;
                const nC = db.comments.filter((c) => c.post_id === p.id && c.role !== "sistema").length;
                const overdue = p.due && daysUntil(p.due) < 0 && lane.key !== "client";
                return (
                  <div key={p.id} className="card task" role="link" tabIndex={0} aria-label={`Abrir “${p.title}”`} onClick={() => router.push(`/publicacao/${p.id}`)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); router.push(`/publicacao/${p.id}`); } }}>
                    <div className="row wrap" style={{ gap: 6 }}>
                      <span className={`chip ${lane.tone}`}><FormatIcon format={p.format} /> {p.format}</span>
                      {brandId === "all" && b && <span className="chip"><span className="dot" style={{ background: b.color }} />{b.name}</span>}
                      {p.status === "Alterações pedidas" && <span className="chip t-peach">Alterações</span>}{p.status === "Rejeitado" && <span className="chip t-rose">Rejeitado</span>}
                    </div>
                    <h4>{p.title}</h4>
                    {p.concept && <p className="small muted" style={{ display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{p.concept}</p>}
                    {cover && <Media url={cover.url} kind={cover.kind} seed={p.id} style={{ aspectRatio: "16 / 10" }} />}
                    {lane.key === "brief" && gaps.length > 0 && <div className="missing">Falta: {gaps.join(", ")}</div>}
                    <div className="row small muted" style={{ gap: 12 }}>
                      {p.due && <span className="chip" style={overdue ? { background: "var(--rose)", color: "var(--rose-ink)" } : {}}><CalendarClock /> {dayMonth(p.due)}</span>}
                      <span className="spacer" />
                      {p.owner && <span className="tiny">{p.owner}</span>}
                      {nC > 0 && <span className="row" style={{ gap: 3 }}><MessageCircle size={14} /> {nC}</span>}
                      {nV > 0 && <span className="row" style={{ gap: 3 }}><Paperclip size={14} /> V{nV}</span>}
                    </div>
                    {lane.next && (
                      <button className="btn sm" onClick={(e) => { e.stopPropagation(); advance(p, lane.next!); }}>
                        {lane.nextLabel} <ChevronRight />
                      </button>
                    )}
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </>
  );
}
