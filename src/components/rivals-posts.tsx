"use client";
/**
 * Concorrentes > Orgânico > "Análise das publicações" (Cat, 20/12): o que faz render as publicações da concorrência,
 * medido em cada publicação face ao habitual da própria conta. Em cima o que rende mais e menos (com confiança),
 * ao lado quanto a marca faz o mesmo; no meio o mapa por dimensão; em baixo como publica cada concorrente.
 * Contas lógicas em `src/lib/post-analysis.ts`. Sem amostra suficiente, só o lugar reservado.
 */
import { useCallback, useMemo } from "react";
import { analysePosts, brandGap, DIMS, type Finding } from "@/lib/post-analysis";
import { VERDICT_LABEL } from "@/lib/stats";
import { activeKw } from "@/lib/keywords-shared";
import { fmt } from "@/lib/metrics";
import { interactions } from "@/lib/outliers";
import { nicheStems } from "@/lib/radar-shared";
import type { Brand, Competitor, CompetitorPost } from "@/lib/types";
import { Media } from "./ui";
import { Placeholder } from "./analytics";

const times = (r: number) => `×${r.toLocaleString("pt-PT", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); if (!s.length) return 0; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const FORMAT_PT: Record<string, string> = { Video: "Vídeo", Reel: "Vídeo", Image: "Imagem", Sidecar: "Carrossel" };
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const top = (xs: string[]) => { const m = new Map<string, number>(); xs.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]; };

function FindingCard({ f, brand, onPost, good }: { f: Finding; brand: Brand; onPost: (id: string) => void; good: boolean }) {
  return (
    <article className={`pa-card ${good ? "up" : "down"}`}>
      <div className="row" style={{ gap: 8, alignItems: "baseline" }}>
        <span className="tiny muted">{f.dim} · {f.n} publicações</span>
        <span className="spacer" />
        <span className={`chip tiny ${f.verdict === "confirmado" ? "t-sage" : "t-peach"}`}>{VERDICT_LABEL[f.verdict]}</span>
      </div>
      <div className="row" style={{ gap: 10, alignItems: "baseline" }}>
        <b className="pa-group">{f.group}</b>
        <span className="spacer" />
        <b className="pa-x">{times(f.ratio)}</b>
      </div>
      <div className="pa-share" aria-label={`Concorrentes ${pct(f.shareRivals)}${f.shareBrand != null ? `, ${brand.name} ${pct(f.shareBrand)}` : ""}`}>
        <span className="tiny">Concorrentes</span><span className="pa-track"><i style={{ width: pct(f.shareRivals) }} /></span><span className="tiny">{pct(f.shareRivals)}</span>
        {f.shareBrand != null && <><span className="tiny">{brand.name}</span><span className="pa-track me"><i style={{ width: pct(f.shareBrand) }} /></span><span className="tiny">{pct(f.shareBrand)}</span></>}
      </div>
      {f.shareBrand != null && <span className="tiny">{brandGap(f, brand.name)}</span>}
      {good && f.examples.length > 0 && (
        <div className="pa-ex">
          {f.examples.map((x) => (
            <button key={x.post.id} onClick={() => onPost(x.post.id)} aria-label="Ver a publicação em detalhe">
              <Media url={x.post.media_url} seed={x.post.id} className="pa-thumb"><span className="rv-x">{times(x.ratio)}</span></Media>
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

export function RivalsPostAnalysis({ brand, rivals, accounts, self, since, until, onPost }: {
  brand: Brand; rivals: CompetitorPost[]; accounts: Competitor[]; self: CompetitorPost[]; since: number; until: number; onPost: (id: string) => void;
}) {
  const inRange = useCallback((p: CompetitorPost) => { const t = Date.parse(p.posted_at); return t >= since && t <= until; }, [since, until]);
  const words = useMemo(() => activeKw(brand, ["nucleo", "nicho"], 40), [brand]);
  const a = useMemo(() => analysePosts(rivals, self, words, inRange), [rivals, self, words, inRange]);
  const stems = useMemo(() => nicheStems(words), [words]);

  // Como publica cada concorrente, no período.
  const rows = accounts.filter((c) => c.kind !== "marca").map((c) => {
    const ps = rivals.filter((p) => p.competitor_id === c.id && inRange(p));
    if (!ps.length) return null;
    const first = ps.map((p) => (p.caption.split("\n").find((l) => l.trim()) ?? "").trim());
    const product = stems.length ? ps.filter((p) => { const t = fold(p.caption).replace(/[^a-z0-9]/g, ""); return stems.some((s) => t.includes(s)); }).length / ps.length : null;
    const cta = ps.filter((p) => /\b(comenta|partilha|guarda|marca (um|uma|quem)|link na bio|encomenda|compra|visita|reserva)\b/.test(fold(p.caption))).length / ps.length;
    const f = top(ps.map((p) => FORMAT_PT[p.media_type] ?? p.media_type));
    const best = [...ps].sort((x, y) => interactions(y) - interactions(x))[0];
    return {
      c, n: ps.length, med: median(ps.map(interactions)), format: f ? `${f[0]} (${pct(f[1] / ps.length)})` : "–",
      cap: median(ps.map((p) => p.caption.trim().length)), q: first.filter((l) => l.includes("?")).length / ps.length, cta, product, best,
    };
  }).filter(Boolean) as { c: Competitor; n: number; med: number; format: string; cap: number; q: number; cta: number; product: number | null; best: CompetitorPost }[];

  const byDim = DIMS.map((d) => ({ d, list: a.findings.filter((f) => f.dim === d).sort((x, y) => y.ratio - x.ratio) })).filter((x) => x.list.length >= 2);
  const maxR = Math.max(2, ...a.findings.map((f) => f.ratio));

  return (
    <div className="card pad col" style={{ gap: 16 }}>
      <div className="section-title">
        <h2>Análise das publicações</h2>
        <span className="tiny muted">{a.n} publicações dos concorrentes no período, cada uma face ao habitual da própria conta</span>
      </div>
      {a.n < 12 ? <Placeholder kind="tiles" note="Aparece com pelo menos 12 publicações de concorrentes com 6 ou mais publicações recolhidas" /> : (
        <>
          <div className="grid g2" style={{ gap: 14 }}>
            <div className="col" style={{ gap: 10 }}>
              <b className="small">O que rende acima do habitual</b>
              {a.works.length ? a.works.slice(0, 3).map((f) => <FindingCard key={f.dim + f.group} f={f} brand={brand} onPost={onPost} good />) : <p className="small muted" style={{ margin: 0 }}>Nenhum padrão com diferença clara neste período.</p>}
            </div>
            <div className="col" style={{ gap: 10 }}>
              <b className="small">O que rende abaixo do habitual</b>
              {a.weak.length ? a.weak.slice(0, 3).map((f) => <FindingCard key={f.dim + f.group} f={f} brand={brand} onPost={onPost} good={false} />) : <p className="small muted" style={{ margin: 0 }}>Nenhum padrão com diferença clara neste período.</p>}
            </div>
          </div>

          <div className="pa-map">
            {byDim.map(({ d, list }) => (
              <div key={d} className="pa-dim">
                <b className="small">{d}</b>
                {list.map((f) => (
                  <div key={f.group} className="pa-row" title={`${f.group}: ${times(f.ratio)} o habitual, ${f.n} publicações (${VERDICT_LABEL[f.verdict]})`}>
                    <span className="tiny pa-lbl">{f.group}</span>
                    <span className="pa-bar"><i className={f.ratio >= 1 ? "up" : "down"} style={{ width: `${Math.min(100, (f.ratio / maxR) * 100)}%` }} /><em style={{ left: `${(1 / maxR) * 100}%` }} aria-hidden /></span>
                    <span className="tiny pa-val">{times(f.ratio)} <span className="muted">· {f.n}</span></span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <span className="tiny muted">A linha vertical marca o habitual (×1,0). O número a seguir é a quantidade de publicações. Diferenças marcadas como &quot;Pode ser acaso&quot; não entram nos cartões de cima.</span>
        </>
      )}

      {rows.length > 0 && (
        <div className="col" style={{ gap: 8 }}>
          <b className="small">Como publica cada concorrente</b>
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead><tr><th>Concorrente</th><th>Publicações</th><th>Interações (mediana)</th><th>Formato mais usado</th><th>Legenda (mediana)</th><th>Abre com pergunta</th><th>Chamada à ação</th>{stems.length > 0 && <th>Fala do produto</th>}<th>Melhor publicação</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.c.id}>
                    <th>{r.c.name}</th><td>{r.n}</td><td>{fmt(Math.round(r.med))}</td><td>{r.format}</td><td>{fmt(Math.round(r.cap))} caracteres</td><td>{pct(r.q)}</td><td>{pct(r.cta)}</td>
                    {stems.length > 0 && <td>{r.product == null ? "–" : pct(r.product)}</td>}
                    <td><button className="pa-best" onClick={() => onPost(r.best.id)} aria-label={`Ver a melhor publicação de ${r.c.name}`}><Media url={r.best.media_url} seed={r.best.id} className="pa-thumb sm" /><span className="tiny">{fmt(interactions(r.best))}</span></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
