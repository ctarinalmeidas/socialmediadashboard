"use client";
import { useState } from "react";
import { Bookmark, Heart, MessageCircle, PenLine, Send } from "lucide-react";
import { DecisionBox } from "./decision";
import { PlatformIcon } from "./platform-icon";
import { captionFor, finalFor, variantOf } from "@/lib/posts";
import { BrandAvatar, Media, StatusChip } from "./ui";
import { longDate, relTime } from "@/lib/format";
import type { Approval, Brand, Comment, Post, Version } from "@/lib/types";

/** Cartão que o cliente vê: a publicação final, como vai aparecer no Instagram. */
export function ClientPostCard({
  post, brand, versions, comments, canAct, onDecide, onComment,
}: {
  post: Post; brand?: Brand; versions: Version[]; comments: Comment[]; canAct: boolean;
  onDecide?: (value: Approval, text: string) => void | Promise<void>;
  onComment?: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const platforms = post.platforms.length ? post.platforms : ["Instagram"];
  const [pl, setPl] = useState(platforms[0]);
  const cur = platforms.includes(pl) ? pl : platforms[0];
  const version = finalFor(post, versions, cur);
  const copy = captionFor(post, cur);
  const ratio = variantOf(post, cur).ratio.replace(":", " / ");
  const [text, setText] = useState("");
  const list = comments.filter((c) => c.role !== "sistema").sort((a, b) => a.created_at.localeCompare(b.created_at));
  return (
    <article className="ig-post">
      <div className="ig-head">
        <BrandAvatar brand={brand} />
        <div className="col" style={{ gap: 0, flex: 1 }}>
          <b>{brand?.handle ? `@${brand.handle}` : brand?.name}</b>
          <span className="tiny muted">{longDate(post.date)}{post.time ? ` · ${post.time}` : ""} · {post.format}</span>
        </div>
        <StatusChip status={post.status} />
      </div>
      {platforms.length > 1 && (
        <div className="pl-tabs ig-tabs" role="tablist" aria-label="Ver em cada rede">
          {platforms.map((x) => (
            <button key={x} role="tab" aria-selected={x === cur} className={x === cur ? "on" : ""} onClick={() => setPl(x)}>
              <PlatformIcon name={x} size={13} /> {x}
            </button>
          ))}
        </div>
      )}
      <Media url={version?.url} kind={version?.kind} seed={post.id} className="ig-media" style={{ aspectRatio: ratio }} controls>
        {!version && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 13 }}>
            Visual em preparação
          </div>
        )}
      </Media>
      <div className="ig-body">
        <div className="ig-icons" style={{ margin: 0 }}><Heart /><MessageCircle /><Send /><span className="spacer" /><Bookmark /></div>
        <div className="ig-caption" style={{ fontSize: 14 }}>
          <b>{brand?.handle || brand?.name}</b> {copy.caption}
          {copy.hashtags && <div className="hash">{copy.hashtags}</div>}
        </div>

        {canAct && onDecide && post.status !== "Publicado" && (
          <div className="client-decision">
            <span className="small muted">A sua resposta</span>
            <DecisionBox post={post} who="cliente" onDecide={onDecide} />
          </div>
        )}

        <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setOpen((o) => !o)}>
          <PenLine /> {list.length ? `Comentários (${list.length})` : "Deixar um comentário"}
        </button>
        {open && (
          <div className="col" style={{ gap: 8 }}>
            <div className="thread">
              {list.map((c) => (
                <div key={c.id} className={`msg ${c.role === "cliente" ? "mine" : ""}`}>
                  <div className="who">{c.author} · {relTime(c.created_at)}</div>
                  {c.text}
                </div>
              ))}
            </div>
            {onComment && (
              <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onComment(text.trim()); setText(""); } }}>
                <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="O que gostaria de mudar?" />
                <button className="btn primary sm" type="submit">Enviar</button>
              </form>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export { applyDecisionServer as applyDecision } from "@/lib/decide";
