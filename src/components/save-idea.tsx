"use client";
/**
 * Guardar no banco de ideias: um só botão, igual em todas as páginas (pedido da Cat a 22/12).
 * Por guardar, só o contorno; guardada, o ícone cheio. Carregar outra vez retira a ideia.
 * A mesma ideia guardada em duas páginas é uma só ideia, com as duas origens.
 */
import { useCallback } from "react";
import { Bookmark } from "lucide-react";
import { useStore } from "@/lib/store";
import { uid } from "@/lib/format";
import { findIdea, originsOf, sourceOf, withOrigin, type IdeaDraft } from "@/lib/idea-bank";
import type { Brand, Idea } from "@/lib/types";

export const ideaHref = (id: string) => `/calendario?ideia=${encodeURIComponent(id)}#ideias`;

export function useIdeaBank(brand: Pick<Brand, "id" | "pillars">) {
  const { db, upsert, remove, toast } = useStore();

  const savedAs = useCallback((d: Pick<IdeaDraft, "title" | "page">): Idea | undefined => {
    const i = findIdea(db.ideas, brand.id, d.title);
    return i && originsOf(i).some((o) => o.page === d.page) ? i : undefined;
  }, [db.ideas, brand.id]);

  /** Guarda (ou junta a origem à ideia que já existe) e devolve a ideia. */
  const save = useCallback((d: IdeaDraft): Idea => {
    const at = new Date().toISOString();
    const origin = { page: d.page, section: d.section, href: d.href, why: d.why ?? "", url: d.url ?? "", at };
    const old = findIdea(db.ideas, brand.id, d.title);
    const pillar = (brand.pillars ?? []).find((p) => p.toLowerCase() === (d.pillar ?? "").toLowerCase()) ?? "";
    const row: Idea = old
      ? { ...withOrigin(old, origin), stage: old.stage === "parte" ? "ideia" : old.stage ?? "", signal: old.signal || (d.signal ?? ""), pillar: old.pillar || pillar, format: old.format || (d.format ?? "") }
      : { id: uid("i_"), brand_id: brand.id, title: d.title.trim(), source: sourceOf(d.page), pillar, format: d.format ?? "", link: d.url ?? "", notes: d.why ?? "", used: false, created_at: at, stage: "ideia", signal: d.signal ?? "", score: { from: [origin] } };
    upsert("ideas", row);
    toast("Guardada no banco de ideias.", { label: "Ver ideia", href: ideaHref(row.id) });
    return row;
  }, [db.ideas, brand.id, brand.pillars, upsert, toast]);

  /** Retira a origem desta página; sem mais origens, a ideia sai do banco. Uma ideia já no calendário não se retira daqui. */
  const undo = useCallback((d: Pick<IdeaDraft, "title" | "page">) => {
    const i = savedAs(d);
    if (!i) return;
    if (i.used) return toast("Esta ideia já está no calendário.", { label: "Ver ideia", href: ideaHref(i.id) });
    const rest = originsOf(i).filter((o) => o.page !== d.page);
    if (rest.length) upsert("ideas", { ...i, score: { ...i.score, from: rest } });
    else remove("ideas", i.id);
    toast("Retirada do banco de ideias.");
  }, [savedAs, upsert, remove, toast]);

  return { savedAs, save, undo };
}

/** `children` só nas pesquisas em pílula, em que o texto faz parte do botão. */
export function SaveIdea({ brand, draft, className = "idea-save", children }: { brand: Pick<Brand, "id" | "pillars">; draft: IdeaDraft; className?: string; children?: React.ReactNode }) {
  const { savedAs, save, undo } = useIdeaBank(brand);
  const on = !!savedAs(draft);
  return (
    <button type="button" className={`${className}${on ? " on" : ""}`} aria-pressed={on} aria-label={`Guardar no banco de ideias: ${draft.title}`} title={on ? "Guardada. Retirar do banco de ideias" : "Guardar no banco de ideias"}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (on) undo(draft); else save(draft); }}>
      {children}
      <Bookmark aria-hidden fill={on ? "currentColor" : "none"} />
    </button>
  );
}
