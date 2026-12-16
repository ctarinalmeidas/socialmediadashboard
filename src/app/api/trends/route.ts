import { withBudget } from "@/lib/apify";
import { NextResponse } from "next/server";
import { requireTeam } from "@/lib/server";
import { brandContext } from "@/lib/brand-context";
import { apiError, structured, aiReady } from "@/lib/claude-run";
import { apifyCanSpend, apifyReady, googleSearch, googleTrends, type TrendTerm } from "@/lib/apify";
import type { Brand } from "@/lib/types";
import { activeKw } from "@/lib/keywords-shared";

export const maxDuration = 300;

const PREFIXES = ["como", "porque", "onde", "qual", "quanto", "o que", "quando", "melhor", "vs"];

export interface QuestionWheel { term: string; groups: { prefix: string; items: string[] }[] }
export interface TrendIdea { title: string; hook: string; format: string; pillar: string; when: string; source: string; why: string }
export interface TrendsData { terms: string[]; trends: TrendTerm[]; wheels: QuestionWheel[]; youtube?: { term: string; items: string[] }[]; asked: { question: string; answer: string; url: string }[]; related: string[]; ideas: TrendIdea[]; fetched_at: string; errors: string[] }

/** Sugestões do Google (as mesmas que o AlsoAsked e o AnswerThePublic usam), sem conta e sem custo. */
async function suggest(q: string, cc: string): Promise<string[]> {
  try {
    const r = await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&hl=${cc === "pt" ? "pt-PT" : cc}&gl=${cc}&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(8000), cache: "no-store", headers: { "User-Agent": "Mozilla/5.0" } });
    if (!r.ok) return [];
    const j = (await r.json()) as [string, string[]];
    return (j[1] ?? []).filter((x) => x.toLowerCase() !== q.toLowerCase()).slice(0, 8);
  } catch { return []; }
}

/** Sugestões do YouTube (o que se procura em vídeo), da mesma fonte pública e gratuita. */
async function suggestYt(q: string, cc: string): Promise<string[]> {
  try {
    const r = await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=${cc === "pt" ? "pt-PT" : cc}&gl=${cc}&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(8000), cache: "no-store", headers: { "User-Agent": "Mozilla/5.0" } });
    if (!r.ok) return [];
    const j = (await r.json()) as [string, string[]];
    return (j[1] ?? []).filter((x) => x.toLowerCase() !== q.toLowerCase()).slice(0, 10);
  } catch { return []; }
}

async function timed<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const out = await Promise.race([p.catch(() => fallback), new Promise<T>((r) => { t = setTimeout(() => r(fallback), Math.max(0, ms)); })]);
  if (t) clearTimeout(t);
  return out;
}

async function wheel(term: string, cc: string): Promise<QuestionWheel> {
  const groups = await Promise.all(PREFIXES.map(async (p) => ({ prefix: p, items: await suggest(p === "vs" ? `${term} vs` : `${p} ${term}`, cc) })));
  return { term, groups: groups.filter((g) => g.items.length) };
}

/**
 * Tendências de pesquisa e perguntas do público, para ver no painel:
 * Google Trends (interesse em 12 meses, regiões, pesquisas a subir), "Outras perguntas" do Google,
 * sugestões do Google por pergunta (como, porque, onde…) e ideias de publicação a partir disso.
 * Body: { brand, terms? } — sem termos, o modelo escolhe-os a partir do setor e dos pilares.
 */
async function handlePOST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!apifyReady) return NextResponse.json({ error: "Falta o APIFY_TOKEN para ler o Google Trends." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { brand?: Partial<Brand>; terms?: string[]; ideas?: boolean; daily?: boolean };
  // Atualização diária: só com mais de metade do crédito do mês por gastar (senão fica a recolha semanal).
  if (body.daily && !(await apifyCanSpend(0.5))) return NextResponse.json({ skip: true });
  const brand = body.brand;
  if (!brand?.name) return NextResponse.json({ error: "Falta a marca." }, { status: 400 });
  const cc = (brand.country || "PT").toLowerCase();
  const errors: string[] = [];
  try {
    let terms = (body.terms ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 5);
    // Palavras-chave da marca (núcleo, depois nicho): base do Google Trends, das perguntas e do YouTube. O nome da marca não entra.
    const core = activeKw(brand as Brand, ["nucleo"]), niche = activeKw(brand as Brand, ["nicho"]);
    if (!terms.length && core.length) terms = core.slice(0, 5);
    if (!terms.length) {
      // Sem palavras-chave: o nome da marca e mais 4 termos (pesquisas relacionadas com a marca) e mais 4 termos do setor e dos produtos.
      const pick = aiReady() ? await timed(structured<{ terms: string[] }>(
        `${brandContext(brand)}\n\nEscolhe 4 termos de pesquisa curtos (1 a 3 palavras, sem o nome da marca) que as pessoas em ${cc.toUpperCase()} escrevem no Google sobre os produtos ou temas desta marca. Prefere termos com volume (genéricos do setor e dos produtos principais), em português de Portugal.`,
        { type: "object", additionalProperties: false, required: ["terms"], properties: { terms: { type: "array", items: { type: "string" } } } },
      ), 60_000, null) : null;
      const fallback = [brand.sector ?? "", ...(brand.pillars ?? [])].map((t) => t.trim()).filter((t) => t && t.length <= 30);
      terms = [brand.name, ...(pick?.terms ?? fallback)].map((t) => t.trim()).filter(Boolean).filter((t, i, a) => a.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i).slice(0, 5);
      if (!pick) errors.push("Termos escolhidos a partir da ficha da marca (o modelo não respondeu).");
    }
    const gen = terms.filter((t) => t.toLowerCase() !== brand.name!.toLowerCase());
    const ask = [...new Set([...(core.length ? core : gen.length ? gen : terms)])].slice(0, 4);
    const yt = core.length ? [...core.slice(0, 4), ...niche.slice(0, 2)] : terms.slice(0, 4);
    const [trends, serps, wheels, youtube] = await Promise.all([
      timed(googleTrends(terms, cc.toUpperCase()).catch((e) => { errors.push(`Google Trends: ${e instanceof Error ? e.message : "erro"}`); return [] as TrendTerm[]; }), 200_000, [] as TrendTerm[]),
      body.ideas === false ? Promise.resolve([]) : timed(googleSearch(ask, cc.toUpperCase()).catch((e) => { errors.push(`Pesquisa Google: ${e instanceof Error ? e.message : "erro"}`); return []; }), 150_000, []),
      Promise.all(ask.map((t) => wheel(t, cc))),
      Promise.all(yt.map(async (t) => ({ term: t, items: await suggestYt(t, cc) }))),
    ]);
    const asked = serps.flatMap((x) => x.questions).filter((q, i, a) => a.findIndex((y) => y.question === q.question) === i).slice(0, 16);
    const related = [...new Set(serps.flatMap((x) => x.related))].slice(0, 20);

    let ideas: TrendIdea[] = [];
    if (body.ideas !== false && aiReady() && (trends.length || asked.length || wheels.some((w) => w.groups.length))) {
      const peak = (t: TrendTerm) => { const top = t.timeline.slice().sort((a, b) => b.value - a.value)[0]; return top ? `${top.label || top.date}` : "?"; };
      const material =
        trends.map((t) => `## ${t.term}\nPico: ${peak(t)}\nA subir: ${t.rising.map((r) => `${r.query} (${r.value})`).join(", ") || "-"}\nMais pesquisadas: ${t.top.map((r) => r.query).join(", ") || "-"}\nRegiões: ${t.regions.slice(0, 5).map((r) => r.name).join(", ") || "-"}`).join("\n\n") +
        `\n\n## Outras perguntas no Google\n${asked.map((q) => `- ${q.question}`).join("\n") || "-"}` +
        `\n\n## Sugestões do Google\n${wheels.map((w) => w.groups.map((g) => g.items.slice(0, 4).join(" | ")).join("\n")).join("\n") || "-"}`;
      const out = await timed(structured<{ ideas: TrendIdea[] }>(
        `${brandContext(brand)}\n\nMaterial real recolhido agora:\n${material}\n\n` +
        "Propõe 6 a 8 ideias de publicação para as redes sociais desta marca a partir deste material. Cada ideia: title (curto), hook (a primeira frase da publicação, na voz da marca, sem travessões), format (Reel, Carrossel, Imagem, Stories), pillar (um dos pilares da marca ou vazio), when (quando publicar, ligado ao pico ou à época, ex.: 'novembro, antes do pico de dezembro'), source (a pesquisa ou pergunta exata do material que a justifica) e why (numa frase). Usa só pesquisas e perguntas que estão no material.",
        { type: "object", additionalProperties: false, required: ["ideas"], properties: { ideas: { type: "array", items: { type: "object", additionalProperties: false, required: ["title", "hook", "format", "pillar", "when", "source", "why"], properties: { title: { type: "string" }, hook: { type: "string" }, format: { type: "string" }, pillar: { type: "string" }, when: { type: "string" }, source: { type: "string" }, why: { type: "string" } } } } } },
      ).catch((e) => { errors.push(`Ideias: ${e instanceof Error ? e.message : "erro"}`); return { ideas: [] as TrendIdea[] }; }), 60_000, { ideas: [] as TrendIdea[] });
      ideas = out.ideas.slice(0, 8);
    }
    const data: TrendsData = { terms, trends, wheels, youtube: youtube.filter((y) => y.items.length), asked, related, ideas, fetched_at: new Date().toISOString(), errors };
    return NextResponse.json(data);
  } catch (e) {
    const { error, status } = apiError(e);
    return NextResponse.json({ error }, { status });
  }
}

export const POST = (req: Request) => withBudget(285_000, () => handlePOST(req));
