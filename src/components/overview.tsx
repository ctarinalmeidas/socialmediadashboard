"use client";
import Link from "next/link";
import { keywordsOf } from "@/lib/keywords-shared";
import { refreshKeywords } from "@/lib/use-keywords";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, MessageCircle, Minus, Plus, Search, ShoppingBag, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { useStore } from "@/lib/store";
import { brandNets, onBrandNet } from "@/lib/brand-nets";
import { overviewReading, PER_PAGE, type InsightPost, type OverviewInsight } from "@/lib/overview-insights";
import { useRadar } from "@/lib/use-radar";
import { isLive, postApi } from "@/lib/api-client";
import { findAndTrackRivals, RIVALS_EVERY, RIVALS_RULE, RIVALS_TARGET } from "@/lib/rivals-client";
import { ConfirmButton, Media } from "./ui";
import { SaveIdea } from "./save-idea";
import { IdeaActions } from "./to-brainstorm";
import { FormatIcon, PlatformIcon } from "./platform-icon";
import { addDays, parseDate, today, uid, weekStart, weekday } from "@/lib/format";
import { coverOf } from "@/lib/posts";
import { emptyPost } from "@/lib/seed";
import { stratOf } from "@/lib/strategy";
import { fmt, pct } from "@/lib/metrics";
import { BRAND_FORMAT, diagnosis, isLate, sectorHeat, sectorStatus, situation, times } from "@/lib/overview";
import { countryName } from "@/lib/country-check";
import { useVoice } from "@/lib/use-voice";
import type { Brand, Insight, Post } from "@/lib/types";
import { pieceNote } from "@/lib/piece-text";
import { PieceCopy } from "./piece-copy";
import { recView, type PostRec } from "@/lib/post-recs";

const PLURAL: Record<string, string> = { Reel: "Reels", Carrossel: "Carrosséis", "Imagem única": "Imagens únicas", Stories: "Stories" };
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
  const voice = useVoice(brand);
  // As recomendações escritas antes de haver leitura do tom refazem-se uma vez.
  const plainPosts = !!latest?.data.posts?.length && !latest.data.posts.some((p) => p.sub);
  const old = !!latest && voice.ready && (!latest.data.postsVoice || plainPosts);
  useEffect(() => {
    // Volta a correr quando a leitura é anterior às publicações recomendadas (sem `posts`).
    if (!isLive || !id || voice.waiting || (latest && latest.data.recs && latest.data.posts && !old) || !hasData || busy) return;
    const k = `morning-${old ? "voz2-" : latest ? "posts-" : ""}${id}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    setBusy(true);
    postApi("/api/panorama", { brand_id: id }).catch(() => undefined).finally(() => setBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, latest?.id, hasData, old, voice.waiting]);
  return busy;
}

const signed = (v: number | null) => (v === null || !isFinite(v) ? "" : `${v > 0 ? "+" : ""}${Math.round(v)}%`);

/* ---------------- Saudação ---------------- */

/** Saudação pessoal (Cat, 24/12). O nome vem da conta; sem nome, pede-se uma vez. Carregar no nome permite alterá-lo. */
export function Hello() {
  const { userName, setUserName } = useStore();
  const [edit, setEdit] = useState<string | null>(null);
  const first = userName.split(/\s+/)[0] ?? "";
  const shown = first.charAt(0).toLocaleUpperCase("pt-PT") + first.slice(1);
  return (
    <div className="ov-hi">
      <h1>
        {shown ? <>Olá, <button type="button" onClick={() => setEdit(userName)} aria-label={`${shown}, alterar nome`} title="Alterar nome">{shown}</button></> : "Olá"}
        <span>Aqui está o que aconteceu enquanto estiveste fora</span>
      </h1>
      {edit !== null ? (
        <form className="ov-hi-f" onSubmit={async (e) => { e.preventDefault(); if (edit.trim() && await setUserName(edit)) setEdit(null); }}>
          <input autoFocus value={edit} maxLength={40} autoComplete="given-name" aria-label="Nome" placeholder="Nome" onChange={(e) => setEdit(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setEdit(null); }} />
          <button type="submit" className="btn sm" disabled={!edit.trim()}>Guardar nome</button>
        </form>
      ) : !shown && <button type="button" className="ov-link ov-hi-add" onClick={() => setEdit("")}>Acrescentar o meu nome</button>}
    </div>
  );
}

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

/* ---------------- Desempenho ---------------- */

export function Diagnosis({ brand }: { brand: Brand }) {
  const { db } = useStore();
  const t = today();
  const d = useMemo(() => diagnosis(brand, db, t), [brand, db, t]);

  return (
    <section className="ov-panel" aria-labelledby="ov-diag">
      <div className="ov-h"><h2 id="ov-diag">Desempenho</h2><span className="ov-meta">30 dias face aos 30 anteriores</span><span className="spacer" /><Link href="/analitica" className="ov-link">Analítica</Link></div>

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

      {!d.has && <p className="ov-note">Sem publicações com resultados nos últimos 30 dias.</p>}
    </section>
  );
}

/* ---------------- Insights: tipo de conteúdo, o que produzir a seguir e a variação que conta (contas em `overview-insights.ts`) ---------------- */

/** O que está entre ** fica destacado. */
const strong = (text: string) => text.split("**").map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));

/** A publicação ou o vídeo real ao lado do ponto; abre o original. */
function ProofThumb({ x }: { x: InsightPost }) {
  const { db } = useStore();
  const c = x.post ? coverOf(x.post, db.versions) : null, out = /^https?:/.test(x.url);
  return (
    <Link href={x.url} target={out ? "_blank" : undefined} rel={out ? "noreferrer" : undefined} className="ov-in-th" title={x.quote} aria-label={`Abrir no ${x.net}: “${x.quote}”`}>
      <Media url={c?.url ?? x.cover} kind={c?.kind ?? "image"} seed={x.id} className="ov-in-img" />
      <span className="ov-in-net"><PlatformIcon name={x.net} size={10} /></span>
    </Link>
  );
}

function InsightRow({ x, brand }: { x: OverviewInsight; /** Só nas propostas: podem guardar-se no banco de ideias. */ brand?: Brand }) {
  const icon = x.source === "Google" ? <Search size={17} aria-hidden /> : x.source === "Comentários" ? <MessageCircle size={17} aria-hidden /> : <ShoppingBag size={17} aria-hidden />;
  return (
    <li className="ov-in-i">
      {x.post ? <ProofThumb x={x.post} /> : <span className="ov-in-th ov-in-ic">{icon}</span>}
      <div>
        <Link href={x.href} className="ov-in-h" title={x.basis}>{x.title}</Link>
        <p className="ov-in-t">{strong(x.text)}</p>
      </div>
      {brand && <SaveIdea brand={brand} draft={{ title: x.title, page: "Visão geral", section: "Insights", href: "/", why: `${x.text.replace(/\*\*/g, "")}\n${x.basis}.`, url: x.post && /^https?:/.test(x.post.url) ? x.post.url : undefined, format: x.format }} />}
    </li>
  );
}

/** Sempre 3 à vista: mudam sozinhos em cada dia, e "Ver mais" passa às 3 seguintes. */
function Trio({ list, label, brand, title, none }: { list: OverviewInsight[]; label: string; brand?: Brand; title?: boolean; none: string }) {
  const [step, setStep] = useState(0);
  const n = list.length, day = Math.floor(parseDate(today()).getTime() / 864e5), start = n > PER_PAGE ? ((day % Math.ceil(n / PER_PAGE)) + step) * PER_PAGE : 0;
  const seen = n > PER_PAGE ? Array.from({ length: PER_PAGE }, (_, i) => list[(start + i) % n]) : list;
  return (
    <div className="ov-in-c" role="group" aria-label={label}>
      {title && <h3>{label}</h3>}
      {n ? <ul key={start} aria-live="polite">{seen.map((x) => <InsightRow key={x.id} x={x} brand={brand} />)}</ul> : <p className="ov-note">{none}</p>}
      {n > PER_PAGE && <button type="button" className="ov-in-more" onClick={() => setStep((v) => v + 1)} aria-label={`Ver mais: ${label}`}>Ver mais <ChevronRight size={14} aria-hidden /></button>}
    </div>
  );
}

const TONE = { 1: <TrendingUp size={15} aria-label="Positivo" />, 0: <Minus size={15} aria-hidden />, [-1]: <TrendingDown size={15} aria-label="A precisar de atenção" /> };

export function Insights({ brand }: { brand: Brand }) {
  const { db } = useStore();
  const t = today();
  // Mantém a recolha diária das Tendências a partir da Visão geral.
  useRadar(brand);
  const r = useMemo(() => overviewReading(brand, db, t), [brand, db.posts, db.competitor_posts, db.competitors, db.insights, db.stats, t]); // eslint-disable-line react-hooks/exhaustive-deps
  // O que já estava guardado ao abrir dá lugar à proposta seguinte; o que se guarda nesta visita fica à vista, para se poder desfazer.
  const [saved] = useState(() => new Set(db.ideas.filter((i) => i.brand_id === brand.id).map((i) => i.title)));
  const fresh = r.make.filter((x) => !saved.has(x.title)), make = fresh.length >= PER_PAGE ? fresh : r.make;
  return (
    <section className="ov-panel" aria-labelledby="ov-ins">
      <div className="ov-h"><h2 id="ov-ins">Insights</h2></div>
      {r.facts.length > 0 && (
        <ul className="ov-in-f">
          {r.facts.map((f) => <li key={f.id}>{TONE[f.tone]}<Link href={f.href} title={f.why}>{f.title}</Link></li>)}
        </ul>
      )}
      <Trio list={r.content} label="O que rende mais e menos" none={r.read.own ? "Ainda sem publicações suficientes para comparar." : "Aparece quando houver publicações da marca recolhidas."} />
      <Trio list={make} label="O que produzir a seguir" title brand={brand} none="Aparece com a próxima recolha das Tendências e dos concorrentes." />
    </section>
  );
}

/* ---------------- Benchmark da concorrência: publicações mais populares de outras marcas nos últimos dias, com análise e adaptação ---------------- */

export function SectorHot({ brand, latest }: { brand: Brand; latest?: Insight }) {
  const { db, upsert } = useStore();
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
  return (
    <section className="ov-panel" aria-labelledby="ov-hot">
      <div className="ov-h"><h2 id="ov-hot">Benchmark da concorrência</h2><span className="ov-meta">{`Mais interações, últimos ${heat.days} dias`}</span><span className="spacer" /><Link href="/concorrentes" className="ov-link">Concorrentes</Link></div>
      {empty ? (
        <p className="ov-note">{why}</p>
      ) : (
        <>
          <div className="ov-bm">
            {heat.top.map((o) => {
              const r = latest?.data.rivals?.find((x) => x.post_id === o.post.id);
              const rival = nameOf(o.post.competitor_id);
              const total = Math.round(o.total);
              const line = o.post.caption.split("\n")[0].trim();
              const hook = line.length > 140 ? `${line.slice(0, 138).replace(/\s+\S*$/, "")}…` : line;
              // Ligação aos dados da marca: o mesmo formato e o pilar proposto, nos últimos 30 dias.
              const bf = BRAND_FORMAT[o.post.media_type] ?? o.post.media_type;
              const ft = brandData.tests.formats.find((x) => x.name === bf);
              const pt = r?.pillar ? brandData.tests.pillars.find((x) => x.name === r.pillar) : undefined;
              const nFmt = brandData.formatCount[bf] ?? 0;
              // Só sustentam a ideia e seguem com ela quando se guarda; no ecrã não aparecem (Cat, 24/12).
              const ev: string[] = [];
              if (ft) ev.push(`${PLURAL[bf] ?? bf} na ${brand.name}: ${times(ft.ratio)} a mediana (${ft.n} publicações${ft.verdict === "acaso" ? ", pode ser acaso" : ft.verdict === "provavel" ? ", provável" : ", confirmado"})`);
              else if (brandData.posts >= 6 && nFmt === 0) ev.push(`${brand.name} sem ${(PLURAL[bf] ?? bf).toLowerCase()} nos últimos 30 dias (${brandData.posts} publicações)`);
              else if (nFmt > 0) ev.push(`${nFmt} ${nFmt === 1 ? "publicação" : "publicações"} em ${bf.toLowerCase()} na ${brand.name} nos últimos 30 dias, poucas para comparar`);
              if (pt) ev.push(`Pilar ${pt.name}: ${times(pt.ratio)} a mediana (${pt.n} publicações)`);
              const showIdea = !!r && ev.length > 0;
              const idea = r ? r.adapt.split(/(?<=[.:])\s+/)[0].replace(/^(um|uma)?\s*(carrossel|reel|story|stories|imagem única|imagem|fotografia|publicação|vídeo)\s*(de|com|sobre|a mostrar|:)?\s*/i, "").replace(/[.:]$/, "") : "";
              const full = idea.charAt(0).toUpperCase() + idea.slice(1);
              const title = full.length > 150 ? `${full.slice(0, 148).replace(/\s+\S*$/, "")}…` : full;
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
                      <span className="ov-bm-data">{fmt(total)} interações</span>
                      {hook && <blockquote className="ov-bm-q">{hook}</blockquote>}
                    </div>
                  </div>
                  {showIdea && (
                    <div className="ov-bm-sug">
                      <span className="ov-bm-lab">Ideia para a {brand.name}</span>
                      <h3>{title}</h3>
                      <div className="ov-bm-foot">
                        <span className="ov-bm-chip"><FormatIcon format={r!.format === "Story" ? "Stories" : r!.format} />{r!.format}</span>
                        <span className="spacer" />
                        <IdeaActions brand={brand} draft={{ title, page: "Visão geral", section: "Benchmark da concorrência", href: `/concorrentes?conta=${encodeURIComponent(o.post.competitor_id)}&publicacao=${encodeURIComponent(o.post.id)}`, why: `${r!.adapt} Referência: ${rival}, ${fmt(total)} interações${o.ratio > 0 ? `, ${times(o.ratio)} o habitual` : ""}. ${ev.join("; ")}`, url: o.post.url, format: r!.format, pillar: r!.pillar }} />
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

/* ---------------- Sugestões de publicações ---------------- */

export function NextIdeas({ brand, latest, busy }: { brand: Brand; latest?: Insight; busy: boolean }) {
  const { db, upsert } = useStore();
  const router = useRouter();
  // Só redes que a marca tem, também nas propostas guardadas antes desta regra.
  const nets = brandNets(brand, db);
  const recs: PostRec[] = (latest?.data.posts ?? []).map((r) => ({ ...r, platform: onBrandNet(r.platform, nets) }));
  const notes = (r: PostRec) => { const v = recView(r); return [pieceNote(r.title, r.sub), `Primeira linha: “${v.hook}”`, v.concept, ...v.steps.map((x, k) => `${k + 1}. ${x}`), v.why, r.measure ? `Medir: ${r.measure}` : "", ...v.sources.map((x) => x.text)].filter(Boolean).join("\n"); };
  const toPost = (r: PostRec) => {
    const p = { ...emptyPost(uid("p_"), brand.id, ""), title: r.title, concept: notes(r), slides: (r.steps ?? []).map((x) => ({ id: uid("s_"), text: x })), status: "Ideia" as const, format: r.format, platforms: [r.platform], pillar: r.pillar, kpi: r.measure, caption: r.hook };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}`);
  };
  return (
    <section className="ov-panel" aria-labelledby="ov-ideas">
      <div className="ov-h"><h2 id="ov-ideas">Sugestões de publicações</h2></div>
      {!recs.length && (
        <p className="ov-note">
          {busy ? "A preparar as recomendações com os dados recolhidos." : latest?.data.postsNote ?? "As recomendações aparecem na próxima leitura da manhã."}
        </p>
      )}
      <div className="ov-pr-list">
        {recs.map((r, i) => {
          return (
            <article key={i} className="ov-pr">
              <div className="ov-pr-top">
                <span className="ov-pr-meta">
                  <FormatIcon format={r.format} /> {r.format}
                  <span aria-hidden>·</span> <PlatformIcon name={r.platform} size={11} /> {r.platform}
                </span>
                <span className="ov-idea-a">
                  <SaveIdea brand={brand} draft={{ title: r.title, page: "Visão geral", section: "Sugestões de publicações", href: "/", why: notes(r), format: r.format, pillar: r.pillar }} />
                  <button className="ov-icon" onClick={() => toPost(r)} aria-label={`Criar publicação: ${r.title}`} title="Criar publicação"><Plus size={14} /></button>
                </span>
              </div>
              <PieceCopy brand={brand} text={r.title} sub={r.sub} />
              <p className="ov-pr-c">{recView(r).reason}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}


