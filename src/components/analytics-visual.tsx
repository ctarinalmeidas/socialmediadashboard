"use client";
/** Gráficos da Analítica simplificada: cada publicação num ponto e o anel dos pilares. Só dados recolhidos. */
import { useState } from "react";
import { interactionsOf } from "@/lib/analytics";
import { fmt } from "@/lib/metrics";
import { parseDate, dayMonth } from "@/lib/format";
import type { Post } from "@/lib/types";
import { VERDICT_LABEL, type GroupTest, type Trend, type Verdict } from "@/lib/stats";

const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); if (!s.length) return 0; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Cada publicação é um ponto (data × interações); linha da mediana da conta e as datas de mudança de estratégia. */
export function PostScatter({ posts, from, to, baseline, milestones, trend, unusual = [] }: { posts: Post[]; from: string; to: string; baseline: number; milestones: { date: string; label: string }[]; trend?: Trend | null; unusual?: string[] }) {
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
        {trend && trend.verdict !== "acaso" && (() => {
          const span = Math.round((t1 - t0) / 86400000);
          const pts = Array.from({ length: 25 }, (_, i) => (i / 24) * span).map((d) => `${P + (d / Math.max(1, span)) * (W - 2 * P)},${ys(Math.max(0, Math.expm1(trend.line[0] * d + trend.line[1])))}`);
          return <polyline points={pts.join(" ")} fill="none" stroke="#2f6b47" strokeWidth="1.5" opacity="0.7" />;
        })()}
        {posts.map((p) => {
          const v = interactionsOf(p);
          const good = baseline > 0 && v >= baseline;
          const odd = unusual.includes(p.id);
          return (
            <circle key={p.id} cx={xs(p.date)} cy={ys(v)} r={good ? 7 : 5.5} fill={good ? "#9db394" : "#d9c9bd"} stroke={odd ? "#1d1d1f" : "#fff"} strokeWidth={odd ? 2 : 1.5}
              tabIndex={0} onMouseEnter={() => setHover(p)} onFocus={() => setHover(p)} onMouseLeave={() => setHover(null)} onBlur={() => setHover(null)}>
              <title>{`${dayMonth(p.date)} · ${fmt(v)} interações · ${p.title}`}</title>
            </circle>
          );
        })}
        <text x={P} y={H - 8} fontSize="11" fill="#6e6e73">{dayMonth(from)}</text>
        <text x={W - P} y={H - 8} fontSize="11" fill="#6e6e73" textAnchor="end">{dayMonth(to)}</text>
      </svg>
      <span className="tiny muted" aria-live="polite">{hover ? `${dayMonth(hover.date)} · ${fmt(interactionsOf(hover))} interações · ${hover.title}` : `Verde: acima da mediana da conta.${unusual.length ? " Contorno escuro: fora do habitual." : ""}${trend && trend.verdict !== "acaso" ? " Linha verde: tendência." : ""} Passe o rato num ponto para ver a publicação.`}</span>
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

/** Pílula do grau de confiança de um teste estatístico. */
export function VerdictPill({ v }: { v: Verdict }) {
  return <span className={`av-verdict ${v}`}>{VERDICT_LABEL[v]}</span>;
}

const TAIL = /\s*\(([^()]*?),?\s*(diferença confirmada|diferença provável|pode ser acaso|tendência confirmada|tendência provável)\)\.$/;
const TAIL_V: Record<string, Verdict> = { "diferença confirmada": "confirmado", "tendência confirmada": "confirmado", "diferença provável": "provavel", "tendência provável": "provavel", "pode ser acaso": "acaso" };

/** Uma frase da leitura automática: o grau de confiança no fim passa a pílula. */
export function ReadLine({ text }: { text: string }) {
  const m = text.match(TAIL);
  if (!m) return <>{text}</>;
  return <>{text.slice(0, m.index)}. <span className="av-n">{m[1].replace(/,\s*$/, "")}</span> <VerdictPill v={TAIL_V[m[2]]} /></>;
}

const tm = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;

/** O que os números confirmam: tendência e diferenças por formato e pilar, com o grau de confiança de cada uma. */
export function StatChecks({ trend, formats, pillars }: { trend: Trend | null; formats: GroupTest[]; pillars: GroupTest[] }) {
  const rows = [
    ...formats.map((g) => ({ kind: "Formato", ...g })),
    ...pillars.filter((g) => g.name !== "Sem pilar").map((g) => ({ kind: "Pilar", ...g })),
  ];
  const max = Math.max(2, ...rows.map((r) => r.ratio));
  return (
    <div className="av-checks">
      {trend && (
        <div className="av-check">
          <span className="av-k">Tendência</span>
          <span className="av-name">Interações por publicação</span>
          <b className={trend.verdict === "acaso" ? "flat" : trend.weekly >= 0 ? "up" : "down"}>{trend.weekly >= 0 ? "+" : "−"}{Math.abs(trend.weekly).toLocaleString("pt-PT", { maximumFractionDigits: 0 })}% por semana</b>
          <span className="av-n">{trend.n} publicações</span>
          <VerdictPill v={trend.verdict} />
        </div>
      )}
      {rows.map((r) => (
        <div key={r.kind + r.name} className="av-check">
          <span className="av-k">{r.kind}</span>
          <span className="av-name">{r.name}</span>
          <span className="av-bar" aria-hidden><i className="av-mid" style={{ left: `${(1 / max) * 100}%` }} /><i className={r.ratio >= 1 ? "up" : "down"} style={{ width: `${Math.min(100, (r.ratio / max) * 100)}%` }} /></span>
          <b>{tm(r.ratio)}</b>
          <span className="av-n">{r.n} publicações</span>
          <VerdictPill v={r.verdict} />
        </div>
      ))}
    </div>
  );
}
