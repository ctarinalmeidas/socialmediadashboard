"use client";
import { useStore } from "./store";
import { useCopy } from "@/components/ui";
import { addDays, dayMonth, today, token, uid } from "./format";
import { notify } from "./notify";
import type { Post, ShareLink } from "./types";

/** Envia uma publicação ao cliente. Se a marca ainda não tem link de cliente, cria-o (calendário inteiro). */
export function useSendForApproval() {
  const { db, upsert, brandOf, toast } = useStore();
  const copy = useCopy();
  return async (post: Post) => {
    const round = (post.round || 0) + 1;
    const now = new Date().toISOString();
    await upsert("posts", { ...post, status: "Para aprovação", apr_visual: "", apr_copy: "", round, sent_at: now, approve_by: post.approve_by || addDays(today(), 2) });
    await upsert("comments", { id: uid("c_"), post_id: post.id, author: "Sistema", role: "sistema", text: `Enviado ao cliente para aprovação (ronda ${round}).`, created_at: now });
    let link = db.share_links.find((l) => l.brand_id === post.brand_id && l.role === "cliente" && !l.revoked && !l.post_ids?.length && (!l.expires_at || l.expires_at > now));
    if (!link) {
      link = { id: token(), label: "Calendário (cliente)", role: "cliente", brand_id: post.brand_id, post_ids: null, revoked: false, expires_at: "", created_at: now } satisfies ShareLink;
      await upsert("share_links", link);
    }
    const url = `${location.origin}/s/${link.id}?p=${post.id}`;
    const brand = brandOf(post.brand_id);
    await copy(`Olá! Já está disponível para aprovação a publicação “${post.title}”${post.date ? ` (${dayMonth(post.date)})` : ""}.\nPode ver, aprovar ou comentar aqui: ${url}\nObrigada!`);
    toast("Enviado ao cliente. A mensagem com o link foi copiada.");
    notify(`📤 ${brand?.name}: “${post.title}” enviado ao cliente para aprovação (ronda ${round}).`);
  };
}
