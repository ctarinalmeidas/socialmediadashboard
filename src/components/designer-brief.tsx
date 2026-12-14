"use client";
import { useState } from "react";
import { stickerLine } from "@/lib/stickers";
import { CalendarDays, Check, Copy, PackageCheck } from "lucide-react";
import { Media, useCopy } from "./ui";
import { NetLogo, NET_COLOR } from "./platform-icon";
import { NetworkPreview, NetSwitch, Phone, isDarkPreview } from "./network-preview";
import { RATIOS } from "@/lib/constants";
import { captionFor, creativeKind, frameName, slideCopy, variantOf } from "@/lib/posts";
import { dayMonth, daysUntil, weekday } from "@/lib/format";
import type { Brand, Post, Version } from "@/lib/types";

/** Papel de cada peça na sequência. */
function roleOf(kind: string, i: number, n: number) {
  if (kind === "carousel") return i === 0 ? "Capa" : n > 2 && i === n - 1 ? "Fecho" : "";
  if (kind === "video") return i === 0 ? "Gancho" : n > 2 && i === n - 1 ? "Fecho" : "";
  return "";
}

/**
 * Versão simples do briefing para quem cria (link "Design e vídeo"): o que entregar, o texto de cada peça
 * de uma vez, as referências e o telemóvel com o resultado. Só de leitura.
 */
export function DesignerBrief({ post, brand, versions }: { post: Post; brand?: Brand | null; versions: Version[] }) {
  const nets = post.platforms.length ? post.platforms : ["Instagram"];
  const [pick, setPick] = useState(nets[0]);
  const net = nets.includes(pick) ? pick : nets[0];
  const [sel, setSel] = useState(0);
  const [copied, setCopied] = useState("");
  const copy = useCopy();
  const kind = creativeKind(post.format);
  const name = frameName(post.format);
  const slides = kind === "image" ? post.slides.slice(0, 1) : post.slides;
  const cap = captionFor(post, net);
  const late = post.due && daysUntil(post.due) < 0;
  const doCopy = async (id: string, text: string) => { if (await copy(text)) { setCopied(id); setTimeout(() => setCopied(""), 1500); } };

  return (
    <div className="dz">
      <div className="dz-main">
        <section className="dz-deliver">
          <div className="dz-chip"><span className="dz-k">Formato</span><b>{post.format}</b></div>
          {nets.map((n) => {
            const r = variantOf(post, n).ratio;
            return (
              <div key={n} className="dz-chip">
                <span className="dz-net" style={{ background: NET_COLOR[n] ?? "#1d1d1f" }}><NetLogo name={n} size={12} /></span>
                <b>{r}</b><span className="dz-k">{RATIOS.find((x) => x.v === r)?.size}</span>
              </div>
            );
          })}
          {post.due && <div className={`dz-chip ${late ? "late" : ""}`}><PackageCheck size={15} /><span className="dz-k">Entrega</span><b>{weekday(post.due)}, {dayMonth(post.due)}</b></div>}
          {post.date && <div className="dz-chip"><CalendarDays size={15} /><span className="dz-k">Publica</span><b>{dayMonth(post.date)}{post.time ? ` às ${post.time}` : ""}</b></div>}
        </section>

        {post.objective && <p className="dz-goal">{post.objective}</p>}

        <section className="dz-list">
          {slides.length === 0 && <p className="muted small">O texto ainda não está definido.</p>}
          {slides.map((s, i) => {
            const c = slideCopy(s);
            const role = roleOf(kind, i, slides.length);
            const text = [c.title, c.body].filter(Boolean).join("\n");
            return (
              <article key={s.id} className={`dz-slide ${i === sel ? "on" : ""}`} onClick={() => setSel(i)}>
                <header>
                  <span className="dz-n">{kind === "image" ? "Imagem" : `${name} ${i + 1}`}</span>
                  {role && <span className="dz-role">{role}</span>}
                  {c.time && <span className="dz-role">{c.time}</span>}
                  <span className="spacer" />
                  {text && (
                    <button className="btn ghost sm" onClick={(e) => { e.stopPropagation(); doCopy(s.id, text); }}>
                      {copied === s.id ? <Check /> : <Copy />} {copied === s.id ? "Copiado" : "Copiar"}
                    </button>
                  )}
                </header>
                {c.title && <b className="dz-title">{c.title}</b>}
                {c.body && <p className="dz-body">{c.body}</p>}
                {(c.visual || c.voice || stickerLine(s)) && (
                  <dl className="dz-notes">
                    {c.visual && <><dt>{kind === "video" ? "Plano" : "Visual"}</dt><dd>{c.visual}</dd></>}
                    {c.voice && <><dt>Voz off</dt><dd>{c.voice}</dd></>}
                    {stickerLine(s) && <><dt>Sticker</dt><dd>{stickerLine(s)}</dd></>}
                  </dl>
                )}
              </article>
            );
          })}
          {post.script && <div className="dz-slide"><header><span className="dz-n">Notas do vídeo</span></header><p className="dz-body pre">{post.script}</p></div>}
        </section>

        {(post.refs.length > 0 || post.moodboard_note) && (
          <section className="dz-refs">
            <span className="tags-lbl">Referências</span>
            {post.refs.length > 0 && (
              <div className="refs">
                {post.refs.map((r, i) => (
                  <Media key={r.id} url={r.url} seed={post.id + i} className="ref">
                    {r.note && <div className="note">{r.note}</div>}
                  </Media>
                ))}
              </div>
            )}
            {post.moodboard_note && <p className="small">{post.moodboard_note}</p>}
          </section>
        )}

        {post.variants.some((v) => v.note) && (
          <section className="dz-refs">
            <span className="tags-lbl">Só numa rede</span>
            {post.variants.filter((v) => v.note).map((v) => <p key={v.platform} className="small"><b>{v.platform}:</b> {v.note}</p>)}
          </section>
        )}

        {post.format !== "Stories" && (cap.caption || cap.hashtags) && (
          <details className="dz-cap">
            <summary>Legenda da publicação</summary>
            <p className="pre small">{cap.caption}</p>
            {cap.hashtags && <p className="small" style={{ color: "#00376b" }}>{cap.hashtags}</p>}
          </details>
        )}
      </div>

      <aside className="dz-side">
        <NetSwitch platforms={nets} value={net} onChange={setPick} label="" />
        <Phone platform={net} dark={isDarkPreview(post, net)}><NetworkPreview post={post} brand={brand} platform={net} versions={versions} sel={sel} onSel={setSel} /></Phone>
      </aside>
    </div>
  );
}
