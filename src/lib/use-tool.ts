"use client";
import { useState } from "react";
import { isLive, postApi } from "./api-client";
import { PT_STYLE } from "./brand-context";
import { TOOLS } from "./tools";

/**
 * Chama uma ferramenta do painel (/api/tool/<nome>). Sem a chave da Anthropic (ou em modo demonstração)
 * passa a modo manual: copia-se o pedido para uma conversa com o Claude e cola-se a resposta de volta.
 */
export function useTool<T>(name: string) {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [manual, setManual] = useState<string>("");

  const promptFor = (body: Record<string, unknown>) => {
    const t = TOOLS[name];
    return `${PT_STYLE} ${t.system ?? ""}\n\n${t.prompt(body)}\n\nResponde só com um objeto JSON válido (sem texto antes nem depois) que siga este esquema JSON:\n${JSON.stringify(t.schema)}`;
  };

  const run = async (body: Record<string, unknown>): Promise<T | null> => {
    setError("");
    const missing = TOOLS[name]?.needs?.(body);
    if (missing) { setError(missing); return null; }
    if (!isLive) { setManual(promptFor(body)); return null; }
    setBusy(true);
    try {
      const r = await postApi<T>(`/api/tool/${name}`, body);
      setData(r); setManual("");
      return r;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (/ANTHROPIC_API_KEY|Supabase/.test(msg)) setManual(promptFor(body));
      else setError(msg || "Não foi possível concluir.");
      return null;
    } finally { setBusy(false); }
  };

  /** Lê a resposta colada do Claude (o primeiro objeto JSON que lá estiver). */
  const paste = (text: string): T | null => {
    const a = text.indexOf("{"), b = text.lastIndexOf("}");
    try {
      const r = JSON.parse(text.slice(a, b + 1)) as T;
      setData(r); setManual(""); setError("");
      return r;
    } catch { setError("Não consegui ler a resposta. Cola a resposta completa do Claude, com as chavetas { }."); return null; }
  };

  return { data, setData, busy, error, run, manual, paste, cancelManual: () => setManual(""), reset: () => { setData(null); setError(""); setManual(""); } };
}
