"use client";
import { useState } from "react";
import { CalendarDays, Clock } from "lucide-react";
import { DecisionBox } from "./decision";
import { NetSwitch, NetworkPreview } from "./network-preview";
import { PlatformIcon } from "./platform-icon";
import { StatusChip } from "./ui";
import { daysUntil, longDate, relTime } from "@/lib/format";
import type { Approval, Brand, Comment, Post, Version } from "@/lib/types";

/**
 * O que o cliente vê numa publicação: à esquerda como fica em cada rede, à direita a resposta e a conversa.
 */
export function ClientPostCard({
  post, brand, versions, comments, canAct, onDecide, onComment,
}: {
  post: Post; brand?: Brand; versions: Version[]; comments: Comment[]; canAct: boolean;
  onDecide?: (value: Approval, text: string) => void | Promise<void>;
  onComment?: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const nets = post.platforms.length ? post.platforms : ["Instagram"];
  const [pick, setPick] = useState(nets[0]);
  const net = nets.includes(pick) ? pick : nets[0];
  const list = [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const late = post.status === "Para aprovação" && post.approve_by && daysUntil(post.approve_by) < 0;

  return (
    <article className="client-post">
      <div className="cp-preview">
        <NetSwitch platforms={nets} value={net} onChange={setPick} />
        <NetworkPreview post={post} brand={brand} platform={net} versions={versions} />
      </div>

      <div className="cp-side">
        <div className="col" style={{ gap: 6, alignItems: "flex-start" }}>
          <StatusChip status={post.status} />
          <h2 style={{ fontSize: 21 }}>{post.title}</h2>
          <div className="cp-meta">
            <span><CalendarDays size={14} /> {post.date ? longDate(post.date) : "Sem data"}{post.time ? ` · ${post.time}` : ""}</span>
            <span>{post.format}</span>
            <span className="row" style={{ gap: 4 }}>{nets.map((n) => <PlatformIcon key={n} name={n} size={14} />)}</span>
          </div>
          {post.status === "Para aprovação" && post.approve_by && (
            <span className={`small row ${late ? "late-ink" : "muted"}`} style={{ gap: 4 }}><Clock size={13} /> Responder até {longDate(post.approve_by)}</span>
          )}
        </div>

        {canAct && onDecide && post.status !== "Publicado" && (
          <div className="client-decision">
            <b className="small">A sua resposta</b>
            <span className="tiny muted">Vale para todas as redes. Se só uma precisar de mudar, diga qual no comentário.</span>
            <DecisionBox post={post} who="cliente" onDecide={onDecide} />
          </div>
        )}

        <div className="cp-thread">
          <b className="small">Comentários</b>
          <div className="thread">
            {list.length === 0 && <span className="tiny muted">Ainda sem comentários.</span>}
            {list.map((c) => c.role === "sistema" ? (
              <div key={c.id} className="msg sys">{c.text}</div>
            ) : (
              <div key={c.id} className={`msg ${c.role === "cliente" ? "mine" : ""}`}>
                <div className="who">{c.author} · {relTime(c.created_at)}</div>
                {c.text}
              </div>
            ))}
          </div>
          {onComment && (
            <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onComment(text.trim()); setText(""); } }}>
              <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Escreva um comentário" />
              <button className="btn primary sm" type="submit">Enviar</button>
            </form>
          )}
        </div>
      </div>
    </article>
  );
}

export { applyDecisionServer as applyDecision } from "@/lib/decide";
