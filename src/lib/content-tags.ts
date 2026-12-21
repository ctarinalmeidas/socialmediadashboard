import "server-only";
/**
 * Etiquetas de conteúdo de cada publicação pública da marca (ver `content-shared.ts`).
 * O modelo vê a imagem (ou a capa do vídeo) e lê a legenda, uma vez por publicação, em lotes de 10.
 * Corre na leitura da manhã (cron das 7h00) e ao abrir a Analítica quando há publicações por ler.
 * Serviço gratuito: Gemini no nível gratuito (ou o Claude, se houver chave).
 */
import { admin } from "./server";
import { contentFormula } from "./content-formula";
import { see } from "./claude-run";
import { brandContext } from "./brand-context";
import { COMPLEXITY, FOCUS, HOOKS, IMAGES, NO_IMAGE, STRUCTURES, TAGS_ID, TONES, TYPES, fullTag, type PostTags, type TagsData } from "./content-shared";
import type { Brand, CompetitorPost } from "./types";

const S = { type: "string" };
const schema = {
  type: "object", additionalProperties: false, required: ["posts"],
  properties: {
    posts: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["id", "subject", "type", "focus", "hook", "angle", "image", "visual", "people", "text", "tone", "structure", "complexity"],
        properties: {
          id: S, subject: S,
          type: { type: "string", enum: [...TYPES] },
          focus: { type: "string", enum: [...FOCUS] },
          hook: { type: "string", enum: [...HOOKS, ""] },
          angle: S, visual: S,
          image: { type: "string", enum: [...IMAGES, NO_IMAGE] },
          people: { type: "boolean" }, text: { type: "boolean" },
          tone: { type: "string", enum: [...TONES] },
          structure: { type: "string", enum: [...STRUCTURES] },
          complexity: { type: "string", enum: [...COMPLEXITY] },
        },
      },
    },
  },
};

const BATCH = 10;
const clean = (s: string) => s.replace(/\s+/g, " ").replace(/[.;:]+$/, "").trim().slice(0, 40);

/** Lê as publicações ainda sem etiquetas (as mais recentes primeiro). Devolve as etiquetas novas e a lista de assuntos. */
export async function tagPosts(brand: Brand, posts: CompetitorPost[], subjects: string[], max = 40): Promise<{ tags: Record<string, PostTags>; subjects: string[] }> {
  const out: Record<string, PostTags> = {};
  const list = [...subjects];
  for (let i = 0; i < Math.min(posts.length, max); i += BATCH) {
    const batch = posts.slice(i, Math.min(i + BATCH, max));
    const intro =
      `Classifica o CONTEÚDO de cada publicação real da marca ${brand.name} (vês a imagem ou a capa do vídeo e lês a legenda).\n\nMARCA\n${brandContext(brand)}\n\n` +
      `Para cada publicação:\n` +
      `- subject: o assunto concreto de que a publicação fala, em 1 a 4 palavras: o produto, a gama ou coleção, o serviço, a época ou o tema ` +
      `(por exemplo o nome de uma gama da marca, "Natal", "Verão", "Equipa"). ` +
      `Usa SEMPRE um destes assuntos se algum servir, escrito tal e qual: ${list.length ? list.map((s) => `"${s}"`).join(", ") : "(ainda nenhum)"}. ` +
      `Só cria um assunto novo se nenhum servir${list.length >= 10 ? " (já há 10: junta ao mais próximo)" : ""}; mantém-no largo o suficiente para voltar a servir noutras publicações (nunca um assunto de uma só publicação, nunca o nome da marca nem o formato).\n` +
      `- type: o tipo de publicação (o que ela é).\n` +
      `- focus: o que a mensagem (legenda e texto da imagem) põe à frente.\n` +
      `- hook: como a publicação abre (a primeira linha da legenda ou, se houver, o texto da capa). Sem legenda nem texto, "".\n` +
      `- angle: numa frase curta (até 90 caracteres), o que esta publicação concretamente mostra ou diz, com o pormenor que a distingue das outras ` +
      `(o produto, o momento, a pessoa, o dado ou a história concreta). Nada de rótulos genéricos como "bastidores" ou "produto em destaque".\n` +
      `- image: o que a imagem mostra de facto. Se a publicação diz "(sem imagem disponível)", image = "${NO_IMAGE}".\n` +
      `- visual: o que se vê na imagem, em concreto (até 80 caracteres): o plano (perto, de cima, ao longe), os objetos, as pessoas e o cenário. Sem imagem, "".\n` +
      `- people: aparecem pessoas (ou partes, como mãos) na imagem. text: há texto escrito por cima da imagem. Sem imagem, ambos false.\n` +
      `- tone: o tom da legenda.\n` +
      `- structure: como a informação está organizada no texto (legenda e texto da imagem juntos).\n` +
      `- complexity: quanta informação a publicação dá (conta os factos, dados, passos ou pormenores distintos).\n` +
      `Descreve só o que se vê e se lê. Usa os ids dados.\n\nPUBLICAÇÕES`;
    const items = batch.map((p) => ({
      label: `[${p.id}] ${p.platform} · ${p.media_type} · ${p.posted_at.slice(0, 10)}\nLegenda: "${p.caption.slice(0, 600).replace(/\s+/g, " ") || "(sem legenda)"}"`,
      image: p.media_url || undefined,
    }));
    let r: { posts: (PostTags & { id: string })[] };
    try { r = await see(intro, items, schema, { maxTokens: 7000 }); }
    catch (e) { if (Object.keys(out).length) break; throw e; }
    const ids = new Set(batch.map((p) => p.id));
    for (const t of r.posts ?? []) {
      if (!ids.has(t.id) || !(TYPES as readonly string[]).includes(t.type) || !(FOCUS as readonly string[]).includes(t.focus)) continue;
      const image = [...IMAGES, NO_IMAGE].includes(t.image as never) ? t.image : NO_IMAGE;
      let subject = clean(t.subject || "");
      if (!subject || subject.toLowerCase() === brand.name.toLowerCase()) continue;
      const same = list.find((s) => s.toLowerCase() === subject.toLowerCase());
      if (same) subject = same; else list.push(subject);
      const hook = (HOOKS as readonly string[]).includes(t.hook ?? "") ? t.hook : "";
      const short = (x: string | undefined, max: number) => (x ?? "").replace(/\s+/g, " ").trim().slice(0, max);
      out[t.id] = {
        subject, type: t.type, focus: t.focus, image, people: image !== NO_IMAGE && !!t.people, text: image !== NO_IMAGE && !!t.text,
        hook, angle: short(t.angle, 120), visual: image === NO_IMAGE ? "" : short(t.visual, 100),
        tone: (TONES as readonly string[]).includes(t.tone ?? "") ? t.tone : "",
        structure: (STRUCTURES as readonly string[]).includes(t.structure ?? "") ? t.structure : "",
        complexity: (COMPLEXITY as readonly string[]).includes(t.complexity ?? "") ? t.complexity : "",
      };
    }
  }
  return { tags: out, subjects: list };
}

/** Refaz a estrutura que funciona e guarda-a em `brands.strat.contentFormula` (lê o `strat` de novo para não apagar outras escritas). */
async function saveFormula(brandId: string, posts: CompetitorPost[], tags: TagsData) {
  const formula = contentFormula(posts, tags);
  if (!formula) return;
  const sb = admin();
  const { data: b } = await sb.from("brands").select("strat").eq("id", brandId).maybeSingle();
  const strat = (b?.strat ?? {}) as NonNullable<Brand["strat"]>;
  await sb.from("brands").update({ strat: { ...strat, contentFormula: formula } }).eq("id", brandId);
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
  let data = prev;
  let added = 0;
  if (todo.length) {
    const r = await tagPosts(brand as Brand, todo, prev.subjects, max);
    added = Object.keys(r.tags).length;
    if (added) {
      const at = new Date().toISOString();
      data = { tags: { ...prev.tags, ...r.tags }, subjects: r.subjects, at };
      await sb.from("insights").upsert({ id: TAGS_ID(brandId), brand_id: brandId, kind: "tags", data, sources: [], created_at: at });
    }
  }
  await saveFormula(brandId, (rows ?? []) as CompetitorPost[], data);
  return { added, left: Math.max(0, todo.length - added) };
}
