"use client";
import { useCallback, useRef } from "react";
import { useStore } from "./store";
import { BRAINSTORM_ID, brainstormOf, defaultPoints, MAX_POINTS, pointId, pointsFor, type BrainstormData, type Point, type PointSource } from "./brainstorm-shared";
import type { IdeaDraft } from "./idea-bank";
import type { Brand, IdeaPage } from "./types";
import { today } from "./format";

/** Lê e guarda o brainstorm da marca (`insights` id `brainstorm-<marca>`). `save` recebe sempre a versão mais recente. */
export function useBrainstorm(brand: Brand) {
  const { db, upsert } = useStore();
  const row = db.insights.find((i) => i.id === BRAINSTORM_ID(brand.id));
  const seen = useRef(row);
  const cur = useRef<BrainstormData>(brainstormOf(db.insights, brand.id));
  if (seen.current !== row) { seen.current = row; cur.current = brainstormOf(db.insights, brand.id); }
  const save = useCallback((fn: (d: BrainstormData) => BrainstormData) => {
    cur.current = fn(cur.current);
    upsert("insights", { id: BRAINSTORM_ID(brand.id), brand_id: brand.id, kind: "brainstorm", data: cur.current as unknown as never, sources: [], created_at: new Date().toISOString() });
  }, [brand.id, upsert]);
  return { data: cur.current, save };
}

const SOURCE: Record<IdeaPage, PointSource> = {
  "Visão geral": "Analítica", "Analítica": "Analítica", "Concorrentes": "Concorrentes", "Tendências": "Tendências", "Estratégia": "Necessidade da marca", "Blogs": "Texto ou link",
  "Reuniões": "Necessidade da marca", "Brainstorm": "Banco de ideias", "Equipa": "Necessidade da marca", "Cliente": "Necessidade da marca",
};
const sourceFor = (d: IdeaDraft): PointSource => (/concorr/i.test(d.section) ? "Concorrentes" : SOURCE[d.page]);
/** O que se guarda numa página, como ponto do brainstorm. */
export const draftPoint = (d: IdeaDraft, img?: string): Point => ({
  id: pointId(sourceFor(d), d.title), source: sourceFor(d), title: d.title, note: `${d.page}${d.section ? ` · ${d.section}` : ""}`, detail: `${d.page}, ${d.section}: ${d.title}. ${(d.why ?? "").replace(/\n+/g, " ")}`, img, url: d.url || undefined, href: d.href, own: true,
});

/** Junta ou retira um ponto a partir de qualquer página. Devolve "junto", "retirado" ou "cheio" (fica nas sugestões). */
export function useAddPoint(brand: Brand) {
  const { db } = useStore();
  const { data, save } = useBrainstorm(brand);
  const has = (id: string) => !!data.selected?.some((p) => p.id === id);
  const toggle = (p: Point): "junto" | "retirado" | "cheio" => {
    if (has(p.id)) { save((d) => ({ ...d, selected: (d.selected ?? []).filter((x) => x.id !== p.id), inputs: d.inputs.filter((x) => x.id !== p.id) })); return "retirado"; }
    // Quem ainda não abriu o brainstorm mantém os pontos sugeridos das outras fontes.
    const base = data.selected ?? defaultPoints(pointsFor(brand, db, today())).filter((x) => x.source !== p.source);
    const full = base.length >= MAX_POINTS;
    save((d) => ({ ...d, inputs: [p, ...d.inputs.filter((x) => x.id !== p.id)].slice(0, 24), selected: full ? base : [...base, p] }));
    return full ? "cheio" : "junto";
  };
  return { has, toggle };
}
