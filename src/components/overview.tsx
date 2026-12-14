"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Lightbulb, Plus } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { Media } from "./ui";
import { PlatformIcon } from "./platform-icon";
import { addDays, parseDate, today, uid, weekStart, weekday } from "@/lib/format";
import { coverOf } from "@/lib/posts";
import { emptyPost } from "@/lib/seed";
import { stratOf } from "@/lib/strategy";
import { brandWorks, sectorHeat, situation, times, isLate } from "@/lib/overview";
import type { Brand, Insight, PanoramaItem, Post } from "@/lib/types";

const FORMAT_LABEL: Record<string, string> = { Reel: "Reels", Carrossel: "Carrosséis", Imagem: "Imagem única", Vídeo: "Vídeos" };
const STATUS_DOT: Partial<Record<Post["status"], string>> = {
  Publicado: "#2f6b47", Agendado: "#2f6b47", Aprovado: "#2f6b47", "Para aprovação": "#9a4a1f", "Alterações pedidas": "#9a4a1f",
  Briefing: "#1f5c9a", "Em produção": "#1f5c9a", "Revisão interna": "#1f5c9a", Rejeitado: "#a2303f", Ideia: "#6e6e73",
};

/** Última leitura da manhã (panorama) da marca. */
export function useMorning(brandId: string): Insight | undefined {
  const { db } = useStore();
  return db.insights.filter((i) => i.brand_id === brandId && i.kind === "panorama").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
}

/** Primeira leitura: corre sozinha uma vez por sessão quando a marca ainda não tem nenhuma (depois é o cron das 7h00). */
export function useFirstMorning(brand: Brand, latest?: Insight) {
  const { db } = useStore();
  const [busy, setBusy] = useState(false);
  const hasData = db.competitor_posts.some((p) => p.brand_id === brand.id);
  useEffect(() => {
    if (!isLive || latest || !hasData || busy) return;
    const k = `morning-${brand.id}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    setBusy(true);
    postApi("/api/panorama", { brand_id: brand.id }).catch(() => undefined).finally(() => setBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand.id, latest?.id, hasData]);
  return busy;
}

/* ---------------- Ponto de situação ---------------- */

export function Situation({ posts }: { posts: Post[] }) {
  const t = today();
  const s = situation(posts, t);
  const changes = s.production.filter((p) => p.status === "Alterações pedidas").length;
  const nextDue = s.production.map((p) => p.due).filter((d) => d && d >= t).sort()[0];
  const tiles = [
    { label: "Feitas", n: s.done.length, href: "/calendario", sub: s.planned ? `de ${s.planned} planeadas este mês` : "nenhuma planeada este mês", bar: s.planned ? s.done.length / s.planned : 0, tone: "sage" },
    { label: "Por aprovar", n: s.waiting.length, href: "/calendario", sub: s.waiting.length ? "à espera do cliente" : "nada à espera do cliente", segs: s.waiting.length, tone: "peach" },
    { label: "Em produção", n: s.production.length, href: "/criacao", sub: changes ? `${changes} com alterações pedidas` : nextDue ? `próxima entrega ${weekday(nextDue).toLowerCase()}` : "sem entregas marcadas", segs: s.production.length, tone: "sky" },
    { label: "Em atraso", n: s.late.length, href: "/calendario", sub: s.late[0] ? s.late[0].title : "tudo dentro do prazo", segs: s.late.length, tone: s.late.length ? "rose" : "neutral" },
  ];
  return (
    <section className="ov-tiles" aria-label="Ponto de situação">
      {tiles.map((x, i) => (
        <Link key={x.label} href={x.href} className={`ov-tile tone-${x.tone} ${x.label === "Em atraso" && x.n ? "alert" : ""}`} style={{ animationDelay: `${i * 50}ms` }}>
          <span className="ov-tile-l">{x.label}</span>
          <b className="ov-num">{x.n}</b>
          {"bar" in x
            ? <span className="ov-bar" aria-hidden><i style={{ width: `${Math.round((x.bar ?? 0) * 100)}%` }} /></span>
            : <span className="ov-segs" aria-hidden>{Array.from({ length: Math.min(x.segs ?? 0, 10) }, (_, j) => <i key={j} />)}{!x.segs && <i className="empty" />}</span>}
          <span className="ov-sub">{x.sub}</span>
        </Link>
      ))}
    </section>
  );
}

/* ---------------- Esta semana ---------------- */

export function WeekStrip({ posts, onCreate }: { posts: Post[]; onCreate: (d: string) => void }) {
  const { db } = useStore();
  const t = today();
  const start = weekStart(t);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <section className="ov-card" aria-labelledby="ov-week">
      <div className="ov-head"><h2 id="ov-week">Esta semana</h2><span className="spacer" /><Link href="/calendario" className="small muted">Abrir calendário</Link></div>
      <div className="ov-week">
        {days.map((d) => {
          const list = posts.filter((p) => p.date === d);
          const late = (p: Post) => isLate(p, t);
          return (
            <div key={d} className={`ov-day ${d === t ? "today" : ""} ${d < t ? "past" : ""}`}>
              <div className="ov-day-h"><span>{weekday(d).slice(0, 3)}</span><b>{parseDate(d).getDate()}</b></div>
              {list.map((p) => {
                const c = coverOf(p, db.versions);
                const color = late(p) ? "#a2303f" : STATUS_DOT[p.status] ?? "#6e6e73";
                return (
                  <Link key={p.id} href={`/publicacao/${p.id}`} className="ov-post">
                    <Media url={c?.url} kind={c?.kind} seed={p.id} className="ov-cover" />
                    <span className="ov-post-t">{p.title}</span>
                    <span className="ov-st" style={{ color }}><i style={{ background: color }} />{late(p) ? "Em atraso" : p.status}</span>
                  </Link>
                );
              })}
              {list.length === 0 && d >= t && <button className="ov-add" onClick={() => onCreate(d)} aria-label={`Criar publicação a ${weekday(d)}, ${parseDate(d).getDate()}`}><Plus size={14} /></button>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------------- Ao rubro no setor ---------------- */

export function SectorHot({ brand, latest }: { brand: Brand; latest?: Insight }) {
  const { db } = useStore();
  const heat = useMemo(() => sectorHeat(db.competitors, db.competitor_posts, brand.id), [db.competitors, db.competitor_posts, brand.id]);
  const nameOf = (id: string) => db.competitors.find((c) => c.id === id)?.name ?? "";
  if (!heat.formats.length && !heat.top.length) {
    const rivals = db.competitors.filter((c) => c.brand_id === brand.id && c.kind !== "marca").length;
    return (
      <section className="ov-card ov-empty" aria-labelledby="ov-hot">
        <h2 id="ov-hot">Ao rubro no setor</h2>
        <p>{rivals ? "Ainda há poucas publicações recentes dos concorrentes para comparar. Aparece depois das próximas auditorias da manhã." : <>Aparece quando houver concorrentes acompanhados. <Link href="/concorrentes">Ver Concorrentes</Link></>}</p>
      </section>
    );
  }
  const max = Math.max(...heat.formats.map((f) => f.ratio), 1);
  return (
    <section className="ov-card" aria-labelledby="ov-hot">
      <div className="ov-head col"><h2 id="ov-hot">Ao rubro no setor</h2><span className="small muted">Só outras marcas · últimos {heat.days} dias · face ao habitual de cada conta</span></div>
      {heat.formats.length > 0 && (
        <div className="ov-formats">
          {heat.formats.slice(0, 4).map((f, i) => (
            <div key={f.name} className="ov-fmt">
              <span className="small">{FORMAT_LABEL[f.name] ?? f.name}</span>
              <span className="ov-fbar"><i className={f.ratio >= 1.2 ? "hot" : ""} style={{ width: `${Math.max(6, (f.ratio / max) * 100)}%`, animationDelay: `${i * 80}ms` }} /></span>
              <b className="small">{times(f.ratio)}</b>
            </div>
          ))}
        </div>
      )}
      {heat.top.length > 0 && (
        <div className="ov-hot">
          {heat.top.map((o) => {
            const why = latest?.data.outliers.find((x) => x.post_ids?.includes(o.post.id));
            return (
              <a key={o.post.id} href={o.post.url || undefined} target="_blank" rel="noreferrer" className="ov-hot-i">
                <span className="ov-hot-m"><Media url={o.post.media_url || undefined} kind="image" seed={o.post.id} className="ov-hot-img" /><b className="ov-badge">{times(o.ratio)}</b></span>
                <span className="row tiny" style={{ gap: 5 }}><PlatformIcon name={o.post.platform} size={11} /><b>{nameOf(o.post.competitor_id)}</b><ArrowUpRight size={11} aria-hidden /></span>
                <span className="tiny muted ov-clamp">{why?.title || FORMAT_LABEL[o.post.media_type] || o.post.media_type}{why?.title ? "" : o.post.caption ? `: ${o.post.caption}` : ""}</span>
              </a>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ---------------- Ideias para as próximas ---------------- */

export function NextIdeas({ brand, latest, busy }: { brand: Brand; latest?: Insight; busy: boolean }) {
  const { db, upsert, toast } = useStore();
  const router = useRouter();
  const ideas = latest?.data.ideas ?? [];
  const toPost = (it: PanoramaItem) => {
    const p = { ...emptyPost(uid("p_"), brand.id, ""), title: it.title, concept: it.detail, status: "Ideia" as const };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}`);
  };
  const save = (it: PanoramaItem) => {
    upsert("ideas", { id: uid("i_"), brand_id: brand.id, title: it.title, source: "Tendência", pillar: "", format: "", link: "", notes: [it.detail, it.basis].filter(Boolean).join(" · "), used: false, created_at: new Date().toISOString() });
    toast("Guardada no banco de ideias do calendário.");
  };
  if (!ideas.length) {
    return (
      <section className="ov-card ov-empty warm" aria-labelledby="ov-ideas">
        <h2 id="ov-ideas">Ideias para as próximas</h2>
        <p>{busy ? "A preparar a primeira leitura com os dados recolhidos…" : "Surgem da auditoria da manhã, a partir do que está a resultar na marca e no setor."}</p>
      </section>
    );
  }
  return (
    <section className="ov-card warm" aria-labelledby="ov-ideas">
      <div className="ov-head col"><h2 id="ov-ideas">Ideias para as próximas</h2><span className="small muted">A partir do que está a resultar</span></div>
      <div className="col" style={{ gap: 10 }}>
        {ideas.slice(0, 3).map((it, i) => {
          const saved = db.ideas.some((x) => x.brand_id === brand.id && x.title === it.title);
          return (
            <div key={i} className="ov-idea">
              {it.basis && <span className="ov-basis">{it.basis}</span>}
              <b>{it.title}</b>
              <span className="small muted">{it.detail}</span>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn sm primary" onClick={() => toPost(it)}><Plus /> Pôr no calendário</button>
                {saved ? <span className="tiny muted">No banco de ideias</span> : <button className="btn sm" onClick={() => save(it)}><Lightbulb /> Guardar</button>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------------- Na marca: funciona, não funciona, proposta ---------------- */

export function BrandWorks({ brand, latest }: { brand: Brand; latest?: Insight }) {
  const { db, upsert, toast } = useStore();
  const w = useMemo(() => brandWorks(brand, db), [brand, db]);
  const st = stratOf(brand);
  const prop = latest?.data.proposal;
  const decided = prop ? st.proposals?.[prop.title] : undefined;
  const decide = (v: "aplicada" | "continuar") => {
    if (!prop) return;
    const strat = { ...st, proposals: { ...(st.proposals ?? {}), [prop.title]: v } };
    if (v === "aplicada") strat.milestones = [...(st.milestones ?? []), { id: uid("m_"), date: today(), label: prop.title }];
    upsert("brands", { ...brand, strat });
    toast(v === "aplicada" ? "Aplicada. A Analítica passa a comparar o antes e o depois a partir de hoje." : "Fica como está.");
  };
  if (w.posts < 6) {
    return (
      <section className="ov-card ov-empty" aria-labelledby="ov-works">
        <h2 id="ov-works">O que funciona na marca</h2>
        <p>Precisa de pelo menos 6 publicações públicas da marca nos últimos 60 dias para comparar{w.posts ? ` (há ${w.posts})` : ""}.</p>
      </section>
    );
  }
  const Col = ({ title, rows, tone }: { title: string; rows: typeof w.good; tone: string }) => (
    <div className={`ov-wcol ${tone}`}>
      <span className="ov-wt">{title}</span>
      {rows.length === 0 && <span className="small muted">Nada a assinalar.</span>}
      {rows.map((r) => <div key={r.label} className="ov-wrow"><span>{r.label}</span><b>{times(r.ratio)}</b></div>)}
    </div>
  );
  return (
    <section className="ov-card" aria-labelledby="ov-works">
      <div className="ov-head col"><h2 id="ov-works">Na marca</h2><span className="small muted">{w.posts} publicações dos últimos 60 dias face à mediana da conta</span></div>
      <div className="ov-works">
        <Col title="Está a funcionar" rows={w.good} tone="good" />
        <Col title="Não está a funcionar" rows={w.bad} tone="bad" />
        <div className="ov-wcol prop">
          <span className="ov-wt">Proposta</span>
          {!prop && <span className="small muted">Chega com a próxima auditoria da manhã.</span>}
          {prop && (
            <>
              <b className="ov-prop-t">{prop.title}</b>
              <span className="small muted">{prop.basis || prop.detail}</span>
              {decided
                ? <span className="tiny muted">{decided === "aplicada" ? "Aplicada ao plano." : "Continua como está."}</span>
                : <div className="row wrap" style={{ gap: 6 }}>
                    <button className="btn sm primary" onClick={() => decide("aplicada")}>Aplicar ao plano</button>
                    <button className="btn sm" onClick={() => decide("continuar")}>Continuar como está</button>
                  </div>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

