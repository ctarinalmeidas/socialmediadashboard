"use client";
import { RadarBrief } from "@/components/trends-radar";
import { useRouter } from "next/navigation";
import { NotesBrief } from "@/components/notes";
import { useStore } from "@/lib/store";
import { longDate, today, uid } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { useLastRefresh } from "@/components/freshness";
import { Diagnosis, NextIdeas, SectorHot, Situation, WeekStrip, useFirstMorning, useMorning } from "@/components/overview";

function greeting() {
  const h = new Date().getHours();
  return h < 13 ? "Bom dia" : h < 20 ? "Boa tarde" : "Boa noite";
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }).replace(":", "h");

/**
 * Visão geral: ponto de situação, a semana do calendário e a leitura da auditoria da manhã
 * (setor só com outras marcas, ideias, o que funciona e o que não funciona na marca, proposta).
 */
export default function Overview() {
  const { visiblePosts, brand, brandId, upsert } = useStore();
  const router = useRouter();
  const latest = useMorning(brandId);
  const last = useLastRefresh(brandId);
  const busy = useFirstMorning(brand ?? null, latest);

  const createOn = (date: string) => {
    if (!brandId || brandId === "all") return;
    const p = { ...emptyPost(uid("p_"), brandId, date), title: "Nova publicação" };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}?editar=1`);
  };

  const audit = [latest?.created_at ?? "", last].sort().at(-1) ?? "";
  const isToday = audit && new Date(audit).toDateString() === new Date().toDateString();

  return (
    <div className="ov">
      <div className="ov-top">
        <div className="col" style={{ gap: 4, flex: 1, minWidth: 0 }}>
          <span className="small muted">{greeting()} · {longDate(today())}</span>
          <h1>{brand?.name ?? "Todas as marcas"}</h1>
        </div>
        {brand && (
          <span className={`ov-chip ${isToday ? "" : "old"}`} role="status">
            <i aria-hidden />
            {audit ? (isToday ? `Dados atualizados hoje às ${hhmm(audit)}` : `Dados atualizados a ${new Date(audit).toLocaleDateString("pt-PT")}`) : "Primeira auditoria amanhã às 7h00"}
          </span>
        )}
      </div>

      <Situation posts={visiblePosts} />
      {brand && <NotesBrief brand={brand} />}
      <WeekStrip posts={visiblePosts} onCreate={createOn} />

      {brand && (
        <>
          <div className="ov-two">
            <Diagnosis brand={brand} latest={latest} />
            <div className="ov-side">
              <NextIdeas brand={brand} latest={latest} busy={busy} />
            </div>
          </div>
          <SectorHot brand={brand} latest={latest} />
          <RadarBrief brand={brand} />
        </>
      )}
    </div>
  );
}
