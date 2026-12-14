"use client";
import { useState } from "react";
import { CalendarDays, Clock, X as Close } from "lucide-react";
import { AutoText } from "./brief";
import { NetLogo, NET_COLOR, PlatformIcon } from "./platform-icon";
import { CAPTION_RULES, checkCaption, type BrandCheck } from "@/lib/caption-check";
import { variantOf, withVariant } from "@/lib/posts";
import { FORMATS } from "@/lib/constants";
import { dayMonth, weekday } from "@/lib/format";
import type { Post, Variant } from "@/lib/types";

/* ---------- Formato ---------- */

const MAIN_FORMATS: { v: string; label: string }[] = [
  { v: "Imagem única", label: "Imagem" },
  { v: "Carrossel", label: "Carrossel" },
  { v: "Reel", label: "Reel" },
  { v: "Stories", label: "Story" },
];

/** Redes onde cada formato existe. */
export function allowedFor(format: string): string[] | null {
  if (format === "Stories") return ["Instagram", "Facebook"];
  return null;
}

/** Seletor de formato em segmentos, com o fundo branco a deslizar. */
export function FormatPicker({ value, onChange }: { value: string; onChange: (f: string) => void }) {
  const idx = MAIN_FORMATS.findIndex((f) => f.v === value);
  const others = FORMATS.filter((f) => !MAIN_FORMATS.some((m) => m.v === f));
  return (
    <div className="fmt-pick">
      <div className="fmt-seg" role="radiogroup" aria-label="Formato">
        <span className="fmt-thumb" aria-hidden style={{ transform: `translateX(${Math.max(idx, 0) * 100}%)`, opacity: idx < 0 ? 0 : 1 }} />
        {MAIN_FORMATS.map((f) => (
          <button key={f.v} role="radio" aria-checked={f.v === value} className={f.v === value ? "on" : ""} onClick={() => onChange(f.v)}>{f.label}</button>
        ))}
      </div>
      <label className={`fmt-more ${idx < 0 ? "on" : ""}`}>
        <span>{idx < 0 ? value : "Outro"}</span>
        <select value={idx < 0 ? value : ""} onChange={(e) => e.target.value && onChange(e.target.value)} aria-label="Outro formato">
          <option value="">Outro formato</option>
          {others.map((f) => <option key={f}>{f}</option>)}
        </select>
      </label>
    </div>
  );
}

/* ---------- Canais ---------- */

const MAIN_NETS = ["Instagram", "Facebook", "TikTok", "LinkedIn", "X"];

/** Círculos com o logótipo de cada rede: cheios quando a publicação vai para essa rede. */
export function ChannelPicker({ value, format, onChange }: { value: string[]; format: string; onChange: (nets: string[]) => void }) {
  const allowed = allowedFor(format);
  const list = [...MAIN_NETS, ...value.filter((v) => !MAIN_NETS.includes(v))];
  return (
    <div className="ch-pick" role="group" aria-label="Canais">
      {list.map((n) => {
        const ok = !allowed || allowed.includes(n);
        const on = ok && value.includes(n);
        return (
          <button key={n} className={`ch ${on ? "on" : ""}`} style={{ ["--c" as string]: NET_COLOR[n] ?? "#1d1d1f" }}
            aria-pressed={on} aria-label={n} disabled={!ok} title={ok ? n : `${n} não tem este formato`}
            onClick={() => onChange(on ? value.filter((x) => x !== n) : [...value.filter((x) => !allowed || allowed.includes(x)), n])}>
            <NetLogo name={n} size={n === "X" ? 16 : 19} />
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Dia e hora ---------- */

export function WhenField({ date, time, onChange }: { date: string; time: string; onChange: (p: { date?: string; time?: string }) => void }) {
  return (
    <div className="when">
      <label className="when-part">
        <CalendarDays size={17} />
        <span className="col" style={{ gap: 0 }}>
          <span className="when-lbl">Dia</span>
          <b>{date ? `${weekday(date)}, ${dayMonth(date)}` : "Escolher dia"}</b>
        </span>
        <input type="date" value={date} onChange={(e) => onChange({ date: e.target.value })} aria-label="Dia da publicação" />
      </label>
      <span className="when-sep" aria-hidden />
      <label className="when-part">
        <Clock size={17} />
        <span className="col" style={{ gap: 0 }}>
          <span className="when-lbl">Hora</span>
          <b>{time || "Escolher hora"}</b>
        </span>
        <input type="time" value={time} onChange={(e) => onChange({ time: e.target.value })} aria-label="Hora da publicação" />
      </label>
    </div>
  );
}

/* ---------- Hashtags ---------- */

const split = (s: string) => (s.match(/#?[\p{L}\p{N}_]+/gu) ?? []).map((t) => (t.startsWith("#") ? t : "#" + t));

/** Hashtags uma a uma, com o limite de cada rede (o Instagram aceita até 5). */
export function HashtagField({ value, editable, net, onCommit }: { value: string; editable: boolean; net: string; onCommit: (v: string) => void }) {
  const tags = split(value);
  const [draft, setDraft] = useState("");
  const max = net === "Instagram" ? 5 : CAPTION_RULES[net]?.tags[1];
  const add = () => {
    const t = split(draft);
    if (!t.length) return;
    const next = [...tags, ...t.filter((x) => !tags.some((y) => y.toLowerCase() === x.toLowerCase()))];
    onCommit(next.join(" "));
    setDraft("");
  };
  return (
    <div className="tags">
      <div className="tags-head">
        <span className="tags-lbl">Hashtags</span>
        <span className="spacer" />
        {max != null && <span className={`tiny ${tags.length > max ? "warn-ink" : "muted"}`}>{tags.length} de {max}{net === "Instagram" ? " no Instagram" : ` recomendadas no ${net}`}</span>}
      </div>
      <div className="tags-box">
        {tags.map((t) => (
          <span key={t} className="tag">
            {t}
            {editable && <button aria-label={`Remover ${t}`} onClick={() => onCommit(tags.filter((x) => x !== t).join(" "))}><Close size={11} /></button>}
          </span>
        ))}
        {editable && (
          <input value={draft} placeholder={tags.length ? "Acrescentar" : "#hashtag"} aria-label="Acrescentar hashtag"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " " || e.key === ",") { e.preventDefault(); add(); } if (e.key === "Backspace" && !draft && tags.length) onCommit(tags.slice(0, -1).join(" ")); }}
            onBlur={add} />
        )}
        {!editable && !tags.length && <span className="faint small">Sem hashtags</span>}
      </div>
    </div>
  );
}

/* ---------- Legenda e hashtags ---------- */

const LIMIT: Record<string, number> = { Instagram: 2200, Facebook: 63206, TikTok: 4000, LinkedIn: 3000, X: 280, YouTube: 5000, Pinterest: 500 };

/**
 * O texto da publicação (legenda e hashtags), separado do texto que vai dentro do criativo.
 * Por defeito é igual em todos os canais; com "Personalizar por canal" o canal escolhido no topo ganha texto próprio.
 */
export function PostCopy({ post, net, editable, onPatch, rules, assist }: {
  post: Post; net: string; editable: boolean; onPatch: (p: Partial<Post>) => void; rules?: BrandCheck;
  assist?: (current: string, apply: (caption: string, hashtags: string) => void) => React.ReactNode;
}) {
  const platforms = post.platforms.length ? post.platforms : [net];
  const multi = platforms.length > 1;
  const owns = platforms.filter((p) => variantOf(post, p).own);
  const [customOn, setCustom] = useState(owns.length > 0);
  if (post.format === "Stories") {
    return (
      <section className="cmp-card">
        <header className="cmp-head">
          <span className="cmp-icon post" aria-hidden><PlatformIcon name={net} size={15} /></span>
          <div className="col" style={{ gap: 0 }}>
            <h2>Legenda e hashtags</h2>
            <span className="small muted">Os stories não levam legenda. O texto vai dentro de cada frame, mais abaixo.</span>
          </div>
        </header>
      </section>
    );
  }
  const custom = multi && (customOn || owns.length > 0);
  const v = variantOf(post, net);
  const own = custom && v.own;
  const caption = own ? v.caption : post.caption;
  const hashtags = own ? v.hashtags : post.hashtags;
  const setOwn = (patch: Partial<Variant>) => onPatch({ variants: withVariant(post, net, patch) });
  const save = (c: Partial<{ caption: string; hashtags: string }>) => (own ? setOwn(c) : onPatch(c));
  const len = (caption + (hashtags ? " " + hashtags : "")).length;
  const limit = LIMIT[net];
  const checks = checkCaption(caption, hashtags, net, rules);
  const issues = checks.filter((c) => !c.ok);

  const toggle = () => {
    if (custom) {
      // Desligar: todos os canais voltam ao texto base.
      onPatch({ variants: (post.variants ?? []).map((x) => ({ ...x, caption: "", hashtags: "" })) });
      setCustom(false);
    } else setCustom(true);
  };

  return (
    <section className="cmp-card">
      <header className="cmp-head">
        <span className="cmp-icon post" aria-hidden><PlatformIcon name={net} size={15} /></span>
        <div className="col" style={{ gap: 0 }}>
          <h2>Legenda e hashtags</h2>
          <span className="small muted">
            {!multi ? `Texto da publicação no ${net}` : own ? <>Só no <b>{net}</b></> : custom ? `Texto base, usado no ${net}` : "Igual em todos os canais"}
          </span>
        </div>
        <span className="spacer" />
        {editable && assist?.(caption, (c, h) => save({ caption: c, hashtags: h }))}
        {editable && multi && (
          <label className="switch-row">
            <span className="small">Personalizar por canal</span>
            <button role="switch" aria-checked={custom} className={`switch ${custom ? "on" : ""}`} onClick={toggle} aria-label="Personalizar por canal"><span /></button>
          </label>
        )}
      </header>

      {custom && editable && (
        <div className="own-bar">
          <span className="small"><PlatformIcon name={net} size={13} /> {own ? `O ${net} tem texto próprio.` : `O ${net} usa o texto base.`}</span>
          <span className="spacer" />
          {own
            ? <button className="btn ghost sm" onClick={() => setOwn({ caption: "", hashtags: "" })}>Voltar ao texto base</button>
            : <button className="btn sm" onClick={() => setOwn({ caption: post.caption || " ", hashtags: post.hashtags })}>Escrever texto só para o {net}</button>}
        </div>
      )}

      <div className="cmp-body">
        <span className="tags-lbl">Legenda</span>
        <AutoText key={net + own} value={caption.trim() ? caption : ""} editable={editable} placeholder="Escreve a legenda" label="Legenda"
          className="cap-input" onCommit={(t) => save({ caption: t })} />
        <div className="cap-meta tiny muted">
          <span className="spacer" />
          {limit ? <span className={len > limit ? "warn-ink" : ""}>{len.toLocaleString("pt-PT")} / {limit.toLocaleString("pt-PT")} caracteres</span> : null}
        </div>
        <HashtagField key={net + own + "h"} value={hashtags} editable={editable} net={net} onCommit={(t) => save({ hashtags: t })} />
      </div>

      {checks.length > 0 && (
        <details className="cap-check">
          <summary>{issues.length ? `${issues.length} ${issues.length === 1 ? "sugestão" : "sugestões"} para o ${net}` : `Legenda pronta para o ${net}`}</summary>
          <ul>{checks.map((c) => <li key={c.text} className={c.ok ? "ok" : "no"}><span aria-hidden>{c.ok ? "✓" : "•"}</span> {c.text}</li>)}</ul>
          <span className="tiny muted">{CAPTION_RULES[net]?.note}</span>
        </details>
      )}
    </section>
  );
}
