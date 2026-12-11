"use client";
import { useEffect, useRef, useState } from "react";
import { Bookmark, Heart, MessageCircle, Plus, Send, Trash2, Upload, Star } from "lucide-react";
import { Media, RichLine } from "./ui";
import { PlatformIcon, FormatIcon } from "./platform-icon";
import { FORMATS, PLATFORMS, STATUSES } from "@/lib/constants";
import { isVideo } from "@/lib/posts";
import { monthName, parseDate, relTime, uid, weekday } from "@/lib/format";
import type { Brand, Comment, Post, Project, Version } from "@/lib/types";

/** Texto que se edita no sítio (como nas Notas), ou só se lê. */
export function AutoText({
  value, onCommit, editable, placeholder, className, style, rich,
}: {
  value: string; onCommit: (v: string) => void; editable: boolean; placeholder?: string;
  className?: string; style?: React.CSSProperties; rich?: boolean;
}) {
  const [v, setV] = useState(value);
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { setV(value); }, [value]);
  useEffect(() => {
    const el = ref.current;
    if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; }
  }, [v, editable, editing]);
  useEffect(() => { if (editing) ref.current?.focus(); }, [editing]);
  if (editable && rich && !editing && value) {
    return (
      <span className={`pre inline-input ${className ?? ""}`} style={{ ...style, display: "block", cursor: "text" }} tabIndex={0}
        onClick={() => setEditing(true)} onFocus={() => setEditing(true)}>
        <RichLine text={value} />
      </span>
    );
  }
  if (!editable) {
    if (!value) return <span className="faint" style={style}>{placeholder ? "—" : ""}</span>;
    return <span className={`pre ${className ?? ""}`} style={style}>{rich ? <RichLine text={value} /> : value}</span>;
  }
  return (
    <textarea
      ref={ref}
      rows={1}
      className={`inline-input ${className ?? ""}`}
      style={style}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { setEditing(false); if (v !== value) onCommit(v); }}
    />
  );
}

export function DateChip({ post }: { post: Post }) {
  if (!post.date) return <span className="date-chip muted">Sem data</span>;
  const d = parseDate(post.date);
  return (
    <span className="date-chip">
      <span className="d">{d.getDate()}</span>
      <span className="col" style={{ gap: 0 }}>
        <b style={{ fontWeight: 600 }}>{weekday(post.date)}</b>
        <span className="muted small">{monthName(d.getMonth())} de {d.getFullYear()}</span>
      </span>
      {post.time && <><span className="sep" /><b style={{ fontSize: 17 }}>{post.time}</b></>}
    </span>
  );
}

export function InstagramCaption({ brand, post, editable, onPatch }: { brand?: Brand; post: Post; editable: boolean; onPatch: (p: Partial<Post>) => void }) {
  return (
    <div className="ig-card">
      <div className="ig-icons">
        <Heart /><MessageCircle /><Send /><span className="spacer" /><Bookmark />
      </div>
      <div className="ig-caption">
        <b>{brand?.name ?? ""}</b>{" "}
        <AutoText value={post.caption} editable={editable} placeholder="Escreve a legenda…" onCommit={(caption) => onPatch({ caption })} />
      </div>
      <div className="row" style={{ borderTop: "1px solid var(--line)", marginTop: 12, paddingTop: 8, alignItems: "baseline" }}>
        <b className="small muted">Hashtags</b>
        <AutoText value={post.hashtags} editable={editable} placeholder="#marca #tema" onCommit={(hashtags) => onPatch({ hashtags })} className="muted" />
      </div>
    </div>
  );
}

export function References({ post, editable, onPatch, upload }: { post: Post; editable: boolean; onPatch: (p: Partial<Post>) => void; upload?: (f: File) => Promise<string> }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const add = async (files: FileList | null) => {
    if (!files || !upload) return;
    setBusy(true);
    const added = [];
    for (const f of Array.from(files).slice(0, 9)) {
      try { added.push({ id: uid("r"), url: await upload(f), note: "" }); } catch { /* ignora */ }
    }
    setBusy(false);
    onPatch({ refs: [...post.refs, ...added] });
  };
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row">
        <h3>Referências visuais</h3>
        <span className="spacer" />
        {editable && (
          <>
            <button className="btn sm ghost" onClick={() => onPatch({ refs: [...post.refs, { id: uid("r"), url: "", note: "Descreve a referência" }] })}>
              <Plus /> Nota
            </button>
            <button className="btn sm" onClick={() => fileRef.current?.click()} disabled={busy}>
              <Upload /> {busy ? "A carregar…" : "Imagem"}
            </button>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
          </>
        )}
      </div>
      {post.refs.length === 0 ? (
        <div className="dropzone" onClick={() => editable && fileRef.current?.click()}>
          {editable ? "Carrega imagens de referência ou acrescenta notas para o moodboard." : "Sem referências visuais."}
        </div>
      ) : (
        <div className="refs">
          {post.refs.map((r, i) => (
            <Media key={r.id} url={r.url} seed={post.id + i} className="ref">
              {(r.note || editable) && (
                <div className="note">
                  <AutoText
                    value={r.note}
                    editable={editable}
                    placeholder="Nota"
                    onCommit={(note) => onPatch({ refs: post.refs.map((x) => (x.id === r.id ? { ...x, note } : x)) })}
                  />
                </div>
              )}
              {editable && (
                <button className="btn sm icon-btn x" aria-label="Remover referência" onClick={() => onPatch({ refs: post.refs.filter((x) => x.id !== r.id) })}>
                  <Trash2 />
                </button>
              )}
            </Media>
          ))}
        </div>
      )}
      {(post.moodboard_note || editable) && (
        <div className="small">
          <span className="muted">Moodboard · </span>
          <AutoText value={post.moodboard_note} editable={editable} placeholder="Ambiente, luz, cores, tipo de fotografia…" onCommit={(moodboard_note) => onPatch({ moodboard_note })} />
        </div>
      )}
    </div>
  );
}

function KV({ k, children }: { k: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      <div className="k">{k}</div>
      <div className="v">{children}</div>
    </>
  );
}

/** O briefing completo, com o mesmo desenho da apresentação. */
export function Brief({ post, brand, editable, onPatch, upload }: { post: Post; brand?: Brand; editable: boolean; onPatch: (p: Partial<Post>) => void; upload?: (f: File) => Promise<string> }) {
  const video = isVideo(post);
  const setSlide = (id: string, text: string) => onPatch({ slides: post.slides.map((s) => (s.id === id ? { ...s, text } : s)) });
  return (
    <div className="card pad">
      <div className="brief-grid">
        <div className="col" style={{ gap: 18 }}>
          <References post={post} editable={editable} onPatch={onPatch} upload={upload} />
          <InstagramCaption brand={brand} post={post} editable={editable} onPatch={onPatch} />
        </div>
        <div className="col" style={{ gap: 22 }}>
          <div>
            <h2 style={{ marginBottom: 10 }}>Conceito criativo e objetivo estratégico</h2>
            <div className="kv">
              <KV k="Conceito"><AutoText value={post.concept} editable={editable} placeholder="A ideia em duas frases" onCommit={(concept) => onPatch({ concept })} /></KV>
              <KV k="Objetivo"><AutoText value={post.objective} editable={editable} placeholder="Para que serve esta publicação" onCommit={(objective) => onPatch({ objective })} /></KV>
              <KV k="Indicadores"><AutoText value={post.kpi} editable={editable} placeholder="Guardados, partilhas, cliques…" onCommit={(kpi) => onPatch({ kpi })} /></KV>
            </div>
          </div>
          <div>
            <h2 style={{ marginBottom: 10 }}>Formato e copy</h2>
            <div className="kv">
              <KV k="Formato"><AutoText value={post.spec} editable={editable} placeholder="Ex.: Carrossel de 5 imagens, 4:5 (1080×1350)" onCommit={(spec) => onPatch({ spec })} /></KV>
              {post.slides.map((s, i) => (
                <KV key={s.id} k={<span className="row" style={{ gap: 4 }}>{video ? `Texto ${i + 1}` : `Imagem ${i + 1}`}{editable && <button className="btn ghost sm icon-btn" style={{ height: 22, width: 22 }} aria-label="Remover" onClick={() => onPatch({ slides: post.slides.filter((x) => x.id !== s.id) })}><Trash2 size={12} /></button>}</span>}>
                  <AutoText rich value={s.text} editable={editable} placeholder="**Título** e texto da imagem" onCommit={(t) => setSlide(s.id, t)} />
                </KV>
              ))}
              {(video || post.script) && (
                <KV k="Guião"><AutoText value={post.script} editable={editable} placeholder="Planos, tempos e falas" onCommit={(script) => onPatch({ script })} /></KV>
              )}
            </div>
            {editable && (
              <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => onPatch({ slides: [...post.slides, { id: uid("s"), text: "" }] })}>
                <Plus /> {video ? "Texto no ecrã" : "Imagem"}
              </button>
            )}
            {editable && <p className="tiny faint" style={{ marginTop: 6 }}>Dica: escreve **assim** para pôr o título de cada imagem a negrito.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Propriedades da publicação (estado, data, formato…), só para a equipa. */
export function Properties({ post, onPatch, brands, projects = [] }: { post: Post; onPatch: (p: Partial<Post>) => void; brands: Brand[]; projects?: Project[] }) {
  return (
    <details className="card pad details">
      <summary><h2 style={{ display: "inline" }}>Detalhes da publicação</h2> <span className="muted small">marca, data, formato, plataformas, prazos</span></summary>
      <div className="grid g4" style={{ gap: 12, marginTop: 16 }}>
        <label className="field"><span>Marca</span>
          <select className="select" value={post.brand_id} onChange={(e) => onPatch({ brand_id: e.target.value })}>
            {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Estado</span>
          <select className="select" value={post.status} onChange={(e) => onPatch({ status: e.target.value as Post["status"] })}>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="field"><span>Data</span><input className="input" type="date" value={post.date} onChange={(e) => onPatch({ date: e.target.value })} /></label>
        <label className="field"><span>Hora</span><input className="input" type="time" value={post.time} onChange={(e) => onPatch({ time: e.target.value })} /></label>
        <label className="field"><span>Formato</span>
          <select className="select" value={post.format} onChange={(e) => onPatch({ format: e.target.value })}>
            {FORMATS.map((f) => <option key={f}>{f}</option>)}
          </select>
        </label>
        <label className="field"><span>Pilar</span>
          <input className="input" list="pillars" value={post.pillar} onChange={(e) => onPatch({ pillar: e.target.value })} />
          <datalist id="pillars">{brands.find((b) => b.id === post.brand_id)?.pillars.map((p) => <option key={p} value={p} />)}</datalist>
        </label>
        <label className="field"><span>Responsável</span>
          <input className="input" list="owners" value={post.owner} placeholder="Design, Vídeo…" onChange={(e) => onPatch({ owner: e.target.value })} />
          <datalist id="owners"><option value="Design" /><option value="Vídeo" /><option value="Design / fotografia" /></datalist>
        </label>
        <label className="field"><span>Entrega dos criativos</span><input className="input" type="date" value={post.due} onChange={(e) => onPatch({ due: e.target.value })} /></label>
        <label className="field"><span>Cliente aprova até</span><input className="input" type="date" value={post.approve_by} onChange={(e) => onPatch({ approve_by: e.target.value })} /></label>
        <label className="field"><span>Projeto / campanha</span>
          <select className="select" value={post.project_id} onChange={(e) => onPatch({ project_id: e.target.value })}>
            <option value="">Nenhum</option>
            {projects.filter((p) => p.brand_id === post.brand_id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div className="field" style={{ gridColumn: "span 2" }}><span>Plataformas</span>
          <div className="row wrap" style={{ gap: 6 }}>
            {PLATFORMS.map((pl) => {
              const on = post.platforms.includes(pl);
              return (
                <button key={pl} className={`btn sm ${on ? "" : "ghost"}`} style={on ? { borderColor: "var(--ink)" } : {}} aria-pressed={on}
                  onClick={() => onPatch({ platforms: on ? post.platforms.filter((x) => x !== pl) : [...post.platforms, pl] })}>
                  <PlatformIcon name={pl} size={14} /> {pl}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </details>
  );
}

export function VersionsPanel({
  versions, canUpload, onUpload, onToggleFinal, onRemove, seed,
}: {
  versions: Version[]; canUpload: boolean; onUpload?: (f: File, note: string) => Promise<void>;
  onToggleFinal?: (v: Version) => void; onRemove?: (v: Version) => void; seed: string;
}) {
  const [over, setOver] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const send = async (files: FileList | null) => {
    if (!files?.length || !onUpload) return;
    setBusy(true);
    for (const f of Array.from(files)) await onUpload(f, note);
    setNote("");
    setBusy(false);
  };
  return (
    <div className="card pad col" style={{ gap: 14 }}>
      <div className="row"><h2>Versões</h2><span className="muted small">{versions.length || ""}</span></div>
      {canUpload && (
        <div
          className={`dropzone ${over ? "over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files); }}
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={18} /> <div>{busy ? "A carregar…" : "Arrasta o grafismo ou o vídeo para aqui, ou clica para escolher."}</div>
          <input ref={fileRef} type="file" accept="image/*,video/*,application/pdf" multiple hidden onChange={(e) => send(e.target.files)} />
        </div>
      )}
      {canUpload && <input className="input" placeholder="Nota para esta versão (opcional)" value={note} onChange={(e) => setNote(e.target.value)} />}
      {versions.length === 0 ? (
        <p className="muted small">Ainda não há versões carregadas.</p>
      ) : (
        <div className="grid g3" style={{ gap: 12 }}>
          {versions.map((v) => (
            <div key={v.id} className="col" style={{ gap: 6 }}>
              <a href={v.url} target="_blank" rel="noreferrer">
                <Media url={v.url} kind={v.kind} seed={seed + v.n} style={{ aspectRatio: "4 / 5" }} controls />
              </a>
              <div className="row small">
                <b>V{v.n}</b>
                {v.final && <span className="chip t-sage"><Star /> Final</span>}
                <span className="spacer" />
                <span className="faint tiny">{relTime(v.created_at)}</span>
              </div>
              {v.note && <div className="small muted">{v.note}</div>}
              <div className="tiny faint">{v.by}</div>
              {(onToggleFinal || onRemove) && (
                <div className="row" style={{ gap: 4 }}>
                  {onToggleFinal && <button className="btn sm" onClick={() => onToggleFinal(v)}>{v.final ? "Tirar de final" : "Marcar como final"}</button>}
                  {onRemove && <button className="btn sm ghost icon-btn" aria-label="Apagar versão" onClick={() => onRemove(v)}><Trash2 /></button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Conversation({ comments, me, onSend, title = "Conversa" }: { comments: Comment[]; me: Comment["role"]; onSend: (text: string) => void; title?: string }) {
  const [text, setText] = useState("");
  const list = [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <h2>{title}</h2>
      <div className="thread">
        {list.length === 0 && <p className="muted small">Ainda sem mensagens.</p>}
        {list.map((c) => (
          <div key={c.id} className={`msg ${c.role === "sistema" ? "sys" : c.role === me ? "mine" : ""}`}>
            {c.role !== "sistema" && <div className="who">{c.author} · {relTime(c.created_at)}</div>}
            {c.text}
          </div>
        ))}
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onSend(text.trim()); setText(""); } }}>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Escreve uma mensagem" />
        <button className="btn primary" type="submit">Enviar</button>
      </form>
    </div>
  );
}

export function FormatLine({ post }: { post: Post }) {
  return (
    <span className="row small muted" style={{ gap: 6 }}>
      <FormatIcon format={post.format} /> {post.format}
      {post.platforms.map((p) => <PlatformIcon key={p} name={p} size={14} />)}
    </span>
  );
}

const RESULT_FIELDS: { key: "views" | "reach" | "likes" | "comments" | "saves" | "shares" | "clicks"; label: string }[] = [
  { key: "views", label: "Visualizações" },
  { key: "reach", label: "Alcance" },
  { key: "likes", label: "Gostos" },
  { key: "comments", label: "Comentários" },
  { key: "saves", label: "Guardados" },
  { key: "shares", label: "Partilhas" },
  { key: "clicks", label: "Cliques" },
];

/** Resultados da publicação, introduzidos à mão até haver ligação à Meta. */
export function Results({ post, onPatch }: { post: Post; onPatch: (p: Partial<Post>) => void }) {
  const has = RESULT_FIELDS.some((f) => typeof post[f.key] === "number");
  return (
    <details className="card pad details" open={has || post.status === "Publicado"}>
      <summary><h2 style={{ display: "inline" }}>Resultados</h2> <span className="muted small">{post.id.startsWith("demo-") ? "dados fictícios (marca de exemplo)" : has ? "introduzidos à mão" : "preenche depois de publicar"}</span></summary>
      <div className="grid g4" style={{ gap: 12, marginTop: 16 }}>
        {RESULT_FIELDS.map((f) => (
          <label key={f.key} className="field"><span>{f.label}</span>
            <input className="input" inputMode="numeric" defaultValue={post[f.key] ?? ""} key={post.id + f.key + (post[f.key] ?? "")}
              onBlur={(e) => {
                const raw = e.target.value.replace(/\s|\./g, "").replace(",", ".");
                const n = raw === "" ? null : Number(raw);
                if (n !== null && (!isFinite(n) || n < 0)) return;
                if (n !== post[f.key]) onPatch({ [f.key]: n } as Partial<Post>);
              }} />
          </label>
        ))}
        <label className="field"><span>Link da publicação</span>
          <input className="input" placeholder="https://" defaultValue={post.url} key={post.id + "url" + post.url} onBlur={(e) => e.target.value !== post.url && onPatch({ url: e.target.value.trim() })} />
        </label>
      </div>
    </details>
  );
}
