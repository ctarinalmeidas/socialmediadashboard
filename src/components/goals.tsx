"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, ChevronDown, Pencil, Plus, Target, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { Sheet } from "./ui";
import { analyse } from "@/lib/analytics";
import { addDays, dayMonth, today, uid } from "@/lib/format";
import { fmt, pct } from "@/lib/metrics";
import { PLATFORMS } from "@/lib/constants";
import type { Brand, Goal, Project } from "@/lib/types";

/* ───────────── Objetivos e KPIs ───────────── */

export const GOAL_KINDS = ["Notoriedade", "Consideração", "Conversão", "Fidelização"];

/** Métricas que o painel sabe medir. A métrica principal sugerida depende do objetivo de negócio. */
export const GOAL_METRICS: { key: string; label: string; unit: string; hint: string }[] = [
  { key: "reach", label: "Alcance (30 dias)", unit: "pessoas", hint: "Notoriedade" },
  { key: "views", label: "Visualizações (30 dias)", unit: "visualizações", hint: "Notoriedade" },
  { key: "followers", label: "Seguidores", unit: "seguidores", hint: "Notoriedade" },
  { key: "eng", label: "Taxa de interação", unit: "%", hint: "Consideração" },
  { key: "interactions", label: "Interações (30 dias)", unit: "interações", hint: "Consideração" },
  { key: "saves", label: "Guardados (30 dias)", unit: "guardados", hint: "Consideração" },
  { key: "clicks", label: "Cliques no link (30 dias)", unit: "cliques", hint: "Conversão" },
  { key: "posts", label: "Publicações (30 dias)", unit: "publicações", hint: "Ritmo" },
];
const SUGGEST: Record<string, string> = { Notoriedade: "reach", "Consideração": "eng", "Conversão": "clicks", "Fidelização": "interactions" };

const show = (v: number | null | undefined, unit: string) => (v === null || v === undefined ? "–" : unit === "%" ? pct(v) : fmt(v));

export function useMeasured(brand: Brand) {
  const { db } = useStore();
  const to = today(), from = addDays(to, -29);
  return useMemo(() => (metric: string, platform: string): number | null => {
    if (metric === "posts") {
      const n = db.posts.filter((p) => p.brand_id === brand.id && p.status === "Publicado" && p.date >= from && p.date <= to && (!platform || p.platforms.includes(platform))).length;
      return n;
    }
    const a = analyse(db.posts, db.stats, { brandId: brand.id, from, to, platform: platform || undefined });
    if (metric === "followers") return a.followers.has ? a.followers.now : null;
    if (!a.cur.length) return null;
    if (metric === "eng") return a.now.eng;
    if (metric === "reach" || metric === "views" || metric === "interactions" || metric === "saves" || metric === "clicks") return a.now[metric];
    return null;
  }, [db.posts, db.stats, brand.id, from, to]);
}

export function GoalsSection({ brand }: { brand: Brand }) {
  const { db, upsert, remove } = useStore();
  const measure = useMeasured(brand);
  const goals = db.goals.filter((g) => g.brand_id === brand.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const [edit, setEdit] = useState<Goal | null>(null);

  const blank = (): Goal => ({ id: uid("g_"), brand_id: brand.id, name: "", current: null, target: 0, unit: "", due: addDays(today(), 90), description: "", kind: "Notoriedade", metric: "reach", platform: "", baseline: null, created_at: new Date().toISOString() });

  return (
    <section className="card pad col" style={{ gap: 12 }} aria-labelledby="goals-h">
      <div className="section-title">
        <h2 id="goals-h"><Target size={18} aria-hidden /> Objetivos e KPIs</h2>
        <span className="tiny muted">{goals.length}/5</span>
        <span className="spacer" />
        <button className="btn sm" onClick={() => setEdit(blank())}><Plus /> Objetivo</button>
      </div>
      {goals.length > 5 && <p className="small late-ink" style={{ margin: 0 }}>Mais de 5 objetivos dispersa o foco. Vale a pena juntar ou arquivar alguns.</p>}
      {goals.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>Ainda sem objetivos. Cada objetivo liga uma meta de negócio a uma métrica, um valor-alvo e uma data. Sem histórico, o primeiro objetivo é medir o ponto de partida.</p>
      ) : (
        <ul className="goal-list">
          {goals.map((g) => {
            const m = GOAL_METRICS.find((x) => x.key === g.metric);
            const unit = m?.unit ?? g.unit;
            const auto = g.metric ? measure(g.metric, g.platform ?? "") : null;
            const cur = auto ?? g.current;
            const base = g.baseline ?? null;
            const span = base !== null ? g.target - base : g.target;
            const done = cur !== null && span !== 0 ? Math.max(0, Math.min(1, (cur - (base ?? 0)) / span)) : null;
            const learning = base === null;
            return (
              <li key={g.id} className="goal">
                <div className="row wrap" style={{ gap: 6 }}>
                  <b style={{ flex: "1 1 220px" }}>{g.name || m?.label || "Objetivo"}</b>
                  {g.kind && <span className="chip">{g.kind}</span>}
                  <span className="chip">{g.platform || "Todas as redes"}</span>
                  <button className="btn sm ghost icon-btn" aria-label={`Editar “${g.name}”`} onClick={() => setEdit(g)}><Pencil /></button>
                </div>
                <div className="goal-nums">
                  <div><span className="tiny muted">Ponto de partida</span><b>{show(base, unit)}</b></div>
                  <div><span className="tiny muted">Agora{auto !== null ? "" : g.current !== null ? " (à mão)" : ""}</span><b>{show(cur, unit)}</b></div>
                  <div><span className="tiny muted">Alvo</span><b>{show(g.target, unit)}</b></div>
                  <div><span className="tiny muted">Até</span><b>{g.due ? dayMonth(g.due) : "–"}</b></div>
                </div>
                <div className="goal-bar" role="progressbar" aria-label={`Progresso de ${g.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={done === null ? undefined : Math.round(done * 100)} aria-valuetext={done === null ? "Sem dados" : `${Math.round(done * 100)}%`}>
                  <span style={{ width: done === null ? 0 : `${done * 100}%` }} />
                </div>
                <span className="tiny muted">
                  {m ? `Medido por: ${m.label.toLowerCase()}` : "Valor atual escrito à mão"}
                  {learning ? " · Objetivo de aprendizagem: primeiro medir o ponto de partida" : ""}
                  {cur === null && !learning ? " · Aparece quando houver dados" : ""}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <Link href="/analitica" className="small muted linklike" style={{ alignSelf: "flex-start" }}>Ver os números na Analítica</Link>

      {edit && (
        <GoalSheet goal={edit} isNew={!goals.some((g) => g.id === edit.id)} onClose={() => setEdit(null)}
          onSave={(g) => { upsert("goals", g); setEdit(null); }}
          onRemove={() => { remove("goals", edit.id); setEdit(null); }} />
      )}
    </section>
  );
}

function GoalSheet({ goal, isNew, onClose, onSave, onRemove }: { goal: Goal; isNew: boolean; onClose: () => void; onSave: (g: Goal) => void; onRemove: () => void }) {
  const [g, setG] = useState<Goal>(goal);
  const set = (p: Partial<Goal>) => setG((x) => ({ ...x, ...p }));
  const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
  const m = GOAL_METRICS.find((x) => x.key === g.metric);
  return (
    <Sheet title={isNew ? "Novo objetivo" : "Editar objetivo"} onClose={onClose}>
      <div className="form-grid">
        <label className="field"><span>Objetivo de negócio</span>
          <select className="input" value={g.kind ?? ""} onChange={(e) => set({ kind: e.target.value, metric: g.metric || SUGGEST[e.target.value] })}>
            {GOAL_KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
        </label>
        <label className="field"><span>Rede</span>
          <select className="input" value={g.platform ?? ""} onChange={(e) => set({ platform: e.target.value })}>
            <option value="">Todas</option>
            {PLATFORMS.map((p) => <option key={p}>{p}</option>)}
          </select>
        </label>
        <label className="field wide"><span>Nome</span>
          <input className="input" value={g.name} onChange={(e) => set({ name: e.target.value })} placeholder="Por exemplo: chegar a 15.000 pessoas por mês no Instagram" />
        </label>
        <label className="field wide"><span>Métrica principal</span>
          <select className="input" value={g.metric ?? ""} onChange={(e) => set({ metric: e.target.value })}>
            {GOAL_METRICS.map((x) => <option key={x.key} value={x.key}>{x.label}{SUGGEST[g.kind ?? ""] === x.key ? " (sugerida)" : ""}</option>)}
            <option value="">Outra, escrita à mão</option>
          </select>
        </label>
        <label className="field"><span>Ponto de partida</span>
          <input className="input" inputMode="decimal" value={g.baseline ?? ""} onChange={(e) => set({ baseline: numOrNull(e.target.value) })} placeholder="Vazio = ainda por medir" />
        </label>
        <label className="field"><span>Alvo{m ? ` (${m.unit})` : ""}</span>
          <input className="input" inputMode="decimal" value={g.target || ""} onChange={(e) => set({ target: Number(e.target.value.replace(",", ".")) || 0 })} />
        </label>
        {!g.metric && (
          <label className="field"><span>Valor atual</span>
            <input className="input" inputMode="decimal" value={g.current ?? ""} onChange={(e) => set({ current: numOrNull(e.target.value) })} />
          </label>
        )}
        <label className="field"><span>Até</span>
          <input className="input" type="date" value={g.due} onChange={(e) => set({ due: e.target.value })} />
        </label>
        <label className="field wide"><span>Notas</span>
          <textarea className="input" rows={2} value={g.description} onChange={(e) => set({ description: e.target.value })} placeholder="Por que razão este objetivo, e o que fazemos se não chegarmos lá" />
        </label>
      </div>
      <p className="tiny muted">O valor atual vem da Analítica quando há dados. Sem ponto de partida, o primeiro mês serve para o medir.</p>
      <div className="row" style={{ gap: 8, marginTop: 8 }}>
        {!isNew && <button className="btn ghost danger" onClick={onRemove}><Trash2 /> Apagar</button>}
        <span className="spacer" />
        <button className="btn" onClick={onClose}>Cancelar</button>
        <button className="btn primary" onClick={() => onSave({ ...g, unit: m?.unit ?? g.unit })} disabled={!g.target}><Check /> Guardar</button>
      </div>
    </Sheet>
  );
}

/* ───────────── Arranque da marca ───────────── */

const KICKOFF: { text: string; href?: string }[] = [
  { text: "Questionário de arranque preenchido pelo cliente" },
  { text: "Acessos às contas e ao gestor de anúncios" },
  { text: "Brand kit recebido (logótipos, cores, fontes, fotos)", href: "/marca?tab=ficha" },
  { text: "Reunião de arranque feita" },
  { text: "Auditoria inicial: ponto de partida das contas", href: "/analitica" },
  { text: "Concorrentes escolhidos", href: "/concorrentes" },
  { text: "Pilares e tom de voz aprovados pelo cliente", href: "/estrategia?passo=pilares" },
  { text: "Objetivos e KPIs acordados" },
  { text: "Fluxo de aprovação e prazos de resposta acordados" },
  { text: "Primeiro mês planeado no calendário", href: "/calendario" },
];

export function KickoffChecklist({ brand }: { brand: Brand }) {
  const { db, upsert } = useStore();
  const id = `arranque-${brand.id}`;
  const saved = db.projects.find((p) => p.id === id);
  const steps = KICKOFF.map((k, i) => ({ ...k, id: `k${i + 1}`, done: saved?.steps.find((s) => s.id === `k${i + 1}`)?.done ?? false }));
  const n = steps.filter((s) => s.done).length;
  const [open, setOpen] = useState(n < steps.length);

  const toggle = (sid: string) => {
    const next = steps.map((s) => ({ id: s.id, text: s.text, done: s.id === sid ? !s.done : s.done }));
    const all = next.every((s) => s.done);
    const p: Project = { id, brand_id: brand.id, name: "Arranque da marca", type: "Arranque", status: all ? "Concluído" : "Em curso", due: "", description: "", steps: next, created_at: saved?.created_at ?? new Date().toISOString() };
    upsert("projects", p);
  };

  return (
    <section className="card pad col" style={{ gap: 10 }} aria-labelledby="kick-h">
      <button className="section-title linklike" onClick={() => setOpen(!open)} aria-expanded={open} style={{ textAlign: "left", width: "100%" }}>
        <h2 id="kick-h">Arranque da marca</h2>
        <span className="tiny muted">{n} de {steps.length}</span>
        <span className="spacer" />
        <ChevronDown size={18} aria-hidden style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform .2s" }} />
      </button>
      <div className="goal-bar" aria-hidden><span style={{ width: `${(n / steps.length) * 100}%` }} /></div>
      {open && (
        <ul className="kick-list">
          {steps.map((s) => (
            <li key={s.id}>
              <label className="row" style={{ gap: 10, cursor: "pointer", flex: 1 }}>
                <input type="checkbox" checked={s.done} onChange={() => toggle(s.id)} />
                <span className={s.done ? "muted" : ""} style={s.done ? { textDecoration: "line-through" } : undefined}>{s.text}</span>
              </label>
              {s.href && <Link className="tiny muted linklike" href={s.href}>Abrir</Link>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Estado de um objetivo face ao tempo que já passou (skill performance-report: no caminho, em risco, fora). */
export function goalStatus(g: Goal, cur: number | null): { label: string; tone: "ok" | "warn" | "bad" | "none" } {
  if (cur === null) return { label: "Por medir", tone: "none" };
  const base = g.baseline ?? 0;
  const span = g.target - base;
  if (!span) return { label: "Por medir", tone: "none" };
  const done = (cur - base) / span;
  if (done >= 1) return { label: "Alvo atingido", tone: "ok" };
  const start = new Date(g.created_at).getTime(), end = g.due ? new Date(g.due).getTime() : 0;
  const expected = end > start ? Math.max(0.05, Math.min(1, (Date.now() - start) / (end - start))) : 1;
  if (done >= expected * 0.9) return { label: "No caminho", tone: "ok" };
  if (done >= expected * 0.6) return { label: "Em risco", tone: "warn" };
  return { label: "Fora do caminho", tone: "bad" };
}

/** Objetivos da marca no relatório: agora, alvo, prazo e estado. Sem dados, "Por medir". */
export function GoalsReport({ brand }: { brand: Brand }) {
  const { db } = useStore();
  const measure = useMeasured(brand);
  const goals = db.goals.filter((g) => g.brand_id === brand.id);
  if (!goals.length) return null;
  const ICON = { ok: "✓", warn: "!", bad: "✕", none: "○" };
  return (
    <section className="rd-sec">
      <h2>Objetivos</h2>
      <div className="table-wrap">
        <table className="cmp-table">
          <thead><tr><th>Objetivo</th><th className="num">Agora</th><th className="num">Alvo</th><th>Até</th><th>Estado</th></tr></thead>
          <tbody>
            {goals.map((g) => {
              const m = GOAL_METRICS.find((x) => x.key === g.metric);
              const unit = m?.unit ?? g.unit;
              const cur = (g.metric ? measure(g.metric, g.platform ?? "") : null) ?? g.current;
              const st = goalStatus(g, cur);
              return (
                <tr key={g.id}>
                  <td><b>{g.name || m?.label}</b><div className="tiny muted">{[g.kind, g.platform || "Todas as redes"].filter(Boolean).join(" · ")}</div></td>
                  <td className="num">{show(cur, unit)}</td>
                  <td className="num">{show(g.target, unit)}</td>
                  <td>{g.due ? dayMonth(g.due) : "–"}</td>
                  <td><span className={`status-pill s-${st.tone}`}><span aria-hidden>{ICON[st.tone]}</span> {st.label}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="tiny muted" style={{ marginTop: 6 }}>“Agora” = últimos 30 dias. O estado compara o progresso com o tempo que já passou até ao prazo.</p>
    </section>
  );
}
