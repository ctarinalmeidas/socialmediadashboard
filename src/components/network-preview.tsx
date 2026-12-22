"use client";
import { useEffect, useRef, useState } from "react";
import {
  BatteryFull, Bookmark, ChevronLeft, Clapperboard, Home, Search, Signal, SquarePlus, Wifi, ChevronRight, Globe, Heart, MessageCircle, MoreHorizontal, Music2, Repeat2, Send, Share, Share2, ThumbsUp,
} from "lucide-react";
import { BrandAvatar, Media } from "./ui";
import { StickerView } from "./story-sticker";
import { NetLogo, PlatformIcon } from "./platform-icon";
import { captionFor, coverRefs, creativeKind, isTextPost, slideCopy, variantOf, versionsOf } from "@/lib/posts";
import { dayMonth } from "@/lib/format";
import type { Brand, Post, Slide, Version } from "@/lib/types";

/**
 * Seletor único de rede: controla tudo o que muda de rede para rede na página.
 * `marks` assinala as redes que têm texto próprio.
 */
export function NetSwitch({ platforms, value, onChange, label = "Ver em", marks = [] }: { platforms: string[]; value: string; onChange: (p: string) => void; label?: string; marks?: string[] }) {
  if (platforms.length < 2) return null;
  return (
    <div className="net-switch" role="tablist" aria-label="Rede">
      {label && <span className="small muted">{label}</span>}
      <div className="pl-tabs">
        {platforms.map((p) => (
          <button key={p} role="tab" aria-selected={p === value} className={p === value ? "on" : ""} onClick={() => onChange(p)}>
            <PlatformIcon name={p} size={13} /> {p}
            {marks.includes(p) && <span className="own-dot" title={`Texto próprio no ${p}`} aria-label="texto próprio" />}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Pré-visualizações em ecrã inteiro e fundo escuro (stories, reels, TikTok). */
export function isDarkPreview(post: Post, platform: string): boolean {
  const kind = creativeKind(post.format);
  return kind === "story" || platform === "TikTok" || (kind === "video" && variantOf(post, platform).ratio === "9:16" && ["Instagram", "Facebook", "YouTube"].includes(platform));
}

export type Item = { key: string; version?: Version; slide?: Slide };

/** O que se mostra em cada slide: os ficheiros finais, senão o texto de cada slide. */
export function itemsFor(post: Post, versions: Version[], platform: string): Item[] {
  const kind = creativeKind(post.format);
  const list = versionsOf(post, versions).filter((v) => !v.platform || v.platform === platform);
  const mine = list.filter((v) => v.platform === platform);
  const pool = mine.length ? mine : list;
  const finals = pool.filter((v) => v.final).sort((a, b) => a.n - b.n);
  const slides = post.slides.length ? post.slides : [{ id: "vazio", text: "" }];
  if (kind === "carousel") {
    if (finals.length) return finals.map((v) => ({ key: v.id, version: v }));
    return slides.map((s) => ({ key: s.id, slide: s }));
  }
  if (kind === "story") {
    if (finals.length) return finals.map((v) => ({ key: v.id, version: v }));
    return slides.map((s) => ({ key: s.id, slide: s }));
  }
  const v = finals[0] ?? pool[0];
  if (v) return [{ key: v.id, version: v }];
  return [{ key: slides[0].id, slide: slides[0] }];
}

function Face({ item, post, ratio, dark, i }: { item: Item; post: Post; ratio: string; dark?: boolean; i: number }) {
  const ar = ratio.replace(":", " / ");
  if (item.version) {
    return <Media url={item.version.url} kind={item.version.kind} seed={post.id + i} className="sw-media" style={{ aspectRatio: ar }} controls />;
  }
  const c = item.slide ? slideCopy(item.slide) : { title: "", body: "", sticker: "" };
  const [w, h] = ratio.split(":").map(Number);
  const tall = h / (w || 1) > 1.4;
  // Sem ficheiro final, a referência visual do slide (ou a primeira) serve de capa.
  const refs = coverRefs(post);
  const cover = refs[i]?.url || refs.find((r) => r?.url)?.url || undefined;
  return (
    <Media url={cover} seed={post.id} className={`sw-media sf ${tall ? "tall" : ""} ${dark || cover ? "dark" : ""} ${cover ? "on-img" : ""}`} style={{ aspectRatio: ar }}>
      <div className="sf-copy">
        {c.title || c.body ? (
          <>
            {c.title && <b>{c.title}</b>}
            {c.body && <span>{c.body}</span>}
          </>
        ) : <span className="sf-empty">Visual em preparação</span>}
        {item.slide && <StickerView slide={item.slide} />}
      </div>
    </Media>
  );
}

/** Slides que se passam com o rato, o dedo ou as setas. `peek` mostra um pedaço do seguinte (Facebook). */
function Swipe({ items, post, ratio, sel, onSel, dark, peek, counter, arrows = true }: {
  items: Item[]; post: Post; ratio: string; sel: number; onSel: (i: number) => void; dark?: boolean; peek?: boolean; counter?: boolean; arrows?: boolean;
}) {
  const n = items.length;
  const [dx, setDx] = useState(0);
  const start = useRef<number | null>(null);
  const i = Math.min(sel, n - 1);
  const go = (k: number) => onSel(Math.max(0, Math.min(n - 1, k)));
  const step = peek ? "(84% + 8px)" : "100%";
  return (
    <div className={`sw ${peek ? "peek" : ""}`} tabIndex={n > 1 ? 0 : undefined} aria-roledescription="carrossel" aria-label={`Slide ${i + 1} de ${n}`}
      onKeyDown={(e) => { if (e.key === "ArrowRight") go(i + 1); if (e.key === "ArrowLeft") go(i - 1); }}
      onPointerDown={(e) => { if (n > 1) { start.current = e.clientX; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); } }}
      onPointerMove={(e) => { if (start.current !== null) setDx(e.clientX - start.current); }}
      onPointerUp={() => { if (start.current !== null) { if (dx < -40) go(i + 1); else if (dx > 40) go(i - 1); } start.current = null; setDx(0); }}
      onPointerCancel={() => { start.current = null; setDx(0); }}>
      <div className={`sw-track ${dx ? "drag" : ""}`} style={{ transform: `translateX(calc(${-i} * ${step} + ${dx}px))` }}>
        {items.map((it, k) => (
          <div key={it.key} className="sw-cell" aria-hidden={k !== i}><Face item={it} post={post} ratio={ratio} dark={dark} i={k} /></div>
        ))}
      </div>
      {counter && n > 1 && <span className="sw-count">{i + 1}/{n}</span>}
      {arrows && n > 1 && i > 0 && <button className="sw-arrow l" aria-label="Slide anterior" onClick={() => go(i - 1)} onPointerDown={(e) => e.stopPropagation()}><ChevronLeft size={16} /></button>}
      {arrows && n > 1 && i < n - 1 && <button className="sw-arrow r" aria-label="Slide seguinte" onClick={() => go(i + 1)} onPointerDown={(e) => e.stopPropagation()}><ChevronRight size={16} /></button>}
    </div>
  );
}

function Dots({ n, i, onSel }: { n: number; i: number; onSel: (k: number) => void }) {
  if (n < 2) return null;
  return (
    <span className="sw-dots" role="tablist" aria-label="Slides">
      {Array.from({ length: n }, (_, k) => (
        <button key={k} role="tab" aria-selected={k === i} aria-label={`Slide ${k + 1}`} className={k === i ? "on" : ""} onClick={() => onSel(k)} />
      ))}
    </span>
  );
}

/** Legenda como aparece na rede: cortada no "mais" e com as hashtags a cor da rede. */
function Caption({ text, tags, fold, more, tagClass, lead }: { text: string; tags: string; fold: number; more: string; tagClass: string; lead?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [text]);
  if (!text && !tags) return <span className="np-faint">Sem legenda</span>;
  const full = text + (tags ? (text ? "\n" : "") + tags : "");
  const cut = !open && full.length > fold;
  const shown = cut ? full.slice(0, fold).trimEnd() : full;
  const parts = shown.split(/(#[\p{L}\p{N}_]+)/u);
  return (
    <span className="pre">
      {lead}
      {parts.map((p, k) => (p.startsWith("#") ? <span key={k} className={tagClass}>{p}</span> : <span key={k}>{p}</span>))}
      {cut && <>… <button className="np-more" onClick={() => setOpen(true)}>{more}</button></>}
    </span>
  );
}

/**
 * Simulação de como a publicação aparece em cada rede: o formato, o tamanho, os slides a passar e a legenda dessa rede.
 * Nunca mostra números inventados (gostos, visualizações…).
 */
export function NetworkPreview({ post, brand, platform, versions, sel: selIn, onSel: onSelIn }: {
  post: Post; brand?: Brand | null; platform: string; versions: Version[]; sel?: number; onSel?: (i: number) => void;
}) {
  const [selLocal, setSelLocal] = useState(0);
  const sel = selIn ?? selLocal;
  const onSel = onSelIn ?? setSelLocal;
  const v = variantOf(post, platform);
  const copy = captionFor(post, platform);
  const items = itemsFor(post, versions, platform);
  const i = Math.min(sel, items.length - 1);
  const kind = creativeKind(post.format);
  const name = brand?.name ?? "Marca";
  const handle = brand?.handle?.replace(/^@/, "") || name.toLowerCase().replace(/\s+/g, "");
  const when = post.date ? dayMonth(post.date) : "Agora";
  const whenFull = post.date ? `${dayMonth(post.date)}${post.time ? ` às ${post.time}` : ""}` : "Agora";
  const vertical = isDarkPreview(post, platform);
  const textOnly = isTextPost(post.format);

  if (kind === "story" && (platform === "Instagram" || platform === "Facebook")) {
    const go = (k: number) => onSel(Math.max(0, Math.min(items.length - 1, k)));
    return (
      <div className="np np-story">
        <Face item={items[i]} post={post} ratio="9:16" dark i={i} />
        <div className="st-bars" aria-hidden>{items.map((it, k) => <span key={it.key} className={k < i ? "done" : k === i ? "cur" : ""} />)}</div>
        <div className="st-head"><BrandAvatar brand={brand} /><b>{platform === "Facebook" ? name : handle}</b><span>{post.time || when}</span><span className="spacer" /><MoreHorizontal size={18} /></div>
        {items.length > 1 && <button className="st-tap l" aria-label="Frame anterior" onClick={() => go(i - 1)} />}
        {items.length > 1 && <button className="st-tap r" aria-label="Frame seguinte" onClick={() => go(i + 1)} />}
        <div className="st-foot"><span className="st-reply">Enviar mensagem</span><Heart size={20} /><Send size={20} /></div>
      </div>
    );
  }

  if (vertical) {
    const tt = platform === "TikTok";
    return (
      <div className={`np np-vert ${tt ? "np-tt" : ""}`}>
        {kind === "carousel"
          ? <Swipe items={items} post={post} ratio="9:16" sel={i} onSel={onSel} dark arrows />
          : <Face item={items[0]} post={post} ratio="9:16" dark i={0} />}
        {tt && <div className="vt-top" aria-hidden><span>A seguir</span><b>Para ti</b></div>}
        {!tt && <div className="vt-top l" aria-hidden><b>{platform === "YouTube" ? "Shorts" : "Reels"}</b></div>}
        <div className="vt-rail" aria-hidden>
          {tt && <BrandAvatar brand={brand} />}
          <Heart /><MessageCircle />{tt ? <Bookmark /> : <Send />}<Share2 />
        </div>
        <div className="vt-text">
          <div className="row" style={{ gap: 8 }}>
            {!tt && <BrandAvatar brand={brand} />}
            <b>{tt ? `@${handle}` : platform === "Facebook" ? name : handle}</b>
            {!tt && <span className="vt-follow">Seguir</span>}
          </div>
          <div className="np-clamp2"><Caption text={copy.caption} tags={copy.hashtags} fold={90} more="mais" tagClass="np-tag-strong" /></div>
          <span className="tiny"><Music2 size={12} /> Áudio original · {tt ? handle : name}</span>
        </div>
        {kind === "carousel" && <div className="vt-dots"><Dots n={items.length} i={i} onSel={onSel} /></div>}
      </div>
    );
  }

  if (platform === "Facebook") {
    return (
      <div className="np np-fb">
        <div className="np-head">
          <BrandAvatar brand={brand} />
          <div className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
            <b>{name}</b>
            <span className="np-sub">{whenFull} · <Globe size={11} /></span>
          </div>
          <MoreHorizontal size={18} className="np-faint" />
        </div>
        <div className="np-text"><Caption text={copy.caption} tags={copy.hashtags} fold={180} more="Ver mais" tagClass="np-fb-tag" /></div>
        {!textOnly && <Swipe items={items} post={post} ratio={v.ratio} sel={i} onSel={onSel} peek={items.length > 1} />}
        <div className="np-actions fb"><span><ThumbsUp /> Gosto</span><span><MessageCircle /> Comentar</span><span><Share2 /> Partilhar</span></div>
      </div>
    );
  }

  if (platform === "LinkedIn") {
    return (
      <div className="np np-li">
        <div className="np-head">
          <BrandAvatar brand={brand} />
          <div className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
            <b>{name}</b>
            <span className="np-sub">{brand?.sector || "Empresa"}</span>
            <span className="np-sub">{when} · <Globe size={11} /></span>
          </div>
          <MoreHorizontal size={18} className="np-faint" />
        </div>
        <div className="np-text"><Caption text={copy.caption} tags={copy.hashtags} fold={140} more="mais" tagClass="np-li-tag" /></div>
        {!textOnly && (
          <div className="li-doc">
            <Swipe items={items} post={post} ratio={v.ratio} sel={i} onSel={onSel} />
            {items.length > 1 && <span className="li-pages">{i + 1} / {items.length}</span>}
          </div>
        )}
        <div className="np-actions"><span><ThumbsUp /> Recomendar</span><span><MessageCircle /> Comentar</span><span><Repeat2 /> Republicar</span><span><Send /> Enviar</span></div>
      </div>
    );
  }

  if (platform === "X") {
    const grid = items.slice(0, 4);
    return (
      <div className="np np-x">
        <BrandAvatar brand={brand} />
        <div className="col" style={{ gap: 6, minWidth: 0, flex: 1 }}>
          <div className="x-head"><b>{name}</b><span className="x-h">@{handle}</span><span className="x-d">· {when.replace(/ de (\p{L}{3})\p{L}*/u, " $1")}</span><span className="spacer" /><MoreHorizontal size={16} /></div>
          <div className="np-text"><Caption text={copy.caption} tags={copy.hashtags} fold={280} more="Mostrar mais" tagClass="np-x-tag" /></div>
          {textOnly ? null : grid.length > 1 ? (
            <div className={`x-grid n${grid.length}`}>{grid.map((it, k) => <Face key={it.key} item={it} post={post} ratio="1:1" i={k} />)}</div>
          ) : (
            <div className="x-media"><Face item={items[0]} post={post} ratio={v.ratio} i={0} /></div>
          )}
          {items.length > 4 && <span className="tiny np-faint">O X mostra até 4 imagens. Os slides a seguir ao 4.º não aparecem.</span>}
          <div className="x-actions" aria-hidden><MessageCircle /><Repeat2 /><Heart /><Bookmark /><Share /></div>
        </div>
      </div>
    );
  }

  if (platform === "Pinterest" || platform === "YouTube") {
    return (
      <div className="np np-li">
        <Face item={items[0]} post={post} ratio={v.ratio} i={0} />
        <div className="row" style={{ gap: 10, alignItems: "flex-start", padding: "12px 12px 0" }}>
          <BrandAvatar brand={brand} />
          <div className="col" style={{ gap: 2 }}><b>{post.title}</b><span className="np-sub">{name} · {when}</span></div>
        </div>
        <div className="np-text"><Caption text={copy.caption} tags="" fold={100} more="mais" tagClass="" /></div>
      </div>
    );
  }

  // Instagram (e por defeito)
  return (
    <div className="np np-ig">
      <div className="ig-appbar" aria-hidden><ChevronLeft size={22} /><b>Publicações</b><span /></div>
      <div className="np-head">
        <span className="ig-ring"><BrandAvatar brand={brand} /></span>
        <b style={{ flex: 1 }}>{handle}</b>
        <MoreHorizontal size={18} />
      </div>
      <Swipe items={items} post={post} ratio={v.ratio} sel={i} onSel={onSel} counter />
      <div className="np-icons">
        <Heart /><MessageCircle /><Send />
        <span className="spacer" />
        <Dots n={items.length} i={i} onSel={onSel} />
        <span className="spacer" />
        <Bookmark />
      </div>
      {(copy.caption || copy.hashtags) && <div className="np-text"><Caption text={copy.caption} tags={copy.hashtags} fold={125} more="mais" tagClass="np-ig-tag" lead={<b>{handle} </b>} /></div>}
      <span className="np-date">{when}</span>
      <div className="ig-tabbar" aria-hidden><Home /><Search /><SquarePlus /><Clapperboard /><BrandAvatar brand={brand} /></div>
    </div>
  );
}

/** Moldura de telemóvel com a pré-visualização, com a barra de estado do sistema. */
export function Phone({ platform, dark, children }: { platform: string; dark?: boolean; children: React.ReactNode }) {
  return (
    <div className={`phone ${dark ? "dark" : ""}`}>
      <div className="phone-bar"><NetLogo name={platform} size={14} /><span>{platform}</span></div>
      <div className="phone-screen">
        <div className="ph-status" aria-hidden>
          <b>9:41</b>
          <span className="ph-island" />
          <span className="ph-sys"><Signal size={13} strokeWidth={2.6} /><Wifi size={13} strokeWidth={2.6} /><BatteryFull size={17} strokeWidth={1.8} /></span>
        </div>
        {children}
        <span className="ph-home" aria-hidden />
      </div>
    </div>
  );
}
