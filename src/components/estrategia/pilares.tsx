"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, Plus, Scale } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { buildEvidence } from "@/lib/evidence";
import { pillarHealth, stratOf, themePoints, HEALTH } from "@/lib/strategy";
import { addPillar, dropPillar } from "@/lib/builder";
import type { PillarDetail, StrategySnapshot } from "@/lib/types";
import { ToolStatus } from "../tool-ui";
import { NeedData, pc, x1, type StepProps } from "./shared";
import { scorePosts } from "@/lib/outliers";

const clip = (s: string, n: number) => (s || "").replace(/\s+/g, " ").trim().slice(0, n);

export const RING = ["#48484a", "#7c7c80", "#a1a1a6", "#c3c3c8", "#dedee3"];

/** Anel com a divisão dos pilares. */
export function PillarRing({ items, size = 150 }: { items: { name: string; share: number }[]; size?: number }) {
  const total = items.reduce((a, i) => a + i.share, 0);
  let acc = 0;
  return (
    <svg width={size} height={size} viewBox="0 0 42 42" role="img" aria-label={`Divisão dos pilares: ${items.map((i) => `${i.name} ${i.share}%`).join(", ")}`}>
      <circle cx="21" cy="21" r="15.9" fill="none" stroke="rgba(118,118,128,.12)" strokeWidth="6" />
      {items.map((it, i) => {
        const el = <circle key={it.name} cx="21" cy="21" r="15.9" fill="none" stroke={RING[i % RING.length]} strokeWidth="6" strokeDasharray={`${it.share} ${100 - it.share}`} strokeDashoffset={25 - acc} />;
        acc += it.share;
        return el;
      })}
      {size >= 80 && <text x="21" y="22.6" textAnchor="middle" fontSize="5" fontWeight="600" fill={total === 100 ? "#1d1d1f" : "#a2303f"}>{total}%</text>}
    </svg>
  );
}

type PillarIn = { name: string; description: string; share: number; intent: string; segment: string; formats: string; examples: string[]; why: string; theme: string; keep: boolean };
type Option = { name: string; logic: string; risk: string; pillars: PillarIn[] };
type PillarMapData = {
  current: { name: string; subthemes: { name: string; posts: number }[] }[];
  rivals: { account: string; pillars: { name: string; share: number }[] }[];
  expand: { name: string; why: string; source: string; subthemes: string[] }[];
};
type Out = { diagnosis: string; map?: PillarMapData; options: Option[] };

/**
 * 4 Pilares: primeiro os pilares de hoje, medidos nas publicações reais (o que rende e o que não);
 * depois três caminhos alternativos (afinar o que existe, responder ao público, ocupar o espaço livre)
 * lado a lado; escolhe-se um, ou mistura-se, e acerta-se a divisão no anel.
 */
export function Pilares({ brand, save, after, draft, onDraft }: StepProps & { /** No construtor, a divisão é a do rascunho e guarda-se com a versão. */ draft?: StrategySnapshot["pillars"]; onDraft?: (p: StrategySnapshot["pillars"]) => void }) {
  const { db, toast } = useStore();
  const ev = useMemo(() => buildEvidence(db, brand), [db, brand]);
  const points = useMemo(() => themePoints(db, brand), [db, brand]);
  const health = useMemo(() => pillarHealth(brand, db.posts), [brand, db.posts]);
  const st = stratOf(brand);

  // Pilares de hoje, medidos nas publicações públicas da marca (agrupadas na auditoria).
  const scored = useMemo(() => new Map(scorePosts(db.competitor_posts.filter((p) => p.brand_id === brand.id)).map((x) => [x.post.id, x])), [db.competitor_posts, brand.id]);
  const nowRows = (st.audit?.pillars ?? []).map((p) => {
    const list = p.posts.map((i) => scored.get(i)).filter(Boolean) as NonNullable<ReturnType<typeof scored.get>>[];
    const ratios = list.map((x) => x.ratio).filter((r) => r > 0).sort((a, b) => a - b);
    const med = ratios.length ? ratios[Math.floor(ratios.length / 2)] : null;
    const best = list.slice().sort((a, b) => b.ratio - a.ratio)[0];
    return { ...p, n: list.length, med, best };
  });
  const totalNow = nowRows.reduce((a, r) => a + r.n, 0);
  const verdictOf = (r: (typeof nowRows)[number]) => r.n < 3 || r.med === null ? { l: "Pouco testado", c: "t-sand" } : r.med >= 1.2 ? { l: "Funciona", c: "t-sage" } : r.med <= 0.8 ? { l: "Não funciona", c: "t-rose" } : { l: "Na média", c: "" };

  const [own, setChosen] = useState<Record<string, number>>({});
  const chosen = draft ? Object.fromEntries(draft.map((p) => [p.name, p.share ?? 0])) : own;
  const [src, setSrc] = useState<Record<string, PillarIn>>({});
  useEffect(() => { setChosen(Object.fromEntries(brand.pillars.map((n) => [n, brand.pillar_details.find((d) => d.name === n)?.share ?? Math.round(100 / Math.max(brand.pillars.length, 1))]))); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [brand.id, brand.pillars.join("|")]);
  const names = Object.keys(chosen);
  const total = names.reduce((a, n) => a + chosen[n], 0);
  const dirty = names.join("|") !== brand.pillars.join("|") || names.some((n) => (brand.pillar_details.find((d) => d.name === n)?.share ?? null) !== chosen[n]);

  const detail = (p: PillarIn) => ({ description: p.description, examples: p.examples.join("\n") });
  const follow = (o: Option) => {
    if (onDraft) {
      const pick = o.pillars.slice(0, 5), tot = pick.reduce((a, p) => a + p.share, 0) || 1, shares = pick.map((p) => Math.round((p.share / tot) * 100));
      shares[0] += 100 - shares.reduce((a, b) => a + b, 0);
      onDraft(pick.map((p, i) => ({ name: p.name, share: shares[i], ...detail(p) })));
      toast(`Proposta “${o.name}” no rascunho. Falta guardar a versão.`);
      return;
    }
    setChosen(Object.fromEntries(o.pillars.slice(0, 5).map((p) => [p.name, p.share])));
    setSrc((s) => ({ ...s, ...Object.fromEntries(o.pillars.map((p) => [p.name, p])) }));
    toast(`Caminho "${o.name}" na divisão. Ajusta e guarda.`);
  };
  const togglePillar = (p: PillarIn) => {
    if (onDraft && draft) {
      if (p.name in chosen) return onDraft(dropPillar(draft, p.name));
      if (draft.length >= 5) return toast("Máximo de 5 pilares.");
      return onDraft(addPillar(draft, p.name, p.share || 15, detail(p)));
    }
    const n = { ...chosen };
    if (p.name in n) delete n[p.name];
    else { if (Object.keys(n).length >= 5) return toast("Máximo de 5 pilares."); n[p.name] = p.share || 15; setSrc((s) => ({ ...s, [p.name]: p })); }
    setChosen(n);
  };
  const balance = () => {
    if (!total) return;
    const k = Object.keys(chosen);
    const scaled = k.map((n) => Math.round((chosen[n] / total) * 100));
    scaled[0] += 100 - scaled.reduce((a, b) => a + b, 0);
    setChosen(Object.fromEntries(k.map((n, i) => [n, scaled[i]])));
  };
  const apply = () => {
    const details: PillarDetail[] = names.map((n) => {
      const c = src[n];
      const old = brand.pillar_details.find((d) => d.name === n);
      return { name: n, description: c?.description || old?.description || "", share: chosen[n], examples: (c?.examples ?? []).join("\n") || old?.examples || "" };
    });
    save({ ...brand, pillars: names, pillar_details: details });
    toast("Pilares guardados. O plano do mês e a Analítica já os usam.");
  };
  const body = () => {
    if (!nowRows.length && !brand.pillars.length && !ev.counts.public) return null;
    const stance = st.stance ?? {};
    const themes = points.map((p) => `${p.theme.name} · ${pc(p.mine)} · ${pc(p.rivals)} · ${x1(p.response)} · ${p.demand} · ${stance[p.theme.name] || "-"}`).join("\n");
    const current = nowRows.length
      ? nowRows.map((r) => `${r.name} · ${r.n} · ${totalNow ? Math.round((r.n / totalNow) * 100) : 0}% · ${x1(r.med)}`).join("\n")
      : brand.pillars.map((n) => { const h = health.find((x) => x.name === n); return `${n} · ? · ${h?.plannedShare != null ? Math.round(h.plannedShare) : "?"}% · ${x1(h?.result ?? null)}`; }).join("\n");
    return { brand, evidence: ev.text, current, themes };
  };
  const t = useTool<Out>("pilares", { brandId: brand.id, auto: body, after });

  return (
    <div className="col" style={{ gap: 18 }}>
      <ToolStatus t={t} busyText="A desenhar o mapa de pilares: os de hoje, os subtemas, os dos concorrentes e os que vale a pena testar." />
      {(nowRows.length > 0 || t.data?.map) && (
        <section className="strat-block">
          <div className="strat-block-h"><h3>Mapa de pilares</h3><span className="spacer" />
            <span className="legend-dot"><i style={{ background: "#8e8e93" }} /> Rende acima da média</span>
            <span className="legend-dot"><i style={{ background: "#d1d1d6" }} /> Na média ou pouco testado</span>
            <span className="legend-dot"><i style={{ background: "#ececef" }} /> Rende abaixo</span>
            <span className="legend-dot"><i className="dashed" /> Por expandir</span>
          </div>
          <PillarMap brand={brand.name} logo={brand.logo_url} rows={nowRows.map((r) => ({ name: r.name, n: r.n, share: totalNow ? r.n / totalNow : 0, tone: verdictOf(r).c }))} map={t.data?.map} />
          {t.data?.diagnosis && <p className="small diag" style={{ margin: 0 }}>{t.data.diagnosis}</p>}
        </section>
      )}
      {(t.data?.map?.rivals ?? []).length > 0 && (
        <section className="strat-block">
          <div className="strat-block-h"><h3>Pilares dos concorrentes</h3><span className="tiny muted">Percentagem aproximada das publicações de cada conta. A cor cheia marca os pilares parecidos com os da marca.</span></div>
          <RivalPillars rivals={t.data!.map!.rivals} mine={nowRows.map((r) => r.name)} />
        </section>
      )}
      <section className="strat-block">
        <div className="strat-block-h"><h3>Pilares atuais e como rendem</h3><span className="tiny muted">Os temas que a marca já publica, agrupados na auditoria e medidos face à mediana da própria conta.</span></div>
        {nowRows.length ? (
          <div className="table-scroll">
            <table className="strat-table now-table">
              <thead><tr><th>Pilar</th><th>Publicações</th><th>Peso</th><th>Resposta</th><th></th><th>Melhor publicação</th></tr></thead>
              <tbody>
                {nowRows.map((r) => {
                  const v = verdictOf(r);
                  return (
                    <tr key={r.name}>
                      <td><b>{r.name}</b><br /><span className="tiny muted">{r.description}</span></td>
                      <td>{r.n}</td>
                      <td><span className="share-bar"><i style={{ width: `${totalNow ? (r.n / totalNow) * 100 : 0}%` }} /></span> {totalNow ? Math.round((r.n / totalNow) * 100) : 0}%</td>
                      <td><b>{x1(r.med)}</b></td>
                      <td><span className={`chip ${v.c}`}>{v.l}</span></td>
                      <td className="small">{r.best ? <a className="linklike" href={r.best.post.url || undefined} target="_blank" rel="noreferrer">{clip(r.best.post.caption, 60) || "(sem legenda)"} · {x1(r.best.ratio)}</a> : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <NeedData text="Os pilares de hoje saem da auditoria, que agrupa as publicações reais da marca por tema e mede cada grupo." />}
      </section>

      <section className="strat-block">
        <div className="strat-block-h">
          <h3>Três propostas de pilares</h3>
          <span className="tiny muted">Afinar o que existe, responder ao público, ou ocupar o espaço que os concorrentes deixam.</span>
        </div>
        {t.data?.options?.length ? (
          <div className="path-grid">
            {t.data.options.map((o) => (
              <article key={o.name} className="path">
                <div className="row" style={{ gap: 10, alignItems: "flex-start" }}>
                  <PillarRing items={o.pillars.map((p) => ({ name: p.name, share: p.share }))} size={64} />
                  <div className="col" style={{ gap: 2, minWidth: 0 }}><b>{o.name}</b><span className="tiny muted">{o.logic}</span></div>
                </div>
                <ul className="path-pillars">
                  {o.pillars.map((p, i) => {
                    const on = p.name in chosen;
                    return (
                      <li key={p.name}>
                        <button className={`path-p ${on ? "on" : ""}`} aria-pressed={on} onClick={() => togglePillar(p)} title={on ? "Tirar da divisão" : "Juntar à divisão"}>
                          <span className="sw" style={{ background: RING[i % RING.length] }} aria-hidden />
                          <span className="col" style={{ gap: 1, minWidth: 0, textAlign: "left" }}>
                            <span className="small"><b>{p.name}</b> {p.share}%{p.keep && <span className="tiny muted"> · atual</span>}</span>
                            <span className="tiny muted">{p.why}</span>
                          </span>
                          <span className="cand-mark" aria-hidden>{on ? <Check size={13} /> : <Plus size={13} />}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <span className="tiny"><b>Risco:</b> {o.risk}</span>
                <button className="btn sm" style={{ marginTop: "auto" }} onClick={() => follow(o)}>Adotar esta proposta</button>
              </article>
            ))}
          </div>
        ) : !t.busy && <span className="tiny faint">Sem propostas: faltam publicações da marca para medir.</span>}
      </section>

      {!draft && names.length > 0 && (
        <section className="strat-block">
          <div className="strat-block-h"><h3>Peso de cada pilar</h3><span className="tiny muted">O total tem de dar 100%.</span><span className="spacer" /><button className="btn sm" onClick={balance} disabled={total === 100}><Scale /> Acertar para 100%</button><button className="btn primary sm" onClick={apply} disabled={!dirty || total !== 100}><Check /> Guardar pilares</button></div>
          <div className="ring-row">
            <PillarRing items={names.map((n) => ({ name: n, share: chosen[n] }))} />
            <div className="col" style={{ gap: 10, flex: 1, minWidth: 0 }}>
              {names.map((n, i) => {
                const h = health.find((x) => x.name === n);
                return (
                  <div key={n} className="share-row">
                    <span className="sw" style={{ background: RING[i % RING.length] }} aria-hidden />
                    <span className="small share-name">{n}</span>
                    <input type="range" min={0} max={60} value={chosen[n]} onChange={(e) => setChosen({ ...chosen, [n]: Number(e.target.value) })} aria-label={`Percentagem de ${n}`} />
                    <b className="small">{chosen[n]}%</b>
                    <span className="tiny muted share-now">{h?.plannedShare != null ? `no calendário: ${Math.round(h.plannedShare)}%` : "sem plano"}</span>
                    {h && h.state !== "sem-dados" ? <span className={`chip ${HEALTH[h.state].tone}`}>{HEALTH[h.state].label}</span> : <span />}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}


const TONE_BG: Record<string, string> = { "t-sage": "#8e8e93", "t-rose": "#ececef", "t-sand": "#d1d1d6", "": "#d1d1d6" };
const SRC: Record<string, string> = { concorrentes: "Concorrentes", publico: "Público", tendencias: "Tendências", marca: "Marca" };

/**
 * Mapa radial: a marca ao centro, os pilares de hoje à volta (tamanho = peso nas publicações,
 * cor = como rendem) com os subtemas por fora, e a tracejado os pilares que vale a pena testar.
 */
function PillarMap({ brand, logo, rows, map }: { brand: string; logo: string; rows: { name: string; n: number; share: number; tone: string }[]; map?: PillarMapData }) {
  const subOf = (name: string) => map?.current.find((c) => c.name.toLowerCase() === name.toLowerCase())?.subthemes ?? [];
  const nodes = [
    ...rows.map((r) => ({ kind: "now" as const, name: r.name, size: 64 + Math.sqrt(r.share) * 70, bg: TONE_BG[r.tone] ?? "#d1d1d6", meta: `${r.n} pub. · ${Math.round(r.share * 100)}%`, subs: subOf(r.name).slice(0, 3).map((x) => `${x.name}${x.posts ? ` · ${x.posts}` : ""}`), why: "" })),
    ...(map?.expand ?? []).slice(0, 3).map((e) => ({ kind: "new" as const, name: e.name, size: 92, bg: "transparent", meta: SRC[e.source] ?? "", subs: e.subthemes.slice(0, 2), why: e.why })),
  ];
  const [sel, setSel] = useState("");
  const N = Math.max(nodes.length, 1);
  const cur = nodes.find((x) => x.name === sel);
  return (
    <div className={`pmap-wrap ${cur ? "with-side" : ""}`}>
      <div className="pmap" role="group" aria-label="Mapa de pilares">
        <svg className="pmap-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {nodes.map((nd, i) => {
            const a = -Math.PI / 2 + (i / N) * Math.PI * 2;
            const x = 50 + Math.cos(a) * 27, y = 50 + Math.sin(a) * 30;
            return (
              <g key={nd.name}>
                <line x1="50" y1="50" x2={x} y2={y} className={nd.kind === "new" ? "dash" : ""} />
                {nd.subs.map((_, j) => {
                  const b = a + (j - (nd.subs.length - 1) / 2) * (0.5 / Math.max(1, N / 4));
                  return <line key={j} x1={x} y1={y} x2={50 + Math.cos(b) * 43} y2={50 + Math.sin(b) * 44} className="thin" />;
                })}
              </g>
            );
          })}
        </svg>
        <div className="pmap-core" style={{ left: "50%", top: "50%" }}>
          {logo ? <img src={logo} alt="" referrerPolicy="no-referrer" /> : <span>{brand.slice(0, 1)}</span>}
          <b className="tiny">{brand}</b>
        </div>
        {nodes.map((nd, i) => {
          const a = -Math.PI / 2 + (i / N) * Math.PI * 2;
          const x = 50 + Math.cos(a) * 27, y = 50 + Math.sin(a) * 30;
          return (
            <div key={nd.name}>
              <button className={`pmap-node ${nd.kind} ${sel === nd.name ? "on" : ""}`} style={{ left: `${x}%`, top: `${y}%`, width: nd.size, height: nd.size, background: nd.bg }} aria-pressed={sel === nd.name} onClick={() => setSel(sel === nd.name ? "" : nd.name)}>
                <b>{nd.name}</b><span>{nd.meta}</span>
              </button>
              {nd.subs.map((sub, j) => {
                const b = a + (j - (nd.subs.length - 1) / 2) * (0.5 / Math.max(1, N / 4));
                return <span key={sub} className={`pmap-sub ${nd.kind}`} style={{ left: `${Math.max(9, Math.min(91, 50 + Math.cos(b) * 43))}%`, top: `${Math.max(5, Math.min(95, 50 + Math.sin(b) * 44))}%` }}>{sub}</span>;
              })}
            </div>
          );
        })}
      </div>
      {cur && (
        <div className="pmap-side rise">
          <b>{cur.name}</b>
          <span className="tiny muted">{cur.kind === "new" ? `Por expandir · sugerido por ${cur.meta.toLowerCase() || "evidência"}` : cur.meta}</span>
          {cur.why && <span className="small">{cur.why}</span>}
          {cur.subs.length > 0 && <div className="row wrap" style={{ gap: 4 }}>{cur.subs.map((x) => <span key={x} className="chip">{x}</span>)}</div>}
        </div>
      )}
      <ul className="pmap-list">
        {nodes.map((nd) => <li key={nd.name}><i style={{ background: nd.bg }} className={nd.kind} /><b className="small">{nd.name}</b> <span className="tiny muted">{nd.meta}{nd.subs.length ? ` · ${nd.subs.join(", ")}` : ""}</span></li>)}
      </ul>
    </div>
  );
}

/** Uma barra por concorrente, com os pilares dele; os que coincidem com os da marca ficam realçados. */
function RivalPillars({ rivals, mine }: { rivals: PillarMapData["rivals"]; mine: string[] }) {
  const low = mine.map((m) => m.toLowerCase());
  const same = (n: string) => low.some((m) => m.includes(n.toLowerCase().split(" ")[0]) || n.toLowerCase().includes(m.split(" ")[0]));
  return (
    <div className="rp-list">
      {rivals.map((r) => {
        const tot = r.pillars.reduce((a, p) => a + p.share, 0) || 1;
        return (
          <div key={r.account} className="rp-row">
            <b className="small rp-name">{r.account}</b>
            <div className="rp-bar">
              {r.pillars.map((p, i) => (
                <span key={p.name} className={same(p.name) ? "same" : ""} style={{ width: `${(p.share / tot) * 100}%`, background: RING[(i + 1) % RING.length] }} title={`${p.name}: ${p.share}%`}>
                  <span className="rp-l">{p.name}</span><span className="rp-v">{p.share}%</span>
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
