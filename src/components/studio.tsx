"use client";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Trash2, X as Close } from "lucide-react";
import { AutoText } from "./brief";
import { Media } from "./ui";
import { NetLogo, NET_COLOR } from "./platform-icon";
import { allowedFor } from "./composer";
import { baseNet, creativeKind, frameName, patchSlide, slideCopy, variantOf, withVariant } from "@/lib/posts";
import { RATIOS } from "@/lib/constants";
import { uid } from "@/lib/format";
import type { Post, Slide, Variant } from "@/lib/types";

const MAIN_NETS = ["Instagram", "Facebook", "TikTok", "LinkedIn", "X"];
const LIMIT: Record<string, number> = { Instagram: 2200, Facebook: 63206, TikTok: 4000, LinkedIn: 3000, X: 280, YouTube: 5000, Pinterest: 500 };

/**
 * Canais com o logótipo de cada rede. Carregar num canal apagado junta-o e abre-o; num canal já escolhido, abre-o
 * para ver e editar; no canal aberto (que não seja o único), retira-o.
 */
export function ChannelStrip({ post, net, onNet, onPatch }: { post: Post; net: string; onNet: (n: string) => void; onPatch: (p: Partial<Post>) => void }) {
  const allowed = allowedFor(post.format);
  const list = [...MAIN_NETS, ...post.platforms.filter((v) => !MAIN_NETS.includes(v))];
  const click = (n: string, on: boolean) => {
    if (!on) { onPatch({ platforms: [...post.platforms.filter((x) => !allowed || allowed.includes(x)), n] }); onNet(n); return; }
    if (n !== net) { onNet(n); return; }
    if (post.platforms.length > 1) {
      const rest = post.platforms.filter((x) => x !== n);
      onPatch({ platforms: rest });
      onNet(rest.includes("Instagram") ? "Instagram" : rest[0]);
    }
  };
  return (
    <div className="ps-chans" role="group" aria-label="Canais">
      {list.map((n) => {
        const ok = !allowed || allowed.includes(n);
        const on = ok && post.platforms.includes(n);
        const cur = on && n === net;
        const v = variantOf(post, n);
        return (
          <button key={n} className={`ps-ch ${on ? "on" : ""} ${cur ? "cur" : ""}`} style={{ ["--c" as string]: NET_COLOR[n] ?? "#1d1d1f" }}
            aria-pressed={cur} aria-label={cur && post.platforms.length > 1 ? `${n}, carregar para retirar` : n} disabled={!ok}
            title={!ok ? `${n} não tem este formato` : cur && post.platforms.length > 1 ? `Retirar ${n}` : n}
            onClick={() => click(n, on)}>
            <NetLogo name={n} size={n === "X" ? 15 : 18} />
            {on && (v.own || v.ownImg) && <span className="ps-diff" aria-label="com alterações" />}
          </button>
        );
      })}
      <span className="ps-chname">{net}</span>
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
        <div className="ps-row"><AutoText value={post.objective} editable placeholder="Para que serve esta publicação" label="Objetivo" className="ps-rv" onCommit={(objective) => onPatch({ objective })} /></div>
        <div className="ps-row"><span className="ps-rl">Como medimos</span><AutoText value={post.kpi} editable placeholder="Guardados, partilhas, cliques…" label="Como medimos" className="ps-rv" onCommit={(kpi) => onPatch({ kpi })} /></div>
      </div>
    </section>
  );
}

const splitTags = (s: string) => (s.match(/#?[\p{L}\p{N}_]+/gu) ?? []).map((t) => (t.startsWith("#") ? t : "#" + t));

function TagChips({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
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
      <input value={draft} placeholder={tags.length ? "+" : "#hashtag"} aria-label="Acrescentar hashtag" size={Math.max(4, draft.length + 1)}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " " || e.key === ",") { e.preventDefault(); add(); } if (e.key === "Backspace" && !draft && tags.length) onCommit(tags.slice(0, -1).join(" ")); }}
        onBlur={add} />
    </div>
  );
}

/** Legenda e hashtags. A rede base escreve o texto de todos; noutra rede pode alterar-se só para ela. */
export function CaptionGroup({ post, net, onPatch, assist }: {
  post: Post; net: string; onPatch: (p: Partial<Post>) => void;
  assist?: (current: string, apply: (caption: string, hashtags: string) => void) => React.ReactNode;
}) {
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
  const setOwn = (patch: Partial<Variant>) => onPatch({ variants: withVariant(post, net, patch) });
  const caption = own ? v.caption : post.caption;
  const hashtags = own ? v.hashtags : post.hashtags;
  const save = (c: Partial<{ caption: string; hashtags: string }>) => (own ? setOwn(c) : onPatch(c));
  const len = (caption + (hashtags ? " " + hashtags : "")).length;
  const limit = LIMIT[net];
  return (
    <section className="ps-blk">
      <div className="ps-shead">
        <h2 className="ps-sec">Legenda</h2>
        <span className="spacer" />
        {assist?.(caption, (c, h) => save({ caption: c, hashtags: h }))}
        {!isBase && (own
          ? <button className="ps-link" onClick={() => setOwn({ caption: "", hashtags: "" })}>Usar a do {base}</button>
          : <button className="ps-link" onClick={() => setOwn({ caption: post.caption || " ", hashtags: post.hashtags })}>Alterar no {net}</button>)}
      </div>
      <div className={`ps-grp ${own ? "own" : ""}`}>
        <div className="ps-row">
          <AutoText key={net + own} value={caption.trim() ? caption : ""} editable={isBase || own} placeholder="Escreva a legenda" label="Legenda" className="ps-rv ps-cap"
            onCommit={(t) => save({ caption: t })} />
        </div>
        <div className="ps-row">
          {isBase || own ? <TagChips key={net + own} value={hashtags} onCommit={(t) => save({ hashtags: t })} />
            : <div className="ps-tags">{splitTags(hashtags).map((t) => <span key={t} className="ps-tag">{t}</span>)}</div>}
        </div>
      </div>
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
