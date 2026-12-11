"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null | undefined;

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
export const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
export const isLive = Boolean(SUPABASE_URL && SUPABASE_ANON);

export function supabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  client = isLive ? createClient(SUPABASE_URL, SUPABASE_ANON) : null;
  return client;
}

/** Cabeçalho para chamar as rotas /api como utilizador da agência. */
export async function authHeader(): Promise<Record<string, string>> {
  const sb = supabase();
  if (!sb) return {};
  const { data } = await sb.auth.getSession();
  const t = data.session?.access_token;
  return t ? { Authorization: `Bearer ${t}` } : {};
}
