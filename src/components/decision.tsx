"use client";
import { useState } from "react";
import { Check, PenLine, RotateCcw, X } from "lucide-react";
import type { Approval, Post } from "@/lib/types";

/** Resposta atual da publicação, lida do estado. */
export function currentDecision(post: Post): Approval {
  if (post.status === "Rejeitado") return "no";
  if (post.status === "Alterações pedidas") return "chg";
  if (["Aprovado", "Agendado", "Publicado"].includes(post.status)) return "ok";
  return "";
}

const OPTIONS: { v: Exclude<Approval, "">; label: string; short: string; icon: React.ReactNode }[] = [
  { v: "ok", label: "Aprovar", short: "Aprovar", icon: <Check /> },
  { v: "chg", label: "Aprovar com alterações", short: "Alterar", icon: <PenLine /> },
  { v: "no", label: "Rejeitar", short: "Rejeitar", icon: <X /> },
];

const RESULT: Record<Exclude<Approval, "">, string> = {
  ok: "Aprovado",
  chg: "Aprovado com alterações",
  no: "Rejeitado",
};

/**
 * Três respostas: aprovar, aprovar com alterações (com comentário) e rejeitar (comentário opcional).
 * Usado pelo cliente no link partilhado e pela equipa no calendário e na publicação.
 */
export function DecisionBox({
  post, onDecide, compact, who = "cliente",
}: {
  post: Post;
  onDecide: (value: Approval, text: string) => void | Promise<void>;
  compact?: boolean;
  who?: "cliente" | "equipa";
}) {
  const now = currentDecision(post);
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<"" | "chg" | "no">("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (value: Approval, t: string) => {
    setBusy(true);
    try { await onDecide(value, t.trim()); } catch { return; /* o erro já aparece; a resposta escrita fica no campo */ } finally { setBusy(false); }
    setPicked(""); setText(""); setEditing(false);
  };

  if (now && !editing) {
    return (
      <div className={`decision ${compact ? "compact" : ""}`}>
        <div className={`dec-result ${now}`}>
          {OPTIONS.find((o) => o.v === now)?.icon}
          <b>{RESULT[now]}</b>
        </div>
        {post.status !== "Publicado" && (
          <button className="linklike tiny muted row" style={{ gap: 4 }} onClick={() => setEditing(true)}><RotateCcw size={12} /> Mudar resposta</button>
        )}
      </div>
    );
  }

  const need = picked === "chg";
  return (
    <div className={`decision ${compact ? "compact" : ""}`}>
      <div className="dec-opts" role="group" aria-label="Resposta">
        {OPTIONS.map((o) => (
          <button
            key={o.v}
            className={`dec-opt ${o.v} ${picked === o.v ? "on" : ""}`}
            title={o.label}
            aria-pressed={picked === o.v}
            disabled={busy}
            onClick={() => (o.v === "ok" ? submit("ok", "") : setPicked(picked === o.v ? "" : o.v))}
          >
            {o.icon} {compact ? o.short : o.label}
          </button>
        ))}
      </div>
      {picked && (
        <form className="dec-note" onSubmit={(e) => { e.preventDefault(); if (!need || text.trim()) submit(picked, text); }}>
          <textarea
            className="textarea"
            autoFocus
            rows={compact ? 2 : 3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={need
              ? (who === "cliente" ? "O que gostaria de mudar?" : "Que alterações pediu o cliente?")
              : (who === "cliente" ? "Porquê? (opcional)" : "Motivo (opcional)")}
          />
          <div className="row" style={{ gap: 6 }}>
            <button type="submit" className={`btn sm ${picked === "no" ? "danger" : "primary"}`} disabled={busy || (need && !text.trim())}>
              {picked === "no" ? "Rejeitar" : "Enviar alterações"}
            </button>
            <button type="button" className="btn ghost sm" onClick={() => { setPicked(""); setText(""); }}>Cancelar</button>
          </div>
        </form>
      )}
      {editing && !picked && (
        <button className="linklike tiny muted" onClick={() => setEditing(false)}>Manter “{RESULT[now as Exclude<Approval, "">]}”</button>
      )}
    </div>
  );
}
