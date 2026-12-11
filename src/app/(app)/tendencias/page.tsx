"use client";
import { useState } from "react";
import { ExternalLink, Flame, Hash, Lightbulb, Plus, Trash2, TrendingUp, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { ConfirmButton, Modal } from "@/components/ui";
import { IdeaModal } from "@/components/idea-modal";
import { relTime, safeUrl, uid } from "@/lib/format";
import type { Trend } from "@/lib/types";

const HEAT: Trend["heat"][] = ["Em alta", "A subir", "Estável"];
const HEAT_TONE: Record<Trend["heat"], string> = { "Em alta": "t-rose", "A subir": "t-peach", Estável: "t-neutral" };

function TopicModal({ onClose, initial }: { onClose: () => void; initial?: Trend }) {
  const { db, brandId, upsert } = useStore();
  const [f, setF] = useState<Trend>(initial ?? {
    id: uid("t_"), brand_id: brandId !== "all" ? brandId : db.brands[0]?.id ?? "", kind: "Tema", title: "", heat: "A subir",
    platforms: "Instagram", link: "", notes: "", created_at: new Date().toISOString(),
  });
  const set = (p: Partial<Trend>) => setF((x) => ({ ...x, ...p }));
  return (
    <Modal onClose={onClose}>
      <form className="col" style={{ padding: 24, gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (f.title.trim()) { upsert("trends", f); onClose(); } }}>
        <h2>{initial ? "Editar tema" : "Novo tema"}</h2>
        <label className="field"><span>Tema</span><input className="input" autoFocus value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="Ex.: tábuas de enchidos para o Natal" /></label>
        <div className="grid g3" style={{ gap: 12 }}>
          <label className="field"><span>Marca</span><select className="select" value={f.brand_id} onChange={(e) => set({ brand_id: e.target.value })}>{db.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="field"><span>Intensidade</span><select className="select" value={f.heat} onChange={(e) => set({ heat: e.target.value as Trend["heat"] })}>{HEAT.map((h) => <option key={h}>{h}</option>)}</select></label>
          <label className="field"><span>Plataformas</span><input className="input" value={f.platforms} onChange={(e) => set({ platforms: e.target.value })} /></label>
        </div>
        <label className="field"><span>Exemplo (link)</span><input className="input" placeholder="https://" value={f.link} onChange={(e) => set({ link: e.target.value })} /></label>
        <label className="field"><span>Notas</span><textarea className="textarea" value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Porque interessa à marca, como a podemos usar" /></label>
        <div className="row"><span className="spacer" /><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" type="submit">Guardar</button></div>
      </form>
    </Modal>
  );
}

export default function TrendsPage() {
  const { db, brandId, brandOf, upsert, remove } = useStore();
  const [topic, setTopic] = useState<Trend | "new" | null>(null);
  const [toIdea, setToIdea] = useState<Trend | null>(null);
  const [tag, setTag] = useState("");
  const [tagPlat, setTagPlat] = useState("Instagram");
  const all = db.trends.filter((t) => brandId === "all" || t.brand_id === brandId);
  const tags = all.filter((t) => t.kind === "Hashtag");
  const topics = all.filter((t) => t.kind === "Tema").sort((a, b) => HEAT.indexOf(a.heat) - HEAT.indexOf(b.heat));
  const trendIdeas = db.ideas.filter((i) => (brandId === "all" || i.brand_id === brandId) && i.source === "Tendência" && !i.used).length;
  const last = all.map((t) => t.created_at).sort().at(-1);

  const addTag = (e: React.FormEvent) => {
    e.preventDefault();
    const b = brandId !== "all" ? brandId : db.brands[0]?.id;
    const title = tag.trim().replace(/^#?/, "#").replace(/\s+/g, "");
    if (!b || title.length < 2) return;
    upsert("trends", { id: uid("t_"), brand_id: b, kind: "Hashtag", title, heat: "Estável", platforms: tagPlat, link: "", notes: "", created_at: new Date().toISOString() });
    setTag("");
  };

  return (
    <>
      <div className="page-head">
        <div><h1>Tendências</h1><p>Temas e hashtags a acompanhar no nicho de cada marca.</p></div>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setTopic("new")}><Plus /> Novo tema</button>
      </div>
      <div className="grid g4">
        <div className="kpi rose"><div className="k-label"><Flame /> Temas em alta</div><div className="k-value">{topics.filter((t) => t.heat === "Em alta").length}</div><div className="k-sub">de {topics.length} temas a acompanhar</div></div>
        <div className="kpi sky"><div className="k-label"><Hash /> Hashtags</div><div className="k-value">{tags.length}</div><div className="k-sub">{tags.slice(0, 3).map((t) => t.title).join(" ") || "nenhuma ainda"}</div></div>
        <div className="kpi sand"><div className="k-label"><Lightbulb /> Ideias de tendências</div><div className="k-value">{trendIdeas}</div><div className="k-sub">no banco de ideias</div></div>
        <div className="kpi sage"><div className="k-label"><TrendingUp /> Última atualização</div><div className="k-value" style={{ fontSize: 22 }}>{last ? relTime(last) : "—"}</div><div className="k-sub">revê as tendências todas as semanas</div></div>
      </div>

      <div className="card pad col" style={{ gap: 12 }}>
        <div className="row"><h2>Hashtags acompanhadas</h2><span className="muted small">{tags.length} ativas</span></div>
        <div className="row wrap" style={{ gap: 8 }}>
          {tags.length === 0 && <span className="small muted">Nenhuma ainda.</span>}
          {tags.map((t) => (
            <span key={t.id} className="chip" style={{ fontSize: 13, padding: "4px 6px 4px 11px", gap: 6 }}>
              {t.title} <span className="faint">{t.platforms}{brandId === "all" ? ` · ${brandOf(t.brand_id)?.name}` : ""}</span>
              <button className="btn ghost icon-btn" style={{ width: 20, height: 20 }} aria-label={`Remover ${t.title}`} onClick={() => remove("trends", t.id)}><X size={12} /></button>
            </span>
          ))}
        </div>
        <form className="row wrap" onSubmit={addTag}>
          <input className="input" style={{ flex: 1, minWidth: 200 }} value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Adicionar hashtag, ex.: #charcutaria" aria-label="Nova hashtag" />
          <select className="select" style={{ width: "auto" }} value={tagPlat} onChange={(e) => setTagPlat(e.target.value)} aria-label="Plataforma"><option>Instagram</option><option>TikTok</option><option>Instagram e TikTok</option><option>LinkedIn</option></select>
          <button className="btn" type="submit">Adicionar</button>
        </form>
      </div>

      <div className="section-title" style={{ marginBottom: 0 }}><h2>Temas em tendência</h2></div>
      {topics.length === 0 ? (
        <div className="card empty"><h3>Sem temas ainda</h3><p>Acrescenta temas que vês a crescer no nicho da marca e passa os melhores a ideias.</p></div>
      ) : (
        <div className="grid g3">
          {topics.map((t) => {
            const link = t.link ? safeUrl(t.link) : null;
            return (
              <div key={t.id} className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
                <div className="row wrap" style={{ gap: 6 }}><span className={`chip ${HEAT_TONE[t.heat]}`}>{t.heat}</span>{t.platforms && <span className="chip">{t.platforms}</span>}{brandId === "all" && <span className="chip"><span className="dot" style={{ background: brandOf(t.brand_id)?.color }} />{brandOf(t.brand_id)?.name}</span>}</div>
                <b style={{ fontSize: 15 }}>{t.title}</b>
                {t.notes && <span className="small muted">{t.notes}</span>}
                {link && <a className="small row" style={{ gap: 4, color: "var(--sky-ink)" }} href={link} target="_blank" rel="noreferrer noopener"><ExternalLink size={13} /> Ver exemplo</a>}
                <div className="row" style={{ marginTop: "auto", paddingTop: 6 }}>
                  <button className="btn sm primary" onClick={() => setToIdea(t)}><Lightbulb /> Passar a ideia</button>
                  <button className="btn sm ghost" onClick={() => setTopic(t)}>Editar</button>
                  <span className="spacer" />
                  <ConfirmButton className="btn sm ghost icon-btn" confirmLabel="Apagar?" onConfirm={() => remove("trends", t.id)}><Trash2 /></ConfirmButton>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {topic && <TopicModal onClose={() => setTopic(null)} initial={topic === "new" ? undefined : topic} />}
      {toIdea && <IdeaModal onClose={() => setToIdea(null)} initial={{ brand_id: toIdea.brand_id, title: toIdea.title, source: "Tendência", link: toIdea.link, notes: toIdea.notes }} />}
    </>
  );
}
