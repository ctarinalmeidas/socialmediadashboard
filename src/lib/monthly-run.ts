import "server-only";
/** Relatórios mensais no servidor: corre todos os dias no cron das 7h00, mas só escreve os meses que faltam ou ainda não fecharam. */
import { admin } from "./server";
import { buildReport, dueMonths, lisbonDay, monthRange, REPORT_ID, reportOf, reportRow, shiftMonth, type ReportInput } from "./monthly-report";
import { TAGS_ID } from "./content-shared";
import { addDays } from "./format";
import type { Insight } from "./types";

const PAGE = 1000;
type Res = { data: unknown[] | null; error: { message: string } | null };
/** O Supabase devolve no máximo 1000 linhas por pedido. Um erro para tudo: um relatório a que faltam dados não se grava. */
async function pages<T>(q: (a: number, b: number) => PromiseLike<Res>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await q(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < PAGE) return out;
  }
}

async function reportsForBrand(brand: ReportInput["brand"], today: string): Promise<string[]> {
  const sb = admin();
  const saved = await pages<Pick<Insight, "id" | "data">>((a, b) => sb.from("insights").select("id, data").eq("brand_id", brand.id).eq("kind", "report").order("id").range(a, b));
  const due = dueMonths(brand.created_at, new Map(saved.map((r) => [reportOf(r).month, reportOf(r).closed])), today);
  if (!due.length) return [];
  const of = <T,>(t: string) => pages<T>((a, b) => sb.from(t).select("*").eq("brand_id", brand.id).order("id").range(a, b));
  const oldest = due[due.length - 1];
  const since = addDays(monthRange(shiftMonth(oldest, -1)).from, -62);
  const [posts, stats, competitors, goals, competitor_posts, notes] = await Promise.all([
    of<ReportInput["posts"][number]>("posts"), of<ReportInput["stats"][number]>("stats"), of<ReportInput["competitors"][number]>("competitors"), of<ReportInput["goals"][number]>("goals"),
    pages<ReportInput["competitor_posts"][number]>((a, b) => sb.from("competitor_posts").select("*").eq("brand_id", brand.id).gte("posted_at", since).order("id").range(a, b)),
    pages<Insight>((a, b) => sb.from("insights").select("*").eq("brand_id", brand.id).or(`kind.eq.note,id.eq.${TAGS_ID(brand.id)}`).order("id").range(a, b)),
  ]);
  const versions: ReportInput["versions"] = [];
  const ids = posts.map((p) => p.id);
  for (let i = 0; i < ids.length; i += 100) versions.push(...await pages<ReportInput["versions"][number]>((a, b) => sb.from("versions").select("*").in("post_id", ids.slice(i, i + 100)).order("id").range(a, b)));

  const done: string[] = [];
  for (const month of due) {
    // As recolhas das Tendências são pesadas: por mês, só a primeira e a última do radar e a última do Google Trends.
    const { from, to } = monthRange(month);
    const edge = async (kind: string, ascending: boolean) => {
      const { data, error } = await sb.from("insights").select("*").eq("brand_id", brand.id).eq("kind", kind).gte("created_at", from).lt("created_at", addDays(to, 1)).order("created_at", { ascending }).limit(1);
      if (error) throw new Error(error.message);
      return (data ?? []) as Insight[];
    };
    const trends = (await Promise.all([edge("radar", true), edge("radar", false), edge("trends", false)])).flat();
    const insights = [...notes, ...trends.filter((x, i, l) => l.findIndex((y) => y.id === x.id) === i)];
    const report = buildReport({ brand, posts, versions, stats, competitors, competitor_posts, insights, goals }, month, today);
    const { error } = await sb.from("insights").upsert(reportRow(brand.id, report));
    if (error) throw new Error(`${REPORT_ID(brand.id, month)}: ${error.message}`);
    done.push(month);
  }
  return done;
}

export async function monthlyReports(): Promise<Record<string, string>> {
  const today = lisbonDay(new Date());
  const out: Record<string, string> = {};
  const { data: brands, error } = await admin().from("brands").select("*");
  if (error) return { relatorios: error.message };
  for (const b of (brands ?? []) as ReportInput["brand"][]) {
    try { const m = await reportsForBrand(b, today); if (m.length) out[`${b.id}:relatorio`] = m.join(", "); }
    catch (e) { out[`${b.id}:relatorio`] = e instanceof Error ? e.message : "erro"; }
  }
  return out;
}
