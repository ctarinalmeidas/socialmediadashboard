import { withBudget } from "@/lib/apify";
import { NextResponse } from "next/server";
import { admin, liveServer, requireTeam } from "@/lib/server";
import { apifyReady, tiktokTrends } from "@/lib/apify";
import { brandContext } from "@/lib/claude";
import { apiError, research, structured, urlsIn, aiReady, NO_AI } from "@/lib/claude-run";
import { interactions } from "@/lib/outliers";
import { summarise } from "@/lib/panorama-data";
import { syncBrand } from "@/lib/social-sync";
import type { Brand, Competitor, CompetitorPost, PanoramaData } from "@/lib/types";

export const maxDuration = 300;

const fmtN = (v: number | null) => (v == null ? "sem dado" : Math.round(v).toLocaleString("pt-PT"));
const line = (p: CompetitorPost, name: string) =>
  `[${p.id}] ${name} · ${p.platform} · ${p.posted_at.slice(0, 10)} · ${p.media_type} · ${fmtN(p.likes)} gostos, ${fmtN(p.comments)} comentários${p.views != null ? `, ${fmtN(p.views)} visualizações` : ""}${p.shares != null ? `, ${fmtN(p.shares)} partilhas` : ""} · "${p.caption.slice(0, 220).replace(/\s+/g, " ")}"`;

const item = { type: "object", additionalProperties: false, required: ["title", "detail", "post_ids", "source"], properties: { title: { type: "string" }, detail: { type: "string" }, post_ids: { type: "array", items: { type: "string" } }, source: { type: "string" } } };
const schema = {
  type: "object", additionalProperties: false,
  required: ["summary", "working", "not_working", "outliers", "trends", "ideas"],
  properties: { summary: { type: "string" }, working: { type: "array", items: item }, not_working: { type: "array", items: item }, outliers: { type: "array", items: item }, trends: { type: "array", items: item }, ideas: { type: "array", items: item } },
};

/** Gera o panorama da marca: atualiza os dados públicos, junta tendências e pede ao Claude uma leitura curta. */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!liveServer) return NextResponse.json({ error: "Liga o Supabase para gerar o panorama." }, { status: 503 });
  if (!aiReady()) return NextResponse.json({ error: NO_AI }, { status: 503 });
  const { brand_id } = (await req.json().catch(() => ({}))) as { brand_id?: string };
  if (!brand_id) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  const sb = admin();

  try {
    const { data: brand } = await sb.from("brands").select("*").eq("id", brand_id).maybeSingle();
    if (!brand) return NextResponse.json({ error: "Marca não encontrada." }, { status: 404 });
    const b = brand as Brand;
    const notes: string[] = [];
    if (apifyReady) {
      const r = await syncBrand(brand_id).catch((e) => ({ errors: [e instanceof Error ? e.message : "erro"] }));
      if (r.errors.length) notes.push(...r.errors);
    } else notes.push("Sem APIFY_TOKEN: só foram usados os dados já guardados.");

    const [{ data: comps }, { data: posts }, trends] = await Promise.all([
      sb.from("competitors").select("*").eq("brand_id", brand_id),
      sb.from("competitor_posts").select("*").eq("brand_id", brand_id).order("posted_at", { ascending: false }).limit(600),
      apifyReady ? tiktokTrends(b.country || "PT") : Promise.resolve([]),
    ]);
    const accounts = (comps ?? []) as Competitor[];
    const all = (posts ?? []) as CompetitorPost[];
    const nameOf = (id: string) => accounts.find((c) => c.id === id)?.name ?? "?";
    const { rows, outliers, recent } = summarise(accounts, all);
    const own = recent.filter((p) => p.competitor_id === `self-${brand_id}`).sort((x, y) => interactions(y) - interactions(x));

    const data =
      `CONTAS (últimos 30 dias, dados públicos)\n` +
      (rows.map((r) => `- ${r.kind === "marca" ? "[MARCA] " : ""}${r.name} · ${r.platform} @${r.handle} · ${fmtN(r.followers)} seguidores · ${r.posts} publicações · média ${fmtN(r.avgInteractions)} interações por publicação${r.avgViews != null ? ` · média ${fmtN(r.avgViews)} visualizações` : ""}${r.rate != null ? ` · ${r.rate.toFixed(2)}% interação por seguidor` : ""} · formatos: ${Object.entries(r.formats).map(([k, v]) => `${k} ${v}`).join(", ")}`).join("\n") || "Sem dados de contas.") +
      `\n\nPUBLICAÇÕES DA MARCA (da melhor para a pior)\n${own.map((p) => line(p, b.name)).join("\n") || "Sem publicações recolhidas da marca."}` +
      `\n\nFORA DO NORMAL (≥ 2,5× a mediana de interações da própria conta, 60 dias)\n${outliers.map((o) => `${line(o.post, nameOf(o.post.competitor_id))} · ${o.ratio.toFixed(1)}× o habitual (mediana ${fmtN(o.median)})`).join("\n") || "Nenhuma."}` +
      `\n\nÚLTIMAS DOS CONCORRENTES\n${recent.filter((p) => !p.competitor_id.startsWith("self-")).slice(0, 40).map((p) => line(p, nameOf(p.competitor_id))).join("\n") || "Sem dados de concorrentes."}` +
      `\n\nTENDÊNCIAS TIKTOK (${b.country || "PT"}, 7 dias)\n${trends.map((t) => `- ${t.kind} ${t.name}${t.views != null ? ` · ${fmtN(t.views)} visualizações` : ""}${t.momentum != null ? ` · momento ${t.momentum}%` : ""}${t.stage ? ` · ${t.stage}` : ""}`).join("\n") || "Sem dados."}`;

    const report = await research(
      `És a social media strategist sénior desta marca. Com os DADOS abaixo (públicos, recolhidos agora) e uma pesquisa curta na web sobre tendências do nicho em ${b.country || "Portugal"} neste momento, escreve uma leitura curta para a equipa.\n\n` +
      `MARCA\n${brandContext(b)}\n\nDADOS\n${data}\n\n` +
      "Escreve: 1) Resumo em 2 frases. 2) O que está a funcionar na marca (com os ids das publicações entre parênteses retos). 3) O que não está a funcionar. 4) Publicações fora do normal, da marca e dos concorrentes: o que têm de diferente do que a conta costuma publicar e porque terão tido mais atenção. 5) Tendências do nicho que fazem sentido para esta marca (das tendências TikTok acima que encaixem e do que encontrares na web, com fonte). 6) Três ideias concretas para as próximas semanas. " +
      "Usa só os números dos DADOS; não inventes métricas. Se faltarem dados, diz o que falta. Sê sucinta.",
      5,
    );
    const out = await structured<Omit<PanoramaData, "period">>(
      "Passa esta leitura para o formato pedido. Cada item: title curto (até 8 palavras), detail com 1 ou 2 frases, post_ids com os ids citados (ex.: ig_123), source com o URL quando a informação vem da web (senão string vazia). Máximo 4 itens por lista, 3 ideias.\n\n" + report,
      schema,
    );
    const to = new Date().toISOString().slice(0, 10);
    const panorama: PanoramaData = { ...out, period: { from: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10), to } };
    const row = { id: crypto.randomUUID(), brand_id, kind: "panorama", data: panorama, sources: urlsIn(report), created_at: new Date().toISOString() };
    await sb.from("insights").insert(row);
    return NextResponse.json({ ok: true, notes });
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));
