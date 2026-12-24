"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { uid } from "@/lib/format";
import { stratOf } from "@/lib/strategy";
import type { VoiceAxes } from "@/lib/types";
import { ToolStatus } from "../tool-ui";
import { NeedData, Quote, found, saveStrat, sourceLabel, type StepProps } from "./shared";

export const AXES: [string, string][] = [["Formal", "Próxima"], ["Séria", "Divertida"], ["Técnica", "Simples"], ["Contida", "Entusiasta"]];
const clip = (s: string, n: number) => (s || "").replace(/\s+/g, " ").trim().slice(0, n);
const split = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

type Pair = { axis: number; source: string; a: string; b: string };
type Trait = { trait: string; not: string; example: string; basis: string };
type Out = { accounts: { id: string; axes: number[]; note: string }[]; pairs: Pair[]; traits: Trait[]; words_use: string[]; words_avoid: string[] };

/**
 * 3 Voz: descobrir a voz em três partes.
 * 1) Como soa hoje: o site, as legendas e os concorrentes nas mesmas quatro réguas, com citações reais.
 * 2) Isto ou aquilo: oito pares com a mesma legenda real reescrita para cada lado de uma régua; as escolhas dão o alvo.
 * 3) Traços: escolhem-se três entre as opções propostas ("é X, mas não Y"), cada uma com exemplo.
 */
export function Voz({ brand, save, after, tone, onTone }: StepProps & { /** No construtor, o alvo é o do rascunho e guarda-se com a versão. */ tone?: number[] | null; onTone?: (t: number[]) => void }) {
  const { db, toast } = useStore();
  const st = stratOf(brand);
  const v: VoiceAxes = st.voice ?? { target: [], measured: [] };
  const audit = st.audit;
  const accounts = db.competitors.filter((c) => c.brand_id === brand.id);
  const own = accounts.find((c) => c.kind === "marca");
  const ownPosts = useMemo(() => db.competitor_posts.filter((p) => p.competitor_id === own?.id), [db.competitor_posts, own]);
  const captions = ownPosts.map((p) => p.caption).join("\n");
  const site = db.brand_intel.filter((i) => i.brand_id === brand.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.summary ?? "";
  const hay = captions + "\n" + site;
  const body = () => {
    if (!ownPosts.length) return null;
    const txt = accounts.map((c) => `${c.id} · ${c.kind === "marca" ? "MARCA" : "concorrente"} ${c.name}:\n` +
      db.competitor_posts.filter((p) => p.competitor_id === c.id && p.caption.trim().length > 30).sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, c.kind === "marca" ? 16 : 8).map((p) => `- ${clip(p.caption, 320)}`).join("\n")).join("\n\n");
    return { brand, accounts: txt, site: site.slice(0, 5000) };
  };
  const t = useTool<Out>("voz", { brandId: brand.id, auto: body, after });

  const mine = v.measured.find((m) => m.kind === "marca")?.axes ?? (audit?.voicePosts?.length === 4 ? audit.voicePosts : null);
  const siteAxes = audit?.voiceSite?.length === 4 ? audit.voiceSite : null;
  const rivals = v.measured.filter((m) => m.kind === "concorrente");
  const rivalAvg = rivals.length ? [0, 1, 2, 3].map((i) => Math.round(rivals.reduce((a, r) => a + r.axes[i], 0) / rivals.length)) : null;

  useEffect(() => {
    if (!t.data || (st.voiceAt && t.at && t.at <= st.voiceAt)) return;
    const ids = new Map(accounts.map((c) => [c.id, c]));
    const measured = t.data.accounts.filter((a) => ids.has(a.id) && a.axes.length === 4).map((a) => ({ id: a.id, name: ids.get(a.id)!.name, kind: (ids.get(a.id)!.kind === "marca" ? "marca" : "concorrente") as "marca" | "concorrente", axes: a.axes.map((x) => Math.max(0, Math.min(100, Math.round(x)))) }));
    if (measured.length) saveStrat(brand, save, { voice: { ...v, measured }, voiceAt: new Date().toISOString() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.data, t.at]);

  // Alvo: arrasta-se em cada régua. Enquanto não há alvo guardado, parte de onde a marca está hoje.
  const base = v.target.length === 4 ? v.target : mine ?? [50, 50, 50, 50];
  const [own4, setOwn4] = useState<number[]>(base);
  const goal = onTone ? tone ?? base : own4, setGoal = onTone ?? setOwn4;
  useEffect(() => setOwn4(base), [base.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirtyGoal = goal.join(",") !== (v.target.length === 4 ? v.target.join(",") : "");
  const saveGoal = () => { saveStrat(brand, save, { voice: { ...v, target: goal } }); toast("Tom de voz alvo guardado. Entra nas propostas de legendas e nos briefings."); };
  const pairs = (t.data?.pairs ?? []).filter((p) => p.axis >= 0 && p.axis <= 3 && p.a && p.b);
  const [open, setOpen] = useState<number>(-1);

  const options = t.data?.traits ?? [];
  const [traitsOn, setTraitsOn] = useState<Set<string>>(new Set((st.traits ?? []).map((x) => x.trait)));
  const saveTraits = () => {
    const chosen = options.filter((o) => traitsOn.has(o.trait)).map((o) => ({ trait: o.trait, not: o.not, example: o.example }));
    save({
      ...brand,
      voice_traits: chosen.map((c) => ({ id: uid("vt"), trait: c.trait, description: `${c.trait}, ${c.not}`, example: c.example })),
      strat: { ...st, traits: chosen, voice: { ...v, target: v.target.length === 4 ? v.target : goal, pick: chosen[0]?.example ?? v.pick } },
    });
    toast("Traços guardados. Passam a ser usados nas propostas e nos briefings.");
  };

  const [use, setUse] = useState<Set<string>>(new Set());
  const [avoid, setAvoid] = useState<Set<string>>(new Set());
  useEffect(() => {
    const have = new Set([...split(brand.words_use), ...split(brand.words_avoid)].map((w) => w.toLowerCase()));
    setUse(new Set((t.data?.words_use ?? []).filter((w) => !have.has(w.toLowerCase()))));
    setAvoid(new Set((t.data?.words_avoid ?? []).filter((w) => !have.has(w.toLowerCase()))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.data]);
  const saveWords = () => {
    const u = [...new Set([...split(brand.words_use), ...use])], a = [...new Set([...split(brand.words_avoid), ...avoid])];
    save({ ...brand, words_use: u.join(", "), words_avoid: a.join(", ") });
    setUse(new Set()); setAvoid(new Set());
    toast("Palavras guardadas. A verificação de legendas já as usa.");
  };
  const dropWord = (k: "words_use" | "words_avoid", w: string) => save({ ...brand, [k]: split(brand[k]).filter((x) => x !== w).join(", ") });

  return (
    <div className="col" style={{ gap: 18 }}>
      <section className="strat-block">
        <div className="strat-block-h">
          <h3>Tom de voz em quatro réguas</h3>
          <span className="spacer" />
          <div className="row wrap" style={{ gap: 12 }}>
            {mine && <span className="legend-dot"><i className="dot-me" /> Hoje, nas publicações</span>}
            {siteAxes && <span className="legend-dot"><i className="dot-site" /> Site</span>}
            {rivalAvg && <span className="legend-dot"><i className="dot-rival" /> Média dos concorrentes</span>}
            <span className="legend-dot"><i className="dot-target" /> Alvo</span>
          </div>
        </div>
        <ToolStatus t={t} busyText="A medir o tom nas legendas, no site e nos concorrentes." />
        {!own && !t.busy && <NeedData text="O tom mede-se nas publicações da marca, recolhidas na auditoria inicial." />}
        <div className="vsliders">
          {AXES.map(([a, b], i) => {
            const g = goal[i];
            const now = mine?.[i];
            const delta = now === undefined ? 0 : g - now;
            const ex = pairs.find((p) => p.axis === i);
            const dist = Math.abs(g - 50);
            const side = dist < 8 ? "Equilibrada" : `${dist < 22 ? "Ligeiramente" : dist < 38 ? "Bastante" : "Muito"} ${(g > 50 ? b : a).toLowerCase()}`;
            return (
              <div key={a} className="vslider">
                <div className="vs-ends"><span className={g <= 45 ? "on" : ""}>{a}</span><b className="vs-now">{side}</b><span className={g >= 55 ? "on" : ""}>{b}</span></div>
                <div className="vs-track">
                  <span className="vs-fill" style={{ left: `${Math.min(g, now ?? g)}%`, width: `${Math.abs(delta)}%` }} aria-hidden />
                  {siteAxes && <span className="vs-mark dot-site" style={{ left: `${siteAxes[i]}%` }} title={`Site: ${siteAxes[i]}`} />}
                  {rivalAvg && <span className="vs-mark dot-rival" style={{ left: `${rivalAvg[i]}%` }} title={`Concorrentes: ${rivalAvg[i]}`} />}
                  {now !== undefined && <span className="vs-mark dot-me big" style={{ left: `${now}%` }} title={`Hoje: ${now}`} />}
                  <input type="range" min={0} max={100} step={5} value={g} aria-label={`${a} ou ${b}: alvo`} onChange={(e) => setGoal(goal.map((x, j) => (j === i ? Number(e.target.value) : x)))} />
                </div>
                <div className="vs-foot">
                  {now !== undefined && Math.abs(delta) >= 10 ? <span className={`chip ${delta > 0 ? "t-sage" : "t-peach"}`}>{delta > 0 ? `Mais ${b.toLowerCase()}` : `Mais ${a.toLowerCase()}`} que hoje</span> : now !== undefined ? <span className="chip">Como hoje</span> : null}
                  {ex && <button className="linklike tiny" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>{open === i ? "Fechar exemplo" : "Ver como soa"}</button>}
                </div>
                {ex && open === i && (
                  <div className="vs-example rise">
                    <span className={`vs-ex ${g <= 50 ? "on" : ""}`}><span className="tiny muted">{a}</span>{ex.a}</span>
                    <span className={`vs-ex ${g > 50 ? "on" : ""}`}><span className="tiny muted">{b}</span>{ex.b}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {!onTone && dirtyGoal && <div className="row"><span className="spacer" /><button className="btn primary sm" onClick={saveGoal}><Check /> Guardar o tom alvo</button></div>}
        {audit?.voiceTraits?.length ? (
          <div className="trait-now">
            {audit.voiceTraits.map((x) => (
              <div key={x.trait} className="col" style={{ gap: 4 }}>
                <b className="small">{x.trait}</b>
                <Quote text={x.quote} source={sourceLabel(x.source, ownPosts)} ok={found(x.quote, hay)} />
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <section className="strat-block">
        <div className="strat-block-h">
          <h3>Traços da voz</h3><span className="tiny muted">Escolhe três. Cada traço diz o que a marca é e até onde não vai.</span><span className="spacer" />
          {options.length > 0 && <button className="btn primary sm" onClick={saveTraits} disabled={!traitsOn.size}><Check /> Guardar {traitsOn.size}</button>}
        </div>
        {options.length > 0 ? (
          <div className="trait-grid">
            {options.map((o) => {
              const on = traitsOn.has(o.trait);
              return (
                <button key={o.trait} className={`trait ${on ? "on" : ""}`} aria-pressed={on} onClick={() => setTraitsOn((s) => { const n = new Set(s); if (n.has(o.trait)) n.delete(o.trait); else { if (n.size >= 3) return s; n.add(o.trait); } return n; })}>
                  <span className="trait-h"><b>{o.trait}</b><span className="muted small">{o.not}</span></span>
                  <span className="small">&ldquo;{o.example}&rdquo;</span>
                  <span className="tiny muted">{o.basis}</span>
                </button>
              );
            })}
          </div>
        ) : (st.traits ?? []).length ? (
          <div className="trait-grid">
            {(st.traits ?? []).map((o) => <div key={o.trait} className="trait on"><span className="trait-h"><b>{o.trait}</b><span className="muted small">{o.not}</span></span><span className="small">&ldquo;{o.example}&rdquo;</span></div>)}
          </div>
        ) : <span className="tiny faint">{t.busy ? "A preparar as opções." : "Sem opções."}</span>}
      </section>

      <section className="strat-block">
        <div className="strat-block-h"><h3>Palavras a usar e a evitar</h3><span className="tiny muted">As propostas trocam entre usar e evitar com um toque. Entram na verificação de legendas.</span></div>
        {(use.size > 0 || avoid.size > 0) && (
          <div className="col" style={{ gap: 8 }}>
            <div className="row wrap" style={{ gap: 6 }}>
              {[...use].map((w) => <span key={"u" + w} className="word t-sage"><button onClick={() => { const u = new Set(use); u.delete(w); setUse(u); setAvoid(new Set(avoid).add(w)); }}>Usar: {w}</button><button aria-label={`Tirar ${w}`} onClick={() => { const u = new Set(use); u.delete(w); setUse(u); }}><X size={12} /></button></span>)}
              {[...avoid].map((w) => <span key={"a" + w} className="word t-rose"><button onClick={() => { const a = new Set(avoid); a.delete(w); setAvoid(a); setUse(new Set(use).add(w)); }}>Evitar: {w}</button><button aria-label={`Tirar ${w}`} onClick={() => { const a = new Set(avoid); a.delete(w); setAvoid(a); }}><X size={12} /></button></span>)}
            </div>
            <button className="btn primary sm" style={{ alignSelf: "flex-start" }} onClick={saveWords}><Check /> Guardar palavras</button>
          </div>
        )}
        <div className="row wrap" style={{ gap: 6 }}>
          <span className="tiny muted">Guardadas:</span>
          {split(brand.words_use).map((w) => <span key={"su" + w} className="word t-sage"><span>{w}</span><button aria-label={`Tirar ${w}`} onClick={() => dropWord("words_use", w)}><X size={12} /></button></span>)}
          {split(brand.words_avoid).map((w) => <span key={"sa" + w} className="word t-rose"><span>{w}</span><button aria-label={`Tirar ${w}`} onClick={() => dropWord("words_avoid", w)}><X size={12} /></button></span>)}
          {!split(brand.words_use).length && !split(brand.words_avoid).length && <span className="tiny faint">nenhuma</span>}
        </div>
      </section>
    </div>
  );
}
