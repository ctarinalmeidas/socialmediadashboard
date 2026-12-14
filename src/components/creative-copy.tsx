"use client";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Copy, Check, Plus, Trash2 } from "lucide-react";
import { AutoText } from "./brief";
import { creativeKind, frameName, patchSlide, slideCopy, type CreativeKind } from "@/lib/posts";
import { uid } from "@/lib/format";
import { useCopy } from "./ui";
import type { Post, Slide } from "@/lib/types";

export const PLURAL: Record<CreativeKind, string> = { image: "imagens", carousel: "slides", video: "cenas", story: "frames" };

const VISUAL_HINT: Record<CreativeKind, string> = {
  image: "O que se vê, luz, cores e onde fica o logótipo",
  carousel: "O que se vê neste slide",
  video: "Plano, movimento de câmara e o que se vê",
  story: "O que se vê neste frame",
};

/** Papel do slide na sequência: capa, gancho, fecho. */
function roleOf(kind: CreativeKind, i: number, n: number): string {
  if (kind === "carousel") return i === 0 ? "Capa" : n > 2 && i === n - 1 ? "Fecho" : "";
  if (kind === "video") return i === 0 ? "Gancho" : n > 2 && i === n - 1 ? "Fecho" : "";
  return "";
}

/**
 * Copy do criativo: o texto que vai dentro de cada imagem, slide, cena ou frame,
 * visto um a um sem imagem, com as indicações ao lado. Muda conforme o formato.
 */
export function CreativeCopy({ post, editable, onPatch, ratio, sel: selIn, onSel, compact }: {
  post: Post; editable: boolean; onPatch: (p: Partial<Post>) => void; ratio: string;
  /** Slide escolhido, partilhado com a pré-visualização. */
  sel?: number; onSel?: (i: number) => void;
  /** Sem o palco grande (a pré-visualização ao lado já mostra o slide). */
  compact?: boolean;
}) {
  const kind = creativeKind(post.format);
  const name = frameName(post.format);
  const single = kind === "image";
  const real = single ? post.slides.slice(0, 1) : post.slides;
  const slides: Slide[] = real.length ? real : editable ? [{ id: "novo", text: "" }] : [];
  const [selLocal, setSelLocal] = useState(0);
  const sel = selIn ?? selLocal;
  const setSel = (x: number | ((p: number) => number)) => {
    const v = typeof x === "function" ? x(sel) : x;
    if (onSel) onSel(v); else setSelLocal(v);
  };
  const [copied, setCopied] = useState(false);
  const copy = useCopy();
  useEffect(() => { if (sel > slides.length - 1) setSel(Math.max(0, slides.length - 1)); }, [slides.length, sel]);
  useEffect(() => { setCopied(false); }, [sel]);

  if (slides.length === 0) return <p className="small muted">Sem copy definido.</p>;
  const i = Math.min(sel, slides.length - 1);
  const cur = slides[i];
  const c = slideCopy(cur);
  const [w, h] = ratio.split(":").map(Number);
  const tall = h / (w || 1) > 1.5;
  const role = roleOf(kind, i, slides.length);

  const save = (patch: Partial<Slide>) => {
    if (cur.id === "novo") onPatch({ slides: [patchSlide({ id: uid("s"), text: "" }, patch)] });
    else onPatch({ slides: post.slides.map((s) => (s.id === cur.id ? patchSlide(s, patch) : s)) });
  };
  const add = () => {
    const base = real.length ? post.slides : [];
    onPatch({ slides: [...base, { id: uid("s"), text: "" }] });
    setSel(base.length);
  };
  const remove = () => {
    onPatch({ slides: post.slides.filter((s) => s.id !== cur.id) });
    setSel(Math.max(0, i - 1));
  };
  const move = (d: number) => setSel((x) => Math.min(slides.length - 1, Math.max(0, x + d)));
  const field = (label: string, key: keyof Slide, placeholder: string, big?: boolean) => {
    const value = (c as Record<string, string>)[key] ?? "";
    if (!editable && !value) return null;
    return (
      <div className="crv-field">
        <span className="crv-label">{label}</span>
        <AutoText key={cur.id + key} value={value} editable={editable} placeholder={placeholder} label={`${label} do ${name.toLowerCase()} ${i + 1}`}
          className={big ? "crv-title" : undefined} onCommit={(v) => save({ [key]: v })} />
      </div>
    );
  };

  if (compact) {
    return (
      <div className="crv-compact">
        {!single && (
          <div className="crv-pills" role="tablist" aria-label={PLURAL[kind]}>
            {slides.map((s, k) => {
              const sc = slideCopy(s);
              const r = roleOf(kind, k, slides.length);
              return (
                <button key={s.id} role="tab" aria-selected={k === i} className={k === i ? "on" : ""} onClick={() => setSel(k)}
                  title={sc.title || sc.body || undefined} aria-label={`${name} ${k + 1}${r ? ` (${r})` : ""}`}>{k + 1}</button>
              );
            })}
            {editable && <button className="add" onClick={add} aria-label={`Acrescentar ${name.toLowerCase()}`}><Plus size={15} /></button>}
            <span className="spacer" />
            {role && <span className="small muted">{role}</span>}
            {editable && real.length > 0 && (
              <button className="btn ghost sm icon-btn" aria-label={`Remover ${name.toLowerCase()} ${i + 1}`} onClick={remove}><Trash2 size={13} /></button>
            )}
          </div>
        )}
        <div className="crv-group" key={cur.id}>
          {field(kind === "video" ? "Texto no ecrã" : "Título", "title", kind === "video" ? "O que aparece escrito nesta cena" : "Título", true)}
          {field("Texto principal", "body", "Texto de apoio")}
        </div>
        <div className="crv-group">
          {kind === "video" && field("Tempo", "time", "0:00 a 0:03")}
          {field(kind === "video" ? "Plano" : "Indicações visuais", "visual", VISUAL_HINT[kind])}
          {kind === "video" && field("Voz off", "voice", "O que se diz nesta cena")}
          {kind === "story" && field("Sticker", "sticker", "Sondagem, pergunta, link ou contagem")}
        </div>
        {(c.title || c.body) && (
          <button className="btn ghost sm" style={{ alignSelf: "flex-start" }}
            onClick={async () => setCopied(await copy([c.title, c.body].filter(Boolean).join("\n")))}>
            {copied ? <Check /> : <Copy />} {copied ? "Copiado" : `Copiar texto ${single ? "da imagem" : `do ${name.toLowerCase()} ${i + 1}`}`}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="crv">
      <div className="crv-stage-col">
        <div className={`crv-stage ${tall ? "tall" : ""} ${kind === "story" ? "story" : ""}`} style={{ ["--ar" as string]: `${w} / ${h}` }}
          tabIndex={slides.length > 1 ? 0 : undefined} aria-label={`${name} ${i + 1} de ${slides.length}`}
          onKeyDown={(e) => { if (e.key === "ArrowRight") move(1); if (e.key === "ArrowLeft") move(-1); }}>
          {c.time && <span className="crv-time">{c.time}</span>}
          <div className="crv-copy">
            {c.title ? <b>{c.title}</b> : <b className="faint">Título</b>}
            {c.body && <span>{c.body}</span>}
            {kind === "story" && c.sticker && <span className="crv-sticker">{c.sticker}</span>}
          </div>
        </div>
        {!single && (
          <div className="crv-nav">
            <button className="btn ghost sm icon-btn" aria-label={`${name} anterior`} disabled={i === 0} onClick={() => move(-1)}><ChevronLeft /></button>
            <span className="small muted">{i + 1} de {slides.length}</span>
            <button className="btn ghost sm icon-btn" aria-label={`${name} seguinte`} disabled={i === slides.length - 1} onClick={() => move(1)}><ChevronRight /></button>
          </div>
        )}
        {!single && (
          <div className="crv-strip" role="list" aria-label={PLURAL[kind]}>
            {slides.map((s, k) => {
              const sc = slideCopy(s);
              return (
                <button key={s.id} role="listitem" className={`crv-thumb ${k === i ? "on" : ""} ${tall ? "tall" : ""}`} style={{ ["--ar" as string]: `${w} / ${h}` }}
                  aria-label={`${name} ${k + 1}${sc.title ? `: ${sc.title}` : ""}`} aria-current={k === i} onClick={() => setSel(k)}>
                  <span className="n">{k + 1}</span>
                  <span className="t">{sc.title || sc.body}</span>
                </button>
              );
            })}
            {editable && (
              <button className={`crv-thumb add ${tall ? "tall" : ""}`} style={{ ["--ar" as string]: `${w} / ${h}` }} onClick={add} aria-label={`Acrescentar ${name.toLowerCase()}`}><Plus /></button>
            )}
          </div>
        )}
      </div>

      <div className="crv-side">
        <div className="crv-head">
          <h3>{single ? "Texto na imagem" : `${name} ${i + 1}`}</h3>
          {role && <span className="small muted">{role}</span>}
          <span className="spacer" />
          {editable && !single && real.length > 0 && (
            <button className="btn ghost sm icon-btn" aria-label={`Remover ${name.toLowerCase()} ${i + 1}`} onClick={remove}><Trash2 size={13} /></button>
          )}
        </div>
        <div className="crv-group">
          {field(kind === "video" ? "Texto no ecrã" : "Título", "title", kind === "video" ? "O que aparece escrito nesta cena" : "Título", true)}
          {field("Texto principal", "body", "Texto de apoio")}
        </div>
        {(c.title || c.body) && (
          <button className="btn sm" style={{ alignSelf: "flex-start" }}
            onClick={async () => setCopied(await copy([c.title, c.body].filter(Boolean).join("\n")))}>
            {copied ? <Check /> : <Copy />} {copied ? "Copiado" : "Copiar texto"}
          </button>
        )}
        <div className="crv-group">
          {kind === "video" && field("Tempo", "time", "0:00 a 0:03")}
          {field(kind === "video" ? "Plano" : "Indicações visuais", "visual", VISUAL_HINT[kind])}
          {kind === "video" && field("Voz off", "voice", "O que se diz nesta cena")}
          {kind === "story" && field("Sticker", "sticker", "Sondagem, pergunta, link ou contagem")}
        </div>
      </div>
    </div>
  );
}
