"use client";
import { useState } from "react";
import { CalendarDays, Clock } from "lucide-react";
import { DecisionBox } from "./decision";
import { NetSwitch, NetworkPreview, Phone, isDarkPreview } from "./network-preview";
import { Chat } from "./approval-panel";
import { creativeKind, frameName } from "@/lib/posts";
import { PlatformIcon } from "./platform-icon";
import { StatusChip } from "./ui";
import { daysUntil, longDate } from "@/lib/format";
import type { Approval, Brand, Comment, Post, Version } from "@/lib/types";

/**
 * O que o cliente vê numa publicação: à esquerda como fica em cada rede, à direita a resposta e a conversa.
 */
export function ClientPostCard({
  post, brand, versions, comments, canAct, onDecide, onComment,
}: {
  post: Post; brand?: Brand; versions: Version[]; comments: Comment[]; canAct: boolean;
  onDecide?: (value: Approval, text: string) => void | Promise<void>;
  onComment?: (text: string) => void | Promise<void>;
}) {
  const [sel, setSel] = useState(0);
  const many = creativeKind(post.format) !== "image";
  const about = many ? `${frameName(post.format)} ${sel + 1}` : "";
  const nets = post.platforms.length ? post.platforms : ["Instagram"];
  const [pick, setPick] = useState(nets[0]);
  const net = nets.includes(pick) ? pick : nets[0];
  const late = post.status === "Para aprovação" && post.approve_by && daysUntil(post.approve_by) < 0;

  return (
    <article className="client-post">
      <div className="cp-preview">
        <NetSwitch platforms={nets} value={net} onChange={setPick} label="" />
        <Phone platform={net} dark={isDarkPreview(post, net)}><NetworkPreview post={post} brand={brand} platform={net} versions={versions} sel={sel} onSel={setSel} /></Phone>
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
            <h2 className="ps-sec">A sua resposta</h2>
            <DecisionBox post={post} who="cliente" onDecide={onDecide} />
          </div>
        )}

        {onComment ? (
          <Chat comments={comments.filter((c) => !c.internal)} me="cliente" about={about} onSend={(t) => onComment(t)} />
        ) : null}
      </div>
    </article>
  );
}

export { applyDecisionServer as applyDecision } from "@/lib/decide";
