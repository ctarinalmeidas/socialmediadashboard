"use client";
import { useState } from "react";
import { isLive, postApi } from "./api-client";
import { TOOLS } from "./tools";

/** Mensagem única quando o painel ainda não tem modelo ligado (modo demonstração ou sem GEMINI_API_KEY). */
export const NO_CLAUDE = "As propostas precisam do Supabase ligado e da chave gratuita do Gemini (GEMINI_API_KEY) nas variáveis da Vercel.";

/**
 * Chama uma ferramenta do painel (/api/tool/<nome>). O trabalho é sempre feito dentro do painel:
 * sem ligação ao Claude mostra só um aviso de configuração, nunca passos para fazer fora.
 */
export function useTool<T>(name: string) {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [setup, setSetup] = useState(false);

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
    setBusy(true);
    try {
      const r = await postApi<T>(`/api/tool/${name}`, body);
      setData(r);
      return r;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (/GEMINI_API_KEY|ANTHROPIC_API_KEY|Supabase/.test(msg)) setSetup(true);
      else setError(msg || "Não foi possível concluir.");
      return null;
    } finally { setBusy(false); }
  };

  return { data, setData, busy, error, setup, run, reset: () => { setData(null); setError(""); setSetup(false); } };
}
