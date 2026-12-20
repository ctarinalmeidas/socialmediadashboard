"use client";
import { useMemo, useRef, useState } from "react";
import { fmt } from "@/lib/metrics";
import { BAR_COLOR } from "@/lib/metrics";

/** Barras verticais de uma só série, com dica ao passar o rato. */
export function VBars({ data, highlight, format = fmt, height = 150 }: { data: { label: string; value: number; hint?: string }[]; highlight?: number; format?: (n: number) => string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="vbars" style={{ height }} role="img" aria-label={data.map((d) => `${d.label}: ${format(d.value)}`).join("; ")}>
      {data.map((d, i) => (
        <div key={d.label + i} className="vbar" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0}>
          {hover === i && <div className="tip">{d.hint ?? d.label}<b>{format(d.value)}</b></div>}
          <div className="track">
            <i style={{ height: `${Math.max(2, (d.value / max) * 100)}%`, background: BAR_COLOR, opacity: highlight === undefined || highlight === i ? 1 : 0.45 }} />
          </div>
          <span>{d.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Barras horizontais (ranking), com o valor escrito à direita. */
export function HBars({ data, format }: { data: { label: string; value: number; n?: number }[]; format: (n: number) => string }) {
  const max = Math.max(0.0001, ...data.map((d) => d.value));
  return (
    <div className="col" style={{ gap: 10 }}>
      {data.map((d) => (
        <div key={d.label} className="hbar" title={`${d.label}: ${format(d.value)}${d.n !== undefined ? ` · ${d.n} publicações` : ""}`}>
          <span>{d.label} {d.n !== undefined && <span className="faint">({d.n})</span>}</span>
          <span className="track"><i style={{ width: `${(d.value / max) * 100}%`, background: BAR_COLOR }} /></span>
          <b>{format(d.value)}</b>
        </div>
      ))}
    </div>
  );
}

/** Linhas (uma por plataforma) com mira e dica. Um só eixo. */
export function Lines({ series, height = 180 }: { series: { name: string; color: string; points: { x: string; y: number }[] }[]; height?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [hx, setHx] = useState<string | null>(null);
  const xs = useMemo(() => [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort(), [series]);
  const ys = series.flatMap((s) => s.points.map((p) => p.y));
  const W = 600, H = height, P = { l: 48, r: 12, t: 10, b: 22 };
  if (xs.length === 0) return null;
  const min = Math.min(...ys), max = Math.max(...ys);
  const lo = min === max ? min * 0.9 : min - (max - min) * 0.1, hi = min === max ? max * 1.1 + 1 : max + (max - min) * 0.1;
  const X = (x: string) => P.l + (xs.length === 1 ? (W - P.l - P.r) / 2 : (xs.indexOf(x) / (xs.length - 1)) * (W - P.l - P.r));
  const Y = (y: number) => P.t + (1 - (y - lo) / (hi - lo)) * (H - P.t - P.b);
  const ticks = [lo, (lo + hi) / 2, hi];
  const onMove = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = xs[0];
    for (const x of xs) if (Math.abs(X(x) - px) < Math.abs(X(best) - px)) best = x;
    setHx(best);
  };
  return (
    <div style={{ position: "relative" }}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{ height: "auto", maxHeight: H }} onMouseMove={onMove} onMouseLeave={() => setHx(null)} role="img" aria-label="Evolução dos seguidores por plataforma">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={Y(t)} y2={Y(t)} stroke="rgba(0,0,0,0.06)" />
            <text x={P.l - 8} y={Y(t) + 4} textAnchor="end" fontSize="11" fill="#6e6e73">{fmt(Math.round(t))}</text>
          </g>
        ))}
        {[xs[0], xs[xs.length - 1]].map((x, i) => (
          <text key={i} x={X(x)} y={H - 4} textAnchor={i ? "end" : "start"} fontSize="11" fill="#6e6e73">{x.split("-").reverse().slice(0, 2).join("/")}</text>
        ))}
        {hx && <line x1={X(hx)} x2={X(hx)} y1={P.t} y2={H - P.b} stroke="rgba(0,0,0,0.25)" strokeDasharray="3 3" />}
        {series.map((s) => (
          <g key={s.name}>
            <polyline fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={s.points.map((p) => `${X(p.x)},${Y(p.y)}`).join(" ")} />
            {s.points.map((p) => <circle key={p.x} cx={X(p.x)} cy={Y(p.y)} r={hx === p.x ? 5 : 3.5} fill={s.color} stroke="#fff" strokeWidth="2" />)}
          </g>
        ))}
      </svg>
      {hx && (
        <div className="tip" style={{ position: "absolute", top: 0, left: `${(X(hx) / W) * 100}%`, transform: "translateX(-50%)" }}>
          {hx.split("-").reverse().join("/")}
          {series.map((s) => {
            const p = s.points.find((q) => q.x === hx);
            return p ? <span key={s.name} className="row" style={{ gap: 6 }}><span className="dot" style={{ background: s.color }} />{s.name} <b>{fmt(p.y)}</b></span> : null;
          })}
        </div>
      )}
      {series.length > 1 && (
        <div className="row wrap small muted" style={{ gap: "6px 14px", marginTop: 6 }}>
          {series.map((s) => <span key={s.name} className="row" style={{ gap: 6 }}><span className="dot" style={{ background: s.color }} />{s.name}</span>)}
        </div>
      )}
    </div>
  );
}
