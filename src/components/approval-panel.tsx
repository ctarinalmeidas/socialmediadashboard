"use client";
import { useRef, useState } from "react";
import { ArrowUp, BellRing, Lock, Plus, RefreshCw, Send, X } from "lucide-react";
import { Media } from "./ui";
import { MsgText } from "./brief";
import { DecisionBox } from "./decision";
import { baseNet, creativeKind, frameName, variantOf } from "@/lib/posts";
import { dayMonth, daysUntil, relTime } from "@/lib/format";
import type { Approval, Comment, Post, Version } from "@/lib/types";

/** Ficheiros finais da rede aberta, por ordem de slide (o mesmo critério da pré-visualização). */
export function designPool(post: Post, versions: Version[], net: string) {
  const own = net !== baseNet(post) && variantOf(post, net).ownImg;
  const platform = own ? net : "";
  const pool = versions.filter((v) => (v.platform || "") === platform);
  const finals = pool.filter((v) => v.final).sort((a, b) => a.n - b.n || a.created_at.localeCompare(b.created_at));
  const many = ["carousel", "story"].includes(creativeKind(post.format));
  // Ficheiros antigos que nunca foram marcados como finais contam como o ficheiro da imagem única.
  const slots = finals.length || many ? finals : pool.slice(0, 1);
  const older = pool.filter((v) => !slots.includes(v));
  return { platform, slots, older, many };
}

/**
 * O design da publicação, um quadrado por slide ou frame. Carregar num quadrado vazio acrescenta,
 * num cheio substitui (o anterior fica em "Versões anteriores").
 */
export function DesignSlots({ post, versions, net, sel, onSel, onUpload, onRemove }: {
  post: Post; versions: Version[]; net: string; sel: number; onSel: (i: number) => void;
  onUpload: (files: File[], slot: number, platform: string) => Promise<void>; onRemove: (v: Version) => void;
}) {
  const { platform, slots, older, many } = designPool(post, versions, net);
  const count = many ? Math.max(post.slides.length, slots.length, 1) : 1;
  const name = frameName(post.format);
  const ratio = variantOf(post, platform || baseNet(post)).ratio.replace(":", " / ");
  const [busy, setBusy] = useState(-1);
  const [over, setOver] = useState(-1);
  const [history, setHistory] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef(0);
  const send = async (files: FileList | File[] | null, slot: number) => {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    setBusy(slot);
    try { await onUpload(list, Math.min(slot, slots.length), platform); } finally { setBusy(-1); }
  };
  const pick = (k: number) => { target.current = k; onSel(k); input.current?.click(); };
  return (
    <section className="ps-blk">
      <div className="ps-shead">
        <h2 className="ps-sec">Design{platform && <span className="ps-only"> só no {net}</span>}</h2>
        <span className="spacer" />
        {older.length > 0 && <button className="ps-link" onClick={() => setHistory(!history)}>{history ? "Esconder versões anteriores" : `Versões anteriores (${older.length})`}</button>}
      </div>
      <div className={`ap-slots ${count === 1 ? "one" : ""}`}>
        {Array.from({ length: count }, (_, k) => {
          const v = slots[k];
          const label = many ? `${name} ${k + 1}` : post.format;
          return (
            <div key={v?.id ?? `vazio-${k}`} className={`ap-slot ${v ? "full" : ""} ${sel === k && many ? "cur" : ""} ${over === k ? "over" : ""}`} style={{ aspectRatio: ratio }}
              onDragOver={(e) => { e.preventDefault(); setOver(k); }} onDragLeave={() => setOver(-1)}
              onDrop={(e) => { e.preventDefault(); setOver(-1); send(e.dataTransfer.files, k); }}>
              {v ? (
                <>
                  <button className="ap-face" onClick={() => onSel(k)} aria-label={`Ver ${label}`}>
                    <Media url={v.url} kind={v.kind} seed={post.id + k} className="ap-media" />
                  </button>
                  <span className="ap-tag">{many ? k + 1 : relTime(v.created_at)}</span>
                  <span className="ap-acts">
                    <button onClick={() => pick(k)} aria-label={`Substituir ${label}`} title="Substituir"><RefreshCw size={12} /></button>
                    <button onClick={() => onRemove(v)} aria-label={`Apagar ${label}`} title="Apagar"><X size={12} /></button>
                  </span>
                </>
              ) : (
                <button className="ap-empty" onClick={() => pick(k)} disabled={busy >= 0}>
                  {busy === k ? <span className="ap-spin" aria-label="A carregar" /> : <Plus size={18} />}
                  <span>{label}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
      <input ref={input} type="file" hidden multiple={many} accept="image/*,video/*,application/pdf"
        onChange={(e) => { send(e.target.files, target.current); e.target.value = ""; }} />
      {history && (
        <div className="ap-history">
          {older.map((v) => (
            <a key={v.id} href={v.url} target="_blank" rel="noreferrer" className="ap-old" title={`${v.name || "Versão"} · ${relTime(v.created_at)}`}>
              <Media url={v.url} kind={v.kind} seed={post.id + v.n} className="ap-media" style={{ aspectRatio: ratio }} />
              <span>{relTime(v.created_at)}</span>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}

const NOT_SENT = ["Ideia", "Briefing", "Em produção", "Revisão interna"];

/** Estado do cliente numa linha, com a ação seguinte e, quando a resposta chega por outro lado, o registo. */
export function ClientState({ post, ready, onSend, onRemind, onDecide, onPatch }: {
  post: Post; ready: boolean; onSend: () => void; onRemind: () => void;
  onDecide: (v: Approval, t: string) => void | Promise<void>; onPatch: (p: Partial<Post>) => void;
}) {
  const [log, setLog] = useState(false);
  const sent = !NOT_SENT.includes(post.status);
  const waiting = post.status === "Para aprovação";
  const late = waiting && post.approve_by && daysUntil(post.approve_by) < 0;
  const again = post.status === "Alterações pedidas" || post.status === "Rejeitado";
  const [label, tone] = !sent ? ["Ainda não enviada", "idle"]
    : waiting ? [late ? "Prazo passou" : "À espera do cliente", late ? "bad" : "wait"]
    : post.status === "Alterações pedidas" ? ["Aprovada com alterações", "warn"]
    : post.status === "Rejeitado" ? ["Rejeitada", "bad"]
    : post.status === "Publicado" ? ["Publicada", "ok"] : ["Aprovada", "ok"];
  return (
    <section className="ps-blk">
      <div className="ps-shead">
        <h2 className="ps-sec">Cliente</h2>
        <span className="spacer" />
        {post.round > 1 && <span className="tiny muted">Ronda {post.round}</span>}
      </div>
      <div className="ps-grp">
        <div className="ps-row ap-state">
          <span className={`ap-dot ${tone}`} aria-hidden />
          <div className="ap-st">
            <b>{label}</b>
            {(waiting || !sent) && (
              <label className="ap-due">
                {post.approve_by ? `Responder até ${dayMonth(post.approve_by)}` : "Definir prazo de resposta"}
                <input type="date" value={post.approve_by} onChange={(e) => onPatch({ approve_by: e.target.value })} aria-label="Responder até" />
              </label>
            )}
          </div>
          {!sent && <button className="btn primary sm" onClick={onSend} disabled={!ready} title={ready ? "" : "Carregue o design ou escreva a legenda antes de enviar"}><Send /> Enviar</button>}
          {waiting && <button className="btn sm" onClick={onRemind}><BellRing /> Lembrar</button>}
          {again && <button className="btn primary sm" onClick={onSend}><Send /> Reenviar</button>}
        </div>
        {sent && post.status !== "Publicado" && (
          <div className="ps-row">
            {log
              ? <DecisionBox post={post} who="equipa" compact onDecide={async (v, t) => { await onDecide(v, t); setLog(false); }} />
              : <button className="ps-link" onClick={() => setLog(true)}>{waiting ? "Registar resposta recebida por email ou reunião" : "Mudar a resposta"}</button>}
          </div>
        )}
      </div>
    </section>
  );
}

/** Comentários em bolhas, com uma só caixa de escrita: etiqueta do slide e nota interna em pílulas. */
export function Chat({ comments, me, onSend, allowInternal = false, about = "", title = "Comentários" }: {
  comments: Comment[]; me: Comment["role"]; onSend: (text: string, internal: boolean) => void; allowInternal?: boolean; about?: string; title?: string;
}) {
  const [text, setText] = useState("");
  const [internal, setInternal] = useState(false);
  const [pin, setPin] = useState(false);
  const list = [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const submit = () => {
    if (!text.trim()) return;
    onSend((pin && about ? `[${about}] ` : "") + text.trim(), allowInternal && internal);
    setText("");
  };
  return (
    <section className="ps-blk">
      <h2 className="ps-sec">{title}</h2>
      <div className="ap-chat">
        {list.length > 0 && (
          <div className="thread" role="log" aria-live="polite" aria-label={title}>
            {list.map((c) => (
              <div key={c.id} className={`msg ${c.role === "sistema" ? "sys" : c.role === me ? "mine" : ""} ${c.internal ? "internal" : ""}`}>
                {c.role !== "sistema" && c.role !== me && <div className="who">{c.author} · {relTime(c.created_at)}</div>}
                <MsgText text={c.text} />
              </div>
            ))}
          </div>
        )}
        <form className={`ap-compose ${internal ? "int" : ""}`} onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {about && <button type="button" className={`ap-pill ${pin ? "on" : ""}`} aria-pressed={pin} onClick={() => setPin(!pin)} title="Ligar o comentário ao slide que está à vista">{about}</button>}
          <label className="sr-only" htmlFor={`chat-${me}`}>Mensagem</label>
          <input id={`chat-${me}`} value={text} onChange={(e) => setText(e.target.value)} placeholder={internal ? "Nota só para a equipa" : "Escrever um comentário"} />
          {allowInternal && <button type="button" className={`ap-ic ${internal ? "on" : ""}`} aria-pressed={internal} aria-label="Nota interna, o cliente não a vê" title="Nota interna: o cliente e os criativos não a veem" onClick={() => setInternal(!internal)}><Lock size={14} /></button>}
          <button type="submit" className="ap-send" aria-label="Enviar" disabled={!text.trim()}><ArrowUp size={16} strokeWidth={2.5} /></button>
        </form>
      </div>
    </section>
  );
}
