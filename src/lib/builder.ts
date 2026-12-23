/**
 * Construtor da estratégia (Cat, 23/12: a Estratégia parte da auditoria, que está na Marca, e dos dados das outras páginas, e vai-se
 * ajustando). Trabalha-se num rascunho (`StrategySnapshot`); só "Guardar nova versão" muda a marca. Tudo aqui é calculado a partir dos
 * dados recolhidos, sem modelo: cada número tem origem, e o que não existe devolve null e aparece como "–".
 */
import type { AuditAreaId, BoardItem, Brand, PillarDetail, StrategySnapshot, StrategyState, StrategyVersion } from "./types";
import { cadenceOf, type PlanDb } from "./plan-facts";
import { FORMAT_PT, statsFor, type ValStat } from "./competitive";
import { DEF, normTag, TAGS_ID, type PostTags, type TagsData } from "./content-shared";
import { scorePosts, type Scored } from "./outliers";
import { isRival } from "./handles";
import { median, stratOf, strategySignals, themePoints, type StratSignal } from "./strategy";
import { hasResults } from "./metrics";
import { interactionsOf } from "./analytics";

const DAY = 86400000;
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
const x1 = (n: number) => `${n.toLocaleString("pt-PT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}×`;

export type BuilderArea = "pilares" | "voz" | "tipo" | "visual" | "publico" | "objetivos";
export const AREA_OF: Record<AuditAreaId, BuilderArea> = { perfil: "objetivos", voz: "voz", publico: "publico", pilares: "pilares", formatos: "tipo", conversao: "objetivos" };
export const TONE_AXES: [string, string][] = [["Formal", "Próxima"], ["Séria", "Divertida"], ["Técnica", "Simples"], ["Contida", "Entusiasta"]];

/* ---------- Pilares ---------- */

export interface PillarRow { name: string; now: number | null; n: number; result: number | null; rivals: number | null }
type RivalMap = { rivals: { account: string; pillars: { name: string; share: number }[] }[] };

/** Dois nomes de pilar falam do mesmo: um contém o outro ou partilham uma palavra com 5 ou mais letras. */
export const samePillar = (a: string, b: string) => {
  const x = fold(a), y = fold(b);
  if (!x || !y) return false;
  if (x.includes(y) || y.includes(x)) return true;
  const words = new Set(x.split(/[^a-z0-9]+/).filter((w) => w.length >= 5));
  return y.split(/[^a-z0-9]+/).some((w) => words.has(w));
};

/** Cada pilar hoje: peso no que se publicou, resultado face ao habitual da conta e peso médio nos concorrentes. */
export function pillarRows(brand: Brand, db: PlanDb, names: string[], map: RivalMap | undefined, today: string): PillarRow[] {
  const audited = stratOf(brand).audit?.pillars ?? [];
  const scored = new Map(scorePosts(db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}`)).map((s) => [s.post.id, s]));
  const readN = audited.reduce((a, p) => a + p.posts.filter((id) => scored.has(id)).length, 0);
  // Sem publicações agrupadas na auditoria, contam as do calendário com resultados nos últimos 90 dias.
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 90 * DAY).toISOString().slice(0, 10);
  const done = db.posts.filter((p) => p.brand_id === brand.id && p.pillar && p.date >= since && p.date <= today && hasResults(p));
  const base = median(done.map(interactionsOf));
  return names.map((name) => {
    const ids = audited.filter((p) => samePillar(p.name, name)).flatMap((p) => p.posts).filter((id) => scored.has(id));
    const own = done.filter((p) => p.pillar === name);
    const ratios = ids.map((id) => scored.get(id)!.ratio).filter((r) => r > 0);
    const rv = (map?.rivals ?? []).map((r) => { const tot = r.pillars.reduce((a, p) => a + p.share, 0); return tot ? (r.pillars.filter((p) => samePillar(p.name, name)).reduce((a, p) => a + p.share, 0) / tot) * 100 : null; }).filter((x): x is number => x !== null);
    const useAudit = readN >= 6 && ids.length > 0;
    return {
      name, n: useAudit ? ids.length : own.length,
      now: readN >= 6 ? (ids.length / readN) * 100 : done.length >= 6 ? (own.length / done.length) * 100 : null,
      result: useAudit ? (ratios.length >= 3 ? median(ratios) : null) : own.length >= 3 && base > 0 ? median(own.map(interactionsOf)) / base : null,
      rivals: rv.length ? rv.reduce((a, b) => a + b, 0) / rv.length : null,
    };
  });
}

/** Muda o peso de um pilar e reparte a diferença pelos outros, para o total continuar a 100. */
export function withShare(list: StrategySnapshot["pillars"], name: string, value: number): StrategySnapshot["pillars"] {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const others = list.filter((p) => p.name !== name), rest = others.reduce((a, p) => a + (p.share ?? 0), 0), left = 100 - v;
  if (!others.length) return list.map((p) => ({ ...p, share: 100 }));
  const out = list.map((p) => (p.name === name ? { ...p, share: v } : { ...p, share: rest ? Math.round(((p.share ?? 0) / rest) * left) : Math.round(left / others.length) }));
  return level(out, name);
}
/** Acerta o arredondamento no pilar de maior peso (menos no que se acabou de mudar). */
function level(list: StrategySnapshot["pillars"], keep = "") {
  const diff = 100 - list.reduce((a, p) => a + (p.share ?? 0), 0);
  const fix = [...list].filter((p) => p.name !== keep).sort((a, b) => (b.share ?? 0) - (a.share ?? 0))[0];
  return diff && fix ? list.map((p) => (p === fix ? { ...p, share: (p.share ?? 0) + diff } : p)) : list;
}
export const addPillar = (list: StrategySnapshot["pillars"], name: string, share = 15, extra: { description?: string; examples?: string } = {}) =>
  list.some((p) => fold(p.name) === fold(name)) ? list : withShare([...list, { name, share: 0, ...extra }], name, list.length ? share : 100);
export function dropPillar(list: StrategySnapshot["pillars"], name: string) {
  const out = list.filter((p) => p.name !== name), tot = out.reduce((a, p) => a + (p.share ?? 0), 0);
  return level(out.map((p) => ({ ...p, share: tot ? Math.round(((p.share ?? 0) / tot) * 100) : Math.round(100 / out.length) })));
}

/* ---------- Tipo de conteúdo e linha gráfica ---------- */

export interface BoardStat { key: string; name: string; def: string; bn: number; bShare: number; bRatio: number; rn: number; rShare: number; rRatio: number }

/** Objetivos, formatos e imagens das publicações da marca e dos concorrentes nos últimos 90 dias, cada uma face ao habitual da sua conta. */
export function boardStats(brand: Brand, db: PlanDb, today: string): { mix: BoardStat[]; visual: BoardStat[]; days: number } {
  const days = 90, since = new Date(Date.parse(`${today}T12:00:00Z`) - days * DAY).toISOString();
  const tagsOf = (id: string) => (db.insights.find((i) => i.id === id)?.data as unknown as TagsData | undefined)?.tags ?? {};
  const mineT = tagsOf(TAGS_ID(brand.id)), rivT = tagsOf(TAGS_ID(`rivals-${brand.id}`));
  const rivalIds = new Set(db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)).map((c) => c.id));
  const pick = (ok: (id: string) => boolean) => scorePosts(db.competitor_posts.filter((p) => ok(p.competitor_id))).filter((s) => s.post.posted_at >= since);
  const self = pick((id) => id === `self-${brand.id}`), rivals = pick((id) => rivalIds.has(id));
  const tag = (m: Record<string, PostTags>) => (id: string) => (m[id] ? normTag(m[id]) : undefined);
  const st = statsFor(rivals, self, tag(rivT), tag(mineT));
  const row = (dim: string, x: ValStat): BoardStat => ({ key: `${dim}:${x.value}`, name: x.value, def: DEF[x.value] ?? "", bn: x.bn, bShare: x.bShare, bRatio: x.bRatio, rn: x.rn, rShare: x.rShare, rRatio: x.rRatio });
  const keep = (x: BoardStat) => x.bn >= 2 || x.rn >= 3;
  const order = (l: BoardStat[]) => l.filter(keep).sort((a, b) => b.bn - a.bn || b.rn - a.rn);
  const fmt = (s: Scored) => (s.post.platform === "TikTok" ? "Vídeo" : FORMAT_PT[s.post.media_type] ?? s.post.media_type);
  const med = (l: Scored[]) => { const r = l.filter((s) => s.ratio > 0).map((s) => s.ratio); return r.length ? median(r) : 0; };
  const formats = [...new Set([...self, ...rivals].map(fmt).filter(Boolean))].map((f): BoardStat => {
    const b = self.filter((s) => fmt(s) === f), r = rivals.filter((s) => fmt(s) === f);
    return { key: `format:${f}`, name: f, def: "Formato da publicação.", bn: b.length, bShare: self.length ? b.length / self.length : 0, bRatio: med(b), rn: r.length, rShare: rivals.length ? r.length / rivals.length : 0, rRatio: med(r) };
  });
  return { days, mix: [...order(st.filter((x) => x.dim === "goal").map((x) => row("goal", x))), ...order(formats)], visual: order(st.filter((x) => x.dim === "image" && x.value !== "Sem imagem").map((x) => row("image", x))) };
}

/** O quadro guardado, com o que apareceu de novo nos dados. O que a marca já faz e ainda não tem decisão entra em "Manter" ou "Usar". */
export function boardOf(saved: BoardItem[] | undefined, stats: BoardStat[], rest: "manter" | "usar"): BoardItem[] {
  const have = new Set((saved ?? []).map((i) => i.key));
  return [...(saved ?? []), ...stats.filter((s) => s.bn >= 2 && !have.has(s.key)).map((s): BoardItem => ({ key: s.key, name: s.name, lane: rest }))];
}
export const setLane = (list: BoardItem[], item: { key: string; name: string }, lane: BoardItem["lane"]): BoardItem[] =>
  [...list.filter((i) => i.key !== item.key), { key: item.key, name: item.name, lane }];

/* ---------- Rascunho, versões ---------- */

export function snapshotOf(brand: Brand, stats: { mix: BoardStat[]; visual: BoardStat[] }): StrategySnapshot {
  const st = stratOf(brand), t = st.voice?.target ?? [];
  return {
    pillars: brand.pillars.map((name) => { const d = brand.pillar_details.find((x) => x.name === name); return { name, share: d?.share ?? null, ...(d?.description ? { description: d.description } : {}), ...(d?.examples ? { examples: d.examples } : {}) }; }),
    tone: t.length === 4 ? t : null, mix: boardOf(st.mix, stats.mix, "manter"), visual: boardOf(st.visual, stats.visual, "usar"),
  };
}

export const LANE_LABEL: Record<BoardItem["lane"], string> = { mais: "Fazer mais", manter: "Manter", menos: "Fazer menos", usar: "Usar", testar: "Testar", evitar: "Evitar" };
export const toneWord = (axis: number, v: number) => {
  const [a, b] = TONE_AXES[axis], d = Math.abs(v - 50);
  return d < 8 ? `equilíbrio entre ${a.toLowerCase()} e ${b.toLowerCase()}` : `${d < 22 ? "ligeiramente " : d < 38 ? "bastante " : "muito "}${(v > 50 ? b : a).toLowerCase()}`;
};

/** O que muda entre duas versões, em frases. */
export function changesBetween(a: StrategySnapshot, b: StrategySnapshot): string[] {
  const out: string[] = [], pct = (n: number | null) => (n === null ? "sem peso definido" : `${n}%`);
  for (const p of b.pillars) {
    const old = a.pillars.find((x) => x.name === p.name);
    if (!old) out.push(`Novo pilar ${p.name}, ${pct(p.share)}`);
    else if (old.share !== p.share) out.push(`${p.name}: de ${pct(old.share)} para ${pct(p.share)}`);
  }
  for (const p of a.pillars) if (!b.pillars.some((x) => x.name === p.name)) out.push(`Pilar ${p.name} retirado`);
  if (b.tone) b.tone.forEach((v, i) => { if (a.tone?.[i] !== v) out.push(`Tom: ${toneWord(i, v)}`); });
  for (const k of ["mix", "visual"] as const) {
    for (const x of b[k]) { const old = a[k].find((o) => o.key === x.key); if (old?.lane !== x.lane) out.push(`${x.name}: ${LANE_LABEL[x.lane].toLowerCase()}`); }
    for (const x of a[k]) if (!b[k].some((o) => o.key === x.key)) out.push(`${x.name}: retirado do quadro`);
  }
  return out;
}

const MAX_VERSIONS = 24;
/** Grava o rascunho na marca e junta a versão. Na primeira vez guarda também o ponto de partida, para se poder voltar atrás. */
export function commit(brand: Brand, base: StrategySnapshot, draft: StrategySnapshot, now: string, newId: () => string, handled: StrategyState["handled"] = {}): Brand {
  const st = stratOf(brand), changes = changesBetween(base, draft), old = st.versions ?? [];
  const first: StrategyVersion[] = old.length ? old : [{ id: newId(), at: st.auditAt ?? now, label: "Versão inicial", changes: [], data: base }];
  const n = Math.max(1, ...first.map((v) => Number(/\d+/.exec(v.label)?.[0] ?? 1))) + 1;
  const versions = [{ id: newId(), at: now, label: `Versão ${n}`, changes, data: draft }, ...first].slice(0, MAX_VERSIONS);
  const details: PillarDetail[] = draft.pillars.map((p) => {
    const o = brand.pillar_details.find((d) => d.name === p.name);
    return { ...(o ?? {}), name: p.name, description: p.description ?? o?.description ?? "", share: p.share, examples: p.examples ?? o?.examples ?? "" };
  });
  return {
    ...brand, pillars: draft.pillars.map((p) => p.name),
    // Os pilares retirados mantêm a descrição guardada: voltam completos se forem repostos.
    pillar_details: [...details, ...brand.pillar_details.filter((d) => !draft.pillars.some((p) => p.name === d.name))],
    strat: {
      ...st, mix: draft.mix, visual: draft.visual, versions, handled: { ...(st.handled ?? {}), ...handled },
      ...(draft.tone ? { voice: { ...(st.voice ?? { measured: [] }), target: draft.tone } } : {}),
      milestones: [...(st.milestones ?? []), { id: newId(), date: now.slice(0, 10), label: `Estratégia: ${changes.slice(0, 3).join("; ") || "nova versão"}` }],
    },
  };
}

/* ---------- Efeito no próximo mês ---------- */

/** Publicações dos próximos 30 dias por pilar: o ritmo da estratégia (ou o real da marca) dividido pelos pesos. */
export function monthEffect(brand: Brand, db: PlanDb, pillars: StrategySnapshot["pillars"], today: string): { total: number; rows: { name: string; n: number }[] } {
  const total = Math.round((cadenceOf(brand, db, today).reduce((a, c) => a + c.perWeek, 0) * 30) / 7), sum = pillars.reduce((a, p) => a + (p.share ?? 0), 0);
  if (!total || !sum) return { total, rows: [] };
  const exact = pillars.map((p) => ((p.share ?? 0) / sum) * total), base = exact.map(Math.floor);
  let left = total - base.reduce((a, b) => a + b, 0);
  exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { base[i]++; left--; } });
  return { total, rows: pillars.map((p, i) => ({ name: p.name, n: base[i] })) };
}

/* ---------- O que os dados sugerem ---------- */

export interface Hint {
  id: string; area: BuilderArea; source: "Analítica" | "Concorrentes" | "Calendário" | "Público" | "Auditoria" | "Site"; text: string; cta: string;
  /** Muda o rascunho. */
  next?: (s: StrategySnapshot) => StrategySnapshot;
  /** Mudança proposta na auditoria: aceitar fica registado em `strat.changes`. */
  change?: string;
  href?: string;
}
export interface Tune { id: string; suggestions: { area: string; title: string; evidence: string; change: string; action: { kind: string; pillar: string; share: number } }[] }

const TUNE_AREA: Record<string, BuilderArea> = { voz: "voz", copy: "voz", posicionamento: "voz", publico: "publico", formatos: "tipo", redes: "tipo", ritmo: "tipo", grafismo: "visual" };

export function hintsFor(o: { brand: Brand; db: PlanDb; base: StrategySnapshot; rows: PillarRow[]; stats: { mix: BoardStat[]; visual: BoardStat[] }; site: number[] | null; mine: number[] | null; tune?: Tune; goals?: StratSignal[] }): Hint[] {
  const { brand, base, rows } = o, out: Hint[] = [], st = stratOf(brand), handled = st.handled ?? {};
  const share = (name: string) => base.pillars.find((p) => p.name === name)?.share ?? null;
  const to = (h: Omit<Hint, "next" | "cta" | "area">, name: string, value: number, verb: string) => out.push({ ...h, area: "pilares", cta: `${verb} ${name} para ${value}%`, next: (s) => ({ ...s, pillars: withShare(s.pillars, name, value) }) });
  const done = new Set<string>();
  for (const r of rows) {
    const s = share(r.name);
    if (s === null) continue;
    if (r.result !== null && r.result >= 1.25 && s <= 50) { to({ id: `b-sobe-${r.name}`, source: "Analítica", text: `${r.name} rende ${x1(r.result)} o habitual (${r.n} publicações) e pesa ${s}% na estratégia.` }, r.name, Math.min(60, s + 10), "Subir"); done.add(r.name); }
    else if (r.result !== null && r.result <= 0.75 && s >= 15) { to({ id: `b-desce-${r.name}`, source: "Analítica", text: `${r.name} fica em ${x1(r.result)} o habitual (${r.n} publicações) e pesa ${s}% na estratégia.` }, r.name, Math.max(5, s - 10), "Baixar"); done.add(r.name); }
    else if (r.now !== null && r.now >= s + 15 && (r.result ?? 0) >= 1) { to({ id: `b-mais-${r.name}`, source: "Analítica", text: `${r.name} ocupa ${Math.round(r.now)}% das publicações, com ${x1(r.result ?? 1)} o habitual. A estratégia prevê ${s}%.` }, r.name, Math.min(60, s + 10), "Subir"); done.add(r.name); }
    else if (r.now !== null && r.now <= s - 15 && r.result !== null && r.result < 1) { to({ id: `b-menos-${r.name}`, source: "Analítica", text: `${r.name} ocupa ${Math.round(r.now)}% das publicações, com ${x1(r.result)} o habitual. A estratégia prevê ${s}%.` }, r.name, Math.max(5, s - 10), "Baixar"); done.add(r.name); }
    else if (r.rivals !== null && r.rivals >= s + 12) { to({ id: `b-riv-${r.name}`, source: "Concorrentes", text: `Os concorrentes dedicam ${Math.round(r.rivals)}% das publicações a ${r.name}. Na estratégia da marca pesa ${s}%.` }, r.name, Math.min(60, s + 5), "Subir"); done.add(r.name); }
  }
  for (const t of themePoints(o.db, brand).filter((p) => p.quadrant === "oportunidade" && p.count >= 4 && !base.pillars.some((x) => samePillar(x.name, p.theme.name))).slice(0, 2))
    out.push({ id: `b-tema-${t.theme.name}`, area: "pilares", source: t.demand >= 3 ? "Público" : "Concorrentes", text: `${t.theme.name} não tem pilar${t.response !== null ? ` e rende ${x1(t.response)} o habitual` : ""} (${t.count} publicações${t.demand ? `, ${t.demand} comentários` : ""}).`, cta: `Acrescentar pilar ${t.theme.name}`, next: (s) => ({ ...s, pillars: addPillar(s.pillars, t.theme.name, 10) }) });

  if (o.mine && o.site) o.mine.forEach((m, i) => {
    const d = o.site![i] - m, side = TONE_AXES[i][d > 0 ? 1 : 0].toLowerCase(), goal = base.tone?.[i];
    if (Math.abs(d) < 15 || (goal !== undefined && Math.abs(goal - o.site![i]) <= 10)) return;
    out.push({ id: `b-tom-${i}`, area: "voz", source: "Site", text: `O site soa mais ${side} do que as publicações.`, cta: `Tom mais ${side}`, next: (s) => ({ ...s, tone: (s.tone ?? o.mine!).map((x, j) => (j === i ? Math.round(o.site![i] / 5) * 5 : x)) }) });
  });

  const board = (area: "tipo" | "visual", k: "mix" | "visual", up: BoardItem["lane"], down: BoardItem["lane"], fresh: BoardItem["lane"]) => {
    for (const x of o.stats[k]) {
      const lane = base[k].find((i) => i.key === x.key)?.lane;
      const move = (l: BoardItem["lane"], source: Hint["source"], text: string) => { if (lane !== l) out.push({ id: `b-${area}-${x.key}-${l}`, area, source, text, cta: `${x.name} em ${LANE_LABEL[l]}`, next: (s) => ({ ...s, [k]: setLane(s[k], x, l) }) }); };
      const weight = `${Math.round(x.bShare * 100)}% das publicações da marca`;
      if (x.name === "Promoção ou passatempo" || x.name === "Assinalar uma data") { if (x.bn >= 3 && x.bRatio > 0 && x.bRatio <= 0.8) move(down, "Analítica", `${x.name}: ${x1(x.bRatio)} o habitual, ${weight}.`); continue; }
      if (x.bn >= 3 && x.bRatio >= 1.2) move(up, "Analítica", `${x.name}: ${x1(x.bRatio)} o habitual, ${weight}.`);
      else if (x.bn >= 3 && x.bRatio > 0 && x.bRatio <= 0.8) move(down, "Analítica", `${x.name}: ${x1(x.bRatio)} o habitual, ${weight}.`);
      else if (x.rn >= 4 && x.rRatio >= 1.2 && x.bShare < x.rShare) move(fresh, "Concorrentes", `${x.name}: ${x1(x.rRatio)} o habitual nos concorrentes (${x.rn} publicações). Na marca, ${x.bn ? weight : "ainda não foi usado"}.`);
    }
  };
  board("tipo", "mix", "mais", "menos", "mais");
  board("visual", "visual", "usar", "evitar", "testar");

  for (const s of o.tune?.suggestions ?? []) {
    const isShare = s.action.kind === "percentagem_pilar" && base.pillars.some((p) => p.name === s.action.pillar);
    if (isShare && done.has(s.action.pillar)) continue;
    const id = `claude-${o.tune!.id}-${o.tune!.suggestions.indexOf(s)}`, area = TUNE_AREA[s.area] ?? "pilares";
    if (isShare) to({ id, source: "Analítica", text: `${s.title}. ${s.evidence}` }, s.action.pillar, s.action.share, (share(s.action.pillar) ?? 0) < s.action.share ? "Subir" : "Baixar");
    else out.push({ id, area, source: "Analítica", text: `${s.title}. ${s.change}`, cta: "Marcar como tratada" });
  }
  for (const s of strategySignals(brand, o.db)) {
    if (s.source === "Calendário" && s.id.startsWith("plano-")) out.push({ id: s.id, area: "pilares", source: "Calendário", text: `${s.title}. ${s.evidence}`, cta: "Abrir Gerar calendário", href: "/calendario/gerar" });
    if (s.source === "Público") out.push({ id: s.id, area: "publico", source: "Público", text: `${s.title}.`, cta: "Marcar como tratada" });
  }
  for (const s of o.goals ?? []) out.push({ id: s.id, area: "objetivos", source: "Analítica", text: `${s.title}. ${s.evidence}`, cta: "Ver na Analítica", href: "/analitica" });
  for (const c of st.audit?.changes ?? []) if (!st.changes?.[c.id]) out.push({ id: `aud-${c.id}`, area: AREA_OF[c.area] ?? "objetivos", source: "Auditoria", text: `${c.change}. ${c.why}`, cta: "Aceitar mudança", change: c.id });
  // Primeiro o que muda a estratégia; o que só leva ao calendário fica no fim.
  return out.filter((h) => !handled[h.id]).sort((a, b) => Number(!!a.href) - Number(!!b.href));
}
