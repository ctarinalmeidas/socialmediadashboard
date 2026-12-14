"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Hash, Plus, Sparkles, Trash2, X as Close } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { ToolStatus } from "./tool-ui";
import { AutoText } from "./brief";
import { Media } from "./ui";
import { NetLogo, NET_COLOR } from "./platform-icon";
import { allowedFor } from "./composer";
import { baseNet, creativeKind, frameName, patchSlide, slideCopy, variantOf, withVariant } from "@/lib/posts";
import { RATIOS } from "@/lib/constants";
import { dayMonth, uid, weekday } from "@/lib/format";
import type { Post, Slide, Variant } from "@/lib/types";

const MAIN_NETS = ["Instagram", "Facebook", "TikTok", "LinkedIn", "X"];
const LIMIT: Record<string, number> = { Instagram: 2200, Facebook: 63206, TikTok: 4000, LinkedIn: 3000, X: 280, YouTube: 5000, Pinterest: 500 };

/** Dia e hora em duas pílulas compactas, com os seletores nativos por baixo. */
export function WhenChips({ date, time, onChange }: { date: string; time: string; onChange: (p: { date?: string; time?: string }) => void }) {
  return (
    <div className="ps-when">
      <label className="ps-chip">
        <CalendarDays size={15} aria-hidden />
        <span>{date ? `${weekday(date).slice(0, 3)}, ${dayMonth(date)}` : "Dia"}</span>
        <input type="date" value={date} onChange={(e) => onChange({ date: e.target.value })} aria-label="Dia da publicação" />
      </label>
      <label className="ps-chip">
        <Clock size={15} aria-hidden />
        <span>{time || "Hora"}</span>
        <input type="time" value={time} onChange={(e) => onChange({ time: e.target.value })} aria-label="Hora da publicação" />
      </label>
    </div>
  );
}

/**
 * Canais com o logótipo de cada rede. Carregar num canal abre-o no feed (e junta-o, se ainda não estava).
 * "Retirar" ao lado do nome tira o canal aberto da publicação.
 */
export function ChannelStrip({ post, net, onNet, onPatch }: { post: Post; net: string; onNet: (n: string) => void; onPatch: (p: Partial<Post>) => void }) {
  const allowed = allowedFor(post.format);
  const list = [...MAIN_NETS, ...post.platforms.filter((v) => !MAIN_NETS.includes(v))];
  const open = (n: string, on: boolean) => {
    if (!on) onPatch({ platforms: [...post.platforms.filter((x) => !allowed || allowed.includes(x)), n] });
    onNet(n);
  };
  const drop = () => {
    const rest = post.platforms.filter((x) => x !== net);
    onPatch({ platforms: rest });
    onNet(rest.includes("Instagram") ? "Instagram" : rest[0]);
  };
  return (
    <div className="ps-chans">
      <div className="ps-chrow" role="group" aria-label="Canais">
        {list.map((n) => {
          const ok = !allowed || allowed.includes(n);
          const on = ok && post.platforms.includes(n);
          const cur = on && n === net;
          const v = variantOf(post, n);
          return (
            <button key={n} className={`ps-ch ${on ? "on" : ""} ${cur ? "cur" : ""}`} data-net={n} style={{ ["--c" as string]: NET_COLOR[n] ?? "#1d1d1f" }}
              aria-pressed={cur} aria-label={on ? n : `Juntar ${n}`} disabled={!ok} title={!ok ? `${n} não tem este formato` : on ? n : `Juntar ${n}`}
              onClick={() => open(n, on)}>
              <NetLogo name={n} size={n === "X" ? 14 : 17} />
              {on && (v.own || v.ownImg) && <span className="ps-diff" aria-label="com alterações" />}
            </button>
          );
        })}
      </div>
      <span className="ps-chname" key={net}>{net}</span>
      {post.platforms.length > 1 && post.platforms.includes(net) && <button className="ps-link" onClick={drop}>Retirar</button>}
    </div>
  );
}

const VISUAL_HINT: Record<string, string> = {
  image: "O que se vê, luz, cores e onde fica o logótipo",
  carousel: "O que se vê neste slide",
  video: "Plano, movimento de câmara e o que se vê",
  story: "O que se vê neste frame",
};

function roleOf(kind: string, i: number, n: number): string {
  if (kind === "carousel") return i === 0 ? "Capa" : n > 2 && i === n - 1 ? "Fecho" : "";
  if (kind === "video") return i === 0 ? "Gancho" : n > 2 && i === n - 1 ? "Fecho" : "";
  return "";
}

/** O texto que vai dentro do criativo, uma peça de cada vez, em linhas agrupadas como no Keynote. */
export function SlideInspector({ post, onPatch, sel, onSel }: { post: Post; onPatch: (p: Partial<Post>) => void; sel: number; onSel: (i: number) => void }) {
  const kind = creativeKind(post.format);
  const name = frameName(post.format);
  const single = kind === "image";
  const real = single ? post.slides.slice(0, 1) : post.slides;
  const slides: Slide[] = real.length ? real : [{ id: "novo", text: "" }];
  const i = Math.min(sel, slides.length - 1);
  const cur = slides[i];
  const c = slideCopy(cur);
  const role = roleOf(kind, i, slides.length);
  const save = (patch: Partial<Slide>) => {
    if (cur.id === "novo") onPatch({ slides: [patchSlide({ id: uid("s"), text: "" }, patch)] });
    else onPatch({ slides: post.slides.map((s) => (s.id === cur.id ? patchSlide(s, patch) : s)) });
  };
  const add = () => {
    const base = real.length ? post.slides : [{ id: uid("s"), text: "" }];
    onPatch({ slides: [...base, { id: uid("s"), text: "" }] });
    onSel(base.length);
  };
  const remove = () => { onPatch({ slides: post.slides.filter((s) => s.id !== cur.id) }); onSel(Math.max(0, i - 1)); };
  const row = (label: string, key: keyof Slide, placeholder: string, big?: boolean) => (
    <div className="ps-row">
      <span className="ps-rl">{label}</span>
      <AutoText key={cur.id + key} value={(c as Record<string, string>)[key] ?? ""} editable placeholder={placeholder}
        label={`${label} ${single ? "da imagem" : `do ${name.toLowerCase()} ${i + 1}`}`} className={big ? "ps-big" : "ps-rv"} onCommit={(v) => save({ [key]: v })} />
    </div>
  );
  return (
    <section className="ps-blk">
      <div className="ps-shead">
        <h2 className="ps-st">{single ? "Imagem" : <>{name} {i + 1}<span className="ps-of"> de {slides.length}</span></>}</h2>
        {role && <span className="ps-role">{role}</span>}
        <span className="spacer" />
        {!single && real.length > 1 && (
          <button className="ps-step" aria-label={`Remover ${name.toLowerCase()} ${i + 1}`} title={`Remover ${name.toLowerCase()}`} onClick={remove}><Trash2 size={13} /></button>
        )}
        {!single && (
          <>
            <button className="ps-step" aria-label={`${name} anterior`} disabled={i === 0} onClick={() => onSel(i - 1)}><ChevronLeft size={16} /></button>
            <button className="ps-step" aria-label={`${name} seguinte`} disabled={i === slides.length - 1} onClick={() => onSel(i + 1)}><ChevronRight size={16} /></button>
          </>
        )}
      </div>
      <div className="ps-grp" key={cur.id}>
        {kind === "video" && row("Tempo", "time", "0:00 a 0:03")}
        {row(kind === "video" ? "Texto no ecrã" : "Título", "title", kind === "video" ? "O que aparece escrito nesta cena" : "Título", true)}
        {row(kind === "video" ? "Voz off" : kind === "story" ? "Texto" : "Texto principal", kind === "video" ? "voice" : "body", kind === "video" ? "O que se diz nesta cena" : "Texto de apoio")}
        {kind === "video" && c.body && row("Texto principal", "body", "Texto de apoio")}
        {kind === "story" && row("Sticker", "sticker", "Sondagem, pergunta, link ou contagem")}
        {row(kind === "video" ? "Plano" : "Indicações visuais", "visual", VISUAL_HINT[kind])}
      </div>
      {!single && <button className="ps-add" onClick={add}>Acrescentar {name.toLowerCase()}</button>}
    </section>
  );
}

/** Referências visuais: imagens com uma nota curta, e uma peça para acrescentar. */
export function VisualRefs({ post, onPatch, upload }: { post: Post; onPatch: (p: Partial<Post>) => void; upload?: (f: File) => Promise<string> }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const many = ["carousel", "story"].includes(creativeKind(post.format));
  const add = async (files: FileList | null) => {
    if (!files || !upload) return;
    setBusy(true);
    const added = [];
    for (const f of Array.from(files).slice(0, 9)) {
      try { added.push({ id: uid("r"), url: await upload(f), note: "" }); } catch { /* ignora o ficheiro que falhou */ }
    }
    setBusy(false);
    onPatch({ refs: [...post.refs, ...added] });
  };
  return (
    <section className="ps-blk">
      <h2 className="ps-sec">Referências visuais</h2>
      <div className="ps-refs">
        {post.refs.map((r, k) => (
          <Media key={r.id} url={r.url} seed={post.id + k} className="ps-ref">
            {many && <span className="ps-refn" title={`Capa do ${frameName(post.format).toLowerCase()} ${k + 1}`}>{k + 1}</span>}
            <div className="ps-refnote">
              <AutoText value={r.note} editable placeholder="Nota" label="Nota da referência"
                onCommit={(note) => onPatch({ refs: post.refs.map((x) => (x.id === r.id ? { ...x, note } : x)) })} />
            </div>
            <button className="ps-refx" aria-label="Remover referência" onClick={() => onPatch({ refs: post.refs.filter((x) => x.id !== r.id) })}><Close size={12} /></button>
          </Media>
        ))}
        <button className="ps-refadd" onClick={() => fileRef.current?.click()} disabled={busy || !upload} aria-label="Acrescentar referência visual">
          {busy ? <span className="small">A carregar…</span> : <Plus size={20} strokeWidth={1.5} />}
        </button>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      </div>
    </section>
  );
}

/** Objetivo e forma de medir, em duas linhas. */
export function GoalGroup({ post, onPatch }: { post: Post; onPatch: (p: Partial<Post>) => void }) {
  return (
    <section className="ps-blk">
      <h2 className="ps-sec">Objetivo</h2>
      <div className="ps-grp">
        <div className="ps-row"><span className="ps-rl">Para que serve</span><AutoText value={post.objective} editable placeholder="Para que serve esta publicação" label="Objetivo" className="ps-rv" onCommit={(objective) => onPatch({ objective })} /></div>
        <div className="ps-row"><span className="ps-rl">Como medimos</span><AutoText value={post.kpi} editable placeholder="Guardados, partilhas, cliques…" label="Como medimos" className="ps-rv" onCommit={(kpi) => onPatch({ kpi })} /></div>
      </div>
    </section>
  );
}

const splitTags = (s: string) => (s.match(/#?[\p{L}\p{N}_]+/gu) ?? []).map((t) => (t.startsWith("#") ? t : "#" + t));
const tagsIn = (s: string) => (s.match(/#[\p{L}\p{N}_]+/gu) ?? []);

/** Hashtags da marca e dos concorrentes, por número de vezes que aparecem. */
function useTagCounts(brandId: string) {
  const { db } = useStore();
  return useMemo(() => {
    const count = (texts: string[]) => {
      const m = new Map<string, { tag: string; n: number }>();
      for (const t of texts) for (const tag of new Set(tagsIn(t).map((x) => x.toLowerCase()))) {
        const cur = m.get(tag);
        m.set(tag, { tag: cur?.tag ?? tagsIn(t).find((x) => x.toLowerCase() === tag)!, n: (cur?.n ?? 0) + 1 });
      }
      return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 12);
    };
    const pub = db.competitor_posts.filter((p) => p.brand_id === brandId);
    const own = [
      ...pub.filter((p) => p.competitor_id === `self-${brandId}`).map((p) => p.caption),
      ...db.posts.filter((p) => p.brand_id === brandId).map((p) => `${p.hashtags} ${(p.variants ?? []).map((v) => v.hashtags).join(" ")}`),
    ];
    const rivals = pub.filter((p) => p.competitor_id !== `self-${brandId}`).map((p) => p.caption);
    return { own: count(own), rivals: count(rivals) };
  }, [db.competitor_posts, db.posts, brandId]);
}

function HashtagPicker({ post, net, current, onAdd }: { post: Post; net: string; current: string[]; onAdd: (tag: string) => void }) {
  const { brandOf } = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const counts = useTagCounts(post.brand_id);
  const ai = useTool<{ tags: { tag: string; why: string }[] }>("hashtags");
  useEffect(() => {
    if (!open) return;
    const fn = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", fn); window.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fn); window.removeEventListener("keydown", esc); };
  }, [open]);
  const ask = () => ai.run({ brand: brandOf(post.brand_id), platform: net, title: post.title, format: post.format, pillar: post.pillar, slides: post.slides.map((s) => s.text).join(" | "), caption: post.caption, current: current.join(" ") });
  const toggle = () => { const o = !open; setOpen(o); if (o && !ai.data && !ai.busy) ask(); };
  const has = (t: string) => current.some((x) => x.toLowerCase() === t.toLowerCase());
  const chip = (t: string, hint?: string) => (
    <button key={t} className={`ps-sug ${has(t) ? "on" : ""}`} disabled={has(t)} onClick={() => onAdd(t)} title={hint}>
      {has(t) ? <Check size={11} /> : <Plus size={11} />} {t}{hint && <span className="ps-sugn">{hint}</span>}
    </button>
  );
  return (
    <div className="ps-hp" ref={ref}>
      <button className={`ps-hbtn ${open ? "on" : ""}`} onClick={toggle} aria-expanded={open} aria-label="Sugestões de hashtags"><Hash size={14} /> Sugestões</button>
      {open && (
        <div className="ps-pop" role="dialog" aria-label="Sugestões de hashtags">
          {counts.own.length > 0 && <div className="ps-popsec"><span className="ps-rl">Mais usadas pela marca</span><div className="ps-sugs">{counts.own.map((c) => chip(c.tag, `${c.n}×`))}</div></div>}
          {counts.rivals.length > 0 && <div className="ps-popsec"><span className="ps-rl">Mais usadas pelos concorrentes</span><div className="ps-sugs">{counts.rivals.map((c) => chip(c.tag, `${c.n}×`))}</div></div>}
          <div className="ps-popsec">
            <span className="ps-rl">Relacionadas com o tema</span>
            {ai.data ? <div className="ps-sugs">{ai.data.tags.map((t) => chip(t.tag.startsWith("#") ? t.tag : "#" + t.tag))}</div> : <ToolStatus t={ai} />}
            {ai.busy && <span className="tiny muted">A procurar hashtags…</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function TagChips({ value, onCommit, extra }: { value: string; onCommit: (v: string) => void; extra?: React.ReactNode }) {
  const tags = splitTags(value);
  const [draft, setDraft] = useState("");
  const add = () => {
    const t = splitTags(draft);
    if (!t.length) return;
    onCommit([...tags, ...t.filter((x) => !tags.some((y) => y.toLowerCase() === x.toLowerCase()))].join(" "));
    setDraft("");
  };
  return (
    <div className="ps-tags">
      {tags.map((t) => (
        <span key={t} className="ps-tag">{t}<button aria-label={`Remover ${t}`} onClick={() => onCommit(tags.filter((x) => x !== t).join(" "))}><Close size={10} /></button></span>
      ))}
      <input value={draft} placeholder={tags.length ? "" : "#hashtag"} aria-label="Escrever hashtag" size={Math.max(6, draft.length + 1)}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " " || e.key === ",") { e.preventDefault(); add(); } if (e.key === "Backspace" && !draft && tags.length) onCommit(tags.slice(0, -1).join(" ")); }}
        onBlur={add} />
      {extra}
    </div>
  );
}

/** Legenda e hashtags. A rede base escreve o texto de todos; noutra rede, o que se escrever fica só nela. */
export function CaptionGroup({ post, net, onPatch }: { post: Post; net: string; onPatch: (p: Partial<Post>) => void }) {
  const { brandOf } = useStore();
  const vt = useTool<{ variations: { label: string; caption: string }[] }>("copy-variacoes");
  const [showVars, setShowVars] = useState(false);
  const base = baseNet(post);
  const v = variantOf(post, net);
  const isBase = net === base;
  const own = !isBase && v.own;
  if (post.format === "Stories") {
    return (
      <section className="ps-blk">
        <h2 className="ps-sec">Legenda</h2>
        <div className="ps-grp"><div className="ps-row"><span className="ps-rv muted">Os stories não levam legenda.</span></div></div>
      </section>
    );
  }
  const caption = own ? v.caption : post.caption;
  const hashtags = own ? v.hashtags : post.hashtags;
  const save = (c: Partial<{ caption: string; hashtags: string }>) => {
    if (isBase) return onPatch(c);
    const next = { caption: c.caption ?? caption, hashtags: c.hashtags ?? hashtags };
    const same = next.caption.trim() === post.caption.trim() && next.hashtags.trim() === post.hashtags.trim();
    onPatch({ variants: withVariant(post, net, same ? { caption: "", hashtags: "" } : next) });
  };
  const len = (caption + (hashtags ? " " + hashtags : "")).length;
  const limit = LIMIT[net];
  const tags = splitTags(hashtags);
  return (
    <section className="ps-blk">
      <div className="ps-shead">
        <h2 className="ps-sec">Legenda{own && <span className="ps-only"> só no {net}</span>}</h2>
        <span className="spacer" />
        {own && <button className="ps-link" onClick={() => onPatch({ variants: withVariant(post, net, { caption: "", hashtags: "" }) })}>Usar a do {base}</button>}
        {caption.trim() && (
          <button className="ps-link ps-ai" disabled={vt.busy} onClick={() => { setShowVars(true); vt.run({ brand: brandOf(post.brand_id), platform: net, caption }); }}>
            <Sparkles size={13} className={vt.busy ? "spin" : ""} /> {vt.busy ? "A escrever…" : vt.data && showVars ? "Outras variações" : "Variações"}
          </button>
        )}
      </div>
      <div className={`ps-grp ${own ? "own" : ""}`}>
        <div className="ps-row">
          <AutoText key={net + own + caption.length} value={caption.trim() ? caption : ""} editable placeholder="Escreva a legenda" label={`Legenda no ${net}`} className="ps-rv ps-cap"
            onCommit={(t) => save({ caption: t })} />
        </div>
        <div className="ps-row">
          <TagChips key={net + own} value={hashtags} onCommit={(t) => save({ hashtags: t })}
            extra={<HashtagPicker post={post} net={net} current={tags} onAdd={(t) => save({ hashtags: [...tags, t].join(" ") })} />} />
        </div>
      </div>
      {showVars && (
        <div className="ps-vars">
          <ToolStatus t={vt} />
          {vt.data?.variations.map((x, k) => (
            <button key={k} className="ps-var" style={{ animationDelay: `${k * 60}ms` }} onClick={() => { save({ caption: x.caption }); setShowVars(false); }}>
              <span className="ps-varl">{x.label}</span>
              <span className="ps-vart">{x.caption}</span>
            </button>
          ))}
          {vt.data && <button className="ps-link" onClick={() => setShowVars(false)}>Manter a minha legenda</button>}
        </div>
      )}
      {limit && len > limit && <span className="tiny warn-ink">{len.toLocaleString("pt-PT")} de {limit.toLocaleString("pt-PT")} caracteres no {net}</span>}
    </section>
  );
}

/** Imagem noutra rede: por defeito a mesma da base; ao alterar, ganha tamanho e notas próprias. */
export function NetImage({ post, net, onPatch }: { post: Post; net: string; onPatch: (p: Partial<Post>) => void }) {
  const base = baseNet(post);
  if (net === base) return null;
  const v = variantOf(post, net);
  const set = (patch: Partial<Variant>) => onPatch({ variants: withVariant(post, net, patch) });
  const b = variantOf(post, base);
  return (
    <section className="ps-blk">
      <div className="ps-shead">
        <h2 className="ps-sec">Imagem</h2>
        <span className="spacer" />
        {v.ownImg
          ? <button className="ps-link" onClick={() => set({ img: false, ratio: "", note: "" })}>Usar a do {base}</button>
          : <button className="ps-link" onClick={() => set({ img: true, ratio: b.ratio })}>Alterar no {net}</button>}
      </div>
      {v.ownImg && (
        <div className="ps-grp own">
          <label className="ps-row">
            <span className="ps-rl">Tamanho no {net}</span>
            <select className="ps-select" value={v.ratio} onChange={(e) => set({ ratio: e.target.value })}>
              {RATIOS.map((r) => <option key={r.v} value={r.v}>{r.label} · {r.size}</option>)}
            </select>
          </label>
          <div className="ps-row">
            <span className="ps-rl">O que muda no {net}</span>
            <AutoText value={v.note} editable placeholder="Ex.: logótipo mais pequeno, sem texto no terço de cima" label={`Notas da imagem no ${net}`} className="ps-rv" onCommit={(note) => set({ note })} />
          </div>
        </div>
      )}
    </section>
  );
}
