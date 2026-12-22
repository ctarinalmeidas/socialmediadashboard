"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlignLeft, Check, CircleCheck, CircleDashed, CircleDot, FileText, FileUp, ListChecks, Plus, Trash2, Users, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { dayMonth, today, uid } from "@/lib/format";
import { useTool } from "@/lib/use-tool";
import { checkPoints, cleanTranscript, emptyNote, isBlank, noteRow, notesOf, noteTitle, pointsOf, setStatus, STATUS_LABEL, withItems, type Note, type NoteStatus } from "@/lib/notes";
import type { Brand } from "@/lib/types";
import { Pick as PickList, ToolStatus } from "./tool-ui";
import { ConfirmButton, Seg } from "./ui";

type Filter = "todas" | NoteStatus;
const STATUSES: NoteStatus[] = ["fazer", "curso", "concluida", "info"];
const ICON = { fazer: CircleDashed, curso: CircleDot, concluida: CircleCheck, info: FileText };
const meetLabel = (m: Note["meeting"]) => (m?.name ? `${m.name}${m.date ? `, ${dayMonth(m.date)}` : ""}` : "");
const meetKey = (m: Note["meeting"]) => (m?.name ? `${m.name}|${m.date}` : "");

function Tick({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return <button type="button" className={`nt-tick ${on ? "on" : ""}`} role="checkbox" aria-checked={on} aria-label={label} onClick={onClick}><i>{on && <Check aria-hidden />}</i></button>;
}

function StatusPicker({ value, onChange }: { value: NoteStatus; onChange: (s: NoteStatus) => void }) {
  return (
    <div className="seg nt-status" role="group" aria-label="Estado da nota">
      {STATUSES.map((v) => { const I = ICON[v]; return <button key={v} type="button" className={v} aria-pressed={value === v} onClick={() => onChange(v)}><I aria-hidden /> {STATUS_LABEL[v]}</button>; })}
    </div>
  );
}

const progress = (n: Note) => { const p = pointsOf(n); return p.length ? `${p.filter((i) => i.done).length} de ${p.length}` : ""; };

export function NotesPage({ brand }: { brand: Brand }) {
  const { db, upsert, remove, toast } = useStore();
  const notes = useMemo(() => notesOf(db.insights, brand.id), [db.insights, brand.id]);
  const [filter, setFilter] = useState<Filter>("todas");
  const [meet, setMeet] = useState("");
  const [open, setOpen] = useState("");
  const [fresh, setFresh] = useState("");
  useEffect(() => { const id = new URLSearchParams(location.search).get("nota"); if (id) setOpen(id); }, []);

  const meetings = useMemo(() => [...new Map(notes.filter((n) => n.meeting?.name).map((n) => [meetKey(n.meeting), n.meeting!])).values()].sort((a, b) => b.date.localeCompare(a.date)), [notes]);
  const inMeet = notes.filter((n) => !meet || meetKey(n.meeting) === meet);
  const count = (s: NoteStatus) => inMeet.filter((n) => !isBlank(n) && n.status === s).length;
  const list = inMeet.filter((n) => filter === "todas" || n.id === open || n.status === filter);
  const cur = list.find((n) => n.id === open) ?? list[0];

  const add = () => {
    // Uma nota ainda vazia volta a servir, para não ficarem notas em branco na lista.
    const n = notes.find(isBlank) ?? emptyNote(uid("note_"), brand.id);
    const m = meetings.find((x) => meetKey(x) === meet) ?? null;
    void upsert("insights", noteRow({ ...n, meeting: m }));
    setFilter("todas"); setOpen(n.id); setFresh(n.id);
  };

  return (
    <>
      <div className="page-head">
        <div style={{ flex: 1 }}><h1>Notas</h1></div>
        <button className="btn primary" onClick={add}><Plus /> Nova nota</button>
      </div>
      {notes.length === 0 ? (
        <div className="empty"><h3>Ainda sem notas</h3><p>Pedidos do cliente, decisões de uma reunião ou informação a ter à mão.</p></div>
      ) : (
        <>
          <div className="row wrap nt-bar">
            <Seg<Filter> value={filter} onChange={setFilter} options={[{ v: "todas" as Filter, label: "Todas" }, ...STATUSES.map((v) => ({ v: v as Filter, label: `${STATUS_LABEL[v]} (${count(v)})` }))]} />
            {meetings.length > 0 && (
              <select className="input nt-meet-f" aria-label="Mostrar notas de uma reunião" value={meet} onChange={(e) => setMeet(e.target.value)}>
                <option value="">Todas as reuniões</option>
                {meetings.map((m) => <option key={meetKey(m)} value={meetKey(m)}>{meetLabel(m)}</option>)}
              </select>
            )}
          </div>
          <div className="nt">
            <ul className="card nt-list" aria-label="Lista de notas">
              {list.length === 0 && <li className="small muted" style={{ padding: 12 }}>Sem notas neste filtro.</li>}
              {list.map((n) => {
                const I = ICON[n.status];
                return (
                  <li key={n.id}>
                    <button className={`nt-row ${n.status}`} aria-current={cur?.id === n.id ? "true" : undefined} onClick={() => setOpen(n.id)}>
                      <span className="nt-ic" aria-hidden><I /></span>
                      <span className="nt-row-t"><b>{isBlank(n) ? "Nova nota" : noteTitle(n)}</b><small>{[n.status === "info" ? "" : STATUS_LABEL[n.status], progress(n), meetLabel(n.meeting) || dayMonth(n.created_at.slice(0, 10))].filter(Boolean).join(" · ")}</small></span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {cur && <NoteEditor key={cur.id} note={cur} brand={brand} meetings={meetings} focus={fresh === cur.id} onDelete={() => { void remove("insights", cur.id); setOpen(""); toast("Nota apagada."); }} />}
          </div>
        </>
      )}
    </>
  );
}

function NoteEditor({ note, brand, meetings, focus, onDelete }: { note: Note; brand: Brand; meetings: { name: string; date: string }[]; focus: boolean; onDelete: () => void }) {
  const { upsert, toast } = useStore();
  const [n, setN] = useState(note);
  const latest = useRef(note);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const upsertRef = useRef(upsert);
  upsertRef.current = upsert;
  const flush = () => { if (!timer.current) return; clearTimeout(timer.current); timer.current = null; void upsertRef.current("insights", noteRow(latest.current)); };
  const change = (next: Note, now = false) => {
    latest.current = next; setN(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
    if (now) flush();
  };
  // Alterações feitas noutro sítio entram, desde que não haja texto por guardar aqui.
  useEffect(() => { if (!timer.current && note.updated_at !== latest.current.updated_at) { latest.current = note; setN(note); } }, [note]);
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [text, setText] = useState("");
  const [meetOpen, setMeetOpen] = useState(false);
  const points = n.items;
  const showList = n.format === "lista" || points.length > 0;
  const showBody = n.format === "texto" || !!n.body.trim();
  const setItem = (id: string, p: Partial<Note["items"][number]>, now = false) => {
    const items = latest.current.items.map((i) => (i.id === id ? { ...i, ...p } : i));
    change("done" in p ? withItems(latest.current, items) : { ...latest.current, items }, now);
  };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    change(withItems(latest.current, [...latest.current.items, { id: uid("p_"), text: text.trim(), done: false }]), true);
    setText("");
  };

  return (
    <article className="card nt-ed" aria-label={noteTitle(n)}>
      <div className="row wrap nt-top">
        <StatusPicker value={n.status} onChange={(v) => change(setStatus(latest.current, v), true)} />
        <span className="spacer" />
        <Seg<Note["format"]> value={n.format} onChange={(format) => change({ ...latest.current, format }, true)} options={[{ v: "texto", label: <><AlignLeft aria-hidden /> Texto</> }, { v: "lista", label: <><ListChecks aria-hidden /> Checklist</> }]} />
        <ConfirmButton className="btn sm ghost" label="Apagar nota" confirmLabel="Apagar?" onConfirm={() => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } onDelete(); }}><Trash2 aria-hidden /></ConfirmButton>
      </div>
      <input className="nt-title" aria-label="Título da nota" placeholder="Título" value={n.title} autoFocus={focus} onChange={(e) => change({ ...latest.current, title: e.target.value })} />
      {showBody && <textarea className="nt-body" aria-label="Texto da nota" placeholder="Escrever a nota" rows={showList ? 3 : 10} value={n.body} onChange={(e) => change({ ...latest.current, body: e.target.value })} />}

      {showList && <section aria-label="Checklist">
        <ul className="nt-items">
          {points.map((i) => (
            <li key={i.id} className={i.done ? "done" : ""}>
              <Tick on={i.done} label={i.text} onClick={() => setItem(i.id, { done: !i.done }, true)} />
              <span className="nt-item-t">
                <input aria-label="Ponto" value={i.text} onChange={(e) => setItem(i.id, { text: e.target.value })} />
                {i.quote && <small>«{i.quote}»</small>}
              </span>
              <button type="button" className="ov-icon" aria-label={`Retirar: ${i.text}`} onClick={() => change({ ...latest.current, items: latest.current.items.filter((x) => x.id !== i.id) }, true)}><X size={15} aria-hidden /></button>
            </li>
          ))}
        </ul>
        <form className="nt-add" onSubmit={add}><Plus aria-hidden /><input aria-label="Novo ponto a fazer" placeholder="Acrescentar um ponto" value={text} onChange={(e) => setText(e.target.value)} />{text.trim() && <button className="btn sm" type="submit">Acrescentar</button>}</form>
      </section>}

      <section className="nt-meet" aria-label="Reunião">
        <Users aria-hidden />
        {n.meeting || meetOpen ? (
          <>
            <input className="input" list="nt-meetings" aria-label="Nome da reunião" placeholder="Nome da reunião" value={n.meeting?.name ?? ""} autoFocus={meetOpen && !n.meeting}
              onChange={(e) => {
                const name = e.target.value, m = latest.current.meeting;
                change({ ...latest.current, meeting: { name, date: m?.date || meetings.find((x) => x.name === name)?.date || today() } });
              }} />
            <input className="input" type="date" aria-label="Data da reunião" value={n.meeting?.date ?? today()} onChange={(e) => change({ ...latest.current, meeting: { name: latest.current.meeting?.name ?? "", date: e.target.value } })} />
            <datalist id="nt-meetings">{[...new Set(meetings.map((m) => m.name))].map((m) => <option key={m} value={m} />)}</datalist>
            <button type="button" className="ov-icon" aria-label="Retirar a reunião da nota" onClick={() => { setMeetOpen(false); change({ ...latest.current, meeting: null }, true); }}><X size={15} aria-hidden /></button>
          </>
        ) : <button type="button" className="btn sm" onClick={() => setMeetOpen(true)}>Associar a uma reunião</button>}
      </section>

      <Transcript n={n} brand={brand} onText={(transcript) => change({ ...latest.current, transcript })}
        onPoints={(ps) => { change(withItems(latest.current, [...latest.current.items, ...ps.map((p) => ({ id: uid("p_"), text: p.text, quote: p.quote, done: false }))]), true); toast("Pontos acrescentados à nota."); }} />
    </article>
  );
}

interface Proposal { points: { text: string; quote: string }[] }

function Transcript({ n, brand, onText, onPoints }: { n: Note; brand: Brand; onText: (t: string) => void; onPoints: (p: Proposal["points"]) => void }) {
  const t = useTool<Proposal>("notas");
  const file = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState("");
  const found = t.data ? checkPoints(t.data.points ?? [], n.transcript, n.items) : null;
  const load = async (f?: File) => {
    if (!f) return;
    setErr("");
    if (!/\.(txt|vtt|srt|md)$/i.test(f.name)) return setErr("Só são aceites ficheiros .txt, .vtt e .srt.");
    if (f.size > 2_000_000) return setErr("O ficheiro tem mais de 2 MB.");
    t.reset();
    onText(cleanTranscript(await f.text()));
  };
  return (
    <details className="nt-tr">
      <summary>Transcrição ou conversa do Slack{n.transcript.trim() ? " (guardada)" : ""}</summary>
      <textarea className="textarea" rows={8} aria-label="Transcrição ou conversa" placeholder="Colar o texto da reunião ou da conversa" value={n.transcript} onChange={(e) => onText(e.target.value)} />
      <div className="row wrap">
        <button type="button" className="btn sm" onClick={() => file.current?.click()}><FileUp /> Carregar ficheiro</button>
        <input ref={file} type="file" hidden accept=".txt,.vtt,.srt,.md" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} />
        <span className="spacer" />
        <button type="button" className="btn sm primary" disabled={t.busy || !n.transcript.trim()} onClick={() => void t.run({ brand, text: n.transcript })}>Propor pontos a fazer</button>
      </div>
      {err && <p className="small late-ink" role="alert">{err}</p>}
      <ToolStatus t={t} busyText="A ler o texto." />
      {found && !t.busy && (found.length
        ? <PickList items={found} keyOf={(p) => p.text} applyLabel="Acrescentar à nota" onApply={(ps) => { t.reset(); onPoints(ps); }} render={(p) => <><b className="small">{p.text}</b><span className="tiny muted">«{p.quote}»</span></>} />
        : <p className="small muted">Sem pontos novos a fazer neste texto.</p>)}
    </details>
  );
}

const RANK: Record<NoteStatus, number> = { curso: 0, concluida: 0, fazer: 1, info: 2 };

/** Anel com os pontos feitos; sem pontos, o ícone do estado. */
function Ring({ n, size }: { n: Note; size: number }) {
  const p = pointsOf(n), done = p.filter((i) => i.done).length, I = ICON[n.status];
  if (!p.length) return <span className="nw-ring" style={{ width: size, height: size }} aria-hidden><I style={{ width: size * 0.5, height: size * 0.5 }} /></span>;
  return (
    <span className="nw-ring" style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5" /><circle className="v" cx="18" cy="18" r="15.5" pathLength={100} strokeDasharray={`${(done / p.length) * 100} 100`} opacity={done ? 1 : 0} /></svg>
      {done === p.length ? <Check style={{ width: size * 0.42, height: size * 0.42 }} /> : size > 40 && <b>{done}/{p.length}</b>}
    </span>
  );
}

/** Visão geral: até 4 notas em curso, por fazer ou sem estado. À esquerda a escolhida, com os pontos a marcar ali; à direita as outras.
 *  O que se marca nesta visita fica à vista, já riscado, para se poder voltar atrás. */
export function NotesBrief({ brand }: { brand: Brand }) {
  const { db, upsert } = useStore();
  const notes = useMemo(() => notesOf(db.insights, brand.id).filter((n) => !isBlank(n)), [db.insights, brand.id]);
  const [sel, setSel] = useState("");
  const [kept, setKept] = useState<string[]>([]);
  const by = (s: NoteStatus) => notes.filter((n) => n.status === s).length;
  const show = notes.filter((n) => n.status !== "concluida" || kept.includes(n.id)).sort((a, b) => RANK[a.status] - RANK[b.status]).slice(0, 4);
  const cur = show.find((n) => n.id === sel) ?? show[0];
  if (!cur) return null;
  const meta = (["fazer", "curso"] as const).filter(by).map((s) => `${by(s)} ${STATUS_LABEL[s].toLowerCase()}`).join(" · ");
  const save = (next: Note, ...ids: string[]) => { setSel(next.id); setKept((k) => [...k, next.id, ...ids]); void upsert("insights", noteRow(next)); };
  const points = pointsOf(cur).filter((i) => !i.done || kept.includes(i.id));
  const label = (n: Note) => [STATUS_LABEL[n.status], meetLabel(n.meeting)].filter(Boolean).join(" · ");
  return (
    <section className="ov-panel" aria-labelledby="ov-notes">
      <div className="ov-h"><h2 id="ov-notes">Notas</h2><span className="ov-meta">{meta}</span><span className="spacer" /><Link href="/notas" className="ov-link">Ver todas</Link></div>
      <div className={`nw ${show.length > 1 ? "" : "one"}`}>
        <article className="nw-main" key={cur.id} aria-label={noteTitle(cur)}>
          <header>
            <div><small>{label(cur)}</small><Link href={`/notas?nota=${cur.id}`}><h3>{noteTitle(cur)}</h3></Link></div>
            <Ring n={cur} size={56} />
          </header>
          {points.length > 0 ? (
            <ul>
              {points.slice(0, 5).map((i) => (
                <li key={i.id}>
                  <button type="button" role="checkbox" aria-checked={i.done} className="nw-pt" onClick={() => save(withItems(cur, cur.items.map((x) => (x.id === i.id ? { ...x, done: !x.done } : x))), i.id)}>
                    <i>{i.done && <Check aria-hidden />}</i><span>{i.text}</span>
                  </button>
                </li>
              ))}
              {points.length > 5 && <li><Link href={`/notas?nota=${cur.id}`} className="nw-more">Mais {points.length - 5}</Link></li>}
            </ul>
          ) : cur.title.trim() && cur.body.trim() ? <p>{cur.body}</p> : null}
          {!pointsOf(cur).length && cur.status !== "info" && (
            <button type="button" className="btn sm nw-done" onClick={() => save(setStatus(cur, cur.status === "concluida" ? "fazer" : "concluida"))}>{cur.status === "concluida" ? "Voltar a Por fazer" : <><Check aria-hidden /> Marcar como concluída</>}</button>
          )}
        </article>
        {show.length > 1 && (
          <div className="nw-side" role="group" aria-label="Escolher nota">
            {show.map((n) => (
              <button key={n.id} type="button" aria-pressed={n.id === cur.id} onClick={() => setSel(n.id)}>
                <Ring n={n} size={34} />
                <span><b>{noteTitle(n)}</b><small>{label(n)}</small></span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
