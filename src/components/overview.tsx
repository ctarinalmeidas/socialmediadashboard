"use client";
import Link from "next/link";
import { keywordsOf } from "@/lib/keywords-shared";
import { refreshKeywords } from "@/lib/use-keywords";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Bookmark, BookmarkCheck, Lightbulb, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { findAndTrackRivals, RIVALS_EVERY, RIVALS_RULE, RIVALS_TARGET } from "@/lib/rivals-client";
import { ConfirmButton, Media } from "./ui";
import { FormatIcon, PlatformIcon } from "./platform-icon";
import { addDays, parseDate, today, uid, weekStart, weekday } from "@/lib/format";
import { coverOf } from "@/lib/posts";
import { emptyPost } from "@/lib/seed";
import { stratOf } from "@/lib/strategy";
import { fmt, pct } from "@/lib/metrics";
import { ReadLine } from "./analytics-visual";
import { BRAND_FORMAT, diagnosis, isLate, verified, sectorHeat, sectorStatus, situation, times } from "@/lib/overview";
import { countryName } from "@/lib/country-check";
import type { Brand, Competitor, Insight, Post } from "@/lib/types";
import type { PostRec } from "@/lib/post-recs";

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
    // Volta a correr quando a leitura é anterior às publicações recomendadas (sem `posts`).
    if (!isLive || !id || (latest && latest.data.recs && latest.data.posts) || !hasData || busy) return;
    const k = `morning-${latest ? "posts-" : ""}${id}`;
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
  const { db } = useStore();
  const t = today();
  const d = useMemo(() => diagnosis(brand, db, t), [brand, db, t]);
  // As 3 recomendações da leitura da manhã, cada uma a partir de uma publicação da marca que resultou.
  const recs = useMemo(() => {
    const find = (id: string) => db.competitor_posts.find((p) => p.id === id);
    const inter = (p: { likes: number | null; comments: number | null; shares?: number | null }) => (p.likes ?? 0) + (p.comments ?? 0) + (p.shares ?? 0);
    const fromModel = (latest?.data.recs ?? []).map((r) => {
      const p = find(r.post_id);
      if (!p) return null;
      const facts = `${p.caption} ${inter(p)} ${fmt(inter(p))}`;
      return { key: `${r.post_id}-${r.aspect}`, img: p.media_url || "", url: p.url, caption: p.caption, n: inter(p), aspect: r.aspect, seen: verified(r.seen, facts), rec: verified(r.rec, facts) };
    }).filter((x): x is NonNullable<typeof x> => !!x && !!x.rec);
    if (fromModel.length) return fromModel.slice(0, 3);
    return d.top.slice(0, 3).map((t) => ({ key: t.post.id, img: t.post.refs[0]?.url ?? coverOf(t.post, db.versions)?.url ?? "", url: t.post.url, caption: t.post.caption || t.post.title, n: t.interactions, aspect: "", seen: "", rec: "" }));
  }, [latest, db.competitor_posts, db.versions, d.top]);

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
        <p className="ov-read">{d.summary}</p>
      ) : (
        <p className="ov-note">Sem publicações com resultados nos últimos 30 dias. A leitura aparece quando a Analítica tiver dados.</p>
      )}

      {recs.length > 0 && (
        <div className="ov-recs">
          <span className="ov-cap">Recomendações</span>
          <ul className="ov-rcl">
            {recs.map((r) => {
              const line = r.caption.split("\n")[0].trim();
              const hook = line.length > 110 ? `${line.slice(0, 108).replace(/\s+\S*$/, "")}…` : line;
              return (
                <li key={r.key} className="ov-rc">
                  <i className="ov-rc-a">{r.aspect || "Publicação"}</i>
                  <div className="ov-rc-b">
                    <b className="ov-rc-r">{r.rec || `Publicação com ${fmt(r.n)} interações${d.median > 0 ? `, ${times(r.n / d.median)} a mediana` : ""}`}</b>
                    <span className="ov-rc-m">
                      {hook && <q>{hook}</q>}
                      {r.rec && r.seen ? <span> · {r.seen}</span> : null}
                      {!r.rec && <span> · A recomendação aparece na próxima leitura da manhã.</span>}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}


/* ---------------- Benchmark da concorrência: publicações mais populares de outras marcas nos últimos dias, com análise e adaptação ---------------- */

export function SectorHot({ brand, latest }: { brand: Brand; latest?: Insight }) {
  const { db, upsert, toast } = useStore();
  const router = useRouter();
  const heat = useMemo(() => sectorHeat(db.competitors, db.competitor_posts, brand.id), [db.competitors, db.competitor_posts, brand.id]);
  const nameOf = (id: string) => db.competitors.find((c) => c.id === id)?.name ?? "";
  const empty = !heat.top.length;
  // Concorrentes nas redes: com menos de 6 acompanhados com redes, ou de 30 em 30 dias, o painel procura-os sozinho
  // (uma vez por sessão), completa as redes dos que só têm nome e recolhe as publicações.
  const [finding, setFinding] = useState(false);
  const status = useMemo(() => sectorStatus(db.competitors, db.competitor_posts, brand.id), [db.competitors, db.competitor_posts, brand.id]);
  useEffect(() => {
    if (!isLive || finding) return;
    const st = stratOf(brand);
    const stale = !st.rivalsAt || Date.now() - Date.parse(st.rivalsAt) > RIVALS_EVERY * 864e5 || (st.rivalsRule ?? 0) < RIVALS_RULE;
    const short = status.withSocial < RIVALS_TARGET;
    const pending = status.withSocial < status.rivals;
    if (!stale && !short && !pending) return;
    const key = `rivals-${brand.id}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    setFinding(true);
    (async () => {
      // Revê os que existem (país e redes) e procura até haver 6 concorrentes do país da marca com redes confirmadas.
      // Sem palavras-chave, extrai-as primeiro: a procura de concorrentes parte do núcleo.
      const b = keywordsOf(brand).length ? brand : await refreshKeywords(brand, (x) => upsert("brands", x)).catch(() => brand);
      await findAndTrackRivals(b, db.competitors, upsert, st.rivalsRemoved ?? []).catch(() => 0);
      upsert("brands", { ...b, strat: { ...stratOf(b), rivalsAt: new Date().toISOString(), rivalsRule: RIVALS_RULE } });
      await postApi("/api/competitors/sync", { brand_id: brand.id }).catch(() => undefined);
    })().finally(() => setFinding(false));
  }, [brand, status, finding, db.competitors, upsert]);
  const why = useMemo(() => {
    if (!empty) return "";
    const s = sectorStatus(db.competitors, db.competitor_posts, brand.id);
    if (!s.rivals) return finding ? "A procurar concorrentes nas redes: contas que o Instagram sugere como semelhantes, pesquisa do Instagram e do Google e anunciantes do setor. Demora alguns minutos." : "Ainda não há concorrentes acompanhados.";
    if (!s.withSocial) return finding ? `A procurar concorrentes de ${countryName(brand.country || "PT")} nas redes e a confirmar cada conta. Demora alguns minutos.` : "Ainda não há concorrentes com redes confirmadas. A procura repete-se na próxima vez que abrir a página.";
    if (!s.recent) return `${s.withSocial} de ${s.rivals} concorrentes têm redes associadas, mas ainda não há publicações recolhidas dos últimos 30 dias.`;
    return `Há ${s.recent} publicações recentes de outras marcas, ainda sem números de interações recolhidos.`;
  }, [empty, db.competitors, db.competitor_posts, brand.id, finding]);
  const brandData = useMemo(() => diagnosis(brand, db, today()), [brand, db]);
  const save = (title: string, notes: string, format: string, pillar: string, link: string) => {
    upsert("ideas", { id: uid("i_"), brand_id: brand.id, title, source: "Concorrência", pillar, format, link, notes, used: false, created_at: new Date().toISOString() });
    toast("Guardada no banco de ideias do calendário.");
  };
  return (
    <section className="ov-panel" aria-labelledby="ov-hot">
      <div className="ov-h"><h2 id="ov-hot">Benchmark da concorrência</h2><span className="ov-meta">{empty ? "Outras marcas" : `as publicações com mais interações de outras marcas, últimos ${heat.days} dias`}</span><span className="spacer" /><Link href="/concorrentes" className="ov-link">Ver todas as publicações nos Concorrentes</Link></div>
      {empty ? (
        <>
          <p className="ov-note">{why}</p>

        </>
      ) : (
        <>
          <div className="ov-bm">
            {heat.top.map((o) => {
              const r = latest?.data.rivals?.find((x) => x.post_id === o.post.id);
              const rival = nameOf(o.post.competitor_id);
              const total = Math.round(o.total);
              const line = o.post.caption.split("\n")[0].trim();
              const hook = line.length > 140 ? `${line.slice(0, 138).replace(/\s+\S*$/, "")}…` : line;
              const facts = `${total} ${fmt(total)} ${times(o.ratio)} ${Math.round(o.median)} ${fmt(Math.round(o.median))} ${o.post.likes ?? ""} ${o.post.comments ?? ""} ${o.post.caption}`;
              const why = r ? verified(r.why, facts) : "";
              // Ligação aos dados da marca: o mesmo formato e o pilar proposto, nos últimos 30 dias.
              const bf = BRAND_FORMAT[o.post.media_type] ?? o.post.media_type;
              const ft = brandData.tests.formats.find((x) => x.name === bf);
              const pt = r?.pillar ? brandData.tests.pillars.find((x) => x.name === r.pillar) : undefined;
              const nFmt = brandData.formatCount[bf] ?? 0;
              const ev: { text: string; tone: "up" | "down" | "gap" }[] = [];
              if (ft) ev.push({ text: `${PLURAL[bf] ?? bf} na ${brand.name}: ${times(ft.ratio)} a mediana (${ft.n} publicações${ft.verdict === "acaso" ? ", pode ser acaso" : ft.verdict === "provavel" ? ", provável" : ", confirmado"})`, tone: ft.ratio >= 1 ? "up" : "down" });
              else if (brandData.posts >= 6 && nFmt === 0) ev.push({ text: `${brand.name} sem ${(PLURAL[bf] ?? bf).toLowerCase()} nos últimos 30 dias (${brandData.posts} publicações)`, tone: "gap" });
              else if (nFmt > 0) ev.push({ text: `${nFmt} ${nFmt === 1 ? "publicação" : "publicações"} em ${bf.toLowerCase()} na ${brand.name} nos últimos 30 dias, poucas para comparar`, tone: "gap" });
              if (pt) ev.push({ text: `Pilar ${pt.name}: ${times(pt.ratio)} a mediana (${pt.n} publicações)`, tone: pt.ratio >= 1 ? "up" : "down" });
              const showIdea = !!r && ev.length > 0;
              const idea = r ? r.adapt.split(/(?<=[.:])\s+/)[0].replace(/^(um|uma)?\s*(carrossel|reel|story|stories|imagem única|imagem|fotografia|publicação|vídeo)\s*(de|com|sobre|a mostrar|:)?\s*/i, "").replace(/[.:]$/, "") : "";
              const full = idea.charAt(0).toUpperCase() + idea.slice(1);
              const title = full.length > 150 ? `${full.slice(0, 148).replace(/\s+\S*$/, "")}…` : full;
              const saved = !!r && db.ideas.some((x) => x.brand_id === brand.id && x.title === title);
              return (
                <article key={o.post.id} className="ov-bm-i">
                  <div className="ov-bm-src">
                    <Link href={`/concorrentes?conta=${encodeURIComponent(o.post.competitor_id)}&publicacao=${encodeURIComponent(o.post.id)}`} className="ov-bm-th" aria-label={`Ver a publicação de ${rival} em detalhe nos Concorrentes`}>
                      <Media url={o.post.media_url || undefined} kind="image" seed={o.post.id} className="ov-bm-img" />
                      <b className="ov-bm-x">{o.ratio > 0 ? times(o.ratio) : `${fmt(total)} interações`}</b>
                    </Link>
                    <div className="ov-bm-meta">
                      <div className="ov-bm-who">
                        <Link href={`/concorrentes?conta=${encodeURIComponent(o.post.competitor_id)}`} className="ov-bm-name"><b>{rival}</b></Link>
                        <span><PlatformIcon name={o.post.platform} size={10} /> {BRAND_FORMAT[o.post.media_type] ?? o.post.media_type} · {new Date(o.post.posted_at).toLocaleDateString("pt-PT", { day: "numeric", month: "short" })}</span>
                      </div>
                      <span className="ov-bm-data">{fmt(total)} interações{o.ratio > 0 ? ` · ${times(o.ratio)} o habitual da conta (${fmt(Math.round(o.median))})` : ""}</span>
                      {hook && <blockquote className="ov-bm-q">{hook}</blockquote>}
                      {why && <p className="ov-bm-t">{why}</p>}
                    </div>
                  </div>
                  {showIdea ? (
                    <div className="ov-bm-sug">
                      <span className="ov-bm-lab">Ideia para a {brand.name}</span>
                      <h3>{title}</h3>
                      <ul className="ov-bm-ev">{ev.map((e) => <li key={e.text} className={e.tone}>{e.text}</li>)}</ul>
                      <div className="ov-bm-foot">
                        <span className="ov-bm-chip"><FormatIcon format={r!.format === "Story" ? "Stories" : r!.format} />{r!.format}</span>
                        {r!.pillar && <span className="ov-bm-chip"><i className="ov-bm-dot" />{r!.pillar}</span>}
                        <span className="spacer" />
                        <button className="ov-bm-save" disabled={saved} aria-label={saved ? "Ideia guardada" : "Guardar ideia"} onClick={() => save(title, `${r!.adapt} · Referência: ${rival}, ${fmt(total)} interações${o.ratio > 0 ? `, ${times(o.ratio)} o habitual` : ""} · ${ev.map((e) => e.text).join("; ")}`, r!.format, r!.pillar, o.post.url)}>
                          {saved ? <BookmarkCheck aria-hidden="true" /> : <Bookmark aria-hidden="true" />}{saved ? "Guardada" : "Guardar ideia"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="ov-bm-wait">{r ? `Sem dados da ${brand.name} neste formato para sustentar uma ideia.` : "A leitura desta publicação aparece na próxima auditoria diária."}</p>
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

const PLURAL: Record<string, string> = { Reel: "Reels", Carrossel: "Carrosséis", "Imagem única": "Imagens únicas", Stories: "Stories" };

/** Sem leitura da manhã: uma frase só com os números por formato. */
function sectorLine(f: { name: string; ratio: number; n: number }[]) {
  const label = (x: { name: string }) => FORMAT_LABEL[x.name] ?? x.name;
  const top = f[0], low = f[f.length - 1];
  if (!top) return "";
  return f.length > 1 && low.ratio < top.ratio
    ? `${label(top)} rendem ${times(top.ratio)} o habitual de cada conta (${top.n} publicações); ${label(low).toLowerCase()} ficam em ${times(low.ratio)} (${low.n}).`
    : `${label(top)} rendem ${times(top.ratio)} o habitual de cada conta (${top.n} publicações).`;
}

/* ---------------- Publicações recomendadas ---------------- */

export function NextIdeas({ brand, latest, busy }: { brand: Brand; latest?: Insight; busy: boolean }) {
  const { db, upsert, toast } = useStore();
  const router = useRouter();
  const recs: PostRec[] = latest?.data.posts ?? [];
  const notes = (r: PostRec) => [`Primeira linha: “${r.hook}”`, r.concept, r.why, r.measure ? `Medir: ${r.measure}` : "", ...(r.evidence ?? []).map((e) => `${e.source}: ${e.label}`)].filter(Boolean).join("\n");
  const toPost = (r: PostRec) => {
    const p = { ...emptyPost(uid("p_"), brand.id, ""), title: r.title, concept: notes(r), status: "Ideia" as const, format: r.format, platforms: [r.platform], pillar: r.pillar, kpi: r.measure, caption: r.hook };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}`);
  };
  const save = (r: PostRec) => {
    upsert("ideas", { id: uid("i_"), brand_id: brand.id, title: r.title, source: "Publicações recomendadas", pillar: r.pillar, format: r.format, link: "", notes: notes(r), used: false, created_at: new Date().toISOString() });
    toast("Guardada no banco de ideias do calendário.");
  };
  return (
    <section className="ov-panel" aria-labelledby="ov-ideas">
      <div className="ov-h"><h2 id="ov-ideas">Publicações recomendadas</h2></div>
      {!recs.length && (
        <p className="ov-note">
          {busy ? "A preparar as recomendações com os dados recolhidos." : latest?.data.postsNote ?? "As recomendações aparecem na próxima leitura da manhã."}
        </p>
      )}
      <div className="ov-pr-list">
        {recs.map((r, i) => {
          const saved = db.ideas.some((x) => x.brand_id === brand.id && x.title === r.title);
          return (
            <article key={i} className="ov-pr">
              <div className="ov-pr-top">
                <span className="ov-pr-meta">
                  <FormatIcon format={r.format} /> {r.format}
                  <span aria-hidden>·</span> <PlatformIcon name={r.platform} size={11} /> {r.platform}
                  {r.pillar && <><span aria-hidden>·</span> {r.pillar}</>}
                </span>
                <span className="ov-idea-a">
                  {!saved && <button className="ov-icon" onClick={() => save(r)} aria-label={`Guardar no banco de ideias: ${r.title}`} title="Guardar no banco de ideias"><Lightbulb size={14} /></button>}
                  <button className="ov-icon" onClick={() => toPost(r)} aria-label={`Criar publicação: ${r.title}`} title="Criar publicação"><Plus size={14} /></button>
                </span>
              </div>
              <b className="ov-pr-t">{r.title}</b>
              <q className="ov-pr-hook">{r.hook}</q>
              <p className="ov-pr-c">{r.concept}</p>
              {r.why && <p className="ov-pr-why">{r.why}</p>}
              {!!r.evidence?.length && (
                <ul className="ov-pr-ev" aria-label="Dados em que se apoia">
                  {r.evidence.slice(0, 4).map((e) => (
                    <li key={e.id}>
                      {e.href ? <Link href={e.href} title={e.source}>{e.label}</Link> : e.url ? <a href={e.url} target="_blank" rel="noreferrer" title={e.source}>{e.label}</a> : <span title={e.source}>{e.label}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {r.measure && <span className="ov-pr-m">Medir: {r.measure}</span>}
            </article>
          );
        })}
      </div>
    </section>
  );
}


