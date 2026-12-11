import type { Approval, Post } from "./types";

/** Regra única de aprovação (servidor e modo demonstração). */
export function applyDecisionServer(post: Post, part: "visual" | "copy", value: Approval): Post {
  const next: Post = { ...post, [part === "visual" ? "apr_visual" : "apr_copy"]: value };
  if (value === "chg") next.status = "Alterações pedidas";
  else if (next.apr_visual === "ok" && next.apr_copy === "ok") {
    next.status = "Aprovado";
    next.approved_at = new Date().toISOString();
  }
  return next;
}
