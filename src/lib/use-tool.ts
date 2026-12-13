"use client";
import { useEffect, useRef, useState } from "react";
import { isLive, postApi } from "./api-client";
import { TOOLS } from "./tools";
import { useStore } from "./store";
import { uid } from "./format";

/** Mensagem única quando o painel ainda não tem modelo ligado (modo demonstração ou sem GEMINI_API_KEY). */
export const NO_CLAUDE = "As propostas precisam do Supabase ligado e da chave gratuita do Gemini (GEMINI_API_KEY) nas variáveis da Vercel.";

/** Resultado guardado de uma ferramenta (insights com kind = 'tool'). */
export function savedTool<T>(insights: { brand_id: string; kind: string; data: unknown; created_at: string }[], brandId: string, name: string): { out: T; at: string } | null {
  const hit = insights.filter((i) => i.brand_id === brandId && i.kind === "tool" && (i.data as { tool?: string })?.tool === name).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return hit ? { out: (hit.data as { out: T }).out, at: hit.created_at } : null;
}

const running = new Set<string>();

/**
 * Chama uma ferramenta do painel (/api/tool/<nome>). O trabalho é sempre feito dentro do painel:
 * sem modelo ligado mostra só um aviso de configuração, nunca passos para fazer fora.
 * Com `brandId`, o resultado fica guardado e volta a aparecer sem novo pedido.
 * Com `auto`, corre sozinha uma vez quando ainda não há resultado e já há dados para ler.
 */
export function useTool<T>(name: string, opts: { brandId?: string; auto?: () => Record<string, unknown> | null; after?: string } = {}) {
  const { db, upsert } = useStore();
  const saved = opts.brandId ? savedTool<T>(db.insights, opts.brandId, name) : null;
  const [data, setData] = useState<T | null>(saved?.out ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [setup, setSetup] = useState(false);
  const savedAt = useRef(saved?.at ?? "");

  // O resultado guardado pode chegar depois (recolha noutra página ou noutro separador).
  useEffect(() => {
    if (saved && saved.at !== savedAt.current) { savedAt.current = saved.at; setData(saved.out); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.at]);

  const run = async (body: Record<string, unknown>): Promise<T | null> => {
    setError(""); setSetup(false);
    const missing = TOOLS[name]?.needs?.(body);
    if (missing) { setError(missing); return null; }
    if (!isLive) {
      // Só para testes visuais locais: respostas injetadas no navegador.
      const mock = typeof window !== "undefined" ? (window as unknown as { __smdTool?: Record<string, unknown> }).__smdTool?.[name] : undefined;
      if (mock) { setData(mock as T); return mock as T; }
      setSetup(true); return null;
    }
    const key = `${opts.brandId ?? ""}:${name}`;
    running.add(key);
    setBusy(true);
    try {
      const r = await postApi<T>(`/api/tool/${name}`, body);
      setData(r);
      if (opts.brandId && r) {
        const at = new Date().toISOString();
        savedAt.current = at;
        upsert("insights", { id: uid("in_"), brand_id: opts.brandId, kind: "tool", data: { tool: name, out: r } as unknown as never, sources: [], created_at: at });
      }
      return r;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (/GEMINI_API_KEY|ANTHROPIC_API_KEY|Supabase/.test(msg)) setSetup(true);
      else setError(msg || "Não foi possível concluir.");
      return null;
    } finally { running.delete(key); setBusy(false); }
  };

  // Corre sozinha uma vez por sessão quando não há resultado guardado.
  // `after`: refazer quando o resultado guardado é anterior a esta data (auditoria completa refeita).
  const stale = !saved || (opts.after ? saved.at < opts.after : false);
  const body = opts.auto && stale && (opts.after || !data) ? opts.auto() : null;
  const ready = Boolean(body);
  useEffect(() => {
    if (!ready || !opts.brandId || !isLive) return;
    const key = `${opts.brandId}:${name}`;
    const flag = `smd-auto-${key}${opts.after ?? ""}`;
    if (running.has(key) || sessionStorage.getItem(flag)) return;
    sessionStorage.setItem(flag, "1");
    const b = opts.auto?.();
    if (b) void run(b);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, opts.brandId, opts.after]);

  return { data, setData, busy, error, setup, run, at: saved?.at ?? "", reset: () => { setData(null); setError(""); setSetup(false); } };
}
