"use client";
import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { useStore } from "@/lib/store";
import { BrandAvatar, Seg } from "@/components/ui";
import { Lines } from "@/components/charts";
import { Breakdown, Columns, GroupBars, KpiGrid, PlatformTable, PostTiles } from "@/components/analytics";
import { addDays, dayMonth, today } from "@/lib/format";
import { analyse, change, insights } from "@/lib/analytics";
import { isDemoId } from "@/lib/demo-data";
import { fmt, pct, PLATFORM_COLOR } from "@/lib/metrics";

const PRESETS = [
  { v: "7", label: "Última semana" },
  { v: "30", label: "Último mês" },
  { v: "90", label: "Últimos 3 meses" },
  { v: "x", label: "Outras datas" },
] as const;

export default function ReportPage() {
  const { db, brand } = useStore();
  const [preset, setPreset] = useState<string>("30");
  const [from, setFrom] = useState(addDays(today(), -30));
  const [to, setTo] = useState(addDays(today(), -1));
  useEffect(() => {
    const d = new URLSearchParams(location.search).get("dias");
    if (d && ["7", "30", "90"].includes(d)) setPreset(d);
  }, []);
  useEffect(() => {
    if (preset !== "x") { setTo(addDays(today(), -1)); setFrom(addDays(today(), -Number(preset))); }
  }, [preset]);

  const a = useMemo(() => (brand ? analyse(db.posts, db.stats, { brandId: brand.id, from, to }) : null), [db.posts, db.stats, brand, from, to]);
  const ins = useMemo(() => (a ? insights(a, brand) : null), [a, brand]);
  const demo = !!brand && db.posts.some((p) => p.brand_id === brand.id && isDemoId(p.id));

  useEffect(() => {
    const t = document.title;
    if (brand) document.title = `Relatório ${brand.name} ${dayMonth(from)} a ${dayMonth(to)}`;
    return () => { document.title = t; };
  }, [brand, from, to]);

  return (
    <>
      <div className="page-head no-print">
        <div><h1>Relatório</h1><p>Gerado a partir dos resultados do período. Escolhe as datas e exporta em PDF.</p></div>
        <span className="spacer" />
        <button className="btn primary" disabled={!a} onClick={() => window.print()}><Download /> Exportar PDF</button>
      </div>
      <div className="row wrap no-print">
        <Seg value={preset} onChange={setPreset} options={PRESETS.map((p) => ({ v: p.v as string, label: p.label }))} />
        {preset === "x" && (
          <>
            <input className="input" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} style={{ width: 160 }} aria-label="De" />
            <span className="muted">a</span>
            <input className="input" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} style={{ width: 160 }} aria-label="Até" />
          </>
        )}
      </div>

      {!brand || !a || !ins ? (
        <div className="card empty no-print"><h3>Escolhe uma marca</h3><p>O relatório é feito por marca. Escolhe-a no topo da barra lateral.</p></div>
      ) : (
        <article className="report-doc">
          <header className="rd-head">
            <BrandAvatar brand={brand} size="lg" />
            <div className="col" style={{ gap: 2, flex: 1 }}>
              <span className="tiny muted">Relatório de redes sociais</span>
              <h1>{brand.name}</h1>
              <span className="muted">{dayMonth(from)} a {dayMonth(to)} de {to.slice(0, 4)}</span>
            </div>
            <div className="rd-agency"><span className="logo-mark" /> Digital Connection</div>
          </header>
          {demo && <p className="rd-demo">Dados fictícios: marca de exemplo, números inventados só para demonstração.</p>}

          <section className="rd-sec">
            <h2>Resumo</h2>
            <p className="rd-lead">{ins.summary}</p>
          </section>

          <section className="rd-sec">
            <div className="card flat">
              <KpiGrid items={[
                { label: "Seguidores", value: a.followers.now ? fmt(a.followers.now) : "–", change: a.followers.growth !== null && a.followers.now - a.followers.growth ? (a.followers.growth / (a.followers.now - a.followers.growth)) * 100 : null },
                { label: "Novos seguidores", value: a.followers.growth === null ? "–" : `${a.followers.growth >= 0 ? "+" : ""}${fmt(a.followers.growth)}`, change: change(a.followers.growth, a.followers.prevGrowth) },
                { label: "Alcance", value: fmt(a.now.reach), change: change(a.now.reach, a.before.reach) },
                { label: "Visualizações", value: fmt(a.now.views), change: change(a.now.views, a.before.views) },
                { label: "Interações", value: fmt(a.now.interactions), change: change(a.now.interactions, a.before.interactions) },
                { label: "Taxa de interação", value: a.now.eng === null ? "–" : pct(a.now.eng), change: a.now.eng !== null && a.before.eng !== null ? a.now.eng - a.before.eng : null, changeSuffix: " pts" },
                { label: "Cliques no link", value: fmt(a.now.clicks), change: change(a.now.clicks, a.before.clicks) },
                { label: "Publicações", value: String(a.now.posts), change: change(a.now.posts, a.before.posts) },
              ]} />
            </div>
            <p className="tiny muted" style={{ marginTop: 6 }}>Variação face a {dayMonth(a.prevFrom)} a {dayMonth(a.prevTo)}.</p>
          </section>

          <section className="rd-sec rd-two">
            <div>
              <h2>Alcance</h2>
              <Columns height={150} data={a.spark.reach.map((v, i) => ({ label: a.buckets[i].label, value: v }))} />
            </div>
            <div>
              <h2>Interações</h2>
              <Breakdown a={a} />
            </div>
          </section>

          {a.followerSeries.length > 0 && (
            <section className="rd-sec">
              <h2>Seguidores</h2>
              <Lines height={160} series={a.followerSeries.map((s) => ({ ...s, color: PLATFORM_COLOR[s.name] ?? "#6e6e73" }))} />
            </section>
          )}

          <section className="rd-sec">
            <h2>Por plataforma</h2>
            <PlatformTable rows={a.byPlatform} />
          </section>

          <section className="rd-sec rd-two">
            <div><h2>Por formato</h2><GroupBars groups={a.byFormat} /></div>
            <div><h2>Por pilar</h2><GroupBars groups={a.byPillar} /></div>
          </section>

          <section className="rd-sec">
            <h2>Publicações em destaque</h2>
            <PostTiles posts={a.top.slice(0, 3)} versions={db.versions} link={false} />
          </section>

          <section className="rd-sec rd-three">
            <div><h2>A correr bem</h2><ul className="ins-list">{ins.well.map((x) => <li key={x}>{x}</li>)}{!ins.well.length && <li className="muted">Nada a destacar.</li>}</ul></div>
            <div><h2>A correr menos bem</h2><ul className="ins-list bad">{ins.bad.map((x) => <li key={x}>{x}</li>)}{!ins.bad.length && <li className="muted">Nada a assinalar.</li>}</ul></div>
            <div><h2>Próximos passos</h2><ul className="ins-list next">{ins.next.map((x) => <li key={x}>{x}</li>)}</ul></div>
          </section>

          {brand.strategy && (
            <section className="rd-sec">
              <h2>Estratégia em curso</h2>
              <p className="muted">{brand.strategy}</p>
            </section>
          )}

          <footer className="rd-foot">Taxa de interação = (gostos + comentários + guardados + partilhas) ÷ alcance. Valores das publicações feitas no período. Gerado a {dayMonth(today())} de {today().slice(0, 4)}.</footer>
        </article>
      )}
    </>
  );
}
