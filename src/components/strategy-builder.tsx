"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { AutoText } from "./brief";
import { PlatformIcon } from "./platform-icon";
import { FORMATS, PLATFORMS } from "@/lib/constants";
import { uid } from "@/lib/format";
import type { Brand, ChannelPlan, RhythmSlot } from "@/lib/types";

type P = { brand: Brand; save: (b: Brand) => void };

export const OBJECTIVES = ["Notoriedade", "Crescer a audiência", "Comunidade", "Autoridade", "Contactos (leads)", "Vendas"];
const ROLES: { v: ChannelPlan["role"]; label: string }[] = [
  { v: "foco", label: "Foco" },
  { v: "manter", label: "Manter" },
  { v: "fora", label: "Fora" },
];
export const DAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

export function channelsOf(brand: Brand): ChannelPlan[] {
  const saved = brand.channels ?? [];
  return PLATFORMS.map((pf) => saved.find((c) => c.platform === pf) ?? { platform: pf, role: "fora", perWeek: null, why: "" });
}

/**
 * Estratégia de redes: um objetivo principal, as redes em que a marca aposta (e as que deixa de fora), o ângulo para ganhar.
 * Uma estratégia diz que não a alguma coisa: no máximo 3 redes em foco.
 */
export function ChannelStrategy({ brand, save }: P) {
  const list = channelsOf(brand);
  const setCh = (pf: string, p: Partial<ChannelPlan>) => save({ ...brand, channels: list.map((c) => (c.platform === pf ? { ...c, ...p } : c)) });
  const focus = list.filter((c) => c.role === "foco");
  const kept = list.filter((c) => c.role === "manter");
  const perWeek = list.filter((c) => c.role !== "fora").reduce((s, c) => s + (c.perWeek ?? 0), 0);

  return (
    <section className="card pad col" style={{ gap: 14 }} aria-labelledby="strat-h">
      <div className="section-title"><h2 id="strat-h">Estratégia de redes</h2><span className="tiny muted">objetivo, onde apostar e como ganhar</span></div>
      <div className="form-grid">
        <label className="field"><span>Objetivo principal</span>
          <select className="input" value={brand.objective ?? ""} onChange={(e) => save({ ...brand, objective: e.target.value })}>
            <option value="">Escolher</option>
            {OBJECTIVES.map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <label className="field"><span>Objetivo secundário (opcional)</span>
          <select className="input" value={brand.objective2 ?? ""} onChange={(e) => save({ ...brand, objective2: e.target.value })}>
            <option value="">Nenhum</option>
            {OBJECTIVES.filter((o) => o !== brand.objective).map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <div className="field wide"><span id="wedge-l">Como esta marca ganha (o ângulo)</span>
          <AutoText value={brand.wedge ?? ""} editable placeholder="O que esta marca faz nas redes que mais ninguém no setor faz. Por exemplo: “a equipa da cura responde às perguntas em vídeo”." onCommit={(wedge) => save({ ...brand, wedge })} />
        </div>
      </div>

      <div className="table-wrap">
        <table className="ch-table">
          <thead><tr><th>Rede</th><th>Papel</th><th style={{ width: 120 }}>Publicações por semana</th><th>Porquê</th></tr></thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.platform} className={c.role === "fora" ? "off" : ""}>
                <td><span className="row" style={{ gap: 8 }}><PlatformIcon name={c.platform} /> {c.platform}</span></td>
                <td>
                  <div className="seg sm" role="radiogroup" aria-label={`Papel do ${c.platform}`}>
                    {ROLES.map((r) => (
                      <button key={r.v} role="radio" aria-checked={c.role === r.v} onClick={() => setCh(c.platform, { role: r.v, perWeek: r.v === "fora" ? null : c.perWeek })}>{r.label}</button>
                    ))}
                  </div>
                </td>
                <td>
                  <label className="sr-only" htmlFor={`pw-${c.platform}`}>Publicações por semana no {c.platform}</label>
                  <input id={`pw-${c.platform}`} className="input sm" inputMode="numeric" disabled={c.role === "fora"} value={c.perWeek ?? ""} placeholder="–"
                    onChange={(e) => setCh(c.platform, { perWeek: e.target.value === "" ? null : Math.max(0, Math.min(50, Number(e.target.value) || 0)) })} />
                </td>
                <td>
                  <label className="sr-only" htmlFor={`why-${c.platform}`}>Porquê no {c.platform}</label>
                  <input id={`why-${c.platform}`} className="input sm" value={c.why} placeholder={c.role === "fora" ? "Porque fica de fora" : "Porque o público está lá e o formato serve"} onChange={(e) => setCh(c.platform, { why: e.target.value })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        {focus.length === 0 ? "Escolhe pelo menos uma rede em foco. A maioria das marcas começa com uma." :
          focus.length > 3 ? "Mais de 3 redes em foco dispersa a equipa. Passa algumas para “Manter” (só reaproveitar) ou “Fora”." :
          `Foco em ${focus.map((c) => c.platform).join(", ")}${kept.length ? `; ${kept.map((c) => c.platform).join(", ")} só com conteúdo reaproveitado` : ""}. ${perWeek ? `${perWeek} publicações por semana no total.` : ""}`}
      </p>
    </section>
  );
}

/**
 * Ritmo semanal: espaços fixos (dia × rede × pilar × formato) e séries com nome.
 * O calendário mostra os espaços que ainda não têm publicação.
 */
export function RhythmPlanner({ brand, save }: P) {
  const slots = brand.rhythm ?? [];
  const nets = channelsOf(brand).filter((c) => c.role !== "fora").map((c) => c.platform);
  const options = nets.length ? nets : PLATFORMS;
  const [day, setDay] = useState(0);
  const [platform, setPlatform] = useState(options[0]);
  const [pillar, setPillar] = useState("");
  const [format, setFormat] = useState("");
  const [series, setSeries] = useState("");
  const reactive = brand.reactive ?? 20;

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const s: RhythmSlot = { id: uid("r_"), day, platform: options.includes(platform) ? platform : options[0], pillar, format, series: series.trim() };
    save({ ...brand, rhythm: [...slots, s] });
    setSeries("");
  };
  const del = (id: string) => save({ ...brand, rhythm: slots.filter((x) => x.id !== id) });

  const byPillar = brand.pillars.map((pl) => ({ pl, n: slots.filter((s) => s.pillar === pl).length, plan: brand.pillar_details?.find((d) => d.name === pl)?.share ?? null }));
  const capacity = channelsOf(brand).filter((c) => c.role !== "fora").reduce((s, c) => s + (c.perWeek ?? 0), 0);

  return (
    <section className="card pad col" style={{ gap: 14 }} aria-labelledby="rhythm-h">
      <div className="section-title">
        <h2 id="rhythm-h">Ritmo semanal</h2>
        <span className="tiny muted">{slots.length} {slots.length === 1 ? "espaço" : "espaços"} por semana{capacity ? ` · a estratégia prevê ${capacity}` : ""}</span>
      </div>
      {capacity > 0 && slots.length > capacity && <p className="small late-ink" style={{ margin: 0 }}>O ritmo tem mais espaços do que as publicações por semana definidas na estratégia. Um ritmo que a equipa aguenta todas as semanas vale mais do que um ambicioso.</p>}

      <div className="week-grid" role="list" aria-label="Espaços por dia da semana">
        {DAYS.map((d, i) => {
          const list = slots.filter((s) => s.day === i);
          return (
            <div key={d} className="wg-day" role="listitem">
              <div className="wg-h">{d.slice(0, 3)}</div>
              {list.length === 0 && <span className="tiny muted">–</span>}
              {list.map((s) => (
                <div key={s.id} className="wg-slot">
                  <div className="row" style={{ gap: 4 }}><PlatformIcon name={s.platform} size={13} /><b className="tiny ellipsis" style={{ flex: 1 }}>{s.series || s.pillar || "Livre"}</b>
                    <button className="btn ghost icon-btn xs" aria-label={`Apagar espaço de ${d} no ${s.platform}`} onClick={() => del(s.id)}><Trash2 /></button>
                  </div>
                  <span className="tiny muted">{[s.series ? s.pillar : "", s.format].filter(Boolean).join(" · ") || s.platform}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      <form className="rhythm-add" onSubmit={add} aria-label="Acrescentar espaço ao ritmo">
        <label className="field"><span>Dia</span>
          <select className="input sm" value={day} onChange={(e) => setDay(Number(e.target.value))}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
        </label>
        <label className="field"><span>Rede</span>
          <select className="input sm" value={platform} onChange={(e) => setPlatform(e.target.value)}>{options.map((p) => <option key={p}>{p}</option>)}</select>
        </label>
        <label className="field"><span>Pilar</span>
          <select className="input sm" value={pillar} onChange={(e) => setPillar(e.target.value)}><option value="">Livre</option>{brand.pillars.map((p) => <option key={p}>{p}</option>)}</select>
        </label>
        <label className="field"><span>Formato</span>
          <select className="input sm" value={format} onChange={(e) => setFormat(e.target.value)}><option value="">Qualquer</option>{FORMATS.map((f) => <option key={f}>{f}</option>)}</select>
        </label>
        <label className="field"><span>Série (opcional)</span>
          <input className="input sm" value={series} onChange={(e) => setSeries(e.target.value)} placeholder="Ex.: Ainda bem que pergunta" />
        </label>
        <button className="btn sm" type="submit" style={{ alignSelf: "flex-end" }}><Plus /> Espaço</button>
      </form>

      <div className="row wrap" style={{ gap: 16, alignItems: "flex-start" }}>
        <label className="field" style={{ width: 220 }}><span>Livre para conteúdo reativo</span>
          <span className="row" style={{ gap: 8 }}>
            <input type="range" min={0} max={50} step={5} value={reactive} onChange={(e) => save({ ...brand, reactive: Number(e.target.value) })} aria-valuetext={`${reactive}%`} style={{ flex: 1 }} />
            <b className="small" style={{ width: 36 }}>{reactive}%</b>
          </span>
          <span className="tiny muted">Recomendado: 20 a 30% para tendências e momentos.</span>
        </label>
        {byPillar.length > 0 && slots.length > 0 && (
          <div className="col" style={{ gap: 4, flex: 1, minWidth: 240 }}>
            <span className="lbl">Espaços por pilar</span>
            {byPillar.map((x) => (
              <div key={x.pl} className="row small" style={{ gap: 8 }}>
                <span style={{ width: 110 }}>{x.pl}</span>
                <span className="goal-bar" style={{ flex: 1 }} aria-hidden><span style={{ width: `${(x.n / slots.length) * 100}%` }} /></span>
                <span className="tiny muted" style={{ width: 120, textAlign: "right" }}>{Math.round((x.n / slots.length) * 100)}%{x.plan !== null ? ` · previsto ${x.plan}%` : ""}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
