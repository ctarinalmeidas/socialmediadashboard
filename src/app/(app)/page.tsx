"use client";
import Link from "next/link";
import { Freshness } from "@/components/freshness";
import { useRouter } from "next/navigation";
import { AlertCircle, CalendarDays, Clock, Layers, ThumbsUp } from "lucide-react";
import { useStore } from "@/lib/store";
import { Media, StatusChip } from "@/components/ui";
import { Panorama } from "@/components/panorama";
import { FormatLine } from "@/components/brief";
import { addDays, dayMonth, daysUntil, parseDate, today, uid, weekday } from "@/lib/format";
import { coverOf } from "@/lib/posts";
import { emptyPost } from "@/lib/seed";
import { StrategyAdvice } from "@/components/estrategia/advice";
import { BrandReadiness } from "@/components/readiness";

function greeting() {
  const h = new Date().getHours();
  return h < 13 ? "Bom dia" : h < 20 ? "Boa tarde" : "Boa noite";
}

export default function Overview() {
  const { visiblePosts, db, brand, brandId, brandOf, upsert } = useStore();
  const router = useRouter();
  const t = today();
  const next30 = visiblePosts.filter((p) => p.date && daysUntil(p.date) >= 0 && daysUntil(p.date) <= 30);
  const ready = next30.filter((p) => ["Aprovado", "Agendado", "Publicado"].includes(p.status));
  const waiting = visiblePosts.filter((p) => p.status === "Para aprovação");
  const overdue = waiting.filter((p) => p.approve_by && daysUntil(p.approve_by) < 0);
  const changes = visiblePosts.filter((p) => p.status === "Alterações pedidas" || p.status === "Rejeitado");
  const inProd = visiblePosts.filter((p) => p.status === "Em produção" || p.status === "Briefing");
  const late = visiblePosts.filter(
    (p) => (p.due && daysUntil(p.due) < 0 && ["Ideia", "Briefing", "Em produção"].includes(p.status)) || (p.date && daysUntil(p.date) < 0 && !["Publicado", "Agendado"].includes(p.status)),
  );
  const upcoming = visiblePosts.filter((p) => p.date && p.date >= t).slice(0, 6);
  const pct = next30.length ? Math.round((ready.length / next30.length) * 100) : 0;
  const week = Array.from({ length: 7 }, (_, i) => addDays(t, i));

  const createOn = (date: string) => {
    const b = brandId;
    if (!b || b === "all") return;
    const p = { ...emptyPost(uid("p_"), b, date), title: "Nova publicação" };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}?editar=1`);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{brand?.name ?? greeting()}</h1>
          <p>
            {greeting()}. Tens {next30.length} {next30.length === 1 ? "publicação" : "publicações"} nos próximos 30 dias, {waiting.length} {waiting.length === 1 ? "pendente" : "pendentes"} de aprovação do cliente
            {late.length ? ` e ${late.length} em atraso` : ""}.
          </p>
        </div>
      </div>
      {brand && <Freshness brand={brand} button={false} />}

      <div className="stats-row">
        <Link href="/calendario" className="stat"><span className="s-label"><CalendarDays /> Próximos 30 dias</span><b>{next30.length}</b><span className="s-sub">{pct}% já aprovadas</span></Link>
        <Link href="/calendario" className="stat"><span className="s-label"><ThumbsUp /> Pendentes de aprovação</span><b>{waiting.length}</b><span className="s-sub">{[overdue.length ? `${overdue.length} fora de prazo` : "", changes.length ? `${changes.length} com alterações pedidas` : ""].filter(Boolean).join(" · ") || "sem alterações pedidas"}</span></Link>
        <Link href="/criacao" className="stat"><span className="s-label"><Layers /> Em produção</span><b>{inProd.length}</b><span className="s-sub">briefs e criativos</span></Link>
        <Link href="/calendario" className={`stat ${late.length ? "warn" : ""}`}><span className="s-label"><AlertCircle /> Em atraso</span><b>{late.length}</b><span className="s-sub">entregas ou datas passadas</span></Link>
      </div>

      {brand && <BrandReadiness brand={brand} compact />}
      {brand && <StrategyAdvice brand={brand} />}

      <div className="card pad">
        <div className="section-title"><h2>Esta semana</h2></div>
        <div className="grid" style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 8 }}>
          {week.map((d) => {
            const list = visiblePosts.filter((p) => p.date === d);
            return (
              <div key={d} className="card day-card" style={{ background: d === t ? "linear-gradient(160deg,#fff4ec,#fff)" : undefined }}>
                <button className="day-add" onClick={() => createOn(d)} aria-label={`Criar publicação a ${weekday(d)}, ${parseDate(d).getDate()}`}>
                  <span className="tiny muted">{weekday(d).slice(0, 3)}</span>
                  <span style={{ fontSize: 22, fontWeight: 600 }}>{parseDate(d).getDate()}</span>
                </button>
                {list.map((p) => (
                  <Link key={p.id} className="ev" href={`/publicacao/${p.id}`}>
                    <span className="dot" style={{ background: brandOf(p.brand_id)?.color }} /><span className="t">{p.title}</span>
                  </Link>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {brand && <Panorama brand={brand} />}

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
                  {p.status === "Rejeitado" ? "O cliente rejeitou" : p.status === "Alterações pedidas" ? "O cliente pediu alterações" : p.due && daysUntil(p.due) < 0 ? `Entrega era a ${dayMonth(p.due)}` : `Data passou (${dayMonth(p.date)})`}
                </span>
              </div>
              <StatusChip status={p.status} />
            </Link>
          ))}
        </div>
      </div>

    </>
  );
}
