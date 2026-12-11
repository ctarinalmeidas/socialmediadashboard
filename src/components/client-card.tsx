"use client";
import { useState } from "react";
import { Bookmark, Check, Heart, MessageCircle, PenLine, Send } from "lucide-react";
import { BrandAvatar, Media, StatusChip } from "./ui";
import { longDate, relTime } from "@/lib/format";
import type { Approval, Brand, Comment, Post, Version } from "@/lib/types";

/** Cartão que o cliente vê: a publicação final, como vai aparecer no Instagram. */
export function ClientPostCard({
  post, brand, version, comments, canAct, onDecide, onComment,
}: {
  post: Post; brand?: Brand; version?: Version; comments: Comment[]; canAct: boolean;
  onDecide?: (part: "visual" | "copy", value: Approval) => void;
  onComment?: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const list = comments.filter((c) => c.role !== "sistema").sort((a, b) => a.created_at.localeCompare(b.created_at));
  const decided = post.apr_visual === "ok" && post.apr_copy === "ok";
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
      <Media url={version?.url} kind={version?.kind} seed={post.id} className="ig-media" controls>
        {!version && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 13 }}>
            Visual em preparação
          </div>
        )}
      </Media>
      <div className="ig-body">
        <div className="ig-icons" style={{ margin: 0 }}><Heart /><MessageCircle /><Send /><span className="spacer" /><Bookmark /></div>
        <div className="ig-caption" style={{ fontSize: 14 }}>
          <b>{brand?.handle || brand?.name}</b> {post.caption}
          {post.hashtags && <div className="hash">{post.hashtags}</div>}
        </div>

        {canAct && !decided && post.status !== "Publicado" && (
          <div className="apr-row">
            {(["visual", "copy"] as const).map((part) => {
              const v = part === "visual" ? post.apr_visual : post.apr_copy;
              return (
                <div key={part} className={`apr-box ${v}`}>
                  <span className="small muted">{part === "visual" ? "Imagem / vídeo" : "Texto"}</span>
                  {v === "ok" ? (
                    <b className="row" style={{ gap: 4 }}><Check size={15} /> Aprovado</b>
                  ) : (
                    <div className="row" style={{ gap: 6 }}>
                      <button className="btn sm ok" onClick={() => onDecide?.(part, "ok")}>Aprovar</button>
                      <button className="btn sm" onClick={() => { onDecide?.(part, "chg"); setOpen(true); }}>Alterar</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {decided && <div className="apr-box ok"><b className="row" style={{ gap: 6 }}><Check size={16} /> Aprovado. Obrigado!</b></div>}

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
