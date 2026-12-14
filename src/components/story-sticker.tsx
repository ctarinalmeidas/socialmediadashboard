"use client";
import { AtSign, Ban, Images, Link, ListChecks, MapPin, MessageCircleQuestionMark, SlidersHorizontal, Timer, Vote } from "lucide-react";
import { AutoText } from "./brief";
import { STICKERS, stickerDef, stickerKindOf, stickerText, type StickerKind } from "@/lib/stickers";
import type { Slide } from "@/lib/types";

const ICON: Record<StickerKind, React.ReactNode> = {
  poll: <Vote size={14} />, question: <MessageCircleQuestionMark size={14} />, quiz: <ListChecks size={14} />,
  slider: <SlidersHorizontal size={14} />, countdown: <Timer size={14} />, link: <Link size={14} />,
  addyours: <Images size={14} />, mention: <AtSign size={14} />, location: <MapPin size={14} />,
};

function left(iso: string): [string, string, string] {
  const t = Date.parse(iso);
  if (!iso || Number.isNaN(t)) return ["00", "00", "00"];
  const m = Math.max(0, Math.floor((t - Date.now()) / 60000));
  const p = (n: number) => String(n).padStart(2, "0");
  return [p(Math.floor(m / 1440)), p(Math.floor((m % 1440) / 60)), p(m % 60)];
}

/** O sticker desenhado como aparece no story. */
export function StickerView({ slide }: { slide: Slide }) {
  const k = stickerKindOf(slide);
  if (!k) return null;
  const d = stickerDef(k)!;
  const text = stickerText(slide) || d.ph;
  const opts = (slide.stickerOpts ?? []).map((o) => o.trim());
  const pick = (n: number, fallback: string[]) => Array.from({ length: n }, (_, i) => opts[i] || fallback[i] || `Opção ${i + 1}`);
  switch (k) {
    case "poll":
      return (
        <div className="stk stk-card stk-poll">
          <b>{text}</b>
          {pick(2, ["Sim", "Não"]).map((o, i) => <span key={i} className="stk-opt">{o}</span>)}
        </div>
      );
    case "quiz":
      return (
        <div className="stk stk-card stk-quiz">
          <b className="stk-band">{text}</b>
          {pick(Math.max(2, opts.filter(Boolean).length || 3), []).map((o, i) => <span key={i} className="stk-opt"><i>{"ABCD"[i]}</i>{o}</span>)}
        </div>
      );
    case "question":
      return (
        <div className="stk stk-card stk-q">
          <b className="stk-band">{text}</b>
          <span className="stk-field">Escreve algo…</span>
        </div>
      );
    case "slider":
      return (
        <div className="stk stk-card stk-slider">
          <b>{text}</b>
          <span className="stk-track"><span className="stk-knob">{opts[0] || "😍"}</span></span>
        </div>
      );
    case "countdown": {
      const [dd, hh, mm] = left(opts[0] ?? "");
      return (
        <div className="stk stk-card stk-count">
          <b>{text}</b>
          <span className="stk-digits"><span>{dd}<small>dias</small></span><span>{hh}<small>horas</small></span><span>{mm}<small>min</small></span></span>
        </div>
      );
    }
    case "addyours":
      return (
        <div className="stk stk-card stk-add">
          <span className="stk-kicker"><Images size={12} /> Adiciona o teu</span>
          <b>{text}</b>
          <span className="stk-btn">Adicionar</span>
        </div>
      );
    case "link":
      return <span className="stk stk-pill stk-link"><Link size={13} /> {(text || "Link").toUpperCase()}</span>;
    case "mention":
      return <span className="stk stk-pill stk-grad">{(text.startsWith("@") ? text : `@${text}`).toUpperCase()}</span>;
    case "location":
      return <span className="stk stk-pill stk-grad stk-loc"><MapPin size={13} /> {text.toUpperCase()}</span>;
  }
}

/** Escolha do sticker de um frame e os campos que esse sticker pede. */
export function StickerField({ slide, onSave }: { slide: Slide; onSave: (p: Partial<Slide>) => void }) {
  const k = stickerKindOf(slide);
  const d = k ? stickerDef(k) : undefined;
  const opts = slide.stickerOpts ?? [];
  const setOpt = (i: number, v: string) => { const next = [...opts]; next[i] = v; onSave({ stickerKind: k, stickerOpts: next }); };
  const choose = (v: string) => {
    if (!v) return onSave({ stickerKind: "", sticker: "", stickerOpts: [] });
    const def = stickerDef(v)!;
    onSave({ stickerKind: v, sticker: k === v ? slide.sticker : "", stickerOpts: "opts" in def ? [...def.opts] : [] });
  };
  return (
    <div className="ps-row">
      <span className="ps-rl">Sticker</span>
      <div className="stk-pick" role="radiogroup" aria-label="Sticker">
        <button role="radio" aria-checked={!k} className={!k ? "on" : ""} onClick={() => choose("")} title="Sem sticker"><Ban size={14} /><span>Nenhum</span></button>
        {STICKERS.map((s) => (
          <button key={s.v} role="radio" aria-checked={k === s.v} className={k === s.v ? "on" : ""} onClick={() => choose(s.v)}>{ICON[s.v]}<span>{s.label}</span></button>
        ))}
      </div>
      {d && (
        <div className="stk-fields" key={k}>
          <AutoText key={slide.id + k} value={stickerText(slide)} editable placeholder={d.ph} label={`Texto do sticker ${d.label}`} className="ps-rv"
            onCommit={(sticker) => onSave({ stickerKind: k, sticker })} />
          {(k === "poll" || k === "quiz") && (
            <div className="stk-opts">
              {Array.from({ length: k === "poll" ? 2 : Math.min(4, Math.max(3, opts.length)) }, (_, i) => (
                <input key={slide.id + i} className="stk-in" defaultValue={opts[i] ?? ""} placeholder={k === "quiz" && i === 0 ? "Resposta certa" : `Opção ${i + 1}`}
                  aria-label={`Opção ${i + 1}`} onBlur={(e) => e.target.value !== (opts[i] ?? "") && setOpt(i, e.target.value)} />
              ))}
              {k === "quiz" && opts.length < 4 && <button className="ps-link" onClick={() => setOpt(Math.max(3, opts.length), "")}>Mais uma opção</button>}
            </div>
          )}
          {k === "slider" && <input className="stk-in emoji" defaultValue={opts[0] ?? "😍"} maxLength={4} aria-label="Emoji da barra" onBlur={(e) => setOpt(0, e.target.value)} />}
          {k === "countdown" && <input className="stk-in" type="datetime-local" defaultValue={opts[0] ?? ""} aria-label="Data e hora da contagem" onChange={(e) => setOpt(0, e.target.value)} />}
          {k === "link" && <input className="stk-in" type="url" defaultValue={opts[0] ?? ""} placeholder="https://" aria-label="Endereço do link" onBlur={(e) => setOpt(0, e.target.value.trim())} />}
        </div>
      )}
    </div>
  );
}
