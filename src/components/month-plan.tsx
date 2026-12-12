"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarPlus, Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { buildEvidence } from "@/lib/evidence";
import { keyDatesBetween } from "@/lib/key-dates";
import { dayMonth, monthName, toISODate, today, uid, weekday } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { INTENT_LABEL } from "@/lib/content-mix";
import { FORMATS, PLATFORMS } from "@/lib/constants";
import { Sheet } from "./ui";
import { Pick, ToolStatus } from "./tool-ui";
import { PlatformIcon } from "./platform-icon";
import { channelsOf } from "./strategy-builder";
import type { Post } from "@/lib/types";

type Item = { date: string; time: string; platform: string; format: string; pillar: string; intent: string; title: string; hook: string; concept: string; cta: string; reactive: boolean; idea: string; why: string };
const DAYS = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

/**
 * Planear o mês (skills batch-content-plan, content-calendar, seasonal-and-moment-marketing):
 * o Claude monta o mês a partir da estratégia (pilares, ritmo, reativo), das datas-chave e do banco de ideias.
 * Tu escolhes o que entra; as escolhidas ficam no calendário como "Ideia", com gancho, ideia e chamada à ação.
 */
export function MonthPlan({ brandId, month, onClose }: { brandId: string; month: Date; onClose: () => void }) {
  const { db, brandOf, upsert, toast } = useStore();
  const brand = brandOf(brandId)!;
  const t = useTool<{ summary: string; items: Item[] }>("plano");
  const [m, setM] = useState(() => { const tm = new Date(); return month.getMonth() === tm.getMonth() && tm.getDate() > 20 ? new Date(month.getFullYear(), month.getMonth() + 1, 1) : month; });
  const rhythm = brand.rhythm ?? [];
  const channels = channelsOf(brand).filter((c) => c.role !== "fora");
  const suggested = rhythm.length || channels.reduce((a, c) => a + (c.perWeek ?? 0), 0) || 4;
  const [perWeek, setPerWeek] = useState(suggested);
  const [notes, setNotes] = useState("");
  const start = toISODate(new Date(m.getFullYear(), m.getMonth(), 1));
  const end = toISODate(new Date(m.getFullYear(), m.getMonth() + 1, 0));
  const from = start < today() ? today() : start;
  const existing = db.posts.filter((p) => p.brand_id === brandId && p.date >= from && p.date <= end);
  const ideas = db.ideas.filter((i) => i.brand_id === brandId && !i.used);
  const evidence = useMemo(() => buildEvidence(db, brand).text, [db, brand]);
  const ready = brand.pillars.length > 0;

  const run = () => t.run({
    brand, evidence, from, to: end, perWeek, reactive: brand.reactive ?? 20, notes,
    rhythm: rhythm.map((s) => `${DAYS[s.day]}: ${s.platform} · ${s.format} · ${s.pillar}${s.series ? ` · rubrica “${s.series}”` : ""}`).join("\n"),
    existing: existing.map((p) => `${p.date} · ${p.platforms.join("/")} · ${p.format} · ${p.pillar || "sem pilar"}${p.intent ? ` · ${p.intent}` : ""} · ${p.title}`).join("\n"),
    keyDates: keyDatesBetween(from, end).map((k) => `${k.date} · ${k.name} (${k.kind})`).join("\n"),
    ideas: ideas.slice(0, 40).map((i) => `${i.id} · ${i.title} · ${i.pillar || "?"} · ${i.format || "?"}`).join("\n"),
  });

  const valid = (t.data?.items ?? []).filter((i) => i.date >= from && i.date <= end).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const add = (chosen: Item[]) => {
    for (const i of chosen) {
      const p: Post = {
        ...emptyPost(uid("p_"), brandId, i.date),
        title: i.title, time: /^\d{2}:\d{2}$/.test(i.time) ? i.time : "",
        format: FORMATS.includes(i.format) ? i.format : "Carrossel",
        platforms: [PLATFORMS.includes(i.platform) ? i.platform : "Instagram"],
        pillar: brand.pillars.includes(i.pillar) ? i.pillar : "",
        intent: i.intent, reactive: i.reactive,
        concept: [i.concept, i.cta && `Chamada à ação: ${i.cta}`].filter(Boolean).join("\n\n"),
        objective: i.why,
        caption: i.reactive ? "" : i.hook,
      };
      upsert("posts", p);
      const idea = ideas.find((x) => x.id === i.idea);
      if (idea) upsert("ideas", { ...idea, used: true });
    }
    toast(`${chosen.length} publicações no calendário, como “Ideia”.`);
    onClose();
  };

  return (
    <Sheet title="Planear o mês" onClose={onClose}>
      {!ready ? (
        <p className="small">O plano parte da estratégia. Define primeiro os pilares em <Link className="linklike" href="/marca#pilares">Marca › Estratégia</Link>; com o ritmo semanal fica ainda mais certo.</p>
      ) : (
        <>
          <p className="small muted" style={{ margin: 0 }}>A proposta usa os pilares e as percentagens, o ritmo semanal, o espaço reativo, as datas-chave, as ideias por usar e o que já resultou. Não toca no que já está no calendário.</p>
          <div className="col" style={{ gap: 10 }}>
            <div className="row wrap" style={{ gap: 8 }}>
              <span className="lbl">Mês</span>
              {[0, 1, 2].map((k) => {
                const d = new Date(new Date().getFullYear(), new Date().getMonth() + k, 1);
                const on = d.getMonth() === m.getMonth() && d.getFullYear() === m.getFullYear();
                return <button key={k} className={`chip ${on ? "t-sage" : ""}`} aria-pressed={on} onClick={() => { setM(d); t.reset(); }} style={{ textTransform: "capitalize", cursor: "pointer" }}>{monthName(d.getMonth())}</button>;
              })}
            </div>
            <label className="row small" style={{ gap: 8 }}>Publicações por semana <input className="input sm" type="number" min={1} max={30} value={perWeek} onChange={(e) => setPerWeek(Math.max(1, Number(e.target.value) || 1))} style={{ width: 64 }} /></label>
            <span className="tiny muted">{rhythm.length ? `Ritmo da marca: ${rhythm.length} por semana.` : "Sem ritmo semanal definido: o Claude distribui."} {existing.length} já no calendário neste período · {ideas.length} ideias por usar · reativo {brand.reactive ?? 20}%.</span>
            <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notas para este mês (opcional): lançamentos, eventos, o que o cliente pediu…" aria-label="Notas para este mês" />
            <button className="btn primary" style={{ alignSelf: "flex-start" }} disabled={t.busy} onClick={run}><Sparkles className={t.busy ? "spin" : ""} /> {t.data ? "Propor outro plano" : "Propor o plano"}</button>
          </div>
          <ToolStatus t={t} busyText="A montar o mês. Demora 1 a 2 minutos." />
          {t.data && (
            <div className="col rise" style={{ gap: 8 }}>
              {t.data.summary && <p className="small" style={{ margin: 0 }}>{t.data.summary}</p>}
              <Pick items={valid} keyOf={(i, n) => `${i.date}${i.platform}${n}`} applyLabel="Pôr no calendário" onApply={add} render={(i) => (
                <>
                  <div className="row wrap" style={{ gap: 6 }}>
                    <b className="small" style={{ whiteSpace: "nowrap" }}>{weekday(i.date).slice(0, 3)} {dayMonth(i.date)}</b>
                    <PlatformIcon name={i.platform} size={13} />
                    <span className="small">{i.format}</span>
                    {i.pillar && <span className="chip">{i.pillar}</span>}
                    <span className="chip">{INTENT_LABEL[i.intent] ?? i.intent}</span>
                    {i.reactive && <span className="chip t-peach">Reativo</span>}
                  </div>
                  <b className="small">{i.title}</b>
                  {i.hook && <span className="small">“{i.hook}”</span>}
                  <span className="tiny muted">{i.concept}{i.cta ? ` · ${i.cta}` : ""}</span>
                </>
              )} />
            </div>
          )}
        </>
      )}
      <span className="tiny faint"><CalendarPlus size={12} /> Cada publicação fica com a ideia e a chamada à ação no briefing e o gancho como início da legenda.</span>
    </Sheet>
  );
}
