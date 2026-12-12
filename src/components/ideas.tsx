"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Lightbulb, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { FORMATS } from "@/lib/constants";
import { uid } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { scoreOf } from "./idea-lab";
import type { Idea, IdeaSource } from "@/lib/types";

const SOURCES: IdeaSource[] = ["Equipa", "Cliente", "Comentários", "Concorrência", "Tendência", "Claude"];

/**
 * Banco de ideias da marca. Guarda-se a ideia num segundo, por pilar, e passa-se ao calendário quando houver espaço.
 * Uma ideia usada fica marcada e sai da lista.
 */
export function IdeaBank({ brandId }: { brandId: string }) {
  const { db, brandOf, upsert, remove, toast } = useStore();
  const router = useRouter();
  const brand = brandOf(brandId);
  const pillars = brand?.pillars ?? [];
  const [title, setTitle] = useState("");
  const [pillar, setPillar] = useState("");
  const [format, setFormat] = useState("");
  const [source, setSource] = useState<IdeaSource>("Equipa");
  const [showUsed, setShowUsed] = useState(false);

  const all = db.ideas.filter((i) => i.brand_id === brandId);
  const open = all.filter((i) => !i.used && i.stage !== "parte").sort((a, b) => scoreOf(b) - scoreOf(a) || b.created_at.localeCompare(a.created_at));
  const used = all.filter((i) => i.used);
  const groups = [...new Set([...pillars, ...open.map((i) => i.pillar)])].map((pl) => ({ pl, list: open.filter((i) => i.pillar === pl) })).filter((g) => g.list.length);
  const thin = pillars.filter((pl) => !open.some((i) => i.pillar === pl));

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    upsert("ideas", { id: uid("i_"), brand_id: brandId, title: title.trim(), source, pillar, format, link: "", notes: "", used: false, created_at: new Date().toISOString() });
    setTitle("");
  };

  const toPost = (i: Idea) => {
    const p = { ...emptyPost(uid("p_"), brandId, ""), title: i.title, pillar: i.pillar, format: i.format || "Carrossel", concept: i.notes };
    upsert("posts", p);
    upsert("ideas", { ...i, used: true });
    toast("A ideia passou a publicação. Falta escolher a data.");
    router.push(`/publicacao/${p.id}`);
  };

  return (
    <section className="card pad col" style={{ gap: 14 }} aria-labelledby="ideas-h">
      <div className="section-title">
        <h2 id="ideas-h"><Lightbulb size={18} aria-hidden /> Banco de ideias</h2>
        <span className="muted small">{open.length} por usar</span>
        <span className="spacer" />
        <a className="small muted linklike" href="/marca?tab=conteudo#ideias">Pontuar ideias</a>
      </div>

      <form className="idea-add" onSubmit={add}>
        <label className="sr-only" htmlFor="idea-title">Nova ideia</label>
        <input id="idea-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nova ideia, por exemplo “Como escolher um bom presunto”" />
        <label className="sr-only" htmlFor="idea-pillar">Pilar</label>
        <select id="idea-pillar" className="input" value={pillar} onChange={(e) => setPillar(e.target.value)}>
          <option value="">Pilar</option>
          {pillars.map((p) => <option key={p}>{p}</option>)}
        </select>
        <label className="sr-only" htmlFor="idea-format">Formato</label>
        <select id="idea-format" className="input" value={format} onChange={(e) => setFormat(e.target.value)}>
          <option value="">Formato</option>
          {FORMATS.map((f) => <option key={f}>{f}</option>)}
        </select>
        <label className="sr-only" htmlFor="idea-source">De onde veio</label>
        <select id="idea-source" className="input" value={source} onChange={(e) => setSource(e.target.value as IdeaSource)}>
          {SOURCES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <button className="btn primary" type="submit" disabled={!title.trim()}><Plus /> Guardar</button>
      </form>

      {thin.length > 0 && pillars.length > 0 && <p className="small muted" style={{ margin: 0 }}>Sem ideias para: {thin.join(", ")}.</p>}

      {open.length === 0 ? (
        <p className="muted small" style={{ margin: 0 }}>Ainda sem ideias guardadas. As ideias do Panorama e dos comentários do cliente também podem vir para aqui.</p>
      ) : (
        <div className="idea-groups">
          {groups.map(({ pl, list }) => (
            <div key={pl || "sem"} className="idea-group">
              <div className="lbl">{pl || "Sem pilar"}</div>
              <ul className="idea-list">
                {list.map((i) => (
                  <li key={i.id}>
                    <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                      <span>{i.title}</span>
                      <span className="tiny muted">{[i.format, i.source].filter(Boolean).join(" · ")}</span>
                    </div>
                    <button className="btn sm" onClick={() => toPost(i)} aria-label={`Passar “${i.title}” ao calendário`}>Ao calendário <ArrowRight /></button>
                    <button className="btn sm ghost icon-btn" aria-label={`Apagar a ideia “${i.title}”`} onClick={() => remove("ideas", i.id)}><Trash2 /></button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {used.length > 0 && (
        <button className="linklike small muted" style={{ alignSelf: "flex-start" }} onClick={() => setShowUsed(!showUsed)} aria-expanded={showUsed}>
          {showUsed ? "Esconder" : "Ver"} ideias já usadas ({used.length})
        </button>
      )}
      {showUsed && (
        <ul className="idea-list used">
          {used.map((i) => (
            <li key={i.id}><span style={{ flex: 1 }}>{i.title}</span><button className="btn sm ghost" onClick={() => upsert("ideas", { ...i, used: false })}>Voltar a usar</button></li>
          ))}
        </ul>
      )}
    </section>
  );
}
