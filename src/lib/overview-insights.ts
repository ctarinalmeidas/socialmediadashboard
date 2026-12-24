/**
 * Insights da Visão geral (pedido da Cat a 24/12): uma frase curta por área, tirada das outras páginas. Sem modelo e sem nada
 * guardado: calculam-se com o que está carregado, por isso mudam no momento em que entram dados novos (Supabase Realtime).
 * Uma área sem dados não aparece; nunca se completa com texto inventado.
 */
import type { Brand } from "./types";
import type { PlanDb } from "./plan-facts";
import { addDays } from "./format";
import { diagnosis } from "./overview";
import { pointsFor, type Point } from "./conclusions";

export interface OverviewInsight { area: string; text: string; figure?: string; /** O que o número mede, quando não é óbvio. */ unit?: string; href: string }

const DEAD = ["Rejeitado", "Publicado"];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function overviewInsights(brand: Brand, db: PlanDb, today: string): OverviewInsight[] {
  const out: OverviewInsight[] = [];
  const add = (area: string, p: Point | undefined, unit?: string) => { if (p) out.push({ area, text: p.title, figure: p.figure, unit, href: p.href ?? "/" }); };

  const kpi = diagnosis(brand, db, today).kpis.find((k) => k.label === "Interações");
  if (kpi && kpi.value !== null && kpi.chg !== null && isFinite(kpi.chg)) {
    const c = Math.round(kpi.chg);
    out.push({ area: "Desempenho", text: c === 0 ? "Interações iguais às dos 30 dias anteriores" : `Interações ${c > 0 ? "acima" : "abaixo"} dos 30 dias anteriores`, figure: `${c > 0 ? "+" : ""}${c}%`, href: "/analitica" });
  }

  const points = pointsFor(brand, db, today);
  const own = points.filter((p) => p.source === "Analítica" && p.figure && p.note.includes("a mediana da conta"));
  add("O que resulta", own.find((p) => p.lean === "reforcar"), "a mediana");
  add("A rever", own.find((p) => p.lean === "rever"), "a mediana");
  add("Tendências", points.find((p) => p.source === "Tendências"));
  // Só padrões (várias publicações): uma publicação isolada de um concorrente não é uma conclusão e já está no Benchmark.
  const rivals = points.filter((p) => p.source === "Concorrentes" && p.figure && !p.href?.includes("publicacao="));
  add("Concorrentes", rivals.find((p) => /resulta nos concorrentes/i.test(p.title)) ?? rivals.find((p) => p.lean !== "rever"), "o habitual");

  const end = addDays(today, 6);
  const next = db.posts.filter((p) => p.brand_id === brand.id && p.date >= today && p.date <= end && !DEAD.includes(p.status));
  out.push({ area: "Calendário", text: next.length ? `${plural(next.length, "publicação planeada", "publicações planeadas")} para os próximos 7 dias` : "Sem publicações planeadas para os próximos 7 dias", figure: String(next.length), href: "/calendario" });
  return out;
}
