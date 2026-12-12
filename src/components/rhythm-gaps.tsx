"use client";
import { useRouter } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { addDays, dayMonth, parseDate, today, uid, weekday } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { PlatformIcon } from "./platform-icon";
import type { Post, RhythmSlot } from "@/lib/types";

/** Espaços do ritmo semanal (Marca > Estratégia) que ainda não têm publicação nas próximas 2 semanas. */
export function RhythmGaps({ brandId }: { brandId: string }) {
  const { db, brandOf, upsert } = useStore();
  const router = useRouter();
  const brand = brandOf(brandId);
  const slots = brand?.rhythm ?? [];
  if (!brand || slots.length === 0) return null;

  const t = today();
  const gaps: { date: string; slot: RhythmSlot }[] = [];
  for (let i = 0; i < 14; i++) {
    const d = addDays(t, i);
    const dow = (parseDate(d).getDay() + 6) % 7;
    const used = new Set<string>();
    const posts = db.posts.filter((p) => p.brand_id === brandId && p.date === d);
    // espaços com pilar primeiro, para que uma publicação conte para o espaço certo
    for (const s of slots.filter((x) => x.day === dow).sort((a, b) => Number(!a.pillar) - Number(!b.pillar))) {
      const hit = posts.find((p) => !used.has(p.id) && p.platforms.includes(s.platform) && (!s.pillar || p.pillar === s.pillar))
        ?? posts.find((p) => !used.has(p.id) && p.platforms.includes(s.platform));
      if (hit) used.add(hit.id);
      else gaps.push({ date: d, slot: s });
    }
  }

  const create = (date: string, s: RhythmSlot) => {
    const p: Post = { ...emptyPost(uid("p_"), brandId, date), title: s.series || `${s.pillar || "Publicação"} para o ${s.platform}`, pillar: s.pillar, format: s.format || "Carrossel", platforms: [s.platform] };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}`);
  };

  return (
    <section className="card pad col" style={{ gap: 10 }} aria-labelledby="gaps-h">
      <div className="section-title">
        <h2 id="gaps-h">Por preencher nas próximas 2 semanas</h2>
        <span className="muted small">{gaps.length} {gaps.length === 1 ? "espaço" : "espaços"} do ritmo</span>
        <span className="spacer" />
        <Link className="small muted linklike" href="/marca?tab=conteudo#rhythm-h">Editar ritmo</Link>
      </div>
      {gaps.length === 0 ? <p className="small muted" style={{ margin: 0 }}>O ritmo das próximas 2 semanas está todo preenchido.</p> : (
        <ul className="gap-list">
          {gaps.map(({ date, slot }) => (
            <li key={date + slot.id}>
              <span className="small" style={{ width: 120 }}><b>{weekday(date).slice(0, 3)}</b> {dayMonth(date)}</span>
              <PlatformIcon name={slot.platform} />
              <span className="ellipsis" style={{ flex: 1 }}>{slot.series || slot.pillar || "Livre"}<span className="muted small">{[slot.series ? slot.pillar : "", slot.format].filter(Boolean).map((x) => ` · ${x}`).join("")}</span></span>
              <button className="btn sm" onClick={() => create(date, slot)} aria-label={`Criar publicação para ${weekday(date)}, ${dayMonth(date)}, ${slot.platform}`}><CalendarPlus /> Criar</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
