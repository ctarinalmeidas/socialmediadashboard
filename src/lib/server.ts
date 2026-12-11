import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export const liveServer = Boolean(SUPABASE_URL && SERVICE);

/** Cliente com privilégios de serviço. Só no servidor, sempre com filtros explícitos. */
export function admin(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
}

/**
 * Confirma que o pedido vem de alguém da agência (sessão Supabase + lista team_members).
 * Sem Supabase configurado, só deixa passar em desenvolvimento local.
 */
export async function requireTeam(req: Request): Promise<{ ok: true; email: string } | { ok: false; status: number; error: string }> {
  if (!SUPABASE_URL || !ANON) {
    return process.env.NODE_ENV === "development"
      ? { ok: true, email: "dev@local" }
      : { ok: false, status: 503, error: "Liga o Supabase para usar esta função." };
  }
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return { ok: false, status: 401, error: "Sessão em falta." };
  const sb = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.getUser(token);
  const email = data.user?.email?.toLowerCase();
  if (error || !email) return { ok: false, status: 401, error: "Sessão inválida." };
  const { data: member } = await admin().from("team_members").select("email").eq("email", email).maybeSingle();
  if (!member) return { ok: false, status: 403, error: "Este email não faz parte da equipa." };
  return { ok: true, email };
}
