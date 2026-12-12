"use client";
import Link from "next/link";
import { useState } from "react";
import { DOW, INTERACTIONS, SLOTS, type Analysis, type Group, type PlatformRow } from "@/lib/analytics";
import { engagement, fmt, num, pct } from "@/lib/metrics";
import { coverOf } from "@/lib/posts";
import { dayMonth } from "@/lib/format";
import type { Post, Version } from "@/lib/types";
import { PlatformIcon } from "./platform-icon";
import { Media } from "./ui";

/** Linha pequena de tendência (uma série, sem eixos). */
export function Spark({ values, w = 96, h = 28 }: { values: number[]; w?: number; h?: number }) {
  if (values.length < 2 || values.every((v) => v === 0)) return <svg width={w} height={h} aria-hidden />;
  const max = Math.max(...values), min = Math.min(...values);
  const X = (i: number) => (i / (values.length - 1)) * (w - 4) + 2;
  const Y = (v: number) => h - 3 - ((v - min) / (max - min || 1)) * (h - 6);
  const d = values.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} aria-hidden className="spark">
      <path d={`${d} L${X(values.length - 1)},${h} L${X(0)},${h} Z`} fill="currentColor" opacity="0.07" />
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={X(values.length - 1)} cy={Y(values[values.length - 1])} r="2.5" fill="currentColor" />
    </svg>
  );
}

export function Change({ value, suffix = "%", invert }: { value: number | null; suffix?: string; invert?: boolean }) {
  if (value === null || !isFinite(value)) return <span className="kchg none">sem comparação</span>;
  if (Math.abs(value) < 0.5) return <span className="kchg flat">= igual</span>;
  const up = value >= 0;
  const good = invert ? !up : up;
  return <span className={`kchg ${Math.abs(value) < 0.5 ? "flat" : good ? "up" : "down"}`}>{up ? "▲" : "▼"} {Math.abs(value).toLocaleString("pt-PT", { maximumFractionDigits: suffix === "%" ? 0 : 1 })}{suffix}</span>;
}

export interface KpiItem { label: string; value: string; change: number | null; changeSuffix?: string; spark?: number[]; hint?: string }

/** Grelha de indicadores separada por linhas finas, como num painel do macOS. */
/** Explicação de cada indicador, mostrada no "?" ao lado do nome. */
export const KPI_HELP: Record<string, string> = {
  "Seguidores": "Número total de contas que seguem o perfil no fim do período.",
  "Novos seguidores": "Diferença entre os seguidores no fim e no início do período.",
  "Alcance": "Número de contas únicas que viram pelo menos uma publicação. Disponível apenas com acesso à conta.",
  "Visualizações": "Número de vezes que as publicações foram vistas, incluindo repetições da mesma conta.",
  "Interações": "Soma de gostos, comentários, guardados e partilhas.",
  "Taxa de interação": "Interações a dividir pelo alcance (ou pelos seguidores, sem alcance), em percentagem.",
  "Cliques no link": "Cliques no link da biografia ou nas ligações das publicações. Disponível apenas com acesso à conta.",
  "Publicações": "Número de publicações feitas no período.",
  "CPC": "Custo por clique: investimento a dividir pelo número de cliques.",
  "CPM": "Custo por mil impressões: investimento a dividir pelas impressões, vezes mil.",
  "CTR": "Taxa de cliques: cliques a dividir pelas impressões, em percentagem.",
  "Impressões": "Número total de vezes que o conteúdo foi apresentado no ecrã.",
  "Guardados": "Número de vezes que as publicações foram guardadas.",
  "Partilhas": "Número de vezes que as publicações foram partilhadas.",
  "Comentários": "Número de comentários recebidos.",
  "Gostos": "Número de gostos recebidos.",
};

export function Help({ text, label }: { text: string; label: string }) {
  return (
    <span className="help" tabIndex={0} role="button" aria-label={`O que é ${label}: ${text}`}>
      ?<span className="help-tip" role="tooltip">{text}</span>
    </span>
  );
}

export function KpiGrid({ items }: { items: KpiItem[] }) {
  return (
    <div className="kgrid">
      {items.map((k) => (
        <div key={k.label} className="kcell">
          <span className="kl">{k.label}{(KPI_HELP[k.label] || k.hint) && <Help label={k.label} text={KPI_HELP[k.label] ?? k.hint ?? ""} />}</span>
          <div className="kval">{k.value}</div>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
            <Change value={k.change} suffix={k.changeSuffix} />
            {k.spark && <Spark values={k.spark} />}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Colunas de uma série, com dica ao passar o rato. */
export function Columns({ data, format = fmt, height = 170 }: { data: { label: string; value: number; hint?: string }[]; format?: (n: number) => string; height?: number }) {
  const [h, setH] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const step = Math.ceil(data.length / 8);
  return (
    <div className="cols" style={{ height }} role="img" aria-label={data.map((d) => `${d.hint ?? d.label}: ${format(d.value)}`).join("; ")}>
      {data.map((d, i) => (
        <div key={i} className="col-i" onMouseEnter={() => setH(i)} onMouseLeave={() => setH(null)}>
          {h === i && <div className="tip">{d.hint ?? d.label}<b>{format(d.value)}</b></div>}
          <div className="bar-track"><i style={{ height: `${Math.max(1.5, (d.value / max) * 100)}%`, opacity: h === null || h === i ? 1 : 0.35 }} /></div>
          <span>{i % step === 0 ? d.label : ""}</span>
        </div>
      ))}
    </div>
  );
}

/** Composição das interações: uma barra repartida + legenda com valores. */
export function Breakdown({ a }: { a: Analysis }) {
  const parts = INTERACTIONS.map((x) => ({ ...x, v: a.now[x.key] as number }));
  const total = parts.reduce((s, p) => s + p.v, 0);
  if (!total) return <p className="small muted">Sem interações registadas.</p>;
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="split" role="img" aria-label={parts.map((p) => `${p.label} ${p.v}`).join(", ")}>
        {parts.map((p) => p.v > 0 && <i key={p.key} style={{ flex: p.v, background: p.color }} title={`${p.label}: ${fmt(p.v)}`} />)}
      </div>
      <div className="col" style={{ gap: 0 }}>
        {parts.map((p) => (
          <div key={p.key} className="lrow">
            <span className="row" style={{ gap: 8 }}><span className="dot" style={{ background: p.color }} />{p.label}</span>
            <span className="spacer" />
            <b>{fmt(p.v)}</b>
            <span className="muted small" style={{ width: 48, textAlign: "right" }}>{pct((p.v / total) * 100)}</span>
          </div>
        ))}
        <div className="lrow"><span className="muted">Cliques no link</span><span className="spacer" /><b>{fmt(a.now.clicks)}</b><span style={{ width: 48 }} /></div>
      </div>
    </div>
  );
}

/** Mapa dia × hora com a interação média (uma só cor, do claro ao escuro). */
export function Heatmap({ a }: { a: Analysis }) {
  const vals = a.heat.flat().map((c) => c.eng ?? 0);
  const max = Math.max(...vals);
  if (!max) return <p className="small muted">Ainda não há publicações com hora e resultados suficientes.</p>;
  return (
    <div className="heat">
      <span />
      {SLOTS.map((s) => <span key={s.label} className="hh">{s.label}</span>)}
      {a.heat.map((row, d) => (
        <div key={d} style={{ display: "contents" }}>
          <span className="hd">{DOW[d]}</span>
          {row.map((c, s) => (
            <span key={s} className="hc" title={c.n ? `${DOW[d]}, ${SLOTS[s].label.toLowerCase()}: ${pct(c.eng ?? 0)} de interação média (${c.n} publ.)` : "Sem publicações"}
              style={{ background: c.n ? `rgba(37, 125, 224, ${0.1 + 0.85 * ((c.eng ?? 0) / max)})` : "var(--track)" }} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function PlatformTable({ rows }: { rows: PlatformRow[] }) {
  if (!rows.length) return <p className="small muted">Sem dados por plataforma.</p>;
  return (
    <div className="tscroll"><table className="data-table">
      <thead><tr><th>Plataforma</th><th className="n">Seguidores</th><th className="n">Crescimento</th><th className="n">Publicações</th><th className="n">Alcance</th><th className="n">Interações</th><th className="n">Taxa</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.platform}>
            <td><span className="row" style={{ gap: 8 }}><PlatformIcon name={r.platform} />{r.platform}</span></td>
            <td className="n">{r.followers ? fmt(r.followers) : "–"}</td>
            <td className="n">{r.growth === null ? "–" : <span className={r.growth >= 0 ? "pos" : "neg"}>{r.growth >= 0 ? "+" : "−"}{fmt(Math.abs(r.growth))}</span>}</td>
            <td className="n">{r.posts}</td>
            <td className="n">{fmt(r.reach)}</td>
            <td className="n">{fmt(r.interactions)}</td>
            <td className="n">{r.eng === null ? "–" : pct(r.eng)}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}

/** Desempenho por grupo (formato ou pilar): barra fina com a taxa de interação. */
export function GroupBars({ groups }: { groups: Group[] }) {
  const max = Math.max(0.01, ...groups.map((g) => g.eng ?? 0));
  if (!groups.length) return <p className="small muted">Sem dados.</p>;
  return (
    <div className="col" style={{ gap: 12 }}>
      {groups.map((g) => (
        <div key={g.name} className="gbar" title={`${g.name}: ${g.n} publ., alcance médio ${fmt(Math.round(g.avgReach))}`}>
          <div className="row"><span>{g.name} <span className="muted small">· {g.n} publ. · alcance médio {fmt(Math.round(g.avgReach))}</span></span><span className="spacer" /><b>{g.eng === null ? "–" : pct(g.eng)}</b></div>
          <div className="bar-h"><i style={{ width: `${((g.eng ?? 0) / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

export function PostTiles({ posts, versions, link = true }: { posts: Post[]; versions: Version[]; link?: boolean }) {
  if (!posts.length) return <p className="small muted">Sem publicações com resultados neste período.</p>;
  return (
    <div className="ptiles">
      {posts.map((p) => {
        const c = coverOf(p, versions);
        const body = (
          <>
            <Media url={c?.url} kind={c?.kind} seed={p.id} className="pt-media" />
            <div className="pt-body">
              <b className="pt-title">{p.title}</b>
              <span className="tiny muted">{dayMonth(p.date)} · {p.format}</span>
              <div className="pt-stats">
                {p.reach !== null ? <span><small>Alcance</small>{fmt(num(p.reach))}</span> : <span><small>Gostos</small>{fmt(num(p.likes))}</span>}
                {p.reach !== null || p.views !== null ? <span><small>{p.reach !== null ? "Interação" : "Visualizações"}</small>{p.reach !== null ? (engagement(p) === null ? "–" : pct(engagement(p)!)) : fmt(num(p.views))}</span> : <span><small>Comentários</small>{fmt(num(p.comments))}</span>}
                {p.saves !== null ? <span><small>Guardados</small>{fmt(num(p.saves))}</span> : <span><small>Partilhas</small>{p.shares === null ? "–" : fmt(num(p.shares))}</span>}
              </div>
            </div>
          </>
        );
        const external = p.id.startsWith("ig_") || p.id.startsWith("tt_") || p.id.startsWith("fb_");
        if (external && p.url) return <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="ptile">{body}</a>;
        return link && !external ? <Link key={p.id} href={`/publicacao/${p.id}`} className="ptile">{body}</Link> : <div key={p.id} className="ptile">{body}</div>;
      })}
    </div>
  );
}

export function Audience({ data }: { data: { age: [string, number][]; gender: [string, number][]; cities: [string, number][] } }) {
  const Bars = ({ list }: { list: [string, number][] }) => {
    const max = Math.max(...list.map((x) => x[1]));
    return (
      <div className="col" style={{ gap: 8 }}>
        {list.map(([k, v]) => (
          <div key={k} className="aud"><span>{k}</span><div className="bar-h"><i style={{ width: `${(v / max) * 100}%` }} /></div><b>{v}%</b></div>
        ))}
      </div>
    );
  };
  return (
    <div className="grid g3" style={{ gap: 24 }}>
      <div><h4 className="sub">Idade</h4><Bars list={data.age} /></div>
      <div><h4 className="sub">Género</h4><Bars list={data.gender} /></div>
      <div><h4 className="sub">Cidades</h4><Bars list={data.cities} /></div>
    </div>
  );
}

/** Lugar reservado para um gráfico sem dados: mostra a forma do que vai aparecer, sem números inventados. */
export function Placeholder({ kind, note = "Aparece quando houver dados" }: { kind: "bars" | "line" | "hbars" | "table" | "heat" | "tiles" | "text" | "donut"; note?: string }) {
  const bars = [38, 62, 45, 80, 55, 70, 48, 90, 60, 74, 52, 66];
  return (
    <div className={`ph ph--${kind}`} aria-label={note}>
      {kind === "bars" && <div className="ph-bars">{bars.map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div>}
      {kind === "line" && (
        <svg viewBox="0 0 300 100" preserveAspectRatio="none" className="ph-line"><path d="M0 80 C 40 70, 60 75, 90 60 S 150 50, 180 45 S 240 30, 300 22" /></svg>
      )}
      {kind === "hbars" && <div className="ph-hbars">{[86, 64, 48, 30].map((w, i) => <div key={i}><span /><i style={{ width: `${w}%` }} /></div>)}</div>}
      {kind === "table" && <div className="ph-table">{[0, 1, 2].map((r) => <div key={r}>{[0, 1, 2, 3, 4].map((c) => <i key={c} />)}</div>)}</div>}
      {kind === "heat" && <div className="ph-heat">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ opacity: 0.25 + ((i * 7) % 10) / 16 }} />)}</div>}
      {kind === "tiles" && <div className="ph-tiles">{[0, 1, 2, 3].map((i) => <i key={i} />)}</div>}
      {kind === "text" && <div className="ph-text">{[92, 80, 86, 60].map((w, i) => <i key={i} style={{ width: `${w}%` }} />)}</div>}
      {kind === "donut" && <div className="ph-donut"><span /><div className="ph-text">{[70, 55, 62, 40].map((w, i) => <i key={i} style={{ width: `${w}%` }} />)}</div></div>}
      <span className="ph-note">{note}</span>
    </div>
  );
}
