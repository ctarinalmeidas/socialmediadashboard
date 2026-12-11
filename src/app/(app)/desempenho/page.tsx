"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FileText, Plus } from "lucide-react";
import { useStore } from "@/lib/store";
import { Modal, Seg } from "@/components/ui";
import { Lines } from "@/components/charts";
import { Audience, Breakdown, Columns, GroupBars, Heatmap, KpiGrid, PlatformTable, PostTiles } from "@/components/analytics";
import { PlatformIcon } from "@/components/platform-icon";
import { addDays, dayMonth, today, uid } from "@/lib/format";
import { DEMO_AUDIENCE, isDemoId } from "@/lib/demo-data";
import { analyse, change, insights } from "@/lib/analytics";
import { fmt, pct, PLATFORM_COLOR } from "@/lib/metrics";
import { PLATFORMS } from "@/lib/constants";

function FollowersModal({ onClose }: { onClose: () => void }) {
  const { db, brandId, upsert, toast } = useStore();
  const [brand, setBrand] = useState(brandId !== "all" ? brandId : db.brands[0]?.id ?? "");
  const [platform, setPlatform] = useState("Instagram");
  const [date, setDate] = useState(today());
  const [followers, setFollowers] = useState("");
  const save = () => {
    const n = Number(followers.replace(/\s|\./g, "").replace(",", "."));
    if (!brand || !isFinite(n) || n < 0 || !followers.trim()) return;
    upsert("stats", { id: uid("st_"), brand_id: brand, platform, date, followers: n, created_at: new Date().toISOString() });
    toast("Seguidores registados.");
    onClose();
  };
  return (
    <Modal onClose={onClose}>
      <div className="col" style={{ padding: 24, gap: 14 }}>
        <h2>Registar seguidores</h2>
        <p className="small muted">Copia o número que aparece no perfil. Com dois registos ou mais, vês a evolução.</p>
        <div className="grid g2" style={{ gap: 12 }}>
          <label className="field"><span>Marca</span><select className="select" value={brand} onChange={(e) => setBrand(e.target.value)}>{db.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="field"><span>Plataforma</span><select className="select" value={platform} onChange={(e) => setPlatform(e.target.value)}>{PLATFORMS.map((p) => <option key={p}>{p}</option>)}</select></label>
          <label className="field"><span>Data</span><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field"><span>Seguidores</span><input className="input" inputMode="numeric" autoFocus value={followers} onChange={(e) => setFollowers(e.target.value)} placeholder="Ex.: 12450" /></label>
        </div>
        <div className="row"><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={save}>Guardar</button></div>
      </div>
    </Modal>
  );
}

export default function PerformancePage() {
  const { db, brand, brandId } = useStore();
  const [range, setRange] = useState<"7" | "30" | "90">("30");
  const [plat, setPlat] = useState("");
  const [metric, setMetric] = useState<"reach" | "views" | "interactions" | "followers">("reach");
  const [best, setBest] = useState<"melhores" | "piores">("melhores");
  const [adding, setAdding] = useState(false);
  const to = today(), from = addDays(to, -Number(range) + 1);
  const a = useMemo(() => analyse(db.posts, db.stats, { brandId, from, to, platform: plat || undefined }), [db.posts, db.stats, brandId, from, to, plat]);
  const ins = useMemo(() => insights(a, brand), [a, brand]);
  const demo = a.cur.some((p) => isDemoId(p.id)) || db.stats.some((s) => isDemoId(s.id) && (brandId === "all" || s.brand_id === brandId));
  const audience = brandId !== "all" ? DEMO_AUDIENCE[brandId] : undefined;
  const plats = [...new Set([...db.posts.filter((p) => brandId === "all" || p.brand_id === brandId).flatMap((p) => p.platforms), ...db.stats.filter((s) => brandId === "all" || s.brand_id === brandId).map((s) => s.platform)])];
  const bl = a.buckets.map((b) => (b.from === b.to ? dayMonth(b.from) : `${dayMonth(b.from)} a ${dayMonth(b.to)}`));
  const chart = metric === "followers" ? a.newFollowers : a.spark[metric];
  const MLABEL = { reach: "Alcance", views: "Visualizações", interactions: "Interações", followers: "Novos seguidores" };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Desempenho {demo && <span className="tag-demo" title="Marca de exemplo: números inventados para demonstração">Dados fictícios</span>}</h1>
          <p>{brand ? brand.name : "Todas as marcas"} · {dayMonth(from)} a {dayMonth(to)}, comparado com os {range} dias anteriores.</p>
        </div>
        <span className="spacer" />
        <Link className="btn" href={`/relatorios?dias=${range}`}><FileText /> Relatório em PDF</Link>
      </div>

      <div className="row wrap">
        <Seg value={plat} onChange={setPlat} options={[{ v: "", label: "Todas" }, ...plats.map((p) => ({ v: p, label: <><PlatformIcon name={p} size={13} /> {p}</> }))]} />
        <span className="spacer" />
        <Seg value={range} onChange={setRange} options={[{ v: "7", label: "7 dias" }, { v: "30", label: "30 dias" }, { v: "90", label: "90 dias" }]} />
        <button className="btn ghost sm" onClick={() => setAdding(true)}><Plus /> Seguidores</button>
      </div>

      {!a.hasData ? (
        <div className="card empty">
          <h3>Ainda sem resultados</h3>
          <p>Preenche os resultados de cada publicação (no editor, em “Resultados”) e regista os seguidores. Quando ligares a Meta em Integrações, entram sozinhos.</p>
        </div>
      ) : (
        <>
          <div className="card">
            <KpiGrid items={[
              { label: "Seguidores", value: a.followers.now ? fmt(a.followers.now) : "–", change: a.followers.growth !== null && a.followers.now - a.followers.growth ? (a.followers.growth / (a.followers.now - a.followers.growth)) * 100 : null, spark: a.spark.followers },
              { label: "Novos seguidores", value: a.followers.growth === null ? "–" : `${a.followers.growth >= 0 ? "+" : ""}${fmt(a.followers.growth)}`, change: change(a.followers.growth, a.followers.prevGrowth), spark: a.newFollowers },
              { label: "Alcance", value: fmt(a.now.reach), change: change(a.now.reach, a.before.reach), spark: a.spark.reach, hint: "Contas únicas que viram as publicações" },
              { label: "Visualizações", value: fmt(a.now.views), change: change(a.now.views, a.before.views), spark: a.spark.views },
              { label: "Interações", value: fmt(a.now.interactions), change: change(a.now.interactions, a.before.interactions), spark: a.spark.interactions, hint: "Gostos + comentários + guardados + partilhas" },
              { label: "Taxa de interação", value: a.now.eng === null ? "–" : pct(a.now.eng), change: a.now.eng !== null && a.before.eng !== null ? a.now.eng - a.before.eng : null, changeSuffix: " pts", spark: a.spark.eng, hint: "Interações ÷ alcance" },
              { label: "Cliques no link", value: fmt(a.now.clicks), change: change(a.now.clicks, a.before.clicks), spark: a.spark.clicks },
              { label: "Publicações", value: String(a.now.posts), change: change(a.now.posts, a.before.posts), spark: a.spark.posts },
            ]} />
          </div>

          <div className="grid report-editor">
            <div className="card pad">
              <div className="section-title"><h2>{MLABEL[metric]}</h2><span className="spacer" />
                <Seg value={metric} onChange={setMetric} options={[{ v: "reach", label: "Alcance" }, { v: "views", label: "Visualizações" }, { v: "interactions", label: "Interações" }, { v: "followers", label: "Seguidores" }]} />
              </div>
              <Columns data={chart.map((v, i) => ({ label: a.buckets[i].label, value: Math.max(0, v), hint: bl[i] }))} />
              <p className="tiny muted" style={{ marginTop: 8 }}>{a.buckets.length > 14 || Number(range) > 14 ? "Por semana" : "Por dia"}, pela data de publicação.</p>
            </div>
            <div className="card pad">
              <div className="section-title"><h2>Interações</h2></div>
              <Breakdown a={a} />
            </div>
          </div>

          <div className="card pad">
            <div className="section-title"><h2>Por plataforma</h2><span className="tiny muted">Publicações em várias plataformas contam em cada uma.</span></div>
            <PlatformTable rows={a.byPlatform} />
          </div>

          <div className="grid g2">
            <div className="card pad">
              <div className="section-title"><h2>Evolução dos seguidores</h2></div>
              {a.followerSeries.length ? <Lines series={a.followerSeries.map((s) => ({ ...s, color: PLATFORM_COLOR[s.name] ?? "#6e6e73" }))} /> : <p className="small muted">Regista os seguidores (botão acima) para ver a evolução.</p>}
            </div>
            <div className="card pad">
              <div className="section-title"><h2>Melhor altura para publicar</h2><span className="tiny muted">interação média, todo o histórico</span></div>
              <Heatmap a={a} />
            </div>
          </div>

          <div className="grid g2">
            <div className="card pad"><div className="section-title"><h2>Por formato</h2><span className="tiny muted">taxa de interação</span></div><GroupBars groups={a.byFormat} /></div>
            <div className="card pad"><div className="section-title"><h2>Por pilar</h2><span className="tiny muted">taxa de interação</span></div><GroupBars groups={a.byPillar} /></div>
          </div>

          <div className="card pad">
            <div className="section-title"><h2>Publicações</h2><span className="spacer" />
              <Seg value={best} onChange={setBest} options={[{ v: "melhores", label: "Melhores" }, { v: "piores", label: "Menos boas" }]} />
            </div>
            <PostTiles posts={best === "melhores" ? a.top : a.bottom} versions={db.versions} />
          </div>

          <div className="grid g2">
            <div className="card pad">
              <div className="section-title"><h2>Leitura do período</h2></div>
              <p style={{ marginBottom: 14 }}>{ins.summary}</p>
              <div className="ins-cols">
                <div><h4 className="sub">A correr bem</h4><ul className="ins-list">{ins.well.map((x) => <li key={x}>{x}</li>)}</ul></div>
                <div><h4 className="sub">A correr menos bem</h4><ul className="ins-list bad">{ins.bad.map((x) => <li key={x}>{x}</li>)}</ul></div>
              </div>
            </div>
            <div className="card pad">
              <div className="section-title"><h2>Público</h2>{audience && <span className="tag-demo">Dados fictícios</span>}</div>
              {audience ? <Audience data={audience} /> : <p className="small muted">Idade, género e cidades chegam com a ligação à Meta (Integrações). Não há forma de os saber à mão, por isso fica vazio até lá.</p>}
            </div>
          </div>
        </>
      )}
      {adding && <FollowersModal onClose={() => setAdding(false)} />}
    </>
  );
}
