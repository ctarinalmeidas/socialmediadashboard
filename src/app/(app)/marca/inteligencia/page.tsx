"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Check, Globe, Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";
import { authHeader } from "@/lib/supabase";
import { BrandAvatar, Markdown } from "@/components/ui";
import { BRAND_FIELDS } from "@/lib/constants";
import { fieldValue, setField } from "@/lib/brand";
import { relTime, uid } from "@/lib/format";
import type { BrandField, BrandIntel, StrategyMessage } from "@/lib/types";

const PROMPTS = [
  "Propõe um plano de conteúdos para as próximas 4 semanas, com 3 publicações por semana.",
  "Que pilares de conteúdo devíamos reforçar, e porquê?",
  "Dá-me 6 ideias de Reels que fujam ao que já está planeado.",
  "Como é que os concorrentes comunicam e onde é que esta marca se pode diferenciar?",
];

/** O que o Claude sabe da marca antes de falar de estratégia (vem da ficha). */
function Foundations() {
  const { db, brand } = useStore();
  if (!brand) return null;
  const comps = db.competitors.filter((c) => c.brand_id === brand.id);
  const cposts = db.competitor_posts.filter((p) => p.brand_id === brand.id).length;
  const items = [
    { tab: "voz", label: "Brand voice", ok: Boolean(brand.tone || brand.voice_traits?.length), detail: brand.voice_traits?.length ? `${brand.voice_traits.length} traços` : brand.tone ? "resumo" : "por definir" },
    { tab: "pilares", label: "Pilares", ok: brand.pillars.length > 0, detail: brand.pillars.length ? brand.pillars.join(", ") : "por definir" },
    { tab: "publico", label: "Público-alvo", ok: Boolean(brand.personas?.length || brand.audience), detail: brand.personas?.length ? `${brand.personas.length} ${brand.personas.length === 1 ? "persona" : "personas"}` : brand.audience ? "resumo" : "por definir" },
    { tab: "jornada", label: "Customer journey", ok: (brand.journey ?? []).some((j) => j.goal || j.content), detail: `${(brand.journey ?? []).filter((j) => j.goal || j.content).length} de ${(brand.journey ?? []).length || 5} fases` },
    { tab: "concorrentes", label: "Concorrentes", ok: comps.length > 0, detail: comps.length ? `${comps.length} · ${cposts} publicações recentes` : "nenhum" },
  ];
  return (
    <div className="card found">
      {items.map((i) => (
        <Link key={i.tab} href={`/marca?tab=${i.tab}`} className="found-i">
          <span className={`found-dot ${i.ok ? "ok" : ""}`} />
          <div className="col" style={{ gap: 1, minWidth: 0 }}><b className="small">{i.label}</b><span className="tiny muted ellipsis">{i.detail}</span></div>
        </Link>
      ))}
    </div>
  );
}

export default function IntelPage() {
  const { brand, db, upsert, toast, mode } = useStore();
  const [urls, setUrls] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState("");
  const [thinking, setThinking] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const intel = useMemo(
    () => db.brand_intel.filter((i) => i.brand_id === brand?.id).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [db.brand_intel, brand?.id],
  );
  const latest = intel[0];
  const chat = db.strategy_messages.filter((m) => m.brand_id === brand?.id).sort((a, b) => a.created_at.localeCompare(b.created_at));

  useEffect(() => {
    if (!brand) return;
    setUrls(Object.values(brand.links).filter(Boolean).join("\n"));
  }, [brand?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!latest || !brand) return;
    const s: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(latest.proposal)) if (v && v.trim()) s[k] = !fieldValue(brand, k).trim();
    setSelected(s);
  }, [latest?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [chat.length, streaming]);

  if (!brand) {
    return (
      <div className="card empty">
        <h3>Escolhe uma marca</h3>
        <p>A pesquisa e a estratégia são feitas marca a marca. Usa o seletor no topo do menu.</p>
      </div>
    );
  }

  const research = async () => {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/intel", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ brand, urls: urls.split(/\s+/).filter(Boolean), notes }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Erro");
      const row: BrandIntel = { id: uid("i_"), brand_id: brand.id, sources: data.sources, summary: data.summary, proposal: data.proposal, created_at: new Date().toISOString() };
      await upsert("brand_intel", row);
      toast("Pesquisa concluída.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro");
    } finally {
      setBusy(false);
    }
  };

  const applyProposal = () => {
    if (!latest) return;
    let b = brand;
    let n = 0;
    for (const [k, on] of Object.entries(selected)) {
      const v = latest.proposal[k as BrandField];
      if (on && v) { b = setField(b, k, v); n++; }
    }
    upsert("brands", b);
    toast(`${n} ${n === 1 ? "campo atualizado" : "campos atualizados"} na ficha.`);
  };

  const send = async (text: string) => {
    if (!text.trim() || thinking) return;
    setInput("");
    const userMsg: StrategyMessage = { id: uid("m_"), brand_id: brand.id, role: "user", content: text.trim(), created_at: new Date().toISOString() };
    await upsert("strategy_messages", userMsg);
    setThinking(true); setStreaming("");
    let acc = "";
    try {
      const r = await fetch("/api/strategy", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({
          brand, research: latest?.summary,
          posts: db.posts.filter((p) => p.brand_id === brand.id).map(({ date, format, pillar, status, title }) => ({ date, format, pillar, status, title })),
          messages: [...chat, userMsg].map(({ role, content }) => ({ role, content })),
          competitors: db.competitors.filter((c) => c.brand_id === brand.id).map((c) => ({
            name: c.name, instagram: c.instagram, followers: c.followers,
            posts: db.competitor_posts.filter((p) => p.competitor_id === c.id).sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, 8)
              .map((p) => ({ date: p.posted_at, caption: p.caption, type: p.media_type, likes: p.likes, comments: p.comments })),
          })),
        }),
      });
      if (!r.ok || !r.body) throw new Error(await r.text());
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        setStreaming(acc);
      }
    } catch (e) {
      acc = acc || (e instanceof Error && e.message ? e.message : "Não foi possível falar com o Claude.");
    }
    await upsert("strategy_messages", { id: uid("m_"), brand_id: brand.id, role: "assistant", content: acc, created_at: new Date().toISOString() });
    setStreaming(""); setThinking(false);
  };

  const proposalKeys = latest ? BRAND_FIELDS.filter((f) => latest.proposal[f.key]?.trim()) : [];

  return (
    <>
      <div className="page-head">
        <div className="row" style={{ gap: 14 }}>
          <BrandAvatar brand={brand} size="lg" />
          <div>
            <h1>Inteligência e estratégia</h1>
            <p>Cola os links da {brand.name}. O Claude pesquisa o site e as redes, junta tudo e depois ajuda-te a construir a estratégia aqui dentro.</p>
          </div>
        </div>
      </div>
      {mode === "demo" && (
        <div className="mode-card">
          <b>O Claude precisa do servidor ligado</b>
          Em modo demonstração esta página só funciona a correr localmente com a chave da Anthropic. Depois do deploy com Supabase fica disponível para a equipa.
        </div>
      )}

      <Foundations />

      <div className="grid g2" style={{ alignItems: "start" }}>
        <div className="col" style={{ gap: 16 }}>
          <div className="card pad col" style={{ gap: 12 }}>
            <h2>1. Pesquisa da marca</h2>
            <label className="field"><span>Links (um por linha): site, Instagram, Facebook, TikTok, LinkedIn, artigos…</span>
              <textarea className="textarea" rows={4} value={urls} onChange={(e) => setUrls(e.target.value)} placeholder="https://" />
            </label>
            <label className="field"><span>Contexto extra (opcional)</span>
              <textarea className="textarea" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: briefing do cliente, objetivos para 2027, o que já sabes da marca" />
            </label>
            <div className="row">
              <span className="small muted">{busy ? "A pesquisar. Pode demorar um ou dois minutos." : "Usa pesquisa na web e lê as páginas indicadas."}</span>
              <span className="spacer" />
              <button className="btn primary" onClick={research} disabled={busy || !urls.trim()}><Sparkles /> {busy ? "A pesquisar…" : "Pesquisar com Claude"}</button>
            </div>
            {error && <p className="small" style={{ color: "var(--rose-ink)" }}>{error}</p>}
          </div>

          {latest && (
            <div className="card pad col" style={{ gap: 12 }}>
              <div className="row"><h2>O que o Claude encontrou</h2><span className="spacer" /><span className="tiny faint">{relTime(latest.created_at)}</span></div>
              <div style={{ maxHeight: 460, overflowY: "auto" }}><Markdown text={latest.summary} /></div>
              {latest.sources.length > 0 && (
                <details className="details small"><summary className="muted">Fontes ({latest.sources.length})</summary>
                  <div className="col" style={{ gap: 4, marginTop: 8 }}>
                    {latest.sources.map((s) => <a key={s} href={s} target="_blank" rel="noreferrer noopener" className="row muted" style={{ gap: 6, wordBreak: "break-all" }}><Globe size={12} /> {s}</a>)}
                  </div>
                </details>
              )}
            </div>
          )}

          {latest && proposalKeys.length > 0 && (
            <div className="card pad col" style={{ gap: 10 }}>
              <div className="row"><h2>Propostas para a ficha</h2><span className="spacer" /><button className="btn primary sm" onClick={applyProposal}><Check /> Aplicar selecionadas</button></div>
              <p className="small muted">Os campos que já tens preenchidos vêm desmarcados, para não apagar nada. Tu decides o que entra.</p>
              {proposalKeys.map((f) => (
                <label key={f.key} className="list-row" style={{ alignItems: "flex-start", cursor: "pointer" }}>
                  <input type="checkbox" checked={!!selected[f.key]} onChange={(e) => setSelected((s) => ({ ...s, [f.key]: e.target.checked }))} style={{ marginTop: 4 }} />
                  <div className="col" style={{ gap: 2 }}>
                    <b className="small">{f.label.replace(/ \(.*\)$/, "")}</b>
                    <span className="pre small">{latest.proposal[f.key]}</span>
                    {fieldValue(brand, f.key) && <span className="tiny faint">Atual: {fieldValue(brand, f.key).slice(0, 120)}</span>}
                  </div>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="card pad col" style={{ gap: 12, position: "sticky", top: 80, maxHeight: "calc(100vh - 110px)" }}>
          <div className="row"><h2>2. Estratégia com Claude</h2><span className="spacer" /><Link href="/marca" className="small muted">Ver ficha</Link></div>
          <p className="small muted">O Claude conhece a ficha (voz, pilares, público, customer journey), os concorrentes e as últimas publicações deles, a pesquisa mais recente e o calendário da {brand.name}.</p>
          <div className="thread" style={{ overflowY: "auto", flex: 1, minHeight: 200 }}>
            {chat.length === 0 && !thinking && (
              <div className="col" style={{ gap: 6 }}>
                {PROMPTS.map((p) => <button key={p} className="btn" style={{ height: "auto", padding: "8px 12px", whiteSpace: "normal", textAlign: "left", justifyContent: "flex-start", borderRadius: 12 }} onClick={() => send(p)}>{p}</button>)}
              </div>
            )}
            {chat.map((m) => (
              <div key={m.id} className={`msg ${m.role === "user" ? "mine" : ""}`} style={m.role === "assistant" ? { maxWidth: "100%", background: "#f7f6f4" } : {}}>
                {m.role === "assistant" ? <Markdown text={m.content} /> : m.content}
              </div>
            ))}
            {thinking && <div className="msg" style={{ maxWidth: "100%", background: "#f7f6f4" }}>{streaming ? <Markdown text={streaming} /> : <span className="muted">A pensar…</span>}</div>}
            <div ref={endRef} />
          </div>
          <form className="row" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <textarea className="textarea" rows={2} style={{ minHeight: 44 }} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Pergunta ou pede um plano…"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }} />
            <button className="btn primary icon-btn" type="submit" aria-label="Enviar" disabled={thinking || !input.trim()}><ArrowUp /></button>
          </form>
        </div>
      </div>
    </>
  );
}
