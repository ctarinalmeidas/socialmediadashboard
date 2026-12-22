"use client";
import { useEffect, useRef, useState } from "react";
import { Trash2, Upload, Star } from "lucide-react";
import { Media, RichLine } from "./ui";
import { PlatformIcon, FormatIcon } from "./platform-icon";
import { relTime } from "@/lib/format";
import type { Brand, Comment, Post, Project, Version } from "@/lib/types";

/** Texto que se edita no sítio (como nas Notas), ou só se lê. */
export function AutoText({
  value, onCommit, editable, placeholder, className, style, rich, label,
}: {
  value: string; onCommit: (v: string) => void; editable: boolean; placeholder?: string;
  className?: string; style?: React.CSSProperties; rich?: boolean; label?: string;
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
      <span className={`pre inline-input ${className ?? ""}`} style={{ ...style, display: "block", cursor: "text" }} tabIndex={0} role="button" aria-label={`Editar: ${label ?? placeholder ?? ""}`}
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
      aria-label={label ?? placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { setEditing(false); if (v !== value) onCommit(v); }}
    />
  );
}

/** Propriedades da publicação (estado, data, formato…), só para a equipa. */
export function Properties({ post, onPatch, brands, projects = [] }: { post: Post; onPatch: (p: Partial<Post>) => void; brands: Brand[]; projects?: Project[] }) {
  return (
    <details className="card pad details">
      <summary><h2 style={{ display: "inline", fontSize: 15 }}>Mais detalhes</h2> <span className="muted small">responsável, prazos, projeto, marca</span></summary>
      <div className="grid g4" style={{ gap: 12, marginTop: 16 }}>
        <label className="field"><span>Marca</span>
          <select className="select" value={post.brand_id} onChange={(e) => onPatch({ brand_id: e.target.value })}>
            {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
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
      </div>
    </details>
  );
}

export function VersionsPanel({
  versions, canUpload, onUpload, onToggleFinal, onRemove, onSetPlatform, seed, platform = "", multi = false, ratioOf,
}: {
  versions: Version[]; canUpload: boolean; onUpload?: (f: File, note: string, platform: string) => Promise<void>;
  onToggleFinal?: (v: Version) => void; onRemove?: (v: Version) => void; onSetPlatform?: (v: Version, platform: string) => void;
  seed: string; platform?: string; multi?: boolean; ratioOf?: (platform: string) => string;
}) {
  const [over, setOver] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [onlyHere, setOnlyHere] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const send = async (files: FileList | null) => {
    if (!files?.length || !onUpload) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) await onUpload(f, note, multi && onlyHere ? platform : "");
      setNote("");
    } catch { /* quem recebe o ficheiro já mostra o erro */ } finally { setBusy(false); }
  };
  const ratio = (pl: string) => (ratioOf && pl ? ratioOf(pl) : "4:5").replace(":", " / ");
  const list = multi && platform ? versions.filter((v) => !v.platform || v.platform === platform) : versions;
  return (
    <div className="card pad col" style={{ gap: 14 }}>
      <div className="row">
        <h2>Ficheiros</h2>
        {multi && platform && <span className="small muted row" style={{ gap: 4 }}>para <PlatformIcon name={platform} size={13} /> {platform}</span>}
        <span className="spacer" /><span className="muted small">{list.length ? `${list.length} ${list.length === 1 ? "versão" : "versões"}` : ""}</span>
      </div>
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
      {canUpload && (
        <div className="row wrap" style={{ gap: 8 }}>
          <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder="Nota para esta versão (opcional)" value={note} onChange={(e) => setNote(e.target.value)} />
          {multi && platform && (
            <label className="row small muted" style={{ gap: 6, cursor: "pointer" }}>
              <input type="checkbox" checked={onlyHere} onChange={(e) => setOnlyHere(e.target.checked)} /> Só para {platform}{ratioOf ? ` (${ratioOf(platform)})` : ""}
            </label>
          )}
        </div>
      )}
      {list.length === 0 ? (
        <p className="muted small">Ainda não há ficheiros carregados.</p>
      ) : (
        <div className="grid g3" style={{ gap: 12 }}>
          {list.map((v) => (
            <div key={v.id} className="col" style={{ gap: 6 }}>
              <a href={v.url} target="_blank" rel="noreferrer">
                <Media url={v.url} kind={v.kind} seed={seed + v.n} style={{ aspectRatio: ratio(v.platform || platform) }} controls />
              </a>
              <div className="row small" style={{ gap: 6 }}>
                <b>V{v.n}</b>
                {v.final && <span className="chip t-sage"><Star /> Final</span>}
                <span className="spacer" />
                <span className="faint tiny">{relTime(v.created_at)}</span>
              </div>
              {multi && (
                <span className="tiny muted">
                  {v.platform ? `Só ${v.platform}` : "Todas as redes"}
                  {onSetPlatform && platform && (
                    <> · <button className="linklike tiny" onClick={() => onSetPlatform(v, v.platform ? "" : platform)}>{v.platform ? "usar em todas" : `só ${platform}`}</button></>
                  )}
                </span>
              )}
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

/** Texto de um comentário; "[Slide 2] …" aparece como etiqueta. */
export function MsgText({ text }: { text: string }) {
  const m = text.match(/^\[([^\]]{1,30})\]\s*([\s\S]*)$/);
  if (!m) return <>{text}</>;
  return <><span className="msg-tag">{m[1]}</span> {m[2]}</>;
}

const ROLE_NAME: Record<string, string> = { cliente: "cliente", criativo: "design e vídeo" };

export function Conversation({ comments, me, onSend, title = "Conversa", allowInternal = false, about = "" }: { comments: Comment[]; me: Comment["role"]; onSend: (text: string, internal: boolean) => void | Promise<void>; title?: string; allowInternal?: boolean; about?: string }) {
  const [text, setText] = useState("");
  const [internal, setInternal] = useState(false);
  const [pin, setPin] = useState(false);
  const list = [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <h2>{title}</h2>
      <div className="thread" role="log" aria-live="polite" aria-label={title}>
        {list.length === 0 && <p className="muted small">Ainda sem mensagens.</p>}
        {list.map((c) => (
          <div key={c.id} className={`msg ${c.role === "sistema" ? "sys" : c.role === me ? "mine" : ""} ${c.internal ? "internal" : ""}`}>
            {c.role !== "sistema" && <div className="who">{c.author}{ROLE_NAME[c.role] ? ` (${ROLE_NAME[c.role]})` : ""} · {relTime(c.created_at)}{c.internal && <span className="int-tag">Só equipa</span>}</div>}
            <MsgText text={c.text} />
          </div>
        ))}
      </div>
      <form className="col" style={{ gap: 8 }} onSubmit={async (e) => {
        e.preventDefault();
        const sent = text;
        if (!sent.trim()) return;
        setText("");
        // Se não ficou guardado, o texto volta ao campo.
        try { await onSend((pin && about ? `[${about}] ` : "") + sent.trim(), allowInternal && internal); } catch { setText((t) => t || sent); }
      }}>
        {about && (
          <label className="row small muted" style={{ gap: 6, cursor: "pointer" }}>
            <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} /> Comentário sobre: {about} (o que está na pré-visualização)
          </label>
        )}
        <div className="row">
          <label className="sr-only" htmlFor={`msg-${me}`}>Mensagem</label>
          <input id={`msg-${me}`} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={internal ? "Nota só para a equipa" : "Escreve uma mensagem"} />
          <button className="btn primary" type="submit">Enviar</button>
        </div>
        {allowInternal && (
          <label className="row small muted" style={{ gap: 6, cursor: "pointer" }}>
            <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
            Nota interna: o cliente e os criativos não a veem
          </label>
        )}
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
