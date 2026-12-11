"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Copy, Eye, FileText, Heart, Plus, Users } from "lucide-react";
import { useStore } from "@/lib/store";
import { Modal, Seg, useCopy } from "@/components/ui";
import { HBars, Lines, VBars } from "@/components/charts";
import { PlatformIcon } from "@/components/platform-icon";
import { addDays, dayMonth, parseDate, today, uid, weekStart } from "@/lib/format";
import { isDemoId } from "@/lib/demo-data";
import { avgEngagement, engagement, fmt, followersAt, hasResults, num, pct, PLATFORM_COLOR } from "@/lib/metrics";
import { PLATFORMS } from "@/lib/constants";
import type { Post } from "@/lib/types";

const DOW = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const DOW_LONG = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

function Delta({ a, b, points }: { a: number; b: number; points?: boolean }) {
  if (!b) return null;
  const up = a >= b;
  const v = points ? `${Math.abs(a - b).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} pts` : `${Math.round((Math.abs(a - b) / b) * 100)}%`;
  return <span className={`delta ${up ? "" : "down"}`}>{up ? "↑" : "↓"} {v}</span>;
}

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
  const { visiblePosts, db, brand, brandId, brandOf, toast } = useStore();
  const router = useRouter();
  const copy = useCopy();
  const [range, setRange] = useState<"7" | "30" | "90">("30");
  const [plat, setPlat] = useState("");
  const [adding, setAdding] = useState(false);

  const r = Number(range);
  const t = today();
  const from = addDays(t, -r);
  const pfrom = addDays(t, -r * 2);
  const onP = (p: Post) => !plat || p.platforms.includes(plat);
  const withResults = visiblePosts.filter(hasResults);
  const cur = withResults.filter((p) => p.date >= from && p.date <= t && onP(p));
  const prev = withResults.filter((p) => p.date >= pfrom && p.date < from && onP(p));
  const stats = db.stats.filter((s) => (brandId === "all" || s.brand_id === brandId) && (!plat || s.platform === plat));
  const demoShown = [...new Set([...withResults.filter((p) => isDemoId(p.id)).map((p) => p.brand_id), ...stats.filter((s) => isDemoId(s.id)).map((s) => s.brand_id)])].map((id) => brandOf(id)?.name ?? id);
  const sum = (a: Post[], k: keyof Post) => a.reduce((s, p) => s + num(p[k]), 0);
  const v = sum(cur, "views"), vp = sum(prev, "views");
  const e = avgEngagement(cur), ep = avgEngagement(prev);
  const fNow = followersAt(stats, t), fThen = followersAt(stats, from);
  const plats = [...new Set([...withResults.flatMap((p) => p.platforms), ...stats.map((s) => s.platform)])];

  const weekly = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of cur) m.set(weekStart(p.date), (m.get(weekStart(p.date)) ?? 0) + num(p.views));
    return [...m.entries()].sort().map(([k, val]) => ({ label: dayMonth(k).replace(" de ", " "), value: val, hint: `Semana de ${dayMonth(k)}` }));
  }, [cur]);

  const byDay = useMemo(() => {
    const tot = [0, 0, 0, 0, 0, 0, 0], n = [0, 0, 0, 0, 0, 0, 0];
    for (const p of withResults.filter(onP)) { const i = (parseDate(p.date).getDay() + 6) % 7; tot[i] += num(p.views); n[i]++; }
    const avg = tot.map((x, i) => (n[i] ? x / n[i] : 0));
    return { avg, n, best: avg.indexOf(Math.max(...avg)) };
  }, [withResults, plat]); // eslint-disable-line react-hooks/exhaustive-deps

  const group = (k: "format" | "pillar") => {
    const m = new Map<string, Post[]>();
    for (const p of cur) { const g = p[k] || (k === "pillar" ? "Sem pilar" : "Sem formato"); m.set(g, [...(m.get(g) ?? []), p]); }
    return [...m.entries()].map(([label, a]) => ({ label, value: avgEngagement(a) ?? 0, n: a.length })).sort((a, b) => b.value - a.value);
  };
  const fm = group("format"), pl = group("pillar");
  const top = [...cur].sort((a, b) => num(b.views) - num(a.views)).slice(0, 8);

  const brandsInScope = db.brands.filter((b) => brandId === "all" || b.id === brandId);
  const lines = (k: "working" | "notworking") => brandsInScope.flatMap((b) => b[k].split("\n").map((s) => s.trim()).filter(Boolean).map((s) => (brandId === "all" ? `${b.name}: ${s}` : s)));
  const auto: string[] = [];
  if (fm[0] && fm[0].n > 1 && fm[0].value) auto.push(`${fm[0].label} é o formato com melhor interação média (${pct(fm[0].value)}).`);
  if (pl[0] && pl[0].n > 1 && pl[0].value) auto.push(`O pilar ${pl[0].label} é o que gera mais interação (${pct(pl[0].value)}).`);
  if (byDay.n[byDay.best] > 1) auto.push(`${DOW_LONG[byDay.best]} é o dia com mais visualizações médias.`);
  const W = [...auto, ...lines("working")], N = lines("notworking");

  const series = (plat ? [plat] : PLATFORMS)
    .map((pf) => {
      const byDate = new Map<string, number>();
      for (const s of [...stats].filter((s) => s.platform === pf).sort((a, b) => a.date.localeCompare(b.date))) {
        const k = s.date;
        byDate.set(k, followersAt(stats.filter((x) => x.platform === pf), k));
      }
      return { name: pf, color: PLATFORM_COLOR[pf] ?? "#6e6e73", points: [...byDate.entries()].map(([x, y]) => ({ x, y })) };
    })
    .filter((s) => s.points.length > 0);

  const report = () =>
    [
      `Relatório ${brand ? brand.name : "todas as marcas"} · últimos ${r} dias${plat ? " · " + plat : ""}`,
      `Visualizações: ${fmt(v)} (período anterior: ${fmt(vp)})`,
      `Interação média: ${e === null ? "–" : pct(e)}`,
      `Seguidores: ${fNow ? fmt(fNow) : "–"}`,
      `Publicações com resultados: ${cur.length}`,
      "",
      "Top publicações:",
      ...top.map((p, i) => `${i + 1}. ${p.title} · ${p.format} · ${fmt(num(p.views))} visualizações · ${engagement(p) === null ? "–" : pct(engagement(p)!)}`),
      "",
      "O que está a funcionar:",
      ...W.map((x) => "- " + x),
      ...(N.length ? ["", "O que não está a funcionar:", ...N.map((x) => "- " + x)] : []),
    ].join("\n");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Desempenho</h1>
          <p>O que está a resultar e o que não está, por plataforma. Só números reais: sem dados, fica vazio.</p>
        </div>
      </div>
      {demoShown.length > 0 && (
        <div className="demo-note" role="note">
          <b>Dados fictícios</b>
          <span>{demoShown.join(" e ")} {demoShown.length > 1 ? "são marcas de exemplo" : "é uma marca de exemplo"}, com números inventados só para mostrar como este painel funciona. As marcas reais só mostram resultados introduzidos ou importados.</span>
        </div>
      )}
      <div className="row wrap">
        <Seg value={plat} onChange={setPlat} options={[{ v: "", label: "Todas" }, ...plats.map((p) => ({ v: p, label: <><PlatformIcon name={p} size={13} /> {p}</> }))]} />
        <span className="spacer" />
        <Seg value={range} onChange={setRange} options={[{ v: "7", label: "7 dias" }, { v: "30", label: "30 dias" }, { v: "90", label: "90 dias" }]} />
        <button className="btn" onClick={() => setAdding(true)}><Plus /> Registar seguidores</button>
        <button className="btn" onClick={async () => { await copy(report()); toast("Relatório copiado."); }}><Copy /> Copiar relatório</button>
      </div>

      <div className="grid g4">
        <div className="kpi peach"><div className="k-label"><Eye /> Visualizações, {r} dias</div><div className="k-value">{fmt(v)}<Delta a={v} b={vp} /></div><div className="k-sub">vs. {fmt(vp)} no período anterior</div></div>
        <div className="kpi sage"><div className="k-label"><Heart /> Interação média</div><div className="k-value">{e === null ? "–" : pct(e)}{e !== null && ep !== null && <Delta a={e} b={ep} points />}</div><div className="k-sub">gostos, comentários, guardados e partilhas sobre o alcance</div></div>
        <div className="kpi sky"><div className="k-label"><Users /> Seguidores</div><div className="k-value">{fNow ? fmt(fNow) : "–"}{fNow > 0 && fThen > 0 && <span className={`delta ${fNow < fThen ? "down" : ""}`}>{fNow >= fThen ? "+" : ""}{fmt(fNow - fThen)}</span>}</div><div className="k-sub">{stats.length ? `último registo a ${dayMonth([...stats].sort((a, b) => a.date.localeCompare(b.date)).at(-1)!.date)}` : "regista os seguidores para ver a evolução"}</div></div>
        <div className="kpi sand"><div className="k-label"><FileText /> Publicações</div><div className="k-value">{cur.length}</div><div className="k-sub">{plats.map((x) => `${x} ${cur.filter((p) => p.platforms.includes(x)).length}`).join(" · ") || "nenhuma com resultados"}</div></div>
      </div>

      {withResults.length === 0 && (
        <div className="card pad">
          <h3 style={{ marginBottom: 6 }}>Ainda não há resultados</h3>
          <p className="muted">Quando uma publicação sair, abre-a e preenche os resultados (visualizações, alcance, gostos, guardados…) em “Resultados”. Os gráficos e as conclusões aparecem aqui. Quando ligarmos as estatísticas da Meta, isto passa a ser automático.</p>
        </div>
      )}

      <div className="grid" style={{ gridTemplateColumns: "2fr 1fr" }}>
        <div className="card pad">
          <div className="section-title"><h2>Visualizações por semana de publicação</h2></div>
          {weekly.length ? <VBars data={weekly} /> : <div className="chart-empty">Sem dados neste período.</div>}
        </div>
        <div className="card pad">
          <div className="section-title"><h2>Melhor dia para publicar</h2></div>
          {byDay.n.some(Boolean) ? (
            <>
              <VBars data={byDay.avg.map((x, i) => ({ label: DOW[i], value: Math.round(x), hint: `${DOW_LONG[i]} · ${byDay.n[i]} publicações` }))} highlight={byDay.best} height={130} />
              <p className="tiny muted" style={{ marginTop: 8 }}>Visualizações médias por dia da semana, com todo o histórico.</p>
            </>
          ) : <div className="chart-empty">Sem dados.</div>}
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: "2fr 1fr" }}>
        <div className="card pad">
          <div className="section-title"><h2>Publicações com mais visualizações</h2></div>
          {top.length ? (
            <table className="data-table">
              <thead><tr><th>Conteúdo</th><th>Formato</th><th className="n">Visualizações</th><th className="n">Interação</th></tr></thead>
              <tbody>
                {top.map((p, i) => (
                  <tr key={p.id} data-href onClick={() => router.push(`/publicacao/${p.id}`)}>
                    <td><b>{p.title}</b><div className="tiny muted">#{i + 1} · {dayMonth(p.date)} · {brandOf(p.brand_id)?.name}</div></td>
                    <td>{p.format}</td>
                    <td className="n">{fmt(num(p.views))}</td>
                    <td className="n">{engagement(p) === null ? "–" : pct(engagement(p)!)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div className="chart-empty">Sem publicações com resultados neste período.</div>}
        </div>
        <div className="card pad col" style={{ gap: 12 }}>
          <h2>O que está a funcionar</h2>
          {W.length ? <ul className="ins">{W.map((x) => <li key={x}><span className="ic"><Check /></span><span>{x}</span></li>)}</ul> : <p className="small muted">Escreve as conclusões na ficha da marca, em “O que resulta”.</p>}
          {N.length > 0 && (
            <>
              <h2 style={{ marginTop: 8 }}>O que não está a funcionar</h2>
              <ul className="ins no">{N.map((x) => <li key={x}><span className="ic"><AlertCircle /></span><span>{x}</span></li>)}</ul>
            </>
          )}
        </div>
      </div>

      <div className="grid g2">
        <div className="card pad"><div className="section-title"><h2>Interação por formato</h2></div>{fm.length ? <HBars data={fm} format={pct} /> : <div className="chart-empty">Sem dados.</div>}</div>
        <div className="card pad"><div className="section-title"><h2>Interação por pilar</h2></div>{pl.length ? <HBars data={pl} format={pct} /> : <div className="chart-empty">Sem dados.</div>}</div>
      </div>

      <div className="card pad">
        <div className="section-title"><h2>Evolução dos seguidores</h2><span className="spacer" /><button className="btn sm" onClick={() => setAdding(true)}><Plus /> Registar</button></div>
        {series.some((s) => s.points.length) ? <Lines series={series} /> : <div className="chart-empty">Sem registos de seguidores.</div>}
        {stats.length > 0 && (
          <details className="details small" style={{ marginTop: 12 }}>
            <summary className="muted">Ver os registos em tabela ({stats.length})</summary>
            <table className="data-table" style={{ marginTop: 8 }}>
              <thead><tr><th>Data</th><th>Marca</th><th>Plataforma</th><th className="n">Seguidores</th></tr></thead>
              <tbody>{[...stats].sort((a, b) => b.date.localeCompare(a.date)).map((s) => <tr key={s.id}><td>{dayMonth(s.date)}</td><td>{brandOf(s.brand_id)?.name}</td><td>{s.platform}</td><td className="n">{fmt(s.followers)}</td></tr>)}</tbody>
            </table>
          </details>
        )}
      </div>
      {adding && <FollowersModal onClose={() => setAdding(false)} />}
    </>
  );
}
