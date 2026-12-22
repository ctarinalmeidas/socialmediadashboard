"use client";
/** Peças visuais da Analítica em visão geral. Só números recolhidos; sem dados, lugares reservados. */
import Link from "next/link";
import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronRight } from "lucide-react";
import { fmt } from "@/lib/metrics";
import { addDays, dayMonth } from "@/lib/format";
import { median, type BenchRow, type FormatRow, type Rec } from "@/lib/analytics-overview";
import type { Brand } from "@/lib/types";
import { PlatformIcon } from "./platform-icon";
import { ToBrainstorm } from "./to-brainstorm";
import { Change, Help, Spark } from "./analytics";

const pc = (n: number) => `${n.toLocaleString("pt-PT", { maximumFractionDigits: n < 10 ? 2 : 1 })}%`;

/** Indicador grande; quando tem série, carregar nele muda o gráfico. */
export function Tile({ label, value, sub, chg, spark, help, on, onClick }: { label: string; value: string; sub?: string; chg: number | null; spark?: number[]; help?: string; on?: boolean; onClick?: () => void }) {
  const body = (
    <>
      <span className="ao-label">{label}{help && <Help label={label} text={help} />}</span>
      <strong className="ao-big">{value}</strong>
      <span className="ao-foot"><Change value={chg} />{sub && <span className="tiny muted">{sub}</span>}<span className="spacer" />{spark && <Spark values={spark} w={84} h={26} />}</span>
    </>
  );
  return (
    <div className={`card ao-tile${onClick ? " click" : ""}${on ? " on" : ""}`}>
      {onClick && <button type="button" className="ao-hit" aria-pressed={on} aria-label={`Ver ${label.toLowerCase()} no gráfico`} onClick={onClick} />}
      {body}
    </div>
  );
}

/** Período atual em área e o anterior a tracejado, nos mesmos blocos. */
export function TrendChart({ labels, cur, prev, step, unit }: { labels: string[]; cur: number[]; prev: number[]; step: number; unit: string }) {
  const [hi, setHi] = useState<number | null>(null);
  const W = 760, H = 230, L = 46, R = 14, T = 14, B = 26;
  const vals = [...cur, ...prev];
  const lo = unit === "seguidores" ? Math.min(...vals.filter((v) => v > 0)) * 0.995 : 0;
  const top = Math.max(lo + 1, ...vals) * 1.08;
  const X = (i: number) => L + (cur.length === 1 ? (W - L - R) / 2 : (i / (cur.length - 1)) * (W - L - R));
  const Y = (v: number) => T + (1 - (Math.max(lo, v) - lo) / (top - lo)) * (H - T - B);
  const path = (s: number[]) => s.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const hasPrev = prev.some((v) => v > 0);
  const tick = (v: number) => fmt(Math.round(v));
  const label = (i: number) => `até ${dayMonth(step === 1 ? labels[i] : addDays(labels[i], step - 1))}`;
  return (
    <div className="ao-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${unit}: ${cur.map((v, i) => `${label(i)} ${tick(v)}`).join("; ")}`}
        onMouseLeave={() => setHi(null)}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * W; setHi(Math.max(0, Math.min(cur.length - 1, Math.round(((x - L) / (W - L - R)) * (cur.length - 1))))); }}>
        <defs><linearGradient id="ao-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e9b08f" stopOpacity="0.38" /><stop offset="1" stopColor="#e9b08f" stopOpacity="0" /></linearGradient></defs>
        {[0, 0.5, 1].map((f) => { const v = lo + (top - lo) * f; return <g key={f}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="#ececef" /><text x={L - 8} y={Y(v) + 4} fontSize="11" fill="#8e8e93" textAnchor="end">{tick(v)}</text></g>; })}
        {hasPrev && <path d={path(prev)} fill="none" stroke="#b9b9bf" strokeWidth="1.6" strokeDasharray="4 5" />}
        <path d={`${path(cur)} L${X(cur.length - 1)},${Y(lo)} L${X(0)},${Y(lo)} Z`} fill="url(#ao-fill)" />
        <path d={path(cur)} fill="none" stroke="#c9774a" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {hi !== null && <><line x1={X(hi)} x2={X(hi)} y1={T} y2={H - B} stroke="#d1d1d6" /><circle cx={X(hi)} cy={Y(cur[hi])} r="4.5" fill="#c9774a" stroke="#fff" strokeWidth="2" /></>}
        <text x={L} y={H - 6} fontSize="11" fill="#8e8e93">{dayMonth(labels[0])}</text>
        <text x={W - R} y={H - 6} fontSize="11" fill="#8e8e93" textAnchor="end">{dayMonth(addDays(labels[labels.length - 1], step - 1))}</text>
      </svg>
      <div className="ao-legend tiny muted" aria-live="polite">
        {hi !== null
          ? <span><b className="ink">{label(hi)}</b> · {tick(cur[hi])} {unit}{hasPrev ? ` · período anterior ${tick(prev[hi])}` : ""}</span>
          : <><span><i className="ao-sw cur" /> Este período</span>{hasPrev && <span><i className="ao-sw prev" /> Período anterior</span>}</>}
      </div>
    </div>
  );
}

/** Recomendações: o que fazer e o número em que se baseia. */
export function Recs({ recs, brand }: { recs: Rec[]; brand?: Brand | null }) {
  return (
    <ol className="ao-recs">
      {recs.map((r) => (
        <li key={r.title} className={`ao-rec ${r.tone}`}>
          <span className="ao-ico" aria-hidden>{r.tone === "up" ? <ArrowUpRight /> : <ArrowDownRight />}</span>
          <div className="col" style={{ gap: 4, minWidth: 0 }}>
            <b>{r.title}</b>
            <span className="small muted">{r.basis}</span>
          </div>
          <span className="ao-go">
            {r.href && r.action && <Link className="btn ghost sm" href={r.href}>{r.action}<ChevronRight /></Link>}
            {brand && <ToBrainstorm brand={brand} draft={{ title: r.title, page: "Analítica", section: "Recomendações", href: "/analitica", why: r.basis }} />}
          </span>
        </li>
      ))}
    </ol>
  );
}

const MIX = [
  { key: "likes", label: "Gostos", color: "#e9b08f" },
  { key: "comments", label: "Comentários", color: "#9db394" },
  { key: "shares", label: "Partilhas", color: "#a9bcd0" },
  { key: "saves", label: "Guardados", color: "#d99aa5" },
] as const;

/** Anel com a composição das interações (só as partes que existem nos dados). */
export function Mix({ v }: { v: Record<"likes" | "comments" | "shares" | "saves", number> }) {
  const parts = MIX.filter((m) => v[m.key] > 0);
  const total = parts.reduce((s, m) => s + v[m.key], 0);
  const C = 2 * Math.PI * 15.9;
  let acc = 0;
  return (
    <div className="ao-mix">
      <svg viewBox="0 0 42 42" width="148" height="148" role="img" aria-label={parts.map((m) => `${m.label} ${fmt(v[m.key])}`).join(", ")}>
        <circle cx="21" cy="21" r="15.9" fill="none" stroke="#f2f2f4" strokeWidth="5" />
        {parts.map((m) => { const len = (v[m.key] / total) * C; const el = <circle key={m.key} cx="21" cy="21" r="15.9" fill="none" stroke={m.color} strokeWidth="5" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={C / 4 - acc} />; acc += len; return el; })}
        <text x="21" y="22.5" textAnchor="middle" fontSize="5.4" fontWeight="650" fill="#1d1d1f">{fmt(total)}</text>
        <text x="21" y="27" textAnchor="middle" fontSize="2.6" fill="#6e6e73">interações</text>
      </svg>
      <ul className="ao-mixl">
        {parts.map((m) => <li key={m.key}><i style={{ background: m.color }} /><span>{m.label}</span><b>{fmt(v[m.key])}</b><span className="tiny muted">{pc((v[m.key] / total) * 100)}</span></li>)}
      </ul>
    </div>
  );
}

/** Formatos: interações por publicação (barra) e quanto pesam no que se publica. */
export function Formats({ rows }: { rows: FormatRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.perPost));
  return (
    <div className="ao-formats">
      {rows.map((r) => (
        <div key={r.name} className="ao-frow">
          <div className="row" style={{ gap: 8 }}>
            <b className="small">{r.name}</b>
            <span className="tiny muted">{r.n} {r.n === 1 ? "publicação" : "publicações"} · {Math.round(r.share)}% do total{r.views !== null ? ` · ${fmt(Math.round(r.views))} visualizações por vídeo` : ""}</span>
            <span className="spacer" />
            <b className="small">{fmt(Math.round(r.perPost))}</b>
          </div>
          <span className="ao-track"><i style={{ width: `${(r.perPost / max) * 100}%` }} /></span>
        </div>
      ))}
      <span className="tiny muted">Interações medianas por publicação.</span>
    </div>
  );
}

/** Uma rede por cartão: seguidores, crescimento e publicações. */
export function Networks({ rows }: { rows: { platform: string; followers: number; growth: number | null; posts: number; interactions: number }[] }) {
  return (
    <div className="ao-nets">
      {rows.map((r) => (
        <div key={r.platform} className="ao-net">
          <span className="row" style={{ gap: 8 }}><PlatformIcon name={r.platform} size={16} /><b className="small">{r.platform}</b></span>
          <strong>{r.followers ? fmt(r.followers) : "–"}</strong>
          <span className="tiny muted">seguidores{r.growth !== null ? <> · <span className={r.growth >= 0 ? "pos" : "neg"}>{r.growth >= 0 ? "+" : "−"}{fmt(Math.abs(r.growth))}</span></> : ""}</span>
          <span className="tiny muted">{r.posts} {r.posts === 1 ? "publicação" : "publicações"} · {fmt(r.interactions)} interações</span>
        </div>
      ))}
    </div>
  );
}

const BENCH: { key: keyof BenchRow; label: string; f: (n: number) => string; help: string }[] = [
  { key: "perWeek", label: "Publicações por semana", f: (n) => n.toLocaleString("pt-PT", { maximumFractionDigits: 1 }), help: "Publicações no período a dividir pelo número de semanas." },
  { key: "perPost", label: "Interações por publicação", f: (n) => fmt(Math.round(n)), help: "Mediana de gostos, comentários e partilhas por publicação." },
  { key: "rate", label: "Taxa de interação", f: pc, help: "Interações a dividir pelos seguidores da conta, média por publicação (Instagram e TikTok)." },
  { key: "videoViews", label: "Visualizações por vídeo", f: (n) => fmt(Math.round(n)), help: "Mediana das visualizações dos reels e vídeos." },
  { key: "videoShare", label: "Peso do vídeo", f: (n) => `${Math.round(n)}%`, help: "Percentagem das publicações que são reels ou vídeos." },
];

/** Face aos concorrentes: cada métrica numa linha, cada conta num ponto; a marca a preto, a mediana a tracejado. */
export function Bench({ rows }: { rows: BenchRow[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const me = rows.find((r) => r.self);
  return (
    <div className="ao-bench">
      {BENCH.map((m) => {
        const pts = rows.map((r) => ({ r, v: r[m.key] as number | null })).filter((x): x is { r: BenchRow; v: number } => x.v !== null && isFinite(x.v));
        if (pts.length < 2) return null;
        const max = Math.max(...pts.map((p) => p.v)) * 1.05 || 1;
        const rivals = pts.filter((p) => !p.r.self).map((p) => p.v);
        const med = rivals.length ? median(rivals) : null;
        const mine = pts.find((p) => p.r.self)?.v;
        return (
          <div key={m.key} className="ao-brow">
            <span className="ao-bname small">{m.label}<Help label={m.label} text={m.help} /></span>
            <span className="ao-btrack">
              {med !== null && <i className="ao-bmed" style={{ left: `${(med / max) * 100}%` }} title={`Mediana dos concorrentes: ${m.f(med)}`} />}
              {pts.sort((x, y) => Number(x.r.self) - Number(y.r.self)).map((p) => (
                <button key={p.r.id} type="button" className={`ao-dot${p.r.self ? " me" : ""}${hover === p.r.id ? " hi" : ""}`} style={{ left: `${(p.v / max) * 100}%` }}
                  aria-label={`${p.r.name}: ${m.f(p.v)}`} title={`${p.r.name}: ${m.f(p.v)}`}
                  onMouseEnter={() => setHover(p.r.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(p.r.id)} onBlur={() => setHover(null)} />
              ))}
            </span>
            <span className="ao-bval small"><b>{mine !== undefined ? m.f(mine) : "–"}</b>{med !== null && <span className="tiny muted"> · setor {m.f(med)}</span>}</span>
          </div>
        );
      })}
      <div className="ao-legend tiny muted" aria-live="polite">
        {hover ? <span><b className="ink">{rows.find((r) => r.id === hover)?.name}</b> · {rows.find((r) => r.id === hover)?.posts} publicações no período</span>
          : <><span><i className="ao-sw me" /> {me?.name ?? "A marca"}</span><span><i className="ao-sw rival" /> Concorrentes ({rows.filter((r) => !r.self).length})</span><span><i className="ao-sw med" /> Mediana dos concorrentes</span></>}
      </div>
    </div>
  );
}
