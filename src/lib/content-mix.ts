/**
 * Equilíbrio de um período do calendário (skills content-calendar, batch-content-plan, content-pillars):
 * pilares face ao planeado, intenções (a promoção é minoria), formatos variados e espaço reativo.
 */
import type { Brand, Post } from "./types";

export const INTENT_LABEL: Record<string, string> = { educar: "Educar", entreter: "Entreter", inspirar: "Inspirar", ligar: "Ligar", promover: "Promover" };
export const INTENTS = Object.keys(INTENT_LABEL);

export interface Mix {
  total: number;
  pillars: { name: string; n: number; pct: number; target: number | null }[];
  intents: { v: string; n: number; pct: number }[];
  noIntent: number;
  formats: { name: string; n: number }[];
  reactive: { n: number; pct: number; target: number };
  warnings: string[];
}

export function contentMix(posts: Post[], brand: Brand): Mix {
  const list = [...posts].filter((p) => p.date).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const total = list.length;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  const det = (n: string) => (brand.pillar_details ?? []).find((d) => d.name === n)?.share ?? null;
  const pillars = brand.pillars.map((name) => { const n = list.filter((p) => p.pillar === name).length; return { name, n, pct: pct(n), target: det(name) }; });
  const intents = INTENTS.map((v) => { const n = list.filter((p) => p.intent === v).length; return { v, n, pct: pct(n) }; });
  const noIntent = list.filter((p) => !p.intent).length;
  const fm = new Map<string, number>();
  for (const p of list) fm.set(p.format, (fm.get(p.format) ?? 0) + 1);
  const formats = [...fm.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
  const rn = list.filter((p) => p.reactive).length;
  const reactive = { n: rn, pct: pct(rn), target: brand.reactive ?? 20 };

  const w: string[] = [];
  if (total >= 4) {
    for (const p of pillars) {
      if (p.target !== null && p.target >= 15 && p.n === 0) w.push(`Nenhuma publicação do pilar “${p.name}” (planeado ${p.target}%).`);
      else if (p.target !== null && Math.abs(p.pct - p.target) >= 20) w.push(`“${p.name}” está a ${p.pct}% (planeado ${p.target}%).`);
    }
    const promo = intents.find((i) => i.v === "promover")!;
    if (promo.pct > 25) w.push(`Promoção a ${promo.pct}% do período. A regra é ficar abaixo de 20 a 25%: o resto deve dar valor.`);
    let run = 0;
    for (const p of list) { run = p.intent === "promover" ? run + 1 : 0; if (run === 2) { w.push("Duas promoções seguidas. Intercala com conteúdo de valor."); break; } }
    let same = 1;
    for (let i = 1; i < list.length; i++) { same = list[i].format === list[i - 1].format ? same + 1 : 1; if (same === 4) { w.push(`Quatro ${list[i].format.toLowerCase()}s seguidos. Varia os formatos.`); break; } }
    if (formats.length === 1) w.push(`Só ${formats[0].name.toLowerCase()}s neste período.`);
    if (reactive.n === 0 && reactive.target > 0) w.push(`Sem lugares reativos. A estratégia guarda ${reactive.target}% para tendências e momentos.`);
    if (noIntent > total / 2) w.push(`${noIntent} publicações sem intenção definida. Marca-as para o equilíbrio ser fiável.`);
  }
  return { total, pillars, intents, noIntent, formats, reactive, warnings: w };
}
