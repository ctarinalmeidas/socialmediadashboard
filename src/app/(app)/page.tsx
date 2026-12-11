"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CalendarDays, Clock, Layers, ThumbsUp } from "lucide-react";
import { useStore } from "@/lib/store";
import { BrandAvatar, Media, StatusChip } from "@/components/ui";
import { FormatLine } from "@/components/brief";
import { addDays, dayMonth, daysUntil, parseDate, today, uid, weekday } from "@/lib/format";
import { coverOf } from "@/lib/posts";
import { emptyPost } from "@/lib/seed";

function greeting() {
  const h = new Date().getHours();
  return h < 13 ? "Bom dia" : h < 20 ? "Boa tarde" : "Boa noite";
}

export default function Overview() {
  const { visiblePosts, db, brand, brandId, brandOf, upsert, setBrandId } = useStore();
  const router = useRouter();
  const t = today();
  const next30 = visiblePosts.filter((p) => p.date && daysUntil(p.date) >= 0 && daysUntil(p.date) <= 30);
  const ready = next30.filter((p) => ["Aprovado", "Agendado", "Publicado"].includes(p.status));
  const waiting = visiblePosts.filter((p) => p.status === "Para aprovação");
  const changes = visiblePosts.filter((p) => p.status === "Alterações pedidas");
  const inProd = visiblePosts.filter((p) => p.status === "Em produção" || p.status === "Briefing");
  const late = visiblePosts.filter(
    (p) => (p.due && daysUntil(p.due) < 0 && ["Ideia", "Briefing", "Em produção"].includes(p.status)) || (p.date && daysUntil(p.date) < 0 && !["Publicado", "Agendado"].includes(p.status)),
  );
  const upcoming = visiblePosts.filter((p) => p.date && p.date >= t).slice(0, 6);
  const pct = next30.length ? Math.round((ready.length / next30.length) * 100) : 0;
  const week = Array.from({ length: 7 }, (_, i) => addDays(t, i));

  const createOn = (date: string) => {
    const b = brandId !== "all" ? brandId : db.brands[0]?.id;
    if (!b) return;
    const p = { ...emptyPost(uid("p_"), b, date), title: "Nova publicação" };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}?editar=1`);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{greeting()}{brand ? `, ${brand.name}` : ""}</h1>
          <p>
            Tens {next30.length} {next30.length === 1 ? "publicação" : "publicações"} nos próximos 30 dias, {waiting.length} à espera do cliente
            {late.length ? ` e ${late.length} em atraso` : ""}.
          </p>
        </div>
      </div>

      <div className="grid g4">
        <div className="kpi peach"><div className="k-label"><CalendarDays /> Próximos 30 dias</div><div className="k-value">{next30.length}</div><div className="k-sub">{pct}% já aprovadas</div><div className="progress" style={{ marginTop: 10 }}><i style={{ width: `${pct}%` }} /></div></div>
        <div className="kpi sky"><div className="k-label"><ThumbsUp /> À espera do cliente</div><div className="k-value">{waiting.length}</div><div className="k-sub">{changes.length} com alterações pedidas</div></div>
        <div className="kpi sage"><div className="k-label"><Layers /> Em produção</div><div className="k-value">{inProd.length}</div><div className="k-sub">briefs e criativos</div></div>
        <div className="kpi rose"><div className="k-label"><AlertCircle /> Em atraso</div><div className="k-value">{late.length}</div><div className="k-sub">entregas ou datas passadas</div></div>
      </div>

      <div className="card pad">
        <div className="section-title"><h2>Esta semana</h2><span className="muted small">clica num dia para criar uma publicação</span></div>
        <div className="grid" style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 8 }}>
          {week.map((d) => {
            const list = visiblePosts.filter((p) => p.date === d);
            return (
              <button key={d} onClick={() => createOn(d)} className="card" style={{ padding: 10, textAlign: "left", cursor: "pointer", minHeight: 110, background: d === t ? "linear-gradient(160deg,#fff4ec,#fff)" : undefined }}>
                <div className="tiny muted">{weekday(d).slice(0, 3)}</div>
                <div style={{ fontSize: 22, fontWeight: 600 }}>{parseDate(d).getDate()}</div>
                {list.map((p) => (
                  <div key={p.id} className="ev" onClick={(e) => { e.stopPropagation(); router.push(`/publicacao/${p.id}`); }}>
                    <span className="dot" style={{ background: brandOf(p.brand_id)?.color }} /><span className="t">{p.title}</span>
                  </div>
                ))}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid g2">
        <div className="card pad">
          <div className="section-title"><h2>Próximas publicações</h2><span className="spacer" /><Link href="/calendario" className="small muted">Ver calendário</Link></div>
          {upcoming.length === 0 && <p className="muted">Sem publicações agendadas.</p>}
          {upcoming.map((p) => {
            const c = coverOf(p, db.versions);
            return (
              <Link key={p.id} href={`/publicacao/${p.id}`} className="list-row">
                <Media url={c?.url} kind={c?.kind} seed={p.id} style={{ width: 46, height: 56, borderRadius: 10, flex: "none" }} />
                <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                  <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.title}</b>
                  <span className="row small muted" style={{ gap: 8 }}><Clock size={13} /> {dayMonth(p.date)} {p.time} <FormatLine post={p} /></span>
                </div>
                <StatusChip status={p.status} />
              </Link>
            );
          })}
        </div>
        <div className="card pad">
          <div className="section-title"><h2>Precisa de atenção</h2></div>
          {[...late, ...changes].length === 0 && <p className="muted">Está tudo em dia.</p>}
          {[...new Set([...changes, ...late])].map((p) => (
            <Link key={p.id} href={`/publicacao/${p.id}`} className="list-row">
              <span className="dot" style={{ background: brandOf(p.brand_id)?.color }} />
              <div className="col" style={{ gap: 2, flex: 1 }}>
                <b>{p.title}</b>
                <span className="small muted">
                  {p.status === "Alterações pedidas" ? "O cliente pediu alterações" : p.due && daysUntil(p.due) < 0 ? `Entrega era a ${dayMonth(p.due)}` : `Data passou (${dayMonth(p.date)})`}
                </span>
              </div>
              <StatusChip status={p.status} />
            </Link>
          ))}
        </div>
      </div>

      {brandId === "all" && (
        <div>
          <div className="section-title"><h2>Marcas</h2></div>
          <div className="grid g3">
            {db.brands.map((b) => {
              const posts = db.posts.filter((p) => p.brand_id === b.id);
              return (
                <button key={b.id} className="card pad row" style={{ cursor: "pointer", textAlign: "left" }} onClick={() => setBrandId(b.id)}>
                  <BrandAvatar brand={b} size="lg" />
                  <div className="col" style={{ gap: 2, flex: 1 }}>
                    <b>{b.name} {b.placeholder && <span className="faint tiny">· exemplo</span>}</b>
                    <span className="small muted">{posts.length} publicações · {posts.filter((p) => p.status === "Para aprovação").length} no cliente</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
