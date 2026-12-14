"use client";
/** Gráficos da Analítica simplificada: cada publicação num ponto e o anel dos pilares. Só dados recolhidos. */
import { useState } from "react";
import { interactionsOf } from "@/lib/analytics";
import { fmt } from "@/lib/metrics";
import { parseDate, dayMonth } from "@/lib/format";
import type { Post } from "@/lib/types";

const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); if (!s.length) return 0; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Cada publicação é um ponto (data × interações); linha da mediana da conta e as datas de mudança de estratégia. */
export function PostScatter({ posts, from, to, baseline, milestones }: { posts: Post[]; from: string; to: string; baseline: number; milestones: { date: string; label: string }[] }) {
  const [hover, setHover] = useState<Post | null>(null);
  const W = 720, H = 240, P = 28;
  const t0 = parseDate(from).getTime(), t1 = parseDate(to).getTime() + 86400000;
  const xs = (d: string) => P + ((parseDate(d).getTime() - t0) / Math.max(1, t1 - t0)) * (W - 2 * P);
  const vals = posts.map(interactionsOf);
  const top = Math.max(baseline * 2, ...vals, 1);
  const ys = (v: number) => H - P - (Math.sqrt(v) / Math.sqrt(top)) * (H - 2 * P);
  const marks = milestones.filter((m) => m.date >= from && m.date <= to);
  return (
    <div className="col" style={{ gap: 6 }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="av-scatter" role="img" aria-label={`${posts.length} publicações entre ${dayMonth(from)} e ${dayMonth(to)}; mediana da conta ${fmt(Math.round(baseline))} interações`}>
        <line x1={P} x2={W - P} y1={H - P} y2={H - P} stroke="#e5e5ea" />
        {baseline > 0 && <><line x1={P} x2={W - P} y1={ys(baseline)} y2={ys(baseline)} stroke="#c7c7cc" strokeDasharray="3 5" /><text x={P + 2} y={ys(baseline) - 6} fontSize="11" fill="#6e6e73">mediana da conta</text></>}
        {marks.map((m) => <g key={m.date + m.label}><line x1={xs(m.date)} x2={xs(m.date)} y1={P - 8} y2={H - P} stroke="#1d1d1f" strokeDasharray="4 4" /><text x={xs(m.date) + 5} y={P} fontSize="11" fill="#1d1d1f">{m.label.slice(0, 28)}</text></g>)}
        {posts.map((p) => {
          const v = interactionsOf(p);
          const good = baseline > 0 && v >= baseline;
          return (
            <circle key={p.id} cx={xs(p.date)} cy={ys(v)} r={good ? 7 : 5.5} fill={good ? "#9db394" : "#d9c9bd"} stroke="#fff" strokeWidth="1.5"
              tabIndex={0} onMouseEnter={() => setHover(p)} onFocus={() => setHover(p)} onMouseLeave={() => setHover(null)} onBlur={() => setHover(null)}>
              <title>{`${dayMonth(p.date)} · ${fmt(v)} interações · ${p.title}`}</title>
            </circle>
          );
        })}
        <text x={P} y={H - 8} fontSize="11" fill="#6e6e73">{dayMonth(from)}</text>
        <text x={W - P} y={H - 8} fontSize="11" fill="#6e6e73" textAnchor="end">{dayMonth(to)}</text>
      </svg>
      <span className="tiny muted" aria-live="polite">{hover ? `${dayMonth(hover.date)} · ${fmt(interactionsOf(hover))} interações · ${hover.title}` : "Verde: acima da mediana da conta. Passe o rato num ponto para ver a publicação."}</span>
    </div>
  );
}

export interface Slice { name: string; n: number; ratio: number | null; color: string }

/** Anel: tamanho de cada pilar = número de publicações; à direita, se rende acima ou abaixo da mediana da conta. */
export function PillarRing({ slices }: { slices: Slice[] }) {
  const total = slices.reduce((a, s) => a + s.n, 0);
  let acc = 0;
  const C = 2 * Math.PI * 15.9;
  return (
    <div className="av-ring">
      <svg viewBox="0 0 42 42" width="160" height="160" role="img" aria-label={slices.map((s) => `${s.name}: ${s.n}`).join(", ")}>
        <circle cx="21" cy="21" r="15.9" fill="none" stroke="#f2f2f4" strokeWidth="6" />
        {slices.map((s) => {
          const len = (s.n / Math.max(1, total)) * C;
          const el = <circle key={s.name} cx="21" cy="21" r="15.9" fill="none" stroke={s.color} strokeWidth="6" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={C / 4 - acc} />;
          acc += len;
          return el;
        })}
        <text x="21" y="22.5" textAnchor="middle" fontSize="5" fontWeight="650" fill="#1d1d1f">{total}</text>
        <text x="21" y="27" textAnchor="middle" fontSize="2.6" fill="#6e6e73">publicações</text>
      </svg>
      <ul className="av-legend">
        {slices.map((s) => (
          <li key={s.name}>
            <i style={{ background: s.color }} aria-hidden />
            <span className="small">{s.name}</span>
            <span className={`tiny ${s.ratio === null ? "muted" : s.ratio >= 1.2 ? "up" : s.ratio <= 0.8 ? "down" : "muted"}`}>{s.ratio === null ? `${s.n}` : `${s.ratio.toFixed(1).replace(".", ",")}× a mediana`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const medianOf = med;
