"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, ExternalLink, Plus, Sparkles, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { authHeader } from "@/lib/supabase";
import { ConfirmButton, Seg } from "@/components/ui";
import { IdeaModal, SOURCES } from "@/components/idea-modal";
import { FormatIcon } from "@/components/platform-icon";
import { emptyPost } from "@/lib/seed";
import { relTime, safeUrl, today, uid } from "@/lib/format";
import type { Idea } from "@/lib/types";

export default function IdeasPage() {
  const { db, brandId, brand, brandOf, upsert, remove, toast } = useStore();
  const router = useRouter();
  const [filter, setFilter] = useState<string>("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<{ title: string; pillar: string; format: string; notes: string }[]>([]);
  const ideas = db.ideas
    .filter((i) => (brandId === "all" || i.brand_id === brandId) && !i.used && (!filter || i.source === filter))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const used = db.ideas.filter((i) => (brandId === "all" || i.brand_id === brandId) && i.used).length;

  const toCalendar = (i: Idea) => {
    const p = { ...emptyPost(uid("p_"), i.brand_id, today()), title: i.title, pillar: i.pillar, format: i.format, concept: i.notes, status: "Ideia" as const };
    upsert("posts", p);
    upsert("ideas", { ...i, used: true });
    router.push(`/publicacao/${p.id}`);
  };

  const suggest = async () => {
    if (!brand) return;
    setBusy(true);
    try {
      const r = await fetch("/api/ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({
          brand,
          posts: db.posts.filter((p) => p.brand_id === brand.id).map(({ date, format, pillar, status, title }) => ({ date, format, pillar, status, title })),
          ideas: db.ideas.filter((i) => i.brand_id === brand.id).map((i) => i.title),
          research: db.brand_intel.filter((x) => x.brand_id === brand.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.summary,
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      setSuggestions(data.ideas);
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : "Não foi possível sugerir ideias.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div><h1>Banco de ideias</h1><p>Ideias à espera de vez. Passa-as para o calendário quando estiverem prontas.</p></div>
        <span className="spacer" />
        <button className="btn" onClick={suggest} disabled={!brand || busy} title={brand ? "" : "Escolhe uma marca no menu"}><Sparkles /> {busy ? "A pensar…" : "Sugerir ideias com Claude"}</button>
        <button className="btn primary" onClick={() => setAdding(true)}><Plus /> Nova ideia</button>
      </div>
      <div className="row wrap">
        <Seg value={filter} onChange={setFilter} options={[{ v: "", label: "Todas" }, ...SOURCES.map((s) => ({ v: s, label: s }))]} />
        <span className="spacer" />
        <span className="small muted">{ideas.length} por usar · {used} já passaram ao calendário</span>
      </div>

      {suggestions.length > 0 && (
        <div className="card pad col" style={{ gap: 10, background: "linear-gradient(135deg, rgba(255,232,218,0.7), rgba(255,255,255,0.9))" }}>
          <div className="row"><Sparkles size={16} /><h2>Sugestões do Claude para {brand?.name}</h2><span className="spacer" /><button className="btn ghost sm" onClick={() => setSuggestions([])}>Fechar</button></div>
          <p className="small muted">Guarda só as que te fizerem sentido.</p>
          <div className="grid g3">
            {suggestions.map((s, k) => (
              <div key={k} className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
                <b>{s.title}</b>
                <span className="small muted">{s.notes}</span>
                <div className="row wrap" style={{ gap: 6 }}>{s.pillar && <span className="chip">{s.pillar}</span>}<span className="chip"><FormatIcon format={s.format} /> {s.format}</span></div>
                <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => {
                  upsert("ideas", { id: uid("i_"), brand_id: brand!.id, title: s.title, source: "Claude", pillar: s.pillar, format: s.format, link: "", notes: s.notes, used: false, created_at: new Date().toISOString() });
                  setSuggestions((x) => x.filter((_, j) => j !== k));
                }}><Plus /> Guardar</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {ideas.length === 0 ? (
        <div className="card empty"><h3>Sem ideias por usar</h3><p>Junta ideias da equipa, do cliente, dos comentários ou das tendências.</p></div>
      ) : (
        <div className="grid g3">
          {ideas.map((i) => {
            const b = brandOf(i.brand_id);
            const link = i.link ? safeUrl(i.link) : null;
            return (
              <div key={i.id} className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8, borderTop: `3px solid ${b?.color ?? "transparent"}` }}>
                <span className="tiny muted">{b?.name} · {i.source} · {relTime(i.created_at)}</span>
                <b style={{ fontSize: 15 }}>{i.title}</b>
                {i.notes && <span className="small muted">{i.notes}</span>}
                <div className="row wrap" style={{ gap: 6 }}>{i.pillar && <span className="chip">{i.pillar}</span>}{i.format && <span className="chip"><FormatIcon format={i.format} /> {i.format}</span>}</div>
                {link && <a className="small row" style={{ gap: 4, color: "var(--sky-ink)" }} href={link} target="_blank" rel="noreferrer noopener"><ExternalLink size={13} /> Abrir referência</a>}
                <div className="row" style={{ marginTop: "auto", paddingTop: 6 }}>
                  <button className="btn sm primary" onClick={() => toCalendar(i)}><CalendarPlus /> Passar ao calendário</button>
                  <span className="spacer" />
                  <ConfirmButton className="btn sm ghost icon-btn" confirmLabel="Apagar?" onConfirm={() => remove("ideas", i.id)}><Trash2 /></ConfirmButton>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {adding && <IdeaModal onClose={() => setAdding(false)} />}
    </>
  );
}
