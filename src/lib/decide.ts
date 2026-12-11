import type { Approval, Post } from "./types";

export type DecisionPart = "visual" | "copy" | "all";

/** Regra única de aprovação (servidor e modo demonstração).
 *  ok = aprovado, chg = aprovado com alterações, no = rejeitado. */
export function applyDecisionServer(post: Post, part: DecisionPart, value: Approval): Post {
  const next: Post = { ...post };
  if (part !== "copy") next.apr_visual = value;
  if (part !== "visual") next.apr_copy = value;
  if (next.apr_visual === "no" || next.apr_copy === "no") next.status = "Rejeitado";
  else if (next.apr_visual === "chg" || next.apr_copy === "chg") next.status = "Alterações pedidas";
  else if (next.apr_visual === "ok" && next.apr_copy === "ok") {
    next.status = "Aprovado";
    next.approved_at = new Date().toISOString();
  } else next.status = "Para aprovação";
  if (value !== "ok") next.approved_at = "";
  return next;
}

export const DECISION_TEXT: Record<Exclude<Approval, "">, string> = {
  ok: "aprovou",
  chg: "aprovou com alterações",
  no: "rejeitou",
};

/** Frase do registo, por exemplo "Ana aprovou com alterações." */
export function decisionLine(name: string, value: Approval) {
  return value ? `${name} ${DECISION_TEXT[value]}.` : `${name} limpou a resposta.`;
}
