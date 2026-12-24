"use client";
import { useEffect, useMemo, useState } from "react";
import { isLive, postApi } from "./api-client";
import { useStore } from "./store";
import { MIN_PIECES, voiceData, voicePosts } from "./voice-shared";
import type { Brand } from "./types";

const running = new Set<string>();

/**
 * A leitura das publicações faz-se na auditoria (Cat, 24/12). Aqui só se lê sozinho o tom de uma marca que ainda não tem nenhum, para as
 * recomendações não saírem sem ele (no máximo 3 pedidos por sessão).
 * `ready`: já há leitura. `waiting`: a primeira leitura está a caminho, vale a pena esperar por ela antes de pedir recomendações.
 */
export function useVoice(brand: Brand | null | undefined): { ready: boolean; waiting: boolean } {
  const { db } = useStore();
  const id = brand?.id ?? "";
  const data = useMemo(() => voiceData(db.insights, id), [db.insights, id]);
  const due = useMemo(() => {
    if (!id) return false;
    return !data?.book && voicePosts(db.competitor_posts, id).length >= MIN_PIECES;
  }, [db.competitor_posts, data, id]);
  const [busy, setBusy] = useState(false);
  const [gaveUp, setGaveUp] = useState("");
  useEffect(() => {
    if (!isLive || !due || busy || running.has(id)) return;
    const k = `smd-voz-${id}`, runs = Number(sessionStorage.getItem(k) ?? 0);
    if (runs >= 3) { setGaveUp(id); return; }
    sessionStorage.setItem(k, String(runs + 1));
    running.add(id);
    setBusy(true);
    postApi<{ book: boolean; left: number; added: number }>("/api/voice", { brand_id: id })
      // A leitura chega pela base de dados uns segundos depois da resposta; se não chegar, não se fica à espera.
      .then((r) => { if (r.book) setTimeout(() => setGaveUp(id), 30000); else if (!r.added || !r.left) setGaveUp(id); }, () => setGaveUp(id))
      .finally(() => { running.delete(id); setBusy(false); });
  }, [due, busy, id]);
  const ready = !!data?.book;
  return { ready, waiting: isLive && due && !ready && gaveUp !== id };
}
