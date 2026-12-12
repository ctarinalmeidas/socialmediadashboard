"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, RotateCcw, Sparkles, X } from "lucide-react";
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
const pos = (v: number) => `calc(9px + (100% - 18px) * ${v / 100})`;

type Pair = { axis: number; source: string; a: string; b: string };
type Trait = { trait: string; not: string; example: string; basis: string };
type Out = { accounts: { id: string; axes: number[]; note: string }[]; pairs: Pair[]; traits: Trait[]; words_use: string[]; words_avoid: string[] };
type Choice = "a" | "b" | "=";

/**
 * 3 Voz: descobrir a voz em três partes.
 * 1) Como soa hoje: o site, as legendas e os concorrentes nas mesmas quatro réguas, com citações reais.
 * 2) Isto ou aquilo: oito pares com a mesma legenda real reescrita para cada lado de uma régua; as escolhas dão o alvo.
 * 3) Traços: escolhem-se três entre as opções propostas ("é X, mas não Y"), cada uma com exemplo.
 */
export function Voz({ brand, save }: StepProps) {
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
  const t = useTool<Out>("voz");

  const mine = v.measured.find((m) => m.kind === "marca")?.axes ?? (audit?.voicePosts?.length === 4 ? audit.voicePosts : null);
  const siteAxes = audit?.voiceSite?.length === 4 ? audit.voiceSite : null;
  const rivals = v.measured.filter((m) => m.kind === "concorrente");
  const gap = mine && siteAxes ? AXES.map((_, i) => Math.abs(mine[i] - siteAxes[i])).reduce((a, b, i, arr) => (b > arr[a] ? i : a), 0) : -1;
  const gapBig = gap >= 0 && mine && siteAxes && Math.abs(mine[gap] - siteAxes[gap]) >= 20;

  const run = () => {
    const txt = accounts.map((c) => `${c.id} · ${c.kind === "marca" ? "MARCA" : "concorrente"} ${c.name}:\n` +
      db.competitor_posts.filter((p) => p.competitor_id === c.id && p.caption.trim().length > 30).sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, c.kind === "marca" ? 16 : 8).map((p) => `- ${clip(p.caption, 320)}`).join("\n")).join("\n\n");
    t.run({ brand, accounts: txt, site: site.slice(0, 5000) });
  };

  // Jogo "isto ou aquilo"
  const pairs = (t.data?.pairs ?? []).filter((p) => p.axis >= 0 && p.axis <= 3 && p.a && p.b);
  const [picks, setPicks] = useState<Choice[]>([]);
  const [traitsOn, setTraitsOn] = useState<Set<string>>(new Set((st.traits ?? []).map((x) => x.trait)));
  useEffect(() => {
    setPicks([]);
    if (!t.data) return;
    const ids = new Map(accounts.map((c) => [c.id, c]));
    const measured = t.data.accounts.filter((a) => ids.has(a.id) && a.axes.length === 4).map((a) => ({ id: a.id, name: ids.get(a.id)!.name, kind: ids.get(a.id)!.kind, axes: a.axes.map((x) => Math.max(0, Math.min(100, Math.round(x)))) }));
    if (measured.length) saveStrat(brand, save, { voice: { ...v, measured } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.data]);
  const round = picks.length;
  const pair = pairs[round];
  const choose = (c: Choice) => {
    const next = [...picks, c];
    setPicks(next);
    if (next.length === pairs.length) {
      const target = [0, 1, 2, 3].map((ax) => {
        const xs = pairs.map((p, i) => (p.axis === ax ? next[i] : null)).filter(Boolean) as Choice[];
        if (!xs.length) return v.target[ax] ?? mine?.[ax] ?? 50;
        return Math.round(xs.reduce((a, x) => a + (x === "a" ? 15 : x === "b" ? 85 : 50), 0) / xs.length);
      });
      saveStrat(brand, save, { voice: { ...v, target } });
      toast("Voz alvo guardada.");
    }
  };

  const options = t.data?.traits ?? [];
  const saveTraits = () => {
    const chosen = options.filter((o) => traitsOn.has(o.trait)).map((o) => ({ trait: o.trait, not: o.not, example: o.example }));
    save({
      ...brand,
      voice_traits: chosen.map((c) => ({ id: uid("vt"), trait: c.trait, description: `${c.trait}, ${c.not}`, example: c.example })),
      strat: { ...st, traits: chosen, voice: { ...v, pick: chosen[0]?.example ?? v.pick } },
    });
    toast("Traços guardados. Entram nos pedidos ao Claude e nos briefs.");
  };

  const [use, setUse] = useState<Set<string>>(new Set());
  const [avoid, setAvoid] = useState<Set<string>>(new Set());
  useEffect(() => { setUse(new Set(t.data?.words_use ?? [])); setAvoid(new Set(t.data?.words_avoid ?? [])); }, [t.data]);
  const saveWords = () => {
    const u = [...new Set([...split(brand.words_use), ...use])], a = [...new Set([...split(brand.words_avoid), ...avoid])];
    save({ ...brand, words_use: u.join(", "), words_avoid: a.join(", ") });
    toast("Palavras guardadas. A verificação de legendas já as usa.");
  };
  const dropWord = (k: "words_use" | "words_avoid", w: string) => save({ ...brand, [k]: split(brand[k]).filter((x) => x !== w).join(", ") });

  return (
    <div className="col" style={{ gap: 18 }}>
      <section className="strat-block">
        <div className="strat-block-h">
          <h3>Como a marca fala hoje</h3>
          <span className="spacer" />
          <button className="btn primary sm" onClick={run} disabled={t.busy || !own}><Sparkles /> {v.measured.length ? "Repetir a análise do tom" : "Analisar o tom de voz"}</button>
        </div>
        <ToolStatus t={t} busyText="O Claude está a ler o site e as legendas e a preparar os pares." />
        {!own && <NeedData text="Faz primeiro a auditoria: a voz mede-se nas legendas e no site da marca." />}
        {(mine || siteAxes) && (
          <>
            <div className="row wrap" style={{ gap: 12 }}>
              {siteAxes && <span className="legend-dot"><i className="dot-site" /> Site</span>}
              {mine && <span className="legend-dot"><i className="dot-me" /> Legendas</span>}
              {rivals.length > 0 && <span className="legend-dot"><i className="dot-rival" /> Concorrentes</span>}
              {v.target.length === 4 && <span className="legend-dot"><i className="dot-target" /> Alvo</span>}
            </div>
            <div className="axes ro">
              {AXES.map(([a, b], i) => (
                <div key={a} className="axis">
                  <div className="axis-ends"><b>{a}</b><b>{b}</b></div>
                  <div className="axis-track static">
                    <span className="axis-line" aria-hidden />
                    {siteAxes && <span className="dot-site" style={{ left: pos(siteAxes[i]) }} title={`Site: ${siteAxes[i]}`} />}
                    {mine && <span className="dot-me" style={{ left: pos(mine[i]) }} title={`Legendas: ${mine[i]}`} />}
                    {rivals.map((r) => <span key={r.id} className="dot-rival" style={{ left: pos(r.axes[i]) }} title={`${r.name}: ${r.axes[i]}`} />)}
                    {v.target.length === 4 && <span className="dot-target" style={{ left: pos(v.target[i]) }} title={`Alvo: ${v.target[i]}`} />}
                  </div>
                </div>
              ))}
            </div>
            {gapBig && mine && siteAxes && <p className="small warn-line">O site e as legendas não soam à mesma marca: no eixo {AXES[gap][0].toLowerCase()} / {AXES[gap][1].toLowerCase()} estão a {Math.abs(mine[gap] - siteAxes[gap])} pontos.</p>}
          </>
        )}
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
        <div className="strat-block-h"><h3>Escolher o tom: isto ou aquilo</h3><span className="tiny muted">A mesma legenda real, escrita de duas maneiras. Escolhe a que soa à marca que queres.</span></div>
        {!pairs.length ? (
          v.target.length === 4 ? <span className="small muted">Alvo guardado. Mede a voz de novo para refazer o jogo.</span> : <span className="tiny faint">Os pares aparecem depois de medir a voz.</span>
        ) : pair ? (
          <div className="game">
            <div className="game-top">
              <span className="tiny muted">Par {round + 1} de {pairs.length} · {AXES[pair.axis][0]} ou {AXES[pair.axis][1]}</span>
              <span className="game-dots" aria-hidden>{pairs.map((_, i) => <i key={i} className={i < round ? "done" : i === round ? "now" : ""} />)}</span>
            </div>
            <span className="tiny muted">Original: &ldquo;{pair.source}…&rdquo;</span>
            <div className="game-pair">
              <button className="game-opt" onClick={() => choose("a")}><span className="tiny muted">A</span><span>{pair.a}</span></button>
              <button className="game-opt" onClick={() => choose("b")}><span className="tiny muted">B</span><span>{pair.b}</span></button>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn ghost sm" onClick={() => choose("=")}>Indiferente</button>
              {round > 0 && <button className="btn ghost sm" onClick={() => setPicks(picks.slice(0, -1))}><RotateCcw /> Anular a última escolha</button>}
            </div>
          </div>
        ) : (
          <div className="col" style={{ gap: 8 }}>
            <p className="small" style={{ margin: 0 }}>Feito. O alvo (preto) já está nas réguas acima.</p>
            <div className="target-sum">
              {AXES.map(([a, b], i) => {
                const now = mine?.[i], to = v.target[i];
                if (to === undefined) return null;
                const side = to >= 55 ? b : to <= 45 ? a : "ao meio";
                const move = now === undefined ? "" : Math.abs(to - now) < 12 ? "fica como está" : to > now ? `mais ${b.toLowerCase()} que hoje` : `mais ${a.toLowerCase()} que hoje`;
                return <span key={a} className="chip">{side}{move ? ` · ${move}` : ""}</span>;
              })}
            </div>
            <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setPicks([])}><RotateCcw /> Refazer o jogo</button>
          </div>
        )}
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
        ) : <span className="tiny faint">As opções aparecem depois de medir a voz.</span>}
      </section>

      <section className="strat-block">
        <div className="strat-block-h"><h3>Palavras a usar e a evitar</h3><span className="tiny muted">Clica para trocar entre usar e evitar. Entram na verificação de legendas.</span></div>
        {t.data && (use.size > 0 || avoid.size > 0) && (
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
