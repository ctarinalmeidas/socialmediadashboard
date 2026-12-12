"use client";
import { useEffect, useMemo, useState } from "react";
import { Bookmark, Check, Lightbulb, Sparkles, Trash2, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { isLive } from "@/lib/api-client";
import { buildEvidence } from "@/lib/evidence";
import { uid } from "@/lib/format";
import { stratOf, themePoints } from "@/lib/strategy";
import type { AudienceSignal, Persona, Reach } from "@/lib/types";
import { ToolStatus } from "../tool-ui";
import { ReadComments, SIGNAL_KINDS, useComments, type CommentsData } from "../audience-signals";
import { NeedData, Quote, found, saveStrat, type StepProps } from "./shared";

type Where = Reach["where"][number];
type Seg = {
  name: string; age: string; role: "decide" | "segue" | "ambos"; job: string; needs: string; pains: string; objections: string; channels: string;
  quotes: { text: string; source: string }[]; confirmed: boolean; basis: string;
  priority: Reach["priority"]; priorityWhy: string; where: Omit<Where, "on">[]; hooks: string[]; proof: string;
};
type Out = { segments: Seg[]; unknowns: { question: string; how: string }[] };

const PRIO: { v: Reach["priority"]; label: string }[] = [{ v: "primario", label: "Primário" }, { v: "secundario", label: "Secundário" }, { v: "fora", label: "Fora por agora" }];
const KIND: Record<Where["kind"], string> = { pesquisa: "O que pesquisa", hashtag: "Hashtags de nicho", conta: "Contas que segue", comunidade: "Comunidades", local: "Sítios e eventos", formato: "O que consome" };
const INTENSITY: Record<string, number> = { queixa: 3, objecao: 3, duvida: 2, pedido: 2, elogio: 1 };

/**
 * 2 Público: encontrar o público e saber como chegar a ele.
 * Parte do que a auditoria viu; o Claude propõe segmentos com prova, a pessoa ordena-os
 * (primário, secundário, fora) e para cada um segue o caminho: quem é, o que o trava,
 * onde está, o que o faz parar e como se sabe que chegámos.
 */
export function Publico({ brand, save }: StepProps) {
  const { db, upsert, toast } = useStore();
  const st = stratOf(brand);
  const ev = useMemo(() => buildEvidence(db, brand), [db, brand]);
  const signals = brand.signals ?? [];
  const personas = (brand.personas ?? []).filter((p) => p.name);
  const reach = st.reach ?? {};
  const t = useTool<Out>("publico");
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<string>(personas[0]?.id ?? "");
  useEffect(() => setGone(new Set()), [t.data]);

  const own = db.competitors.find((c) => c.brand_id === brand.id && c.kind === "marca");
  const comments = useComments(brand.id);
  const hay = useMemo(() => db.competitor_posts.filter((p) => p.competitor_id === own?.id).map((p) => p.caption).join("\n") + "\n" + signals.map((s) => s.text).join("\n") + "\n" + (comments?.comments ?? []).map((c) => c.text).join("\n") + "\n" + (db.brand_intel.filter((i) => i.brand_id === brand.id).at(-1)?.summary ?? ""), [db, own, signals, comments, brand.id]);
  const points = useMemo(() => themePoints(db, brand), [db, brand]);
  const demand = points.filter((p) => p.demand > 0).sort((a, b) => b.demand - a.demand).slice(0, 6);

  const run = (fresh?: CommentsData) => {
    const seen = (st.audit?.audience ?? []).map((a) => `- ${a.segment}: ${a.evidence} (${a.source}${a.confirmed ? ", com prova" : ", hipótese"})`).join("\n");
    const cs = (fresh ?? comments)?.comments ?? [];
    const said = cs.length ? `## Comentários públicos reais (${cs.length}), tal e qual\n${cs.slice(0, 200).map((c) => `- [${c.platform}] ${c.text.replace(/\s+/g, " ").slice(0, 300)}`).join("\n")}\n\n` : "";
    t.run({ brand, evidence: (seen ? `## Públicos vistos na auditoria\n${seen}\n\n` : "") + said + ev.text });
  };

  // Com comentários recolhidos e ainda sem segmentos, o painel propõe-os sozinho (uma vez por sessão).
  useEffect(() => {
    const key = `smd-publico-auto-${brand.id}`;
    if (!isLive || personas.length || !comments?.comments.length || t.busy || t.data || sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comments, personas.length]);

  const accept = (s: Seg) => {
    const list = [...(brand.personas ?? [])];
    const i = list.findIndex((x) => x.name.trim().toLowerCase() === s.name.trim().toLowerCase());
    const id = i >= 0 ? list[i].id : uid("ps");
    const verified = s.quotes.filter((q) => found(q.text, hay));
    const p: Persona = {
      id, name: s.name, age: s.age, description: s.job, needs: s.needs, pains: s.pains, channels: s.channels, role: s.role, job: s.job,
      objections: s.objections, language: verified.map((q) => q.text).join("\n"), source: s.basis, evidence: s.confirmed && verified.length ? "confirmado" : "",
    };
    if (i >= 0) list[i] = p; else list.push(p);
    const r: Reach = { priority: s.priority, where: s.where.map((w) => ({ ...w, on: true })), hooks: s.hooks, proof: s.proof };
    save({ ...brand, personas: list, strat: { ...st, reach: { ...reach, [id]: r } } });
    setGone((g) => new Set(g).add(s.name));
    setSel(id);
    toast(`"${s.name}" guardado.`);
  };
  const setReach = (id: string, patch: Partial<Reach>) => {
    const cur: Reach = reach[id] ?? { priority: "secundario", where: [], hooks: [], proof: "" };
    saveStrat(brand, save, { reach: { ...reach, [id]: { ...cur, ...patch } } });
  };
  const remove = (id: string) => {
    const r = { ...reach }; delete r[id];
    save({ ...brand, personas: (brand.personas ?? []).filter((p) => p.id !== id), strat: { ...st, reach: r } });
  };
  const addSignals = (list: AudienceSignal[]) => save({ ...brand, signals: [...list, ...signals] });

  const proposals = (t.data?.segments ?? []).filter((s) => !gone.has(s.name));
  const cur = personas.find((p) => p.id === sel) ?? null;
  const curReach = cur ? reach[cur.id] : undefined;

  const toIdea = async (title: string, notes: string, format = "") => {
    await upsert("ideas", { id: uid("id"), brand_id: brand.id, title, source: "Equipa", pillar: "", format, link: "", notes, used: false, created_at: new Date().toISOString(), signal: "", stage: "ideia" });
    toast("Ideia criada no banco de ideias do calendário.");
  };
  const keepHook = (text: string, who: string) => {
    const hooks = st.hooks ?? [];
    if (hooks.some((h) => h.text === text)) return toast("Esse gancho já está guardado.");
    saveStrat(brand, save, { hooks: [{ id: uid("hk"), text, pattern: `para ${who}`, source: "Público", post_id: "", created_at: new Date().toISOString() }, ...hooks] });
    toast("Gancho guardado. Aparece no assistente de copy.");
  };

  return (
    <div className="col" style={{ gap: 18 }}>
      <section className="strat-block">
        <div className="strat-block-h">
          <h3>Quem a marca já atrai hoje</h3>
          <span className="spacer" />
          <button className="btn primary sm" onClick={() => run()} disabled={t.busy}><Sparkles /> {personas.length ? "Repetir a análise do público" : "Analisar o público"}</button>
        </div>
        {st.audit?.audience?.length ? (
          <div className="seen-grid">
            {st.audit.audience.map((a) => (
              <div key={a.segment} className="seen">
                <div className="row" style={{ gap: 6 }}><b className="small">{a.segment}</b><span className={`chip ${a.confirmed ? "t-sage" : "t-sand"}`}>{a.confirmed ? "com prova" : "hipótese"}</span></div>
                <span className="small muted">{a.evidence}</span>
                <span className="tiny faint">{a.source}</span>
              </div>
            ))}
          </div>
        ) : <NeedData text="A auditoria ainda não foi feita: é dela que sai quem o site e as publicações já atraem." />}
        <ToolStatus t={t} busyText="A cruzar a auditoria, os comentários e as publicações." />
      </section>

      <section className="strat-block">
        <div className="strat-block-h"><h3>Que públicos priorizar</h3><span className="tiny muted">Clica num segmento para ver como chegar a ele. As propostas novas aparecem a tracejado.</span></div>
        <div className="prio-board">
          {PRIO.map((col) => {
            const saved = personas.filter((p) => (reach[p.id]?.priority ?? "secundario") === col.v);
            const props = proposals.filter((s) => s.priority === col.v);
            return (
              <div key={col.v} className={`prio-col p-${col.v}`}>
                <span className="cmp-h">{col.label}</span>
                {saved.map((p) => (
                  <div key={p.id} className={`seg-card ${sel === p.id ? "on" : ""}`}>
                    <button className="seg-main" onClick={() => setSel(p.id)} aria-pressed={sel === p.id}>
                      <b className="small">{p.name}</b>
                      <span className="tiny muted">{p.job || p.description}</span>
                      <span className={`chip ${p.evidence === "confirmado" ? "t-sage" : "t-sand"}`}>{p.evidence === "confirmado" ? "com prova" : "hipótese"}</span>
                    </button>
                    <div className="seg-move" role="group" aria-label={`Mover ${p.name}`}>
                      {PRIO.filter((x) => x.v !== col.v).map((x) => <button key={x.v} className="btn ghost sm" onClick={() => setReach(p.id, { priority: x.v })}>{x.v === "primario" ? "Primário" : x.v === "secundario" ? "Secundário" : "Fora"}</button>)}
                      <button className="btn ghost sm icon-btn" aria-label={`Remover ${p.name}`} onClick={() => remove(p.id)}><Trash2 /></button>
                    </div>
                  </div>
                ))}
                {props.map((s) => (
                  <div key={s.name} className="seg-card proposed">
                    <b className="small">{s.name}</b>
                    <span className="tiny muted">{s.job}</span>
                    <span className="tiny"><b>Porquê aqui:</b> {s.priorityWhy}</span>
                    {s.quotes[0] && <span className="tiny">&ldquo;{s.quotes[0].text}&rdquo;</span>}
                    <span className={`chip ${s.confirmed ? "t-sage" : "t-sand"}`}>{s.confirmed ? "com prova" : "hipótese"}</span>
                    <div className="row" style={{ gap: 6 }}>
                      <button className="btn primary sm" onClick={() => accept(s)}><Check /> Aceitar</button>
                      <button className="btn sm" onClick={() => setGone((g) => new Set(g).add(s.name))}><X /> Descartar</button>
                    </div>
                  </div>
                ))}
                {!saved.length && !props.length && <span className="tiny faint">vazio</span>}
              </div>
            );
          })}
        </div>
      </section>

      {cur && (
        <section className="strat-block" aria-labelledby="chegar-h">
          <div className="strat-block-h"><h3 id="chegar-h">Como chegar a {cur.name}</h3></div>
          <ol className="reach-path">
            <li>
              <span className="rp-n">1</span>
              <div className="col" style={{ gap: 4 }}>
                <b className="small">Quem é e o que tenta conseguir</b>
                <span className="small">{cur.job || cur.description || "–"}{cur.age ? ` · ${cur.age}` : ""}</span>
              </div>
            </li>
            <li>
              <span className="rp-n">2</span>
              <div className="col" style={{ gap: 6 }}>
                <b className="small">O que quer e o que o trava</b>
                <div className="reach-3">
                  <span className="small"><span className="tiny muted">Quer</span><br />{cur.needs || "–"}</span>
                  <span className="small"><span className="tiny muted">Dói</span><br />{cur.pains || "–"}</span>
                  <span className="small"><span className="tiny muted">Hesita porque</span><br />{cur.objections || "–"}</span>
                </div>
                {cur.language && <div className="col" style={{ gap: 4 }}>{cur.language.split("\n").filter(Boolean).slice(0, 3).map((q) => <Quote key={q} text={q} source={cur.source || "evidência"} ok={found(q, hay)} />)}</div>}
              </div>
            </li>
            <li>
              <span className="rp-n">3</span>
              <div className="col" style={{ gap: 6 }}>
                <b className="small">Onde está</b>
                <span className="tiny muted">Marca os que a marca vai usar. A lâmpada cria uma ideia no calendário.</span>
                {curReach?.where.length ? (
                  <div className="where-grid">
                    {(Object.keys(KIND) as Where["kind"][]).filter((k) => curReach.where.some((w) => w.kind === k)).map((k) => (
                      <div key={k} className="col" style={{ gap: 4 }}>
                        <span className="tiny muted">{KIND[k]}</span>
                        {curReach.where.filter((w) => w.kind === k).map((w) => {
                          const i = curReach.where.indexOf(w);
                          return (
                            <div key={w.value} className={`where ${w.on ? "on" : ""}`}>
                              <button aria-pressed={!!w.on} onClick={() => setReach(cur.id, { where: curReach.where.map((x, j) => (j === i ? { ...x, on: !x.on } : x)) })}>
                                <span className="where-box" aria-hidden>{w.on && <Check size={11} />}</span>
                                <span className="col" style={{ gap: 1, textAlign: "left" }}><b className="small">{w.value}</b><span className="tiny muted">{w.why}</span></span>
                              </button>
                              {(k === "formato" || k === "pesquisa") && <button className="btn ghost sm icon-btn" aria-label={`Criar ideia a partir de ${w.value}`} onClick={() => toIdea(k === "pesquisa" ? `Responder a: ${w.value}` : `${w.value} para ${cur.name}`, w.why)}><Lightbulb /></button>}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                ) : <span className="tiny faint">Utilize "Analisar o público" para identificar onde está este segmento.</span>}
              </div>
            </li>
            <li>
              <span className="rp-n">4</span>
              <div className="col" style={{ gap: 6 }}>
                <b className="small">O que o faz parar</b>
                {curReach?.hooks.length ? curReach.hooks.map((h) => {
                  const kept = (st.hooks ?? []).some((x) => x.text === h);
                  return (
                    <div key={h} className="hook-row">
                      <span className="small">&ldquo;{h}&rdquo;</span>
                      <button className="btn ghost sm" onClick={() => keepHook(h, cur.name)} disabled={kept}><Bookmark /> {kept ? "Guardado" : "Guardar"}</button>
                    </div>
                  );
                }) : <span className="tiny faint">Sem ganchos ainda.</span>}
              </div>
            </li>
            <li>
              <span className="rp-n">5</span>
              <div className="col" style={{ gap: 4 }}>
                <b className="small">Como sabemos que chegámos</b>
                <span className="small">{curReach?.proof || "–"}</span>
              </div>
            </li>
          </ol>
        </section>
      )}

      {t.data?.unknowns?.length ? (
        <section className="strat-block">
          <div className="strat-block-h"><h3>O que falta saber</h3></div>
          <ul className="unknowns">
            {t.data.unknowns.map((u) => (
              <li key={u.question}>
                <div className="col" style={{ gap: 2 }}><b className="small">{u.question}</b><span className="small muted">{u.how}</span></div>
                <button className="btn ghost sm" onClick={() => toIdea(`Perguntar: ${u.question}`, u.how, "Stories")}><Lightbulb /> Criar ideia</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="strat-block">
        <div className="strat-block-h"><h3>Comentários reais do público</h3><span className="tiny muted">Frases reais, por frequência e intensidade (queixas e objeções pesam mais).</span></div>
        {signals.length > 0 ? (
          <div className="grid g2" style={{ gap: 18, alignItems: "start" }}>
            <ol className="quote-list">
              {signals.slice().sort((a, b) => b.count * (INTENSITY[b.kind] ?? 1) - a.count * (INTENSITY[a.kind] ?? 1)).slice(0, 6).map((s) => (
                <li key={s.id}><span className="small">&ldquo;{s.text}&rdquo;</span><span className="tiny muted">{SIGNAL_KINDS.find((k) => k.v === s.kind)?.label.slice(0, -1)} · {s.count}× · {s.source}</span></li>
              ))}
            </ol>
            {demand.length > 0 && (
              <div className="col" style={{ gap: 6 }}>
                <b className="small">Temas que o público pede</b>
                <div className="row wrap" style={{ gap: 6 }}>{demand.map((p) => <span key={p.theme.name} className="chip t-peach">{p.theme.name} · {p.demand}</span>)}</div>
              </div>
            )}
          </div>
        ) : <span className="tiny faint">Sem sinais guardados. Recolha os comentários abaixo: o painel separa-os em sinais e propõe os segmentos do público a partir deles.</span>}
        <ReadComments brand={brand} onAdd={addSignals} onCollected={(c) => { if (c.comments.length) run(c); }} />
      </section>
    </div>
  );
}
