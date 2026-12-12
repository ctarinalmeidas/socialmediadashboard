"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Repeat2, Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { addDays, dayMonth, today, uid } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { FORMATS, PLATFORMS } from "@/lib/constants";
import { Sheet } from "./ui";
import { Pick, ToolStatus } from "./tool-ui";
import { PlatformIcon } from "./platform-icon";
import type { Post } from "@/lib/types";

type Item = { platform: string; format: string; title: string; hook: string; concept: string; changes: string; daysAfter: number };

/**
 * Reaproveitar (skills cross-platform-repurposing e content-recycling): o Claude propõe versões
 * desta publicação para outras redes e formatos. As escolhidas entram no calendário como "Ideia",
 * ligadas à original.
 */
export function Repurpose({ post }: { post: Post }) {
  const { brandOf, upsert, toast } = useStore();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const t = useTool<{ items: Item[] }>("reaproveitar");
  const brand = brandOf(post.brand_id);
  const base = post.date || today();
  const run = () => t.run({ brand, title: post.title, format: post.format, platforms: post.platforms.join(", "), pillar: post.pillar, concept: post.concept, slides: post.slides.map((s) => s.text).join(" | "), caption: post.caption });
  const add = (chosen: Item[]) => {
    let first = "";
    for (const i of chosen) {
      const p: Post = {
        ...emptyPost(uid("p_"), post.brand_id, addDays(base, Math.max(1, i.daysAfter || 3))),
        title: i.title, format: FORMATS.includes(i.format) ? i.format : post.format,
        platforms: [PLATFORMS.includes(i.platform) ? i.platform : "Instagram"], pillar: post.pillar, intent: post.intent ?? "",
        concept: `${i.concept}\n\nO que muda face à original: ${i.changes}`, caption: i.hook, origin_id: post.id, project_id: post.project_id,
      };
      upsert("posts", p);
      first ||= p.id;
    }
    toast(`${chosen.length} ${chosen.length === 1 ? "versão criada" : "versões criadas"} no calendário.`);
    setOpen(false);
    if (chosen.length === 1 && first) router.push(`/publicacao/${first}`);
  };
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}><Repeat2 /> <span className="hide-s">Reaproveitar</span></button>
      {open && (
        <Sheet title="Reaproveitar noutras redes" onClose={() => setOpen(false)}>
          <p className="small muted" style={{ margin: 0 }}>O Claude adapta esta publicação a outras redes e formatos, com as regras de cada rede da marca. Adaptar, nunca copiar.</p>
          <button className="btn primary" style={{ alignSelf: "flex-start" }} disabled={t.busy || !brand} onClick={run}><Sparkles className={t.busy ? "spin" : ""} /> {t.data ? "Propor outras" : "Propor versões"}</button>
          <ToolStatus t={t} />
          {t.data && (
            <Pick items={t.data.items} keyOf={(i, n) => i.platform + i.format + n} applyLabel="Criar no calendário" onApply={add} render={(i) => (
              <>
                <div className="row wrap" style={{ gap: 6 }}><PlatformIcon name={i.platform} size={13} /><b className="small">{i.platform} · {i.format}</b><span className="tiny muted">{dayMonth(addDays(base, Math.max(1, i.daysAfter || 3)))}</span></div>
                <b className="small">{i.title}</b>
                <span className="small">“{i.hook}”</span>
                <span className="tiny muted">{i.concept}</span>
                <span className="tiny faint">Muda: {i.changes}</span>
              </>
            )} />
          )}
        </Sheet>
      )}
    </>
  );
}
