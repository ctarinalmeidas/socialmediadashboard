"use client";
import { authHeader } from "./supabase";

/** Envia um aviso para o Slack da agência (se estiver configurado no servidor). */
export async function notify(text: string) {
  try {
    await fetch("/api/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeader()) },
      body: JSON.stringify({ text }),
    });
  } catch {
    /* o Slack é opcional */
  }
}
