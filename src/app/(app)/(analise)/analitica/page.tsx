"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FileText, Plus } from "lucide-react";
import { useStore } from "@/lib/store";
import { publicAsPosts } from "@/lib/public-posts";
import { Modal, Seg } from "@/components/ui";
import { Lines } from "@/components/charts";
import { Breakdown, Change, Columns, GroupBars, Heatmap, Help, KPI_HELP, PlatformTable, Placeholder, PostTiles, Spark } from "@/components/analytics";
import { PillarRing, PostScatter, ReadLine, StatChecks, medianOf, type Slice } from "@/components/analytics-visual";
import { stratOf } from "@/lib/strategy";
import { PlatformIcon } from "@/components/platform-icon";
import { InstagramDiagnosis, ProfileAudit } from "@/components/audit";
import { addDays, dayMonth, today, uid } from "@/lib/format";
import { analyse, change, insights, interactionsOf } from "@/lib/analytics";
import { fmt, PLATFORM_COLOR } from "@/lib/metrics";
import { PLATFORMS } from "@/lib/constants";
import { PillarScore } from "@/components/estrategia/advice";
import { TopicPerformance } from "@/components/topic-performance";
import { BeforeAfter } from "@/components/before-after";
import { Freshness } from "@/components/freshness";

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

const RING = ["#9db394", "#e9b08f", "#d99aa5", "#a9bcd0", "#cdb892", "#b7a6c9", "#c7c7cc"];

function BigKpi({ label, value, chg, spark }: { label: string; value: string; chg: number | null; spark?: number[] }) {
  return (
    <div className="card pad av-kpi">
      <span className="small muted row" style={{ gap: 4 }}>{label}{KPI_HELP[label] && <Help label={label} text={KPI_HELP[label]} />}</span>
      <strong className="av-big">{value}</strong>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}><Change value={chg} /><Spark values={spark ?? []} w={110} h={32} /></div>
    </div>
  );
}

export default function PerformancePage() {
  const { db, brand, brandId } = useStore();
  const [range, setRange] = useState<"7" | "14" | "30">("30");
  const [plat, setPlat] = useState("");
  const [metric, setMetric] = useState<"reach" | "views" | "interactions" | "followers">("interactions");
  const [adding, setAdding] = useState(false);
  const to = today(), from = addDays(to, -Number(range) + 1);
  const posts = useMemo(() => [...db.posts, ...publicAsPosts(db.competitor_posts, brandId, db.posts)], [db.posts, db.competitor_posts, brandId]);
  const a = useMemo(() => analyse(posts, db.stats, { brandId, from, to, platform: plat || undefined }), [posts, db.stats, brandId, from, to, plat]);
  const ins = useMemo(() => insights(a, brand), [a, brand]);
  const ig = useMemo(() => analyse(posts, db.stats, { brandId, from, to, platform: "Instagram" }), [posts, db.stats, brandId, from, to]);
  const plats = [...new Set([...posts.filter((p) => brandId === "all" || p.brand_id === brandId).flatMap((p) => p.platforms), ...db.stats.filter((s) => brandId === "all" || s.brand_id === brandId).map((s) => s.platform)])];
  const bl = a.buckets.map((b) => (b.from === b.to ? dayMonth(b.from) : `${dayMonth(b.from)} a ${dayMonth(b.to)}`));
  const chart = metric === "followers" ? a.newFollowers : a.spark[metric];
  const none = !a.hasData;
  const MLABEL = { reach: "Alcance", views: "Visualizações", interactions: "Interações", followers: "Novos seguidores" };
  const st = brand ? stratOf(brand) : {};

  // mediana das interações das publicações da marca nos últimos 90 dias: a linha de referência
  const baseline = useMemo(() => medianOf(posts.filter((p) => (brandId === "all" || p.brand_id === brandId) && p.status === "Publicado" && p.date >= addDays(to, -89)).map(interactionsOf).filter((v) => v > 0)), [posts, brandId, to]);
  const milestones = useMemo(() => {
    const l = (st.milestones ?? []).map((m) => ({ date: m.date, label: m.label }));
    if (st.auditAt) l.push({ date: st.auditAt.slice(0, 10), label: "Auditoria inicial" });
    return l;
  }, [st.milestones, st.auditAt]);

  // pilares: os temas medidos na auditoria (por id da publicação); sem eles, o pilar marcado na publicação
  const slices = useMemo<Slice[]>(() => {
    const byId = new Map<string, string>();
    for (const t of st.themes ?? []) for (const id of t.posts) byId.set(id, t.name);
    const m = new Map<string, number[]>();
    for (const p of a.cur) {
      const k = byId.get(p.id) || p.pillar || "Sem pilar";
      m.set(k, [...(m.get(k) ?? []), interactionsOf(p)]);
    }
    const all = medianOf(a.cur.map(interactionsOf));
    const l = [...m.entries()].sort((x, y) => y[1].length - x[1].length);
    const top = l.slice(0, 6), rest = l.slice(6).flatMap((x) => x[1]);
    if (rest.length) top.push(["Outros", rest]);
    return top.map(([name, v], i) => ({ name, n: v.length, ratio: all > 0 && v.length >= 2 ? medianOf(v) / all : null, color: RING[i % RING.length] }));
  }, [a.cur, st.themes]);

  const ranked = [...a.cur].sort((x, y) => interactionsOf(y) - interactionsOf(x));
  const best = ranked.slice(0, 3), worst = ranked.length > 5 ? ranked.slice(-3).reverse() : [];
  const lines = !a.cur.length ? [] : [...ins.well.slice(0, 1), ...ins.bad.slice(0, 1), ...ins.next.slice(0, 1)];
  const fChg = a.followers.growth !== null && a.followers.now - a.followers.growth ? (a.followers.growth / (a.followers.now - a.followers.growth)) * 100 : null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Analítica</h1>
          <p>{brand ? brand.name : "Todas as marcas"} · {dayMonth(from)} a {dayMonth(to)}, comparado com os {range} dias anteriores.</p>
        </div>
        <span className="spacer" />
        <Link className="btn" href={`/relatorios?dias=${range}`}><FileText /> Relatório em PDF</Link>
      </div>
      {brand && <Freshness brand={brand} />}

      <div className="row wrap">
        <Seg value={plat} onChange={setPlat} options={[{ v: "", label: "Todas" }, ...plats.map((p) => ({ v: p, label: <><PlatformIcon name={p} size={13} /> {p}</> }))]} />
        <span className="spacer" />
        <Seg value={range} onChange={setRange} options={[{ v: "7", label: "7 dias" }, { v: "14", label: "14 dias" }, { v: "30", label: "30 dias" }]} />
      </div>

      {none && <div className="notice small">Ainda sem números. Aparecem depois da primeira recolha das publicações públicas da marca.</div>}

      <div className="grid av-kpis">
        <BigKpi label="Seguidores" value={a.followers.now ? fmt(a.followers.now) : "–"} chg={fChg} spark={a.spark.followers} />
        <BigKpi label="Interações" value={none ? "–" : fmt(a.now.interactions)} chg={change(a.now.interactions, a.before.interactions)} spark={a.spark.interactions} />
        <BigKpi label="Visualizações" value={none || !a.now.views ? "–" : fmt(a.now.views)} chg={change(a.now.views, a.before.views)} spark={a.spark.views} />
        <BigKpi label="Publicações" value={none ? "–" : String(a.now.posts)} chg={change(a.now.posts, a.before.posts)} spark={a.spark.posts} />
      </div>

      <div className="card pad">
        <div className="section-title"><h2>Cada publicação do período</h2><span className="tiny muted">interações; a tracejado, as mudanças de estratégia</span></div>
        {a.cur.length ? <PostScatter posts={a.cur} from={from} to={to} baseline={baseline} milestones={milestones} trend={a.tests.trend} unusual={a.tests.unusual.map((u) => u.post.id)} /> : <Placeholder kind="line" />}
      </div>

      <div className="card pad">
        <div className="section-title"><h2>O que os números confirmam</h2><span className="tiny muted">cada formato e pilar face à mediana das restantes publicações da mesma rede</span></div>
        {a.tests.trend || a.tests.formats.length || a.tests.pillars.length
          ? <StatChecks trend={a.tests.trend} formats={a.tests.formats} pillars={a.tests.pillars} />
          : <Placeholder kind="table" note="Aparece com pelo menos 6 publicações no período e 3 por grupo" />}
        {a.tests.excluded > 0 && <p className="tiny muted" style={{ marginTop: 8 }}>{a.tests.excluded} {a.tests.excluded === 1 ? "publicação sem números ficou" : "publicações sem números ficaram"} de fora das contas.</p>}
      </div>

      <div className="grid g2">
        <div className="card pad">
          <div className="section-title"><h2>Pilares publicados</h2><span className="tiny muted">quanto pesam e como rendem</span></div>
          {slices.length ? <PillarRing slices={slices} /> : <Placeholder kind="donut" />}
        </div>
        <div className="card pad">
          <div className="section-title"><h2>Em três frases</h2></div>
          {lines.length ? <ol className="av-three">{lines.map((x) => <li key={x}><ReadLine text={x} /></li>)}</ol> : <Placeholder kind="text" />}
        </div>
      </div>

      <div className="grid g2">
        <div className="card pad"><div className="section-title"><h2>As que funcionaram melhor</h2></div>{best.length ? <PostTiles posts={best} versions={db.versions} /> : <Placeholder kind="tiles" />}</div>
        <div className="card pad"><div className="section-title"><h2>As que ficaram aquém</h2></div>{worst.length ? <PostTiles posts={worst} versions={db.versions} /> : <Placeholder kind="tiles" note="Aparece com mais de 5 publicações no período" />}</div>
      </div>

      <div className="card pad">
        <div className="section-title"><h2>Melhor altura para publicar</h2><span className="tiny muted">interação média por dia e hora</span></div>
        {none ? <Placeholder kind="heat" /> : <Heatmap a={a} />}
      </div>

      <details className="card pad fold">
        <summary><h2>Ver detalhe</h2><span className="tiny muted">auditoria do perfil, antes e depois, redes, formatos e seguidores</span></summary>
        <div className="col" style={{ gap: 16, marginTop: 16 }}>
          {brand && <BeforeAfter brand={brand} />}
          {brand && <TopicPerformance brand={brand} />}
          {brand && <PillarScore brand={brand} />}
          <div className="card pad">
            <div className="section-title"><h2>Auditoria do perfil</h2><span className="tiny muted">{plat || "todas as redes"} · {range} dias contra os {range} anteriores</span></div>
            <ProfileAudit a={a} days={Number(range)} />
          </div>
          {(!plat || plat === "Instagram") && (
            <div className="card pad">
              <div className="section-title"><h2>Diagnóstico de crescimento no Instagram</h2></div>
              <InstagramDiagnosis ig={ig} brand={brand} days={Number(range)} />
            </div>
          )}
          <div className="grid report-editor">
            <div className="card pad">
              <div className="section-title"><h2>{MLABEL[metric]}</h2><span className="spacer" />
                <Seg value={metric} onChange={setMetric} options={[{ v: "reach" as const, label: "Alcance" }, { v: "views", label: "Visualizações" }, { v: "interactions", label: "Interações" }, { v: "followers", label: "Seguidores" }]} />
              </div>
              {none ? <Placeholder kind="bars" /> : <Columns data={chart.map((v, i) => ({ label: a.buckets[i].label, value: Math.max(0, v), hint: bl[i] }))} />}
            </div>
            <div className="card pad">
              <div className="section-title"><h2>Interações</h2><span className="tiny muted">gostos, comentários, guardados, partilhas</span></div>
              {none ? <Placeholder kind="donut" /> : <Breakdown a={a} />}
            </div>
          </div>
          <div className="card pad"><div className="section-title"><h2>Por rede</h2></div>{none ? <Placeholder kind="table" /> : <PlatformTable rows={a.byPlatform} />}</div>
          <div className="grid g2">
            <div className="card pad">
              <div className="section-title"><h2>Evolução dos seguidores</h2><span className="spacer" /><button className="btn ghost sm" onClick={() => setAdding(true)}><Plus /> Registar seguidores</button></div>
              {a.followerSeries.length ? <Lines series={a.followerSeries.map((s) => ({ ...s, color: PLATFORM_COLOR[s.name] ?? "#6e6e73" }))} /> : <Placeholder kind="line" />}
            </div>
            <div className="card pad"><div className="section-title"><h2>Por formato</h2><span className="tiny muted">taxa de interação</span></div>{none ? <Placeholder kind="hbars" /> : <GroupBars groups={a.byFormat} />}</div>
          </div>
        </div>
      </details>
      {adding && <FollowersModal onClose={() => setAdding(false)} />}
    </>
  );
}
