"use client";
import { useState } from "react";
import { MessageSquareText } from "lucide-react";
import { useTool } from "@/lib/use-tool";
import { Pick, ToolStatus } from "./tool-ui";
import { useStore } from "@/lib/store";
import { today, uid } from "@/lib/format";
import { isLive, postApi } from "@/lib/api-client";
import type { AudienceSignal, Brand, SignalKind } from "@/lib/types";

export const SIGNAL_KINDS: { v: SignalKind; label: string; hint: string }[] = [
  { v: "duvida", label: "Dúvidas", hint: "o que perguntam: dá conteúdo educativo" },
  { v: "objecao", label: "Objeções", hint: "porque hesitam: o conteúdo responde antes de perguntarem" },
  { v: "pedido", label: "Pedidos", hint: "o que querem ver ou comprar" },
  { v: "elogio", label: "Elogios", hint: "o que já valorizam: prova e linguagem" },
  { v: "queixa", label: "Queixas", hint: "o que corre mal: cuidado no tom" },
];
type Read = { items: { kind: SignalKind; text: string; count: number; segment: string }[]; themes: string[] };
const flat = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export type CommentsData = { comments: { text: string; platform: string; post_url: string; date: string; likes: number | null }[]; errors: string[]; fetched_at: string };

/** Últimos comentários públicos recolhidos da marca (insights kind "comments"). */
export function useComments(brandId: string): CommentsData | undefined {
  const { db } = useStore();
  return db.insights.filter((i) => i.brand_id === brandId && i.kind === "comments").sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.data as unknown as CommentsData | undefined;
}

/**
 * Ler comentários (skill customer-research): o painel recolhe sozinho os comentários públicos das últimas
 * publicações da marca e separa-os em dúvidas, objeções, pedidos, elogios e queixas. Só ficam as frases que
 * existem mesmo nos comentários (verificado aqui), para nunca entrar um sinal inventado.
 */
export function ReadComments({ brand, onAdd, onCollected }: { brand: Brand; onAdd: (s: AudienceSignal[]) => void; onCollected?: (c: CommentsData) => void }) {
  const { db, upsert, toast } = useStore();
  const saved = useComments(brand.id);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const t = useTool<Read>("sinais");
  const segments = (brand.personas ?? []).filter((p) => p.name);
  const own = db.competitors.find((c) => c.brand_id === brand.id && c.kind === "marca");
  const posts = db.competitor_posts.filter((p) => p.competitor_id === own?.id && p.url).sort((a, b) => (b.comments ?? 0) - (a.comments ?? 0) || b.posted_at.localeCompare(a.posted_at)).slice(0, 10);
  const text = (saved?.comments ?? []).map((c) => c.text).join("\n");
  const src = flat(text);
  const real = (t.data?.items ?? []).filter((i) => i.text.trim() && src.includes(flat(i.text)));
  const dropped = (t.data?.items.length ?? 0) - real.length;
  const label = (k: SignalKind) => SIGNAL_KINDS.find((x) => x.v === k)?.label.slice(0, -1) ?? k;

  const read = (c: CommentsData) => { if (c.comments.length) t.run({ brand, text: c.comments.map((x) => x.text).join("\n") }); };
  const collect = async () => {
    if (!isLive) { setErr("Recolha automática por configurar: precisa da versão ligada com a chave gratuita do Apify (APIFY_TOKEN)."); return; }
    if (!posts.length) { setErr("Primeiro é preciso recolher as publicações públicas da marca, na Auditoria da marca."); return; }
    setBusy(true); setErr("");
    try {
      const r = await postApi<CommentsData>("/api/comments", { posts: posts.map((p) => ({ url: p.url, platform: p.platform })) });
      upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "comments", data: r as unknown as never, sources: [...new Set(r.comments.map((c) => c.post_url))], created_at: new Date().toISOString() });
      if (!r.comments.length) setErr("As publicações recolhidas não têm comentários com texto.");
      read(r);
      onCollected?.(r);
    } catch (e) { setErr(e instanceof Error ? e.message : "Não foi possível recolher os comentários."); }
    setBusy(false);
  };

  return (
    <div className="card pad col" style={{ gap: 10 }}>
      <div className="section-title" style={{ marginBottom: 0 }}>
        <h2>Comentários das publicações</h2>
        <span className="tiny muted">{saved ? `${saved.comments.length} comentários recolhidos a ${new Date(saved.fetched_at).toLocaleDateString("pt-PT")}` : `Últimas ${posts.length || 10} publicações do Instagram e do Facebook`}</span>
        <span className="spacer" />
        {saved && saved.comments.length > 0 && !t.data && <button className="btn sm ghost" disabled={t.busy} onClick={() => read(saved)}>Separar os sinais outra vez</button>}
        <button className="btn sm primary" disabled={busy || t.busy} onClick={collect}><MessageSquareText /> {busy ? "A recolher comentários…" : saved ? "Atualizar comentários" : "Recolher comentários"}</button>
      </div>
      {err && <div className="notice small">{err}</div>}
      {saved?.errors.map((e) => <div key={e} className="notice small">{e}</div>)}
      {saved && saved.comments.length > 0 && (
        <details className="comments-raw">
          <summary className="small">Ver os {saved.comments.length} comentários recolhidos</summary>
          <ul>{saved.comments.slice(0, 120).map((c, i) => <li key={i} className="small"><span>{c.text}</span><span className="tiny muted">{c.platform}{c.date ? `, ${new Date(c.date).toLocaleDateString("pt-PT")}` : ""}{c.post_url && <> · <a href={c.post_url} target="_blank" rel="noreferrer">publicação</a></>}</span></li>)}</ul>
        </details>
      )}
      <ToolStatus t={t} busyText="A separar dúvidas, objeções, pedidos, elogios e queixas." />
      {t.data && (
        <div className="col rise" style={{ gap: 8 }}>
          {t.data.themes.length > 0 && <div className="row wrap" style={{ gap: 6 }}><span className="tiny muted">Temas:</span>{t.data.themes.map((x) => <span key={x} className="chip">{x}</span>)}</div>}
          {dropped > 0 && <span className="tiny muted">{dropped} {dropped === 1 ? "frase ficou" : "frases ficaram"} de fora por não aparecerem tal e qual nos comentários.</span>}
          <Pick items={real} keyOf={(i, n) => i.text + n} applyLabel="Guardar nos sinais do público" onApply={(chosen) => {
            const d = today();
            onAdd(chosen.map((i) => ({ id: uid("sg"), kind: i.kind, text: i.text, source: "Comentários públicos", date: d, count: Math.max(1, i.count), segment: segments.find((p) => p.name === i.segment)?.id ?? "" })));
            toast(`${chosen.length} ${chosen.length === 1 ? "sinal guardado" : "sinais guardados"}.`);
            t.reset();
          }} render={(i) => <><span className="small">“{i.text}”</span><span className="tiny muted">{label(i.kind)}{i.count > 1 ? ` · ${i.count}×` : ""}{i.segment ? ` · ${i.segment}` : ""}</span></>} />
        </div>
      )}
    </div>
  );
}
