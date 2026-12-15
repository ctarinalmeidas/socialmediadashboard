"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, CalendarDays, Lightbulb, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { ConfirmButton, Media } from "./ui";
import { FormatIcon, PlatformIcon } from "./platform-icon";
import { addDays, parseDate, today, uid, weekStart, weekday } from "@/lib/format";
import { coverOf } from "@/lib/posts";
import { emptyPost } from "@/lib/seed";
import { stratOf } from "@/lib/strategy";
import { fmt, pct } from "@/lib/metrics";
import { ReadLine } from "./analytics-visual";
import { diagnosis, isLate, sectorHeat, sectorStatus, situation, times } from "@/lib/overview";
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
    if (!isLive || !id || (latest && latest.data.content) || !hasData || busy) return;
    const k = `morning-${latest ? "content-" : ""}${id}`;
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

      {d.top.length > 0 && (
        <div className="ov-top-p">
          <span className="ov-cap">Melhores publicações dos últimos 30 dias</span>
          <div className="ov-tp">
            {d.top.map((t, i) => {
              const c = coverOf(t.post, db.versions);
              return (
                <Link key={t.post.id} href={!db.posts.some((x) => x.id === t.post.id) && t.post.url ? t.post.url : `/publicacao/${t.post.id}`} className="ov-tp-i" aria-label={`${i + 1}.º ${t.post.title}: ${fmt(t.interactions)} interações`}>
                  <span className="ov-tp-m">
                    <Media url={c?.url} kind={c?.kind ?? "image"} seed={t.post.id} className="ov-tp-img" />
                    <span className="ov-tp-rank">{i + 1}</span>
                    {t.ratio !== null && <b className="ov-badge ov-tp-x">{times(t.ratio)} a mediana</b>}
                    <span className="ov-tp-o"><b>{fmt(t.interactions)}</b> interações</span>
                  </span>
                  <span className="ov-tp-t">{t.post.title || t.post.format}</span>
                  <span className="ov-tp-s"><PlatformIcon name={t.post.platforms[0]} size={11} /> {t.post.format} · {new Date(`${t.post.date}T12:00:00`).toLocaleDateString("pt-PT", { day: "numeric", month: "short" })}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {d.has ? (
        <>
          <p className="ov-read">{d.summary}</p>
          <div className="ov-sw">
            <div>
              <span className="ov-cap">Pontos fortes</span>
              {d.lines.well.length === 0 && <span className="ov-note">Sem subidas face ao período anterior.</span>}
              <ul className="ov-list up">{d.lines.well.slice(0, 3).map((l) => <li key={l}><ReadLine text={l} /></li>)}</ul>
            </div>
            <div>
              <span className="ov-cap">Pontos a melhorar</span>
              {d.lines.bad.length === 0 && <span className="ov-note">Sem descidas face ao período anterior.</span>}
              <ul className="ov-list down">{d.lines.bad.slice(0, 3).map((l) => <li key={l}><ReadLine text={l} /></li>)}</ul>
            </div>
          </div>
        </>
      ) : (
        <p className="ov-note">Sem publicações com resultados nos últimos 30 dias. A leitura aparece quando a Analítica tiver dados.</p>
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


/* ---------------- Benchmark da concorrência: 6 publicações recentes acima do habitual, com análise e adaptação ---------------- */

export function SectorHot({ brand, latest }: { brand: Brand; latest?: Insight }) {
  const { db, upsert, toast } = useStore();
  const router = useRouter();
  const heat = useMemo(() => sectorHeat(db.competitors, db.competitor_posts, brand.id), [db.competitors, db.competitor_posts, brand.id]);
  const nameOf = (id: string) => db.competitors.find((c) => c.id === id)?.name ?? "";
  const empty = !heat.top.length;
  const why = useMemo(() => {
    if (!empty) return "";
    const s = sectorStatus(db.competitors, db.competitor_posts, brand.id);
    if (!s.rivals) return "Ainda não há concorrentes acompanhados.";
    if (!s.withSocial) return `Os ${s.rivals} concorrentes acompanhados não têm Instagram, Facebook ou TikTok associados, por isso não há publicações para comparar. Associe as redes em Concorrentes.`;
    if (!s.recent) return `${s.withSocial} de ${s.rivals} concorrentes têm redes associadas, mas ainda não há publicações recolhidas dos últimos 30 dias.`;
    return `Há ${s.recent} publicações recentes de outras marcas, mas nenhuma ficou acima de 1,5× o habitual da própria conta.`;
  }, [empty, db.competitors, db.competitor_posts, brand.id]);
  // Dias sem publicações da marca nas próximas duas semanas, um por sugestão.
  const freeDays = useMemo(() => {
    const busy = new Set(db.posts.filter((p) => p.brand_id === brand.id && p.date).map((p) => p.date));
    const out: string[] = [];
    for (let i = 1; i <= 21 && out.length < 6; i++) { const d = addDays(today(), i); if (!busy.has(d)) out.push(d); }
    return out;
  }, [db.posts, brand.id]);
  const toPost = (title: string, concept: string, format: string, pillar: string, date = "") => {
    const p = { ...emptyPost(uid("p_"), brand.id, date), title, concept, format: format || "Carrossel", pillar: (brand.pillars ?? []).includes(pillar) ? pillar : "", status: "Ideia" as const };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}`);
  };
  const save = (title: string, notes: string, format: string, pillar: string, link: string) => {
    upsert("ideas", { id: uid("i_"), brand_id: brand.id, title, source: "Concorrência", pillar, format, link, notes, used: false, created_at: new Date().toISOString() });
    toast("Guardada no banco de ideias do calendário.");
  };
  return (
    <section className="ov-panel" aria-labelledby="ov-hot">
      <div className="ov-h"><h2 id="ov-hot">Benchmark da concorrência</h2><span className="ov-meta">{empty ? "Outras marcas" : `as 6 publicações recentes que mais superaram o habitual da própria conta, últimos ${heat.days} dias`}</span><span className="spacer" /><Link href="/concorrentes" className="ov-link">Concorrentes</Link></div>
      {empty ? (
        <p className="ov-note">{why}</p>
      ) : (
        <>
          <div className="ov-bm">
            {heat.top.map((o, k) => {
              const r = latest?.data.rivals?.find((x) => x.post_id === o.post.id);
              const [hook, ...rest] = r ? r.adapt.split(/(?<=[.:])\s+/) : [""];
              const title = hook.replace(/[.:]$/, "").slice(0, 90);
              const detail = rest.join(" ");
              const fmtName = r ? (r.format === "Story" ? "Stories" : r.format) : "";
              const day = freeDays[k];
              const saved = !!r && db.ideas.some((x) => x.brand_id === brand.id && x.title === title);
              const rival = nameOf(o.post.competitor_id);
              return (
                <article key={o.post.id} className="ov-bm-i">
                  <div className="ov-bm-src">
                    <a href={o.post.url || undefined} target="_blank" rel="noreferrer" className="ov-bm-th" aria-label={`Abrir a publicação de ${rival}`}>
                      <Media url={o.post.media_url || undefined} kind="image" seed={o.post.id} className="ov-bm-img" />
                    </a>
                    <div className="ov-bm-meta">
                      <span className="ov-bm-who"><PlatformIcon name={o.post.platform} size={11} /><b>{rival}</b></span>
                      <span className="ov-bm-k"><b className="ov-bm-x">{times(o.ratio)} o habitual</b>{FORMAT_LABEL[o.post.media_type] ?? o.post.media_type} · {fmt(Math.round((o.post.likes ?? 0) + (o.post.comments ?? 0)))} interações</span>
                      {r ? (
                        <>
                          <p className="ov-bm-t">{r.what}</p>
                          <p className="ov-bm-t ov-bm-why"><span>Porque resultou</span> {r.why}</p>
                        </>
                      ) : (
                        <p className="ov-bm-t muted">{o.post.caption.slice(0, 140) || "Sem legenda."}</p>
                      )}
                    </div>
                  </div>
                  {r ? (
                    <div className="ov-bm-sug">
                      <span className="ov-bm-lab">Como adaptar</span>
                      <div className="ov-bm-card">
                        <span className="ov-bm-cover" aria-hidden="true">
                          <Media kind="image" seed={`sug-${o.post.id}`} className="ov-bm-cimg" />
                          <span className="ov-bm-fi"><FormatIcon format={fmtName} /></span>
                        </span>
                        <div className="ov-bm-body">
                          <h3>{title}</h3>
                          {detail && <p>{detail}</p>}
                          <div className="ov-bm-chips">
                            <span className="ov-bm-chip"><FormatIcon format={fmtName} />{fmtName}</span>
                            {r.pillar && <span className="ov-bm-chip"><i className="ov-bm-dot" />{r.pillar}</span>}
                            {day && <span className="ov-bm-chip" title="Primeiro dia sem publicações no calendário"><CalendarDays />{weekday(day).slice(0, 3)} {parseDate(day).toLocaleDateString("pt-PT", { day: "numeric", month: "short" })}</span>}
                          </div>
                        </div>
                      </div>
                      <div className="ov-bm-act">
                        <button className="btn sm primary" onClick={() => toPost(title, `${r.adapt}\n\nReferência: ${o.post.url}`, fmtName, r.pillar, day)}>Criar briefing{day ? ` para ${weekday(day).slice(0, 3).toLowerCase()} ${parseDate(day).getDate()}` : ""}</button>
                        <button className="btn sm" disabled={saved} onClick={() => save(title, `${r.adapt} · Referência: ${rival}, ${times(o.ratio)} o habitual`, r.format, r.pillar, o.post.url)}>{saved ? "Guardada" : "Guardar ideia"}</button>
                      </div>
                    </div>
                  ) : (
                    <p className="ov-bm-wait">A adaptação para a marca aparece na próxima auditoria diária.</p>
                  )}
                </article>
              );
            })}
          </div>
          {(latest?.data.sector || heat.formats.length > 0) && (
            <div className="ov-why">
              <span className="ov-cap">Em comum</span>
              <p>{latest?.data.sector || sectorLine(heat.formats)}</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Sem leitura da manhã: uma frase só com os números por formato. */
function sectorLine(f: { name: string; ratio: number; n: number }[]) {
  const label = (x: { name: string }) => FORMAT_LABEL[x.name] ?? x.name;
  const top = f[0], low = f[f.length - 1];
  if (!top) return "";
  return f.length > 1 && low.ratio < top.ratio
    ? `${label(top)} rendem ${times(top.ratio)} o habitual de cada conta (${top.n} publicações); ${label(low).toLowerCase()} ficam em ${times(low.ratio)} (${low.n}).`
    : `${label(top)} rendem ${times(top.ratio)} o habitual de cada conta (${top.n} publicações).`;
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
