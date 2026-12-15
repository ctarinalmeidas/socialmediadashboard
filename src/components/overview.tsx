"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Lightbulb, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { ConfirmButton, Media } from "./ui";
import { PlatformIcon } from "./platform-icon";
import { addDays, parseDate, today, uid, weekStart, weekday } from "@/lib/format";
import { coverOf } from "@/lib/posts";
import { emptyPost } from "@/lib/seed";
import { stratOf } from "@/lib/strategy";
import { fmt, pct } from "@/lib/metrics";
import { brandWorks, diagnosis, isLate, sectorHeat, sectorStatus, situation, times } from "@/lib/overview";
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
export function useFirstMorning(brand: Brand | null, latest?: Insight) {
  const { db } = useStore();
  const [busy, setBusy] = useState(false);
  const id = brand?.id ?? "";
  const hasData = !!id && db.competitor_posts.some((p) => p.brand_id === id);
  useEffect(() => {
    if (!isLive || !id || latest || !hasData || busy) return;
    const k = `morning-${id}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    setBusy(true);
    postApi("/api/panorama", { brand_id: id }).catch(() => undefined).finally(() => setBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, latest?.id, hasData]);
  return busy;
}

const signed = (v: number | null) => (v === null || !isFinite(v) ? "" : `${v > 0 ? "+" : ""}${Math.round(v)}%`);

/* ---------------- Ponto de situação ---------------- */

export function Situation({ posts }: { posts: Post[] }) {
  const t = today();
  const s = situation(posts, t);
  const changes = s.production.filter((p) => p.status === "Alterações pedidas").length;
  const nextDue = s.production.map((p) => p.due).filter((d) => d && d >= t).sort()[0];
  const done = s.planned ? Math.round((s.done.length / s.planned) * 100) : 0;
  const tiles = [
    { label: "Concluídas", n: s.done.length, href: "/calendario", sub: s.planned ? `${done}% das ${s.planned} planeadas este mês` : "Sem publicações planeadas este mês", alert: false },
    { label: "Por aprovar", n: s.waiting.length, href: "/calendario", sub: s.waiting.length ? "A aguardar resposta do cliente" : "Sem pedidos pendentes", alert: false },
    { label: "Em produção", n: s.production.length, href: "/criacao", sub: changes ? `${changes} com alterações pedidas` : nextDue ? `Próxima entrega: ${weekday(nextDue).toLowerCase()}` : "Sem entregas marcadas", alert: false },
    { label: "Em atraso", n: s.late.length, href: "/calendario", sub: s.late[0] ? s.late[0].title || "Sem título" : "Tudo dentro do prazo", alert: s.late.length > 0 },
  ];
  return (
    <section className="ov-strip" aria-label="Ponto de situação">
      {tiles.map((x) => (
        <Link key={x.label} href={x.href} className={`ov-stat ${x.alert ? "alert" : ""}`}>
          <span className="ov-stat-l">{x.label}</span>
          <span className="ov-stat-n">{x.n}</span>
          <span className="ov-stat-s">{x.sub}</span>
        </Link>
      ))}
    </section>
  );
}

/* ---------------- Esta semana ---------------- */

export function WeekStrip({ posts, onCreate }: { posts: Post[]; onCreate: (d: string) => void }) {
  const { db, remove, toast } = useStore();
  const t = today();
  const start = weekStart(t);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <section className="ov-panel" aria-labelledby="ov-week">
      <div className="ov-h"><h2 id="ov-week">Esta semana</h2><span className="spacer" /><Link href="/calendario" className="ov-link">Calendário</Link></div>
      <div className="ov-week">
        {days.map((d) => {
          const list = posts.filter((p) => p.date === d);
          return (
            <div key={d} className={`ov-day ${d === t ? "today" : ""} ${d < t ? "past" : ""}`}>
              <div className="ov-day-h"><span>{weekday(d).slice(0, 3)}</span><b>{parseDate(d).getDate()}</b></div>
              {list.map((p) => {
                const c = coverOf(p, db.versions);
                const late = isLate(p, t);
                const color = late ? "#a2303f" : STATUS_DOT[p.status] ?? "#6e6e73";
                return (
                  <div key={p.id} className="ov-post">
                    <Link href={`/publicacao/${p.id}`} className="ov-post-l">
                      <Media url={c?.url} kind={c?.kind} seed={p.id} className="ov-cover" />
                      <span className="ov-post-t">{p.title || "Sem título"}</span>
                      <span className="ov-st"><i style={{ background: color }} />{late ? "Em atraso" : p.status}</span>
                    </Link>
                    <ConfirmButton className="ov-del" label={`Apagar ${p.title || "publicação"}`} confirmLabel="Apagar?" onConfirm={() => { void remove("posts", p.id); toast("Publicação apagada."); }}>
                      <Trash2 size={13} aria-hidden />
                    </ConfirmButton>
                  </div>
                );
              })}
              {d >= t && <button className="ov-add" onClick={() => onCreate(d)} aria-label={`Criar publicação a ${weekday(d)}, ${parseDate(d).getDate()}`}><Plus size={13} /></button>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------------- Diagnóstico de desempenho ---------------- */

export function Diagnosis({ brand, latest }: { brand: Brand; latest?: Insight }) {
  const { db, upsert, toast } = useStore();
  const t = today();
  const w = useMemo(() => brandWorks(brand, db), [brand, db]);
  const d = useMemo(() => diagnosis(brand, db, t), [brand, db, t]);
  const st = stratOf(brand);
  const prop = latest?.data.proposal;
  const decided = prop ? st.proposals?.[prop.title] : undefined;
  const decide = (v: "aplicada" | "continuar") => {
    if (!prop) return;
    const strat = { ...st, proposals: { ...(st.proposals ?? {}), [prop.title]: v } };
    if (v === "aplicada") strat.milestones = [...(st.milestones ?? []), { id: uid("m_"), date: today(), label: prop.title }];
    upsert("brands", { ...brand, strat });
    toast(v === "aplicada" ? "Registado. A Analítica passa a comparar o antes e o depois a partir de hoje." : "Mantém-se a abordagem atual.");
  };
  const fallback = d.lines.next[0];

  return (
    <section className="ov-panel" aria-labelledby="ov-diag">
      <div className="ov-h"><h2 id="ov-diag">Diagnóstico de desempenho</h2><span className="ov-meta">30 dias face aos 30 anteriores</span><span className="spacer" /><Link href="/analitica" className="ov-link">Analítica</Link></div>

      <div className="ov-kpis">
        {d.kpis.map((k) => (
          <div key={k.label} className="ov-kpi">
            <span className="ov-kpi-l">{k.label}</span>
            <b>{k.value === null ? "–" : k.pct ? pct(k.value) : fmt(k.value)}</b>
            {k.chg !== null && isFinite(k.chg) && <span className={`ov-chg ${k.chg >= 0 ? "up" : "down"}`}>{signed(k.chg)}</span>}
          </div>
        ))}
      </div>

      {latest?.data.summary && w.posts >= 6 && <p className="ov-read">{latest.data.summary}</p>}

      {w.posts < 6 ? (
        <p className="ov-note">A comparação por formato, horário e tema precisa de pelo menos 6 publicações públicas da marca nos últimos 60 dias{w.posts ? ` (existem ${w.posts})` : ""}.</p>
      ) : (
        <div className="ov-sw">
          <div>
            <span className="ov-cap">Pontos fortes</span>
            {w.good.length === 0 && <span className="ov-note">Nenhum grupo acima de 1,2× a mediana.</span>}
            {w.good.map((r) => <Row key={r.label} label={r.label} ratio={r.ratio} n={r.n} tone="up" />)}
          </div>
          <div>
            <span className="ov-cap">Pontos a melhorar</span>
            {w.bad.length === 0 && <span className="ov-note">Nenhum grupo abaixo de 0,8× a mediana.</span>}
            {w.bad.map((r) => <Row key={r.label} label={r.label} ratio={r.ratio} n={r.n} tone="down" />)}
          </div>
        </div>
      )}

      <div className="ov-rec">
        <span className="ov-cap">Recomendação</span>
        {prop ? (
          <>
            <b>{prop.title}</b>
            <span className="ov-note">{[prop.detail, prop.basis].filter(Boolean).join(" ")}</span>
            {decided
              ? <span className="ov-note">{decided === "aplicada" ? "Aplicada ao plano." : "Abordagem atual mantida."}</span>
              : <div className="row wrap" style={{ gap: 6 }}>
                  <button className="btn sm primary" onClick={() => decide("aplicada")}>Aplicar ao plano</button>
                  <button className="btn sm" onClick={() => decide("continuar")}>Manter abordagem atual</button>
                </div>}
          </>
        ) : fallback && d.has ? (
          <span className="ov-note">{fallback}</span>
        ) : (
          <span className="ov-note">Disponível após a próxima auditoria diária.</span>
        )}
      </div>
    </section>
  );
}

function Row({ label, ratio, n, tone }: { label: string; ratio: number; n: number; tone: "up" | "down" | "hot" | "" }) {
  const w = Math.max(6, Math.min(100, (Math.min(ratio, 3) / 3) * 100));
  return (
    <div className="ov-row">
      <span className="ov-row-l">{label}</span>
      <span className="ov-row-bar" aria-hidden><i className={tone} style={{ width: `${w}%` }} /></span>
      <b className={tone}>{times(ratio)}</b>
      <span className="ov-row-n">{n} publ.</span>
    </div>
  );
}

/* ---------------- Destaques do setor (só outras marcas) ---------------- */

export function SectorHot({ brand, latest }: { brand: Brand; latest?: Insight }) {
  const { db } = useStore();
  const heat = useMemo(() => sectorHeat(db.competitors, db.competitor_posts, brand.id), [db.competitors, db.competitor_posts, brand.id]);
  const nameOf = (id: string) => db.competitors.find((c) => c.id === id)?.name ?? "";
  const empty = !heat.formats.length && !heat.top.length;
  const why = useMemo(() => {
    if (!empty) return "";
    const s = sectorStatus(db.competitors, db.competitor_posts, brand.id);
    if (!s.rivals) return "Ainda não há concorrentes acompanhados.";
    if (!s.withSocial) return `Os ${s.rivals} concorrentes acompanhados não têm Instagram, Facebook ou TikTok associados, por isso não há publicações para comparar. Associe as redes em Concorrentes.`;
    if (!s.recent) return `${s.withSocial} de ${s.rivals} concorrentes têm redes associadas, mas ainda não há publicações recolhidas dos últimos 30 dias.`;
    return `Há ${s.recent} publicações recentes dos concorrentes; a comparação exige pelo menos 6 publicações por conta.`;
  }, [empty, db.competitors, db.competitor_posts, brand.id]);
  return (
    <section className="ov-panel" aria-labelledby="ov-hot">
      <div className="ov-h"><h2 id="ov-hot">Destaques do setor</h2><span className="ov-meta">{empty ? "Concorrentes" : `Concorrentes · ${heat.days} dias`}</span><span className="spacer" /><Link href="/concorrentes" className="ov-link">Concorrentes</Link></div>
      {empty ? (
        <p className="ov-note">{why}</p>
      ) : (
        <>
          {heat.formats.slice(0, 3).map((f) => <Row key={f.name} label={FORMAT_LABEL[f.name] ?? f.name} ratio={f.ratio} n={f.n} tone={f.ratio >= 1.2 ? "hot" : ""} />)}
          {heat.top.length > 0 && (
            <div className="ov-hot">
              {heat.top.map((o) => {
                const why2 = latest?.data.outliers.find((x) => x.post_ids?.includes(o.post.id));
                return (
                  <a key={o.post.id} href={o.post.url || undefined} target="_blank" rel="noreferrer" className="ov-hot-i">
                    <span className="ov-hot-m"><Media url={o.post.media_url || undefined} kind="image" seed={o.post.id} className="ov-hot-img" /><b className="ov-badge">{times(o.ratio)}</b></span>
                    <span className="ov-hot-n"><PlatformIcon name={o.post.platform} size={11} /><b>{nameOf(o.post.competitor_id)}</b><ArrowUpRight size={11} aria-hidden /></span>
                    <span className="ov-hot-c">{why2?.title || FORMAT_LABEL[o.post.media_type] || o.post.media_type}</span>
                  </a>
                );
              })}
            </div>
          )}
          <span className="ov-foot">Interações face à mediana de cada conta.</span>
        </>
      )}
    </section>
  );
}

/* ---------------- Próximas publicações recomendadas ---------------- */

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
  return (
    <section className="ov-panel" aria-labelledby="ov-ideas">
      <div className="ov-h"><h2 id="ov-ideas">Próximas publicações recomendadas</h2></div>
      {!ideas.length && <p className="ov-note">{busy ? "A preparar a primeira análise com os dados recolhidos." : "Disponível após a próxima auditoria diária."}</p>}
      {ideas.slice(0, 3).map((it, i) => {
        const saved = db.ideas.some((x) => x.brand_id === brand.id && x.title === it.title);
        return (
          <div key={i} className="ov-idea">
            <div className="col" style={{ gap: 2, minWidth: 0, flex: 1 }}>
              <b>{it.title}</b>
              {(it.basis || it.detail) && <span className="ov-note">{it.basis || it.detail}</span>}
            </div>
            <div className="ov-idea-a">
              {!saved && <button className="ov-icon" onClick={() => save(it)} aria-label={`Guardar no banco de ideias: ${it.title}`} title="Guardar no banco de ideias"><Lightbulb size={14} /></button>}
              <button className="ov-icon" onClick={() => toPost(it)} aria-label={`Criar publicação: ${it.title}`} title="Criar publicação"><Plus size={14} /></button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
