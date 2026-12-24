"use client";
/** Peças do construtor da estratégia: divisão dos pilares, quadros de arrastar e a coluna com o que os dados sugerem. Contas em `lib/builder.ts`. */
import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Plus, RotateCcw, X } from "lucide-react";
import type { BoardItem, StrategySnapshot, StrategyVersion } from "@/lib/types";
import { addPillar, dropPillar, LANE_LABEL, setLane, type BoardStat, type Hint, type PillarRow } from "@/lib/builder";
import { useDrag } from "@/lib/use-drag";
import { x1 } from "./shared";

const MIN = 5, MAX_PILLARS = 5;
const pct = (n: number | null) => (n === null ? "–" : `${Math.round(n)}%`);

/** Barra com o peso de cada pilar: arrastam-se os separadores; o teclado muda ponto a ponto. */
export function PillarBar({ list, onChange }: { list: StrategySnapshot["pillars"]; onChange: (l: StrategySnapshot["pillars"]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [hold, setHold] = useState(-1);
  /** Move o separador entre o pilar `i` e o seguinte: um ganha o que o outro perde. */
  const move = (i: number, left: number) => {
    const sum = (list[i].share ?? 0) + (list[i + 1].share ?? 0), v = Math.max(Math.min(MIN, sum), Math.min(sum - MIN, Math.round(left)));
    if (v !== list[i].share) onChange(list.map((p, k) => (k === i ? { ...p, share: v } : k === i + 1 ? { ...p, share: sum - v } : p)));
  };
  const at = (e: React.PointerEvent, i: number) => {
    const r = box.current!.getBoundingClientRect(), before = list.slice(0, i).reduce((a, p) => a + (p.share ?? 0), 0);
    move(i, ((e.clientX - r.left) / r.width) * 100 - before);
  };
  const ends = list.map((_, i) => list.slice(0, i + 1).reduce((a, p) => a + (p.share ?? 0), 0));
  return (
    <div className="es-bar" ref={box}>
      {list.map((p, i) => <div key={p.name} className={`es-seg s${i % 5}`} style={{ width: `${p.share ?? 0}%` }}><b>{p.share}%</b><span>{p.name}</span></div>)}
      {list.slice(0, -1).map((p, i) => (
        <span key={p.name} role="slider" tabIndex={0} aria-label={`Separador entre ${p.name} e ${list[i + 1].name}`} aria-valuemin={MIN} aria-valuemax={(p.share ?? 0) + (list[i + 1].share ?? 0) - MIN} aria-valuenow={p.share ?? 0} aria-valuetext={`${p.name} ${p.share}%, ${list[i + 1].name} ${list[i + 1].share}%`}
          className={`es-grip${hold === i ? " on" : ""}`} style={{ left: `${ends[i]}%` }}
          onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.focus(); setHold(i); }}
          onPointerMove={(e) => hold === i && at(e, i)} onPointerUp={() => setHold(-1)} onPointerCancel={() => setHold(-1)}
          onKeyDown={(e) => { const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0; if (d) { e.preventDefault(); move(i, (p.share ?? 0) + d); } }} />
      ))}
    </div>
  );
}

export function PillarBoard({ list, rows, month, onChange }: { list: StrategySnapshot["pillars"]; rows: PillarRow[]; month: { name: string; n: number }[]; onChange: (l: StrategySnapshot["pillars"]) => void }) {
  const [name, setName] = useState("");
  const full = list.length >= MAX_PILLARS;
  // Pilares antigos sem peso: começam divididos por igual para se poderem ajustar.
  const known = list.length > 0 && list.every((p) => p.share !== null) && list.reduce((a, p) => a + (p.share ?? 0), 0) === 100;
  const even = () => onChange(list.map((p, i) => ({ ...p, share: Math.floor(100 / list.length) + (i < 100 % list.length ? 1 : 0) })));
  return (
    <section className="es-card">
      <h2>Peso de cada pilar</h2>
      {known ? <PillarBar list={list} onChange={onChange} /> : list.length > 0 && <div className="es-note"><span>Os pilares ainda não têm uma divisão que some 100%.</span><button type="button" className="btn sm" onClick={even}>Dividir por igual</button></div>}
      {list.length > 0 && (
        <div className="table-scroll"><table className="es-table">
          <thead><tr><th>Pilar</th><th>Estratégia</th><th>Publicado</th><th>Resultado</th><th>Concorrentes</th><th>Próximo mês</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>
            {list.map((p) => {
              const r = rows.find((x) => x.name === p.name), m = month.find((x) => x.name === p.name);
              return (
                <tr key={p.name}>
                  <td><b>{p.name}</b>{p.description && <span>{p.description}</span>}</td>
                  <td><b>{pct(p.share)}</b></td><td>{pct(r?.now ?? null)}</td><td>{x1(r?.result)}</td><td>{pct(r?.rivals ?? null)}</td>
                  <td>{m ? `${m.n} ${m.n === 1 ? "publicação" : "publicações"}` : "–"}</td>
                  <td>{list.length > 1 && <button type="button" className="bi-ic" onClick={() => onChange(dropPillar(list, p.name))} aria-label={`Retirar o pilar ${p.name}`} title="Retirar"><X /></button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      )}
      <form className="es-add" onSubmit={(e) => { e.preventDefault(); const v = name.trim(); if (!v || full) return; onChange(addPillar(list, v)); setName(""); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} disabled={full} placeholder={full ? "Máximo de 5 pilares" : "Novo pilar"} aria-label="Novo pilar" />
        <button type="submit" className="btn sm" disabled={full || !name.trim()}><Plus /> Acrescentar</button>
      </form>
      <p className="es-foot">Publicado: peso nas publicações recolhidas da marca. Resultado: interações face ao habitual da conta (1× é o habitual).</p>
    </section>
  );
}

/** Quadro de três colunas. Cada cartão arrasta-se ou muda de coluna com as setas. */
export function LaneBoard({ title, lanes, items, stats, onChange, add, foot }: { title: string; lanes: BoardItem["lane"][]; items: BoardItem[]; stats: BoardStat[]; onChange: (l: BoardItem[]) => void; add: string; foot: string }) {
  const [name, setName] = useState("");
  const drag = useDrag<BoardItem>((it, to) => { const lane = to.replace("lane:", "") as BoardItem["lane"]; if (lanes.includes(lane) && lane !== it.lane) onChange(setLane(items, it, lane)); });
  const stat = (k: string) => stats.find((s) => s.key === k);
  return (
    <section className="es-card">
      <h2>{title}</h2>
      <div className={`es-lanes${drag.active ? " ready" : ""}`}>
        {lanes.map((lane, li) => {
          const list = items.filter((i) => i.lane === lane);
          return (
            <div key={lane} className={`es-lane${drag.over === `lane:${lane}` ? " over" : ""}`} data-drop={`lane:${lane}`} role="group" aria-label={LANE_LABEL[lane]}>
              <h3>{LANE_LABEL[lane]} <span>{list.length}</span></h3>
              {list.map((it) => {
                const s = stat(it.key), own = it.key.startsWith("own:");
                return (
                  <article key={it.key} className={`es-item${drag.active?.key === it.key ? " off" : ""}`} title={s?.def || undefined} {...drag.bind(it, it.name)}>
                    <b>{it.name}</b>
                    <span>{s?.bn ? `${s.bRatio ? `${x1(s.bRatio)} o habitual, ` : ""}${pct(s.bShare * 100)} do publicado` : own ? "Definido pela equipa" : "Sem publicações da marca em 90 dias"}</span>
                    {s && s.rn >= 3 && s.rRatio > 0 && <span>Concorrentes: {x1(s.rRatio)}, {pct(s.rShare * 100)}</span>}
                    <div className="es-mv" data-nodrag>
                      {li > 0 && <button type="button" className="bi-ic" onClick={() => onChange(setLane(items, it, lanes[li - 1]))} aria-label={`Passar ${it.name} para ${LANE_LABEL[lanes[li - 1]]}`} title={LANE_LABEL[lanes[li - 1]]}><ChevronLeft /></button>}
                      {li < lanes.length - 1 && <button type="button" className="bi-ic" onClick={() => onChange(setLane(items, it, lanes[li + 1]))} aria-label={`Passar ${it.name} para ${LANE_LABEL[lanes[li + 1]]}`} title={LANE_LABEL[lanes[li + 1]]}><ChevronRight /></button>}
                      {own && <button type="button" className="bi-ic" onClick={() => onChange(items.filter((x) => x.key !== it.key))} aria-label={`Retirar ${it.name}`} title="Retirar"><X /></button>}
                    </div>
                  </article>
                );
              })}
            </div>
          );
        })}
      </div>
      <form className="es-add" onSubmit={(e) => { e.preventDefault(); const v = name.trim(); if (!v) return; onChange(setLane(items, { key: `own:${v.toLowerCase()}`, name: v }, lanes[0])); setName(""); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={add} aria-label={add} />
        <button type="submit" className="btn sm" disabled={!name.trim()}><Plus /> Acrescentar</button>
      </form>
      <p className="es-foot">{foot}</p>
      {drag.layer}
    </section>
  );
}

/** Coluna da direita: sugestões dos dados para esta área, efeito, alterações por guardar e versões. */
export function Rail({ quiet, hints, applied, onHint, onSkip, effect, changes, onSave, onReset, versions, onRestore }: {
  /** Sem a secção de sugestões (a Revisão de resultados já as tem na página). */
  quiet?: boolean;
  hints: Hint[]; applied: Set<string>; onHint: (h: Hint) => void; onSkip: (h: Hint) => void;
  effect: { total: number; rows: { name: string; n: number; was: number | null }[] } | null;
  changes: string[]; onSave: () => void; onReset: () => void; versions: StrategyVersion[]; onRestore: (v: StrategyVersion) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? hints : hints.slice(0, 4);
  return (
    <aside className="es-rail">
      {changes.length > 0 && (
        <section className="es-card es-pend" aria-live="polite">
          <h2>Alterações por guardar <span>{changes.length}</span></h2>
          <ul>{changes.map((c) => <li key={c}>{c}</li>)}</ul>
          <div className="es-act"><button type="button" className="btn primary" onClick={onSave}><Check /> Guardar nova versão</button><button type="button" className="btn ghost" onClick={onReset}><RotateCcw /> Repor</button></div>
        </section>
      )}
      {!quiet && <section className="es-card">
        <h2>O que os dados sugerem</h2>
        {!hints.length && <p className="es-foot">Sem sugestões por tratar nesta área. São recalculadas quando os dados mudam.</p>}
        <ul className="es-hints">
          {shown.map((h) => (
            <li key={h.id}>
              <span className="es-src">{h.source}</span>
              <p>{h.text}</p>
              <div className="es-act">
                {applied.has(h.id) ? <span className="es-ok"><Check aria-hidden /> No rascunho</span>
                  : h.href ? <Link href={h.href} className="btn sm">{h.cta} <ArrowRight /></Link>
                    : <button type="button" className="btn sm" onClick={() => onHint(h)}>{h.cta}</button>}
                {!applied.has(h.id) && !(!h.next && !h.href && !h.change) && <button type="button" className="btn ghost sm" onClick={() => onSkip(h)}>Ignorar</button>}
              </div>
            </li>
          ))}
        </ul>
        {hints.length > 4 && <button type="button" className="btn ghost sm" onClick={() => setAll(!all)}>{all ? "Ver menos" : `Ver mais ${hints.length - 4}`}</button>}
      </section>}
      {effect && effect.rows.length > 0 && (
        <section className="es-card">
          <h2>Efeito no próximo mês</h2>
          <ul className="es-eff">{effect.rows.map((r) => <li key={r.name}><span>{r.name}</span><b>{r.was !== null && r.was !== r.n ? <><s>{r.was}</s> {r.n}</> : r.n}</b></li>)}</ul>
          <p className="es-foot">{effect.total} publicações em 30 dias, ao ritmo atual. Depois de guardada, a versão orienta o Gerar calendário, o Brainstorm de Ideias e as publicações recomendadas.</p>
        </section>
      )}
      {versions.length > 0 && (
        <section className="es-card">
          <h2>Versões</h2>
          <ul className="es-vers">
            {versions.slice(0, 8).map((v, i) => (
              <li key={v.id}>
                <div><b>{v.label}</b><span>{new Date(v.at).toLocaleDateString("pt-PT")}{i === 0 ? " · em vigor" : ""}</span></div>
                {v.changes.length > 0 && <p>{v.changes.slice(0, 3).join("; ")}{v.changes.length > 3 ? ` e mais ${v.changes.length - 3}` : ""}</p>}
                {i > 0 && <button type="button" className="btn ghost sm" onClick={() => onRestore(v)}>Retomar esta versão</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
