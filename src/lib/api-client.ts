"use client";
import { authHeader, isLive } from "./supabase";

/** POST para uma rota interna com a sessão da equipa. Lança Error com a mensagem do servidor. */
export async function postApi<T = Record<string, unknown>>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error || "Não foi possível concluir.");
  return j as T;
}

export const LIVE_HINT = "Isto precisa da versão ligada (Supabase, Apify e Claude). Em modo demonstração não há dados reais.";
export { isLive };
