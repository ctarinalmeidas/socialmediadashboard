import "server-only";
/**
 * Ideias da manhã (pedido da Cat a 23/12: quando as recomendações se atualizam às 7h00, o Brainstorm de Ideias também). Corre logo a
 * seguir à leitura da manhã e, para as marcas que não couberam, no cron seguinte. As conclusões não precisam disto: calculam-se na página
 * a partir dos mesmos dados. Cada marca gasta cerca de 4 pedidos do Gemini gratuito e só tem uma leva por dia.
 */
import { admin } from "./server";
import { secondsLeft } from "./apify";
import { generateIdeas } from "./brainstorm";
import { addBatch, BRAINSTORM_ID, brainstormOf, buildAsk, DAILY_NEED, dailyPoints, pointsFor, retire } from "./brainstorm-shared";
import { TAGS_ID } from "./content-shared";
import { PRODUCTS_ID } from "./products-shared";
import { VOICE_ID } from "./voice-shared";
import { lisbonDay } from "./monthly-report";
import { addDays } from "./format";
import type { PlanDb } from "./plan-facts";
import type { Brand, Insight } from "./types";

const PAGE = 1000;
type Res = { data: unknown[] | null; error: { message: string } | null };
async function pages<T>(q: (a: number, b: number) => PromiseLike<Res>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await q(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < PAGE) return out;
  }
}

async function loadBrand(brandId: string, today: string): Promise<PlanDb> {
  const sb = admin();
  const of = <T,>(t: string) => pages<T>((a, b) => sb.from(t).select("*").eq("brand_id", brandId).order("id").range(a, b));
  const last = async (kind: string, n = 1) => {
    const { data, error } = await sb.from("insights").select("*").eq("brand_id", brandId).eq("kind", kind).order("created_at", { ascending: false }).limit(n);
    if (error) throw new Error(error.message);
    return (data ?? []) as Insight[];
  };
  const [posts, stats, competitors, ideas, competitor_posts, fixed, ...kinds] = await Promise.all([
    of<PlanDb["posts"][number]>("posts"), of<PlanDb["stats"][number]>("stats"), of<PlanDb["competitors"][number]>("competitors"), of<PlanDb["ideas"][number]>("ideas"),
    pages<PlanDb["competitor_posts"][number]>((a, b) => sb.from("competitor_posts").select("*").eq("brand_id", brandId).gte("posted_at", addDays(today, -200)).order("id").range(a, b)),
    pages<Insight>((a, b) => sb.from("insights").select("*").in("id", [TAGS_ID(brandId), `tags-rivals-${brandId}`, PRODUCTS_ID(brandId), BRAINSTORM_ID(brandId), VOICE_ID(brandId)]).order("id").range(a, b)),
    last("panorama"), last("radar", 8), last("trends"), last("oportunidades"), last("gsc"), last("comments"), last("ads"),
  ]);
  return { posts, stats, competitors, ideas, competitor_posts, insights: [...fixed, ...kinds.flat()] };
}

export async function dailyForBrand(brandId: string, today: string): Promise<string> {
  const sb = admin();
  const { data: brand } = await sb.from("brands").select("*").eq("id", brandId).maybeSingle();
  if (!brand) return "marca não encontrada";
  const db = await loadBrand(brandId, today), data = brainstormOf(db.insights, brandId);
  if (data.daily === today) return "já atualizado";
  const points = dailyPoints(pointsFor(brand as Brand, db, today), data);
  if (points.length < 3) return "sem dados suficientes";
  const ask = buildAsk(brand as Brand, db, points, data, today, DAILY_NEED);
  const { ideas } = await generateIdeas(ask);
  // A equipa pode ter mexido no Brainstorm entretanto: junta-se à versão mais recente.
  const { data: row, error: re } = await sb.from("insights").select("*").eq("id", BRAINSTORM_ID(brandId)).maybeSingle();
  if (re) throw new Error(re.message);
  const now = retire(brainstormOf(row ? [row as Insight] : [], brandId), !!ask.voice);
  const { error } = await sb.from("insights").upsert({ id: BRAINSTORM_ID(brandId), brand_id: brandId, kind: "brainstorm", data: { ...addBatch(now, ideas, points, true), daily: today }, sources: [], created_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  return `${ideas.length} ideias`;
}

/** Todas as marcas, as que esperam há mais tempo primeiro, até ao limite do pedido. */
export async function dailyAll(): Promise<Record<string, string>> {
  const sb = admin(), today = lisbonDay(new Date()), out: Record<string, string> = {};
  const [{ data: brands }, { data: rows }] = await Promise.all([sb.from("brands").select("id"), sb.from("insights").select("brand_id, daily:data->>daily").eq("kind", "brainstorm")]);
  const last = new Map(((rows ?? []) as { brand_id: string; daily: string | null }[]).map((r) => [r.brand_id, r.daily ?? ""]));
  const order = ((brands ?? []) as { id: string }[]).map((b) => b.id).filter((id) => last.get(id) !== today).sort((a, b) => (last.get(a) ?? "").localeCompare(last.get(b) ?? ""));
  for (const id of order) {
    if (secondsLeft() < 120) { out[id] = "fica para a próxima"; continue; }
    try { out[id] = await dailyForBrand(id, today); } catch (e) { out[id] = e instanceof Error ? e.message : "erro"; }
  }
  return out;
}
