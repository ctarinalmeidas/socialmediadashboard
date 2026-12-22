"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FileText } from "lucide-react";
import { useStore } from "@/lib/store";
import { publicAsPosts } from "@/lib/public-posts";
import { Seg } from "@/components/ui";
import { Heatmap, KPI_HELP, Placeholder, PostTiles } from "@/components/analytics";
import { PlatformIcon } from "@/components/platform-icon";
import { addDays, dayMonth, today } from "@/lib/format";
import { analyse, change, interactionsOf } from "@/lib/analytics";
import { fmt } from "@/lib/metrics";
import { benchmark, byFormat, kpis, periodSeries, recommendations, type SeriesKey } from "@/lib/analytics-overview";
import { Bench, Formats, Mix, Networks, Recs, Tile, TrendChart } from "@/components/analytics-overview";
import { Freshness } from "@/components/freshness";
import { ContentWorks, useContentTags } from "@/components/content-analysis";
import { contentAnalysis, tagLookup } from "@/lib/content-shared";

const pc = (n: number) => `${n.toLocaleString("pt-PT", { maximumFractionDigits: n < 10 ? 2 : 1 })}%`;
const UNIT: Record<SeriesKey, string> = { interactions: "interações", views: "visualizações", posts: "publicações", followers: "seguidores" };

export default function PerformancePage() {
  const { db, brand, brandId } = useStore();
  const [range, setRange] = useState<"7" | "14" | "30" | "90">("30");
  const [plat, setPlat] = useState("");
  const [metric, setMetric] = useState<SeriesKey>("interactions");
  const to = today(), from = addDays(to, -Number(range) + 1);
  const posts = useMemo(() => [...db.posts, ...publicAsPosts(db.competitor_posts, brandId, db.posts)], [db.posts, db.competitor_posts, brandId]);
  const a = useMemo(() => analyse(posts, db.stats, { brandId, from, to, platform: plat || undefined }), [posts, db.stats, brandId, from, to, plat]);
  const stats = useMemo(() => db.stats.filter((s) => (brandId === "all" || s.brand_id === brandId) && (!plat || s.platform === plat)), [db.stats, brandId, plat]);
  const k = useMemo(() => kpis(a, stats), [a, stats]);
  const series = useMemo(() => periodSeries(a, stats, metric), [a, stats, metric]);
  const formats = useMemo(() => byFormat(a.cur), [a.cur]);
  const bench = useMemo(() => brandId === "all" ? [] : benchmark(db.competitors, db.competitor_posts, brandId, from, to, plat || undefined), [db.competitors, db.competitor_posts, brandId, from, to, plat]);
  const recs = useMemo(() => recommendations(a, k, formats, bench), [a, k, formats, bench]);
  const plats = [...new Set([...posts.filter((p) => brandId === "all" || p.brand_id === brandId).flatMap((p) => p.platforms), ...db.stats.filter((s) => brandId === "all" || s.brand_id === brandId).map((s) => s.platform)])];
  const tags = useContentTags(brand);
  const tagOf = useMemo(() => tagLookup(tags.data, db.competitor_posts), [tags.data, db.competitor_posts]);
  // conteúdo: o período escolhido se tiver 12 ou mais publicações lidas; senão 90 dias; senão 180 dias (regra em content-shared.ts)
  const w90 = useMemo(() => analyse(posts, db.stats, { brandId, from: addDays(to, -89), to, platform: plat || undefined }).cur, [posts, db.stats, brandId, to, plat]);
  const w180 = useMemo(() => analyse(posts, db.stats, { brandId, from: addDays(to, -179), to, platform: plat || undefined }).cur, [posts, db.stats, brandId, to, plat]);
  const content = useMemo(() => brandId === "all" ? null : contentAnalysis([{ days: Number(range), posts: a.cur }, { days: 90, posts: w90 }, { days: 180, posts: w180 }].filter((w, i) => i === 0 || w.days > Number(range)), tagOf), [a.cur, w90, w180, tagOf, brandId, range]);
  const top = [...a.cur].sort((x, y) => interactionsOf(y) - interactionsOf(x)).slice(0, 4);
  const none = !a.hasData;
  const has = a.cur.length > 0;
  const showChart = metric === "followers" ? series.cur.some((v) => v > 0) : has;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Analítica</h1>
          <p>{brand ? brand.name : "Todas as marcas"} · {dayMonth(from)} a {dayMonth(to)}, comparado com os {range} dias anteriores.</p>
        </div>
        <span className="spacer" />
        <Link className="btn" href={`/relatorios/periodo?dias=${range}`}><FileText /> Relatório em PDF</Link>
      </div>
      {brand && <Freshness brand={brand} />}

      <div className="row wrap">
        <Seg value={plat} onChange={setPlat} options={[{ v: "", label: "Todas" }, ...plats.map((p) => ({ v: p, label: <><PlatformIcon name={p} size={13} /> {p}</> }))]} />
        <span className="spacer" />
        <Seg value={range} onChange={setRange} options={[{ v: "7", label: "7 dias" }, { v: "14", label: "14 dias" }, { v: "30", label: "30 dias" }, { v: "90", label: "90 dias" }]} />
      </div>

      {none && <div className="notice small">Ainda sem números. Aparecem depois da primeira recolha das publicações públicas da marca.</div>}

      <div className="ao-tiles">
        <Tile label="Seguidores" value={k.followers ? fmt(k.followers) : "–"} chg={k.followersPct} sub={k.followersGrowth !== null ? `${k.followersGrowth >= 0 ? "+" : "−"}${fmt(Math.abs(k.followersGrowth))}` : undefined} spark={a.spark.followers} help={KPI_HELP["Seguidores"]} on={metric === "followers"} onClick={() => setMetric("followers")} />
        <Tile label="Interações" value={has ? fmt(k.interactions) : "–"} chg={change(k.interactions, k.interactionsPrev)} spark={a.spark.interactions} help="Soma de gostos, comentários, partilhas e guardados (os que forem públicos)." on={metric === "interactions"} onClick={() => setMetric("interactions")} />
        <Tile label="Visualizações" value={has && k.views ? fmt(k.views) : "–"} sub={k.videos ? `${k.videos} ${k.videos === 1 ? "vídeo" : "vídeos"}` : undefined} chg={change(k.views, k.viewsPrev)} spark={a.spark.views} help="Visualizações dos reels e vídeos, como no Meta Business Suite. Nas imagens e carrosséis não são públicas." on={metric === "views"} onClick={() => setMetric("views")} />
        <Tile label="Publicações" value={has ? String(k.posts) : "–"} sub={has ? `${k.perWeek.toLocaleString("pt-PT", { maximumFractionDigits: 1 })} por semana` : undefined} chg={change(k.posts, k.postsPrev)} spark={a.spark.posts} help={KPI_HELP["Publicações"]} on={metric === "posts"} onClick={() => setMetric("posts")} />
        <Tile label="Taxa de interação" value={k.rate !== null ? pc(k.rate) : "–"} chg={k.rate !== null && k.ratePrev ? change(k.rate, k.ratePrev) : null} help="Interações de cada publicação a dividir pelos seguidores da rede nesse dia, em média. É a fórmula usada quando não há acesso ao alcance." />
        <Tile label="Por publicação" value={has ? fmt(Math.round(k.perPost)) : "–"} chg={k.perPostPrev ? change(k.perPost, k.perPostPrev) : null} help="Interações por publicação (mediana): não se deixa levar por uma só publicação fora do normal." />
      </div>

      <div className="card pad">
        <div className="section-title"><h2>Evolução</h2><span className="tiny muted">{UNIT[metric]}{metric !== "followers" ? " acumuladas no período, face ao período anterior" : ", face ao período anterior"}</span></div>
        {showChart ? <TrendChart {...series} unit={UNIT[metric]} /> : <Placeholder kind="line" />}
      </div>

      <div className="grid ao-two">
        <div className="card pad">
          <div className="section-title"><h2>Recomendações</h2><span className="tiny muted">a partir dos números deste período</span></div>
          {recs.length ? <Recs recs={recs} brand={brand} /> : <Placeholder kind="text" note={has ? "Sem diferenças grandes o suficiente para recomendar mudanças" : "Aparece quando houver publicações no período"} />}
        </div>
        <div className="card pad">
          <div className="section-title"><h2>Interações</h2></div>
          {k.interactions ? <Mix v={{ likes: a.now.likes, comments: a.now.comments, shares: a.now.shares, saves: a.now.saves }} /> : <Placeholder kind="donut" />}
        </div>
      </div>

      <div className="grid g2">
        <div className="card pad">
          <div className="section-title"><h2>Por formato</h2></div>
          {formats.length ? <Formats rows={formats} /> : <Placeholder kind="hbars" />}
        </div>
        <div className="card pad">
          <div className="section-title"><h2>Melhor altura para publicar</h2><span className="tiny muted">histórico da marca</span></div>
          {none ? <Placeholder kind="heat" /> : <Heatmap a={a} />}
        </div>
      </div>

      {brandId !== "all" && (
        <div className="card pad">
          <div className="section-title">
            <h2>Conteúdo que funciona</h2>
            <span className="tiny muted">{content ? `${content.n} publicações lidas, últimos ${content.days} dias` : "objetivo, tema, abertura e imagem de cada publicação"}</span>
          </div>
          {content && brand ? <ContentWorks c={content} versions={db.versions} brand={brand} />
            : <Placeholder kind="hbars" note={tags.busy ? `A ler a imagem e a legenda de ${tags.todo} publicações` : "Aparece quando houver pelo menos 6 publicações lidas com números"} />}
        </div>
      )}

      {a.byPlatform.length > 1 && (
        <div className="card pad">
          <div className="section-title"><h2>Por rede</h2></div>
          <Networks rows={a.byPlatform} />
        </div>
      )}

      {brandId !== "all" && (
        <div className="card pad">
          <div className="section-title"><h2>Face aos concorrentes</h2><span className="tiny muted">mesmo período{plat ? `, só ${plat}` : ""}</span><span className="spacer" /><Link className="btn ghost sm" href="/concorrentes">Ver concorrentes</Link></div>
          {bench.length >= 2 ? <Bench rows={bench} /> : <Placeholder kind="hbars" note="Aparece quando houver publicações recolhidas dos concorrentes no período" />}
        </div>
      )}

      <div className="card pad"><div className="section-title"><h2>Melhores publicações</h2><span className="tiny muted">por interações</span></div>{top.length ? <div className="ao-top"><PostTiles posts={top} versions={db.versions} /></div> : <Placeholder kind="tiles" />}</div>
    </>
  );
}
