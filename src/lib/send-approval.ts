"use client";
import { useStore } from "./store";
import { useCopy } from "@/components/ui";
import { addDays, dayMonth, today, token, uid } from "./format";
import { notify } from "./notify";
import { applyDecisionServer } from "./decide";
import type { Approval, Post, ShareLink } from "./types";

function clientLink(db: ReturnType<typeof useStore>["db"], brandId: string, now: string): { link: ShareLink; created: boolean } {
  const found = db.share_links.find((l) => l.brand_id === brandId && l.role === "cliente" && !l.revoked && !l.post_ids?.length && (!l.expires_at || l.expires_at > now));
  if (found) return { link: found, created: false };
  return { link: { id: token(), label: "Calendário (cliente)", role: "cliente", brand_id: brandId, post_ids: null, revoked: false, expires_at: "", created_at: now }, created: true };
}

/** Envia uma ou várias publicações ao cliente de uma vez. Se a marca ainda não tem link de cliente, cria-o (calendário inteiro). */
export function useSendForApproval() {
  const { db, upsert, brandOf, toast } = useStore();
  const copy = useCopy();
  const send = async (list: Post[], by?: string) => {
    if (!list.length) return;
    const now = new Date().toISOString();
    const due = by || addDays(today(), 2);
    for (const post of list) {
      const round = (post.round || 0) + 1;
      await upsert("posts", { ...post, status: "Para aprovação", apr_visual: "", apr_copy: "", round, sent_at: now, approve_by: by || post.approve_by || due });
      await upsert("comments", { id: uid("c_"), post_id: post.id, author: "Sistema", role: "sistema", text: `Enviado ao cliente para aprovação (ronda ${round}).`, created_at: now });
    }
    const { link, created } = clientLink(db, list[0].brand_id, now);
    if (created) await upsert("share_links", link);
    const brand = brandOf(list[0].brand_id);
    if (list.length === 1) {
      const post = list[0];
      const url = `${location.origin}/s/${link.id}?p=${post.id}`;
      await copy(`Olá! Já está disponível para aprovação a publicação “${post.title}”${post.date ? ` (${dayMonth(post.date)})` : ""}.\nPode aprovar, aprovar com alterações ou rejeitar aqui, se possível até ${dayMonth(by || post.approve_by || due)}: ${url}\nObrigada!`);
      toast("Enviado ao cliente. A mensagem com o link foi copiada.");
      notify(`📤 ${brand?.name}: “${post.title}” enviado ao cliente para aprovação.`);
    } else {
      const url = `${location.origin}/s/${link.id}`;
      const lines = list.map((p) => `• ${p.title}${p.date ? ` (${dayMonth(p.date)})` : ""}`).join("\n");
      await copy(`Olá! Já estão disponíveis para aprovação ${list.length} publicações:\n${lines}\n\nPode aprovar, aprovar com alterações ou rejeitar cada uma aqui, se possível até ${dayMonth(due)}: ${url}\nObrigada!`);
      toast(`${list.length} publicações enviadas. A mensagem com o link foi copiada.`);
      notify(`📤 ${brand?.name}: ${list.length} publicações enviadas ao cliente para aprovação.`);
    }
  };
  return Object.assign((post: Post) => send([post]), { many: send });
}

/** Lembrete ao cliente: copia uma mensagem curta com o link e regista que foi enviado. */
export function useRemindClient() {
  const { db, upsert, toast } = useStore();
  const copy = useCopy();
  return async (list: Post[]) => {
    if (!list.length) return;
    const now = new Date().toISOString();
    const { link, created } = clientLink(db, list[0].brand_id, now);
    if (created) await upsert("share_links", link);
    const url = list.length === 1 ? `${location.origin}/s/${link.id}?p=${list[0].id}` : `${location.origin}/s/${link.id}`;
    const what = list.length === 1 ? `a publicação “${list[0].title}”` : `${list.length} publicações`;
    await copy(`Olá! Só um lembrete: ainda falta a sua resposta para ${what}. Pode responder aqui: ${url}\nObrigada!`);
    for (const p of list) await upsert("comments", { id: uid("c_"), post_id: p.id, author: "Sistema", role: "sistema", text: "Lembrete enviado ao cliente.", created_at: now });
    toast("Mensagem de lembrete copiada.");
  };
}

/** A equipa regista a resposta do cliente (por exemplo, quando o cliente respondeu por email ou numa reunião). */
export function useTeamDecide() {
  const { upsert, brandOf, userEmail } = useStore();
  const me = userEmail && userEmail !== "modo demonstração" ? userEmail.split("@")[0] : "Equipa";
  return async (post: Post, value: Approval, text: string) => {
    const now = new Date().toISOString();
    await upsert("posts", { ...applyDecisionServer(post, "all", value), updated_at: now });
    const who = me === "Equipa" ? "A equipa" : me;
    const line = `${who} registou a resposta do cliente: ${value === "ok" ? "aprovado" : value === "chg" ? "aprovado com alterações" : value === "no" ? "rejeitado" : "sem resposta"}.`;
    await upsert("comments", { id: uid("c_"), post_id: post.id, author: "Sistema", role: "sistema", text: line, created_at: now });
    if (text) await upsert("comments", { id: uid("c_"), post_id: post.id, author: me, role: "equipa", text, created_at: new Date(Date.now() + 1).toISOString() });
    notify(`${value === "ok" ? "✅" : value === "chg" ? "✏️" : "⛔"} ${brandOf(post.brand_id)?.name}: ${line} (“${post.title}”)`);
  };
}
