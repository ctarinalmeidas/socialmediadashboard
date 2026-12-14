"use client";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { longDate, today, uid } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { useLastRefresh } from "@/components/freshness";
import { BrandWorks, NextIdeas, SectorHot, Situation, WeekStrip, useFirstMorning, useMorning } from "@/components/overview";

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
  const busy = useFirstMorning(brand ?? ({ id: "" } as never), latest);

  const createOn = (date: string) => {
    if (!brandId || brandId === "all") return;
    const p = { ...emptyPost(uid("p_"), brandId, date), title: "Nova publicação" };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}?editar=1`);
  };

  const audit = latest?.created_at ?? last;
  const fresh = audit && Date.now() - Date.parse(audit) < 30 * 3600000;

  return (
    <div className="ov">
      <div className="ov-top">
        <div className="col" style={{ gap: 4, flex: 1, minWidth: 0 }}>
          <span className="small muted">{greeting()} · {longDate(today())}</span>
          <h1>{brand?.name ?? "Todas as marcas"}</h1>
        </div>
        {brand && (
          <span className={`ov-chip ${fresh ? "" : "old"}`} role="status">
            <i aria-hidden />
            {audit ? (fresh ? `Auditoria desta manhã · ${hhmm(audit)}` : `Última auditoria ${new Date(audit).toLocaleDateString("pt-PT")}`) : "A primeira auditoria corre amanhã às 7h00"}
          </span>
        )}
      </div>

      <Situation posts={visiblePosts} />
      <WeekStrip posts={visiblePosts} onCreate={createOn} />

      {brand && (
        <>
          <div className="ov-two">
            <SectorHot brand={brand} latest={latest} />
            <NextIdeas brand={brand} latest={latest} busy={busy} />
          </div>
          <BrandWorks brand={brand} latest={latest} />
          <p className="tiny muted" style={{ margin: 0 }}>Tudo nesta página vem do calendário e da auditoria feita todas as manhãs com os dados públicos das redes.</p>
        </>
      )}
    </div>
  );
}
