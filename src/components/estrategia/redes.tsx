"use client";
import { useMemo, useState } from "react";
import { Check, Flame, Minus, Plus, Sparkles, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { buildEvidence } from "@/lib/evidence";
import { uid } from "@/lib/format";
import { interactions } from "@/lib/outliers";
import { median, streak } from "@/lib/strategy";
import { FORMATS } from "@/lib/constants";
import type { ChannelPlan, RhythmSlot } from "@/lib/types";
import { ToolStatus } from "../tool-ui";
import { channelsOf } from "../strategy-builder";
import { PlatformIcon } from "../platform-icon";
import { RING } from "./pilares";
import { n1, type StepProps } from "./shared";

const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
type Red = { channels: { platform: string; role: "foco" | "manter" | "fora"; perWeek: number; why: string }[]; rhythm: { day: number; platform: string; pillar: string; format: string; series: string }[]; reactive: number; summary: string };

/**
 * 5 Redes e ritmo (skills social-strategy, content-calendar): cada rede com os números da marca e
 * dos concorrentes na mesma régua (Windsor), o papel com um clique e a semana tipo numa grelha.
 * Constância contada semana a semana (Snowball).
 */
export function Redes({ brand, save }: StepProps) {
  const { db, toast } = useStore();
  const ev = useMemo(() => buildEvidence(db, brand), [db, brand]);
  const channels = channelsOf(brand);
  const rhythm = brand.rhythm ?? [];
  const t = useTool<Red>("redes");
  const [cap, setCap] = useState(Math.max(rhythm.length, 3));
  const accounts = db.competitors.filter((c) => c.brand_id === brand.id);
  const own = accounts.find((c) => c.kind === "marca");
  const pub = db.competitor_posts.filter((p) => p.brand_id === brand.id);
  const per = (pf: string) => {
    const mine = pub.filter((p) => p.platform === pf && p.competitor_id === own?.id);
    const theirs = pub.filter((p) => p.platform === pf && p.competitor_id !== own?.id);
    const rivalsOn = new Set(theirs.map((p) => p.competitor_id)).size;
    return { mine: mine.length, mineMed: mine.length ? median(mine.map(interactions)) : null, rivalsOn, rivalsMed: theirs.length ? median(theirs.map(interactions)) : null };
  };
  const st = streak(brand, db.posts);
  const perWeekTotal = channels.reduce((a, c) => a + (c.role === "fora" ? 0 : c.perWeek ?? 0), 0);

  const setCh = (pf: string, patch: Partial<ChannelPlan>) => save({ ...brand, channels: channels.map((c) => (c.platform === pf ? { ...c, ...patch } : c)).filter((c) => c.role !== "fora" || c.perWeek || c.why) });
  const pillars = brand.pillars;
  const focus = channels.filter((c) => c.role !== "fora").map((c) => c.platform);
  const addSlot = (day: number) => save({ ...brand, rhythm: [...rhythm, { id: uid("rs"), day, platform: focus[0] ?? "Instagram", pillar: pillars[rhythm.filter((s) => s.day === day).length % Math.max(pillars.length, 1)] ?? "", format: "Carrossel", series: "" }] });
  const cycle = (s: RhythmSlot, k: "pillar" | "platform" | "format") => {
    const opts = k === "pillar" ? pillars : k === "platform" ? (focus.length ? focus : ["Instagram"]) : FORMATS;
    const i = opts.indexOf(s[k]);
    save({ ...brand, rhythm: rhythm.map((x) => (x.id === s.id ? { ...x, [k]: opts[(i + 1) % opts.length] ?? "" } : x)) });
  };
  const dropSlot = (id: string) => save({ ...brand, rhythm: rhythm.filter((x) => x.id !== id) });
  const apply = () => {
    const d = t.data!;
    const ch: ChannelPlan[] = d.channels.map((c) => ({ platform: c.platform, role: c.role, perWeek: c.perWeek || null, why: c.why }));
    const rh: RhythmSlot[] = d.rhythm.filter((s) => s.day >= 0 && s.day <= 6).map((s) => ({ id: uid("rs"), day: s.day, platform: s.platform, pillar: pillars.includes(s.pillar) ? s.pillar : "", format: s.format, series: s.series }));
    save({ ...brand, channels: ch, rhythm: rh, reactive: d.reactive });
    t.reset();
    toast("Canais e frequência aplicados. O calendário mostra os espaços por preencher.");
  };

  const best = channels.map((c) => ({ c, ...per(c.platform) })).filter((x) => x.mine).sort((a, b) => (b.mineMed ?? 0) - (a.mineMed ?? 0))[0];
  const crowded = channels.map((c) => ({ c, ...per(c.platform) })).sort((a, b) => b.rivalsOn - a.rivalsOn)[0];
  const waste = channels.map((c) => ({ c, ...per(c.platform) })).find((x) => x.c.role !== "fora" && x.mine >= 3 && best && x.mineMed !== null && best.mineMed && x.mineMed < best.mineMed * 0.4);

  return (
    <div className="col" style={{ gap: 18 }}>

      <section className="strat-block">
        <div className="strat-block-h">
          <h3>Em que redes apostar</h3><span className="tiny muted">Mediana de interações por publicação, da marca e dos concorrentes, em cada rede.</span><span className="spacer" />
          <span className={`chip ${perWeekTotal > cap ? "t-rose" : "t-sage"}`}>{perWeekTotal} por semana · capacidade {cap}</span>
        </div>
        <div className="net-grid">
          {channels.map((c) => {
            const d = per(c.platform);
            return (
              <article key={c.platform} className={`net role-${c.role}`}>
                <div className="row" style={{ gap: 8 }}><PlatformIcon name={c.platform} /><b>{c.platform}</b></div>
                <div className="net-nums">
                  <span><b>{d.mine || "–"}</b><span className="tiny muted">publicações da marca</span></span>
                  <span><b>{n1(d.mineMed)}</b><span className="tiny muted">mediana da marca</span></span>
                  <span><b>{d.rivalsOn || "–"}</b><span className="tiny muted">concorrentes aqui</span></span>
                  <span><b>{n1(d.rivalsMed)}</b><span className="tiny muted">mediana deles</span></span>
                </div>
                <div className="seg-btns" role="group" aria-label={`Papel do ${c.platform}`}>
                  {(["foco", "manter", "fora"] as const).map((r) => <button key={r} className={`btn sm ${c.role === r ? "primary" : ""}`} aria-pressed={c.role === r} onClick={() => setCh(c.platform, { role: r, perWeek: r === "fora" ? null : c.perWeek ?? (r === "foco" ? 3 : 1) })}>{r === "foco" ? "Foco" : r === "manter" ? "Manter" : "Fora"}</button>)}
                </div>
                {c.role !== "fora" && (
                  <div className="row" style={{ gap: 6 }}>
                    <button className="btn ghost sm icon-btn" aria-label="Menos uma por semana" onClick={() => setCh(c.platform, { perWeek: Math.max(0, (c.perWeek ?? 0) - 1) })}><Minus /></button>
                    <b className="small">{c.perWeek ?? 0} por semana</b>
                    <button className="btn ghost sm icon-btn" aria-label="Mais uma por semana" onClick={() => setCh(c.platform, { perWeek: (c.perWeek ?? 0) + 1 })}><Plus /></button>
                  </div>
                )}
                {c.why && <span className="tiny muted">{c.why}</span>}
              </article>
            );
          })}
        </div>
      </section>

      <section className="strat-block">
        <div className="strat-block-h">
          <h3>Semana-tipo de publicações</h3><span className="tiny muted">Selecione o pilar, a rede ou o formato para o trocar. O + acrescenta um lugar nesse dia.</span><span className="spacer" />
          <span className="streak" title="Semanas seguidas a cumprir o ritmo"><Flame size={14} aria-hidden /> {st.weeks} {st.weeks === 1 ? "semana seguida" : "semanas seguidas"} a cumprir</span>
        </div>
        <div className="week-plan">
          {DAYS.map((d, i) => (
            <div key={d} className="week-day">
              <b className="tiny">{d}</b>
              {rhythm.filter((s) => s.day === i).map((s) => (
                <div key={s.id} className="slot" style={{ borderColor: RING[pillars.indexOf(s.pillar) % RING.length] ?? "transparent" }}>
                  <button className="slot-p" onClick={() => cycle(s, "pillar")} aria-label={`Pilar: ${s.pillar || "sem pilar"}. Trocar`}>{s.series || s.pillar || "Sem pilar"}</button>
                  <button className="slot-s tiny" onClick={() => cycle(s, "platform")} aria-label={`Rede: ${s.platform}. Trocar`}>{s.platform}</button>
                  <button className="slot-s tiny" onClick={() => cycle(s, "format")} aria-label={`Formato: ${s.format}. Trocar`}>{s.format}</button>
                  <button className="slot-x" aria-label="Tirar este lugar" onClick={() => dropSlot(s.id)}><X size={12} /></button>
                </div>
              ))}
              <button className="slot-add" aria-label={`Juntar lugar na ${d}`} onClick={() => addSlot(i)}><Plus size={14} /></button>
            </div>
          ))}
        </div>
        <div className="row wrap" style={{ gap: 12 }}>
          <label className="row small" style={{ gap: 8 }}>Livre para o reativo <input type="range" min={0} max={40} step={5} value={brand.reactive ?? 20} onChange={(e) => save({ ...brand, reactive: Number(e.target.value) })} aria-label="Percentagem livre para conteúdo reativo" /> <b>{brand.reactive ?? 20}%</b></label>
        </div>
      </section>

      <section className="strat-block">
        <div className="strat-block-h">
          <h3>Proposta automática de canais e frequência</h3>
          <label className="row small" style={{ gap: 6 }}>Capacidade da equipa
            <button className="btn ghost sm icon-btn" aria-label="Menos" onClick={() => setCap(Math.max(1, cap - 1))}><Minus /></button><b>{cap}</b><button className="btn ghost sm icon-btn" aria-label="Mais" onClick={() => setCap(cap + 1)}><Plus /></button> por semana</label>
          <span className="spacer" />
          <button className="btn sm" disabled={t.busy || !pillars.length} onClick={() => t.run({ brand, evidence: ev.text, capacity: cap })}><Sparkles /> Gerar proposta de canais e frequência</button>
        </div>
        {!pillars.length && <span className="tiny muted">Escolhe primeiro os pilares: a semana distribui-os.</span>}
        <ToolStatus t={t} />
        {t.data && (
          <div className="col rise" style={{ gap: 8 }}>
            {t.data.summary && <p className="small" style={{ margin: 0 }}>{t.data.summary}</p>}
            <ul className="plain-list small">{t.data.channels.map((c) => <li key={c.platform}><b>{c.platform}</b> · {c.role}{c.perWeek ? ` · ${c.perWeek}/semana` : ""} <span className="muted">· {c.why}</span></li>)}</ul>
            <div className="row"><span className="spacer" /><button className="btn sm" onClick={t.reset}>Descartar</button><button className="btn primary sm" onClick={apply}><Check /> Aplicar</button></div>
          </div>
        )}
      </section>

    </div>
  );
}
