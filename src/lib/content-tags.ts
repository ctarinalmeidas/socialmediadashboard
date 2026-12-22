import "server-only";
/**
 * Etiquetas de conteúdo de cada publicação pública da marca (ver `content-shared.ts`).
 * O modelo vê a imagem (ou a capa do vídeo) e lê a legenda, uma vez por publicação, em lotes de 10.
 * Corre na leitura da manhã (cron das 7h00) e ao abrir a Analítica quando há publicações por ler.
 * Serviço gratuito: Gemini no nível gratuito (ou o Claude, se houver chave).
 */
import { admin } from "./server";
import { see } from "./claude-run";
import { secondsLeft } from "./apify";
import { brandContext } from "./brand-context";
import { DEF, GOALS, HOOKS, IMAGES, NO_IMAGE, TAGS_ID, fullTag, type PostTags, type TagsData } from "./content-shared";
import type { Brand, CompetitorPost } from "./types";

const S = { type: "string" };
const schema = {
  type: "object", additionalProperties: false, required: ["posts"],
  properties: {
    posts: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["id", "subject", "goal", "hook", "angle", "image", "visual", "people", "text"],
        properties: {
          id: S, subject: S,
          goal: { type: "string", enum: [...GOALS] },
          hook: { type: "string", enum: [...HOOKS, ""] },
          angle: S, visual: S,
          image: { type: "string", enum: [...IMAGES, NO_IMAGE] },
          people: { type: "boolean" }, text: { type: "boolean" },
        },
      },
    },
  },
};

const defs = (l: readonly string[]) => l.map((x) => `"${x}" (${DEF[x]})`).join("; ");
const BATCH = 10;
const clean = (s: string) => s.replace(/\s+/g, " ").replace(/[.;:]+$/, "").trim().slice(0, 40);

/** Lê as publicações ainda sem etiquetas (as mais recentes primeiro). Devolve as etiquetas novas e a lista de assuntos. */
export async function tagPosts(brand: Brand, posts: CompetitorPost[], subjects: string[], max = 40, rivals = false): Promise<{ tags: Record<string, PostTags>; subjects: string[] }> {
  const out: Record<string, PostTags> = {};
  const list = [...subjects];
  for (let i = 0; i < Math.min(posts.length, max); i += BATCH) {
    // Sem tempo para mais um lote: guarda o que já leu; o resto fica para a próxima leitura.
    if (i > 0 && secondsLeft() < 60) break;
    const batch = posts.slice(i, Math.min(i + BATCH, max));
    const intro =
      (rivals
        ? `Classifica o CONTEÚDO de cada publicação real de CONCORRENTES da marca ${brand.name} (vês a imagem ou a capa do vídeo e lês a legenda). ` +
          `Os temas usam a lista da marca abaixo, para se poderem comparar: um produto equivalente do concorrente fica com o tema da marca.\n\nMARCA\n${brandContext(brand)}\n\n`
        : `Classifica o CONTEÚDO de cada publicação real da marca ${brand.name} (vês a imagem ou a capa do vídeo e lês a legenda).\n\nMARCA\n${brandContext(brand)}\n\n`) +
      `Responde a quatro perguntas diferentes, sem repetir a mesma ideia em duas delas:\n` +
      `- subject (Tema, de que fala): o produto, a gama, o ingrediente ou o serviço de que a publicação fala, em 1 a 4 palavras ` +
      `(por exemplo o nome de uma gama da marca). NUNCA uma época ou data, pessoas, bastidores, promoções nem o tipo de publicação: isso responde-se no objetivo e na imagem. ` +
      `Usa SEMPRE um destes temas se algum servir, escrito tal e qual: ${list.length ? list.map((s) => `"${s}"`).join(", ") : "(ainda nenhum)"}. ` +
      `Só cria um tema novo se nenhum servir${list.length >= 10 ? " (já há 10: junta ao mais próximo)" : ""}; mantém-no largo o suficiente para voltar a servir noutras publicações (nunca um tema de uma só publicação, nunca o nome da marca nem o formato). ` +
      `Se a publicação não fala de nenhum produto, usa a gama principal da marca.\n` +
      `- goal (Objetivo, para que serve a quem a vê), um de: ${defs(GOALS)}.\n` +
      `- hook (Abertura, a forma da primeira linha da legenda ou do texto da capa), um de: ${defs(HOOKS)}. Sem legenda nem texto, "".\n` +
      `- angle: numa frase curta (até 90 caracteres), o que esta publicação concretamente mostra ou diz, com o pormenor que a distingue das outras ` +
      `(o produto, o momento, a pessoa, o dado ou a história concreta). Nada de rótulos genéricos como "bastidores" ou "produto em destaque".\n` +
      `- image (o que se vê), um de: ${defs(IMAGES)}. Se a publicação diz "(sem imagem disponível)", image = "${NO_IMAGE}".\n` +
      `- visual: o que se vê na imagem, em concreto (até 80 caracteres): o plano (perto, de cima, ao longe), os objetos, as pessoas e o cenário. Sem imagem, "".\n` +
      `- people: aparecem pessoas (ou partes, como mãos) na imagem. text: há texto escrito por cima da imagem. Sem imagem, ambos false.\n` +
      `Descreve só o que se vê e se lê. Usa os ids dados.\n\nPUBLICAÇÕES`;
    const items = batch.map((p) => ({
      label: `[${p.id}] ${p.platform} · ${p.media_type} · ${p.posted_at.slice(0, 10)}\nLegenda: "${p.caption.slice(0, 600).replace(/\s+/g, " ") || "(sem legenda)"}"`,
      image: p.media_url || undefined,
    }));
    let r: { posts: (PostTags & { id: string })[] };
    try { r = await see(intro, items, schema, { light: true, maxTokens: 7000 }); }
    catch (e) { if (Object.keys(out).length) break; throw e; }
    const ids = new Set(batch.map((p) => p.id));
    for (const t of r.posts ?? []) {
      if (!ids.has(t.id) || !(GOALS as readonly string[]).includes(t.goal ?? "")) continue;
      const image = [...IMAGES, NO_IMAGE].includes(t.image as never) ? t.image : NO_IMAGE;
      let subject = clean(t.subject || "");
      if (!subject || subject.toLowerCase() === brand.name.toLowerCase()) continue;
      const same = list.find((s) => s.toLowerCase() === subject.toLowerCase());
      if (same) subject = same; else list.push(subject);
      const hook = (HOOKS as readonly string[]).includes(t.hook ?? "") ? t.hook : "";
      const short = (x: string | undefined, max: number) => (x ?? "").replace(/\s+/g, " ").trim().slice(0, max);
      out[t.id] = {
        v: 2, subject, goal: t.goal, image, people: image !== NO_IMAGE && !!t.people, text: image !== NO_IMAGE && !!t.text,
        hook, angle: short(t.angle, 120), visual: image === NO_IMAGE ? "" : short(t.visual, 100),
      };
    }
  }
  return { tags: out, subjects: list };
}

/** Lê as publicações por etiquetar da marca (últimos 180 dias) e guarda tudo numa só linha de `insights`. */
export async function tagBrand(brandId: string, max = 40): Promise<{ added: number; left: number }> {
  const sb = admin();
  const { data: brand } = await sb.from("brands").select("*").eq("id", brandId).maybeSingle();
  if (!brand) throw new Error("Marca não encontrada.");
  const since = new Date(Date.now() - 180 * 86400000).toISOString();
  const [{ data: rows }, { data: saved }] = await Promise.all([
    sb.from("competitor_posts").select("*").eq("competitor_id", `self-${brandId}`).gte("posted_at", since).order("posted_at", { ascending: false }).limit(300),
    sb.from("insights").select("data").eq("id", TAGS_ID(brandId)).maybeSingle(),
  ]);
  const prev = (saved?.data as TagsData | undefined) ?? { tags: {}, subjects: [], at: "" };
  // as leituras antigas (sem gancho, ângulo e imagem em concreto) voltam a ser lidas uma vez
  const todo = ((rows ?? []) as CompetitorPost[]).filter((p) => !fullTag(prev.tags[p.id]) && (p.caption || p.media_url));
  if (!todo.length) return { added: 0, left: 0 };
  // os temas só valem das leituras novas (as antigas misturavam épocas, pessoas e bastidores)
  const fresh = new Set(Object.values(prev.tags).filter((t) => t.v === 2).map((t) => t.subject));
  const r = await tagPosts(brand as Brand, todo, prev.subjects.filter((x) => fresh.has(x)), max);
  const added = Object.keys(r.tags).length;
  if (added) {
    const at = new Date().toISOString();
    const data: TagsData = { tags: { ...prev.tags, ...r.tags }, subjects: [...new Set(r.subjects)], at };
    await sb.from("insights").upsert({ id: TAGS_ID(brandId), brand_id: brandId, kind: "tags", data, sources: [], created_at: at });
  }
  return { added, left: Math.max(0, todo.length - added) };
}

/** Id da linha com as etiquetas das publicações dos concorrentes de uma marca. */
export const RIVAL_TAGS_ID = (brandId: string) => `tags-rivals-${brandId}`;

/**
 * Lê o conteúdo das publicações dos concorrentes acompanhados (últimos 60 dias), com a lista de temas da marca,
 * para as Recomendações de Concorrentes compararem o conteúdo (Cat, 21/12 14:55). Guarda em `insights` `tags-rivals-<marca>`.
 */
export async function tagRivals(brandId: string, max = 30): Promise<{ added: number; left: number }> {
  const sb = admin();
  const { data: brand } = await sb.from("brands").select("*").eq("id", brandId).maybeSingle();
  if (!brand) throw new Error("Marca não encontrada.");
  const since = new Date(Date.now() - 60 * 86400000).toISOString();
  const [{ data: comps }, { data: rows }, { data: saved }, { data: own }] = await Promise.all([
    sb.from("competitors").select("id, kind").eq("brand_id", brandId).eq("kind", "concorrente"),
    sb.from("competitor_posts").select("*").eq("brand_id", brandId).neq("competitor_id", `self-${brandId}`).gte("posted_at", since).order("posted_at", { ascending: false }).limit(400),
    sb.from("insights").select("data").eq("id", RIVAL_TAGS_ID(brandId)).maybeSingle(),
    sb.from("insights").select("data").eq("id", TAGS_ID(brandId)).maybeSingle(),
  ]);
  const ids = new Set((comps ?? []).map((c) => c.id as string));
  const prev = (saved?.data as TagsData | undefined) ?? { tags: {}, subjects: [], at: "" };
  const todo = ((rows ?? []) as CompetitorPost[]).filter((p) => ids.has(p.competitor_id) && !fullTag(prev.tags[p.id]) && (p.caption || p.media_url));
  if (!todo.length) return { added: 0, left: 0 };
  const brandSubjects = ((own?.data as TagsData | undefined)?.subjects ?? []);
  const r = await tagPosts(brand as Brand, todo, [...new Set([...brandSubjects, ...prev.subjects])], max, true);
  const added = Object.keys(r.tags).length;
  if (added) {
    const at = new Date().toISOString();
    const data: TagsData = { tags: { ...prev.tags, ...r.tags }, subjects: [...new Set(r.subjects)], at };
    await sb.from("insights").upsert({ id: RIVAL_TAGS_ID(brandId), brand_id: brandId, kind: "tags", data, sources: [], created_at: at });
  }
  return { added, left: Math.max(0, todo.length - added) };
}
