"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ExternalLink, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { ConfirmButton } from "./ui";
import { FORMATS } from "@/lib/constants";
import { uid } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import type { Brand, Idea, IdeaSource, SourceEntry } from "@/lib/types";

const SOURCES: IdeaSource[] = ["Comentários", "Cliente", "Equipa", "Concorrência", "Tendência", "Claude"];
/** Escada de testes (skill idea-generation): ideias caras passam primeiro por um teste barato. */
export const STAGES = [
  { v: "", label: "Por testar" }, { v: "teste", label: "Teste rápido (sondagem ou texto)" }, { v: "carrossel", label: "Carrossel" },
  { v: "video", label: "Vídeo" }, { v: "serie", label: "Série" }, { v: "parte", label: "Posta de parte" },
];
const CRIT = [
  { k: "fit", label: "Encaixe no pilar" }, { k: "evidence", label: "Prova do público" },
  { k: "goal", label: "Serve o objetivo" }, { k: "effort", label: "Pouco esforço" },
] as const;
export const scoreOf = (i: Idea) => CRIT.reduce((a, c) => a + (i.score?.[c.k] ?? 0), 0) + (i.pov ? 2 : 0);

/**
 * Banco de ideias pontuado (skill idea-generation-and-ideation): as ideias entram com a origem,
 * ganham pontos por encaixe, prova do público, objetivo e esforço, e passam o filtro
 * "só esta marca podia publicar isto". As melhores vão ao calendário.
 */
export function IdeaLab({ brand }: { brand: Brand }) {
  const { db, upsert, remove, toast } = useStore();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [pillar, setPillar] = useState("");
  const [format, setFormat] = useState("");
  const [source, setSource] = useState<IdeaSource>("Comentários");
  const open = db.ideas.filter((i) => i.brand_id === brand.id && !i.used && i.stage !== "parte").sort((a, b) => scoreOf(b) - scoreOf(a) || b.created_at.localeCompare(a.created_at));
  const signals = brand.signals ?? [];
  const usedFormats = FORMATS.filter((f) => open.some((i) => i.format === f)).slice(0, 5);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    upsert("ideas", { id: uid("i_"), brand_id: brand.id, title: title.trim(), source, pillar, format, link: "", notes: "", used: false, created_at: new Date().toISOString(), score: {} });
    setTitle("");
  };
  const patch = (i: Idea, p: Partial<Idea>) => upsert("ideas", { ...i, ...p });
  const toPost = (i: Idea) => {
    const p = { ...emptyPost(uid("p_"), brand.id, ""), title: i.title, pillar: i.pillar, format: i.format || "Carrossel", concept: i.notes };
    upsert("posts", p);
    upsert("ideas", { ...i, used: true });
    toast("A ideia passou a publicação. Falta escolher a data.");
    router.push(`/publicacao/${p.id}`);
  };

  return (
    <section className="card pad col" style={{ gap: 14 }} aria-labelledby="lab-h" id="ideias">
      <div className="section-title" style={{ marginBottom: 0 }}>
        <h2 id="lab-h">Banco de ideias</h2><span className="tiny muted">{open.length} por usar · as mais fortes primeiro</span>
      </div>
      <form className="idea-add" onSubmit={add} aria-label="Nova ideia">
        <label className="sr-only" htmlFor="lab-title">Nova ideia</label>
        <input id="lab-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nova ideia. As melhores vêm dos sinais do público." />
        <label className="sr-only" htmlFor="lab-pillar">Pilar</label>
        <select id="lab-pillar" className="input" value={pillar} onChange={(e) => setPillar(e.target.value)}>
          <option value="">Pilar</option>{brand.pillars.map((p) => <option key={p}>{p}</option>)}
        </select>
        <label className="sr-only" htmlFor="lab-format">Formato</label>
        <select id="lab-format" className="input" value={format} onChange={(e) => setFormat(e.target.value)}>
          <option value="">Formato</option>{FORMATS.map((f) => <option key={f}>{f}</option>)}
        </select>
        <label className="sr-only" htmlFor="lab-src">De onde veio</label>
        <select id="lab-src" className="input" value={source} onChange={(e) => setSource(e.target.value as IdeaSource)}>
          {SOURCES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <button className="btn primary" type="submit" disabled={!title.trim()}><Plus /> Guardar</button>
      </form>

      {brand.pillars.length > 0 && open.length > 0 && (
        <div className="table-wrap">
          <table className="matrix" aria-label="Ideias por pilar e formato">
            <thead><tr><th scope="col">Pilar</th>{usedFormats.map((f) => <th key={f} scope="col">{f}</th>)}<th scope="col">Total</th></tr></thead>
            <tbody>
              {brand.pillars.map((pl) => {
                const n = open.filter((i) => i.pillar === pl).length;
                return (
                  <tr key={pl} className={n === 0 ? "gap" : ""}>
                    <th scope="row">{pl}</th>
                    {usedFormats.map((f) => <td key={f}>{open.filter((i) => i.pillar === pl && i.format === f).length || "·"}</td>)}
                    <td><b>{n || "Sem ideias"}</b></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {open.length === 0 ? <p className="small muted" style={{ margin: 0 }}>Sem ideias por usar. Passa sinais do público a ideias no separador Público, ou guarda-as aqui.</p> : (
        <ul className="lab-list">
          {open.map((i) => {
            const sig = signals.find((s) => s.id === i.signal);
            return (
              <li key={i.id} className="lab-item">
                <div className="lab-top">
                  <span className="lab-score" aria-label={scoreOf(i) ? `Pontuação ${scoreOf(i)} de 14` : "Por pontuar"}>{scoreOf(i) || "–"}</span>
                  <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                    <b>{i.title}</b>
                    <span className="tiny muted">{[i.pillar || "Sem pilar", i.format, i.source, STAGES.find((x) => x.v === (i.stage ?? ""))?.v ? STAGES.find((x) => x.v === i.stage)!.label : "", sig ? `“${sig.text}”` : ""].filter(Boolean).join(" · ")}</span>
                  </div>
                  <button className="btn sm" onClick={() => toPost(i)} aria-label={`Passar “${i.title}” ao calendário`}>Ao calendário <ArrowRight /></button>
                  <ConfirmButton className="btn ghost sm icon-btn" label={`Apagar a ideia “${i.title}”`} confirmLabel="Apagar?" onConfirm={() => remove("ideas", i.id)}><Trash2 /></ConfirmButton>
                </div>
                <details className="lab-more">
                  <summary>Pontuar e testar</summary>
                <div className="lab-crit">
                  {CRIT.map((c) => (
                    <label key={c.k} className="lab-c">
                      <span>{c.label}</span>
                      <select className="input sm" value={i.score?.[c.k] ?? 0} onChange={(e) => patch(i, { score: { ...i.score, [c.k]: Number(e.target.value) } })}>
                        <option value={0}>–</option><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option>
                      </select>
                    </label>
                  ))}
                  <label className="lab-c">
                    <span>Degrau</span>
                    <select className="input sm" value={i.stage ?? ""} onChange={(e) => patch(i, { stage: e.target.value })}>
                      {STAGES.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
                    </select>
                  </label>
                  <label className="lab-pov"><input type="checkbox" checked={!!i.pov} onChange={(e) => patch(i, { pov: e.target.checked })} /> Só esta marca podia publicar isto</label>
                </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      <p className="tiny muted" style={{ margin: 0 }}>Uma ideia cara (vídeo, série) passa primeiro por um teste barato: uma sondagem nas stories ou um texto. Se pegar, sobe um degrau.</p>
    </section>
  );
}

/**
 * Fontes verificadas (skill content-research-and-sourcing): cada número ou facto que entra no
 * conteúdo tem a fonte original, a data e quem confirmou. Sem fonte, não se publica.
 */
export function SourcesLog({ brand, save }: { brand: Brand; save: (b: Brand) => void }) {
  const list = brand.sources ?? [];
  const set = (l: SourceEntry[]) => save({ ...brand, sources: l });
  const patch = (id: string, p: Partial<SourceEntry>) => set(list.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const pending = list.filter((s) => !s.checked).length;
  const old = (d: string) => !!d && Date.now() - new Date(d).getTime() > 365 * 864e5 * 2;
  return (
    <section className="card pad col" style={{ gap: 12 }} aria-labelledby="src-h" id="fontes">
      <div className="section-title" style={{ marginBottom: 0 }}>
        <h2 id="src-h">Factos e fontes</h2>
        <span className="tiny muted">{list.length ? `${list.length} factos · ${pending} por confirmar` : "números e afirmações que a marca usa"}</span>
        <span className="spacer" />
        <button className="btn sm" onClick={() => set([{ id: uid("fs"), claim: "", source: "", url: "", date: "", checked: false, note: "" }, ...list])}><Plus /> Facto</button>
      </div>
      {list.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>Antes de publicar um número (“80% dos portugueses…”), regista-o aqui com a fonte original: o estudo, não o blogue que o cita. Uma citação dada pela IA só conta depois de abrires a fonte e encontrares lá o número.</p>
      ) : (
        <div className="src-list">
          {list.map((s) => (
            <div key={s.id} className={`src-row ${s.checked ? "ok" : ""}`}>
              <label className="sr-only" htmlFor={`fc-${s.id}`}>Facto</label>
              <input id={`fc-${s.id}`} className="input sm" defaultValue={s.claim} placeholder="O facto, como vai aparecer" onBlur={(e) => e.target.value !== s.claim && patch(s.id, { claim: e.target.value })} />
              <label className="sr-only" htmlFor={`fs-${s.id}`}>Fonte original</label>
              <input id={`fs-${s.id}`} className="input sm" defaultValue={s.source} placeholder="Fonte original (quem fez o estudo)" onBlur={(e) => e.target.value !== s.source && patch(s.id, { source: e.target.value })} />
              <label className="sr-only" htmlFor={`fu-${s.id}`}>Link</label>
              <input id={`fu-${s.id}`} className="input sm" defaultValue={s.url} placeholder="https://" onBlur={(e) => e.target.value !== s.url && patch(s.id, { url: e.target.value.trim() })} />
              <label className="sr-only" htmlFor={`fd-${s.id}`}>Data da fonte</label>
              <input id={`fd-${s.id}`} className="input sm" type="date" value={s.date} onChange={(e) => patch(s.id, { date: e.target.value })} />
              <label className="src-check"><input type="checkbox" checked={s.checked} onChange={(e) => patch(s.id, { checked: e.target.checked })} /> Confirmado na fonte</label>
              {s.url ? <a className="btn ghost sm icon-btn" href={s.url} target="_blank" rel="noreferrer" aria-label="Abrir fonte"><ExternalLink /></a> : <span />}
              <ConfirmButton className="btn ghost sm icon-btn" label="Apagar facto" confirmLabel="Apagar?" onConfirm={() => set(list.filter((x) => x.id !== s.id))}><Trash2 /></ConfirmButton>
              {old(s.date) && <span className="tiny warn-text src-warn">Fonte com mais de 2 anos: vê se há dados mais recentes.</span>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
