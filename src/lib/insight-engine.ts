/**
 * Motor dos Insights da Visão geral (Cat, 24/12: "análise profunda… com a máxima complexidade, mas descrita de forma acessível").
 * Lê cada publicação por muitos ângulos ao mesmo tempo e procura o que faz mesmo diferença. Sem modelo: só contas sobre o que foi recolhido.
 *
 * 1. Traços de cada publicação: formato, tema, objetivo, abertura e imagem (leitura de `content-tags.ts`), tipo de publicação do tom real da
 *    marca, tamanho da legenda, chamada à ação e produto referido pelo nome. E as combinações de dois traços.
 * 2. Cada grupo compara-se com as restantes publicações da mesma rede e da mesma altura (`stratifiedRank`).
 * 3. Os testes são corrigidos por serem muitos (`falseDiscovery`): firme até 5% de falsos positivos, indício até 15%; o resto não sai daqui.
 * 4. Um resultado que dependa de uma só publicação é recusado, e um que se explique apenas pelo formato perde peso.
 * 5. Uma combinação só conta se render mais do que cada um dos seus traços sozinhos.
 */
import { median } from "./strategy";
import { falseDiscovery, stratifiedRank } from "./stats";

export type TraitDim = "format" | "subject" | "goal" | "hook" | "image" | "people" | "text" | "length" | "cta" | "product" | "family";
export type Traits = Partial<Record<TraitDim, string>>;
export interface Sample<T> {
  item: T;
  traits: Traits;
  /** Resultado face ao habitual da rede ou da conta (1 = o habitual). */
  value: number;
  stratum: string;
}
export interface Finding<T> {
  key: string;
  parts: { dim: TraitDim; value: string }[];
  n: number;
  /** Peso no total, de 0 a 1. */
  share: number;
  /** Mediana do grupo a dividir pela das restantes. */
  ratio: number;
  firm: boolean;
  score: number;
  group: Sample<T>[];
  rest: Sample<T>[];
}

const MIN_N = 3;
const UP = 1.25, DOWN = 0.8;
/** Parte aceite de falsos positivos, já corrigida por serem muitos testes: até aqui é firme; daqui até ao segundo valor é um indício. */
const FIRM = 0.05, HINT = 0.15;
/** Traços de sim ou não: só se testa o "sim", para não dizer o mesmo duas vezes. */
export const YES = "sim";
/** O que é mais concreto para quem lê vem primeiro quando dois grupos são as mesmas publicações. */
const CONCRETE: Record<TraitDim, number> = { subject: 1.15, family: 1.1, format: 1.1, goal: 1.05, image: 1, hook: 1, people: 0.95, product: 0.95, text: 0.85, length: 0.8, cta: 0.85 };
const PAIRS: [TraitDim, TraitDim][] = [["format", "subject"], ["format", "goal"], ["format", "hook"], ["format", "image"], ["format", "people"], ["subject", "goal"], ["subject", "image"], ["subject", "hook"]];
const mid = <T,>(l: Sample<T>[]) => median(l.map((x) => x.value));
const ratioOf = <T,>(g: Sample<T>[], r: Sample<T>[]) => { const b = mid(r); return b > 0 ? mid(g) / b : 0; };

export function findPatterns<T>(all: Sample<T>[], pairs = true): Finding<T>[] {
  if (all.length < 8) return [];
  const minN = Math.max(MIN_N, Math.ceil(all.length * 0.05));
  const groups = new Map<string, { dim: TraitDim; value: string }[]>();
  for (const s of all) {
    for (const [dim, value] of Object.entries(s.traits) as [TraitDim, string][]) if (value) groups.set(`${dim}:${value}`, [{ dim, value }]);
    if (pairs) for (const [a, b] of PAIRS) { const x = s.traits[a], y = s.traits[b]; if (x && y) groups.set(`${a}:${x}+${b}:${y}`, [{ dim: a, value: x }, { dim: b, value: y }]); }
  }
  const tested = [...groups].flatMap(([key, parts]) => {
    // Uma publicação sem leitura nesse traço não é do grupo nem das restantes: não se sabe.
    const known = all.filter((s) => parts.every((p) => s.traits[p.dim] !== undefined));
    const inside = (s: Sample<T>) => parts.every((p) => s.traits[p.dim] === p.value);
    const group = known.filter(inside), rest = known.filter((s) => !inside(s));
    if (group.length < minN || rest.length < MIN_N) return [];
    const t = stratifiedRank(known.map((s) => ({ value: s.value, inGroup: inside(s), stratum: s.stratum })));
    if (!t || t.used < MIN_N) return [];
    const byFormat = parts.some((p) => p.dim === "format") ? null : stratifiedRank(known.map((s) => ({ value: s.value, inGroup: inside(s), stratum: `${s.stratum}|${s.traits.format ?? ""}` })));
    return [{ key, parts, group, rest, known: known.length, ratio: ratioOf(group, rest), t, byFormat }];
  });
  // Traços e combinações corrigem-se à parte: as combinações são muitas mais e apagariam os traços simples.
  const q = new Map<string, number>();
  for (const size of [1, 2]) { const l = tested.filter((x) => x.parts.length === size), v = falseDiscovery(l.map((x) => x.t.p)); l.forEach((x, i) => q.set(x.key, v[i])); }
  const single = new Map(tested.filter((x) => x.parts.length === 1).map((x) => [x.key, x.ratio]));
  const out = tested.flatMap((x): Finding<T>[] => {
    const up = x.ratio >= UP, sure = q.get(x.key) ?? 1, firm = sure <= FIRM;
    if ((!up && x.ratio > DOWN) || !(x.ratio > 0) || x.t.z > 0 !== up || (!firm && (sure > HINT || x.group.length < MIN_N + 1))) return [];
    // Sem a publicação mais extrema, a diferença tem de continuar no mesmo sentido.
    const sorted = [...x.group].sort((a, b) => (up ? b.value - a.value : a.value - b.value)), without = ratioOf(sorted.slice(1), x.rest);
    if (up ? without < 1.1 : without > 0.9) return [];
    if (x.parts.length > 1) {
      const own = x.parts.map((p) => single.get(`${p.dim}:${p.value}`) ?? 1);
      if (own.some((r) => (up ? x.ratio < r * 1.15 : x.ratio > r * 0.87))) return [];
    }
    const explained = x.byFormat && x.byFormat.used >= MIN_N ? (x.byFormat.z > 0 === up && x.byFormat.p < 0.25 ? 1.15 : 0.6) : 1;
    const effect = Math.min(Math.abs(Math.log(x.ratio)), Math.log(3)), concrete = x.parts.reduce((s, p) => s * CONCRETE[p.dim], 1);
    return [{ key: x.key, parts: x.parts, n: x.group.length, share: x.group.length / x.known, ratio: x.ratio, firm, group: x.group, rest: x.rest, score: effect * (x.group.length / (x.group.length + 3)) * (firm ? 1.4 : 0.9) * explained * concrete }];
  }).sort((a, b) => b.score - a.score);
  // Dois grupos que são quase as mesmas publicações contam uma só história.
  const kept: Finding<T>[] = [];
  for (const f of out) if (!kept.some((k) => overlap(k, f) > 0.55)) kept.push(f);
  return kept;
}

/** Parte de publicações em comum entre dois grupos (Jaccard). */
export function overlap<T>(a: Pick<Finding<T>, "group">, b: Pick<Finding<T>, "group">): number {
  const s = new Set(a.group.map((x) => x.item)), both = b.group.filter((x) => s.has(x.item)).length;
  return both / (s.size + b.group.length - both || 1);
}

/** Dentro de um grupo fraco, o traço que separa as publicações que resultam: é o que se pode mudar sem abandonar o grupo. */
export function wayOut<T>(f: Finding<T>): Finding<T> | undefined {
  const own = new Set(f.parts.map((p) => p.dim));
  return findPatterns(f.group, false).find((x) => x.ratio >= UP && !own.has(x.parts[0].dim));
}
