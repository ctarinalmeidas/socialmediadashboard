import "server-only";
/**
 * Análise de conteúdo da auditoria da manhã: o modelo vê as imagens e lê as legendas das publicações reais
 * (as da marca acima e abaixo do habitual e as da concorrência em destaque) e diz o que têm em comum
 * em cada dimensão. Método das skills social-media-audit, content-audit e viral-reverse-engineering.
 */
import { see } from "./claude-run";
import { brandContext } from "./brand-context";
import { interactions, type Scored } from "./outliers";
import type { Brand, BrandRec, ContentDim, RivalRead } from "./types";

export const ASPECTS = ["Grafismo", "Gancho", "Copy", "Conteúdo"];
export const DIMS = ["Visual", "Copy", "Tipo de conteúdo", "Informação", "Pilar", "Tom"];

const S = { type: "string" };
const schema = {
  type: "object", additionalProperties: false, required: ["summary", "dims", "rivals", "recs"],
  properties: {
    summary: S,
    dims: { type: "array", items: { type: "object", additionalProperties: false, required: ["dim", "works", "weak", "sector", "post_ids"], properties: { dim: { type: "string", enum: DIMS }, works: S, weak: S, sector: S, post_ids: { type: "array", items: S } } } },
    recs: { type: "array", items: { type: "object", additionalProperties: false, required: ["post_id", "aspect", "seen", "rec"], properties: { post_id: S, aspect: { type: "string", enum: ASPECTS }, seen: S, rec: S } } },
    rivals: { type: "array", items: { type: "object", additionalProperties: false, required: ["post_id", "what", "why", "adapt", "format", "pillar"], properties: { post_id: S, what: S, why: S, adapt: S, format: S, pillar: S } } },
  },
};

const n = (v: number) => Math.round(v).toLocaleString("pt-PT");
const label = (tag: string, s: Scored, name: string) =>
  `[${s.post.id}] ${tag} · ${name} · ${s.post.platform} · ${s.post.posted_at.slice(0, 10)} · ${s.post.media_type} · ${n(interactions(s.post))} interações` +
  `${s.ratio > 0 ? ` · ${s.ratio.toFixed(1).replace(".", ",")}× o habitual da conta` : ""}\nLegenda: "${s.post.caption.slice(0, 700).replace(/\s+/g, " ")}"`;

export async function readContent(brand: Brand, own: { good: Scored[]; weak: Scored[] }, rivals: Scored[], nameOf: (id: string) => string): Promise<{ content: { summary: string; dims: ContentDim[] }; rivals: RivalRead[]; recs: BrandRec[] } | null> {
  if (own.good.length + own.weak.length + rivals.length < 3) return null;
  const items = [
    ...own.good.map((s) => ({ label: label("MARCA, ACIMA DO HABITUAL", s, brand.name), image: s.post.media_url || undefined })),
    ...own.weak.map((s) => ({ label: label("MARCA, ABAIXO DO HABITUAL", s, brand.name), image: s.post.media_url || undefined })),
    ...rivals.map((s) => ({ label: label("CONCORRÊNCIA, EM DESTAQUE", s, nameOf(s.post.competitor_id)), image: s.post.media_url || undefined })),
  ];
  const intro =
    `Analisa o CONTEÚDO destas publicações reais (imagem e legenda de cada uma) para a equipa da marca ${brand.name}.\n\nMARCA\n${brandContext(brand)}\n\n` +
    `Em cada uma destas dimensões, diz o que se repete:\n` +
    `- Visual: fotografia ou grafismo, composição, enquadramento, cores, luz, pessoas, produto, texto sobre a imagem.\n` +
    `- Copy: primeira linha (gancho), comprimento, estrutura, pergunta ou chamada à ação, emojis, hashtags.\n` +
    `- Tipo de conteúdo: receita, bastidores, produto, promoção, educativo, comunidade, sazonal, etc.\n` +
    `- Informação: o que a publicação dá a quem a vê (um passo a passo, um preço, uma história, uma dica).\n` +
    `- Pilar: a que pilar da marca corresponde (${(brand.pillars ?? []).join(", ") || "sem pilares definidos"}).\n` +
    `- Tom: próximo ou institucional, humor, emoção, autoridade.\n` +
    `works = o que têm em comum as da MARCA ACIMA DO HABITUAL; weak = o que têm em comum as da MARCA ABAIXO DO HABITUAL; sector = o que têm em comum as da CONCORRÊNCIA EM DESTAQUE. ` +
    `Cada campo numa frase concreta, com os ids entre parênteses retos; post_ids com os ids citados. Sem grupo com publicações, string vazia. ` +
    `Descreve só o que se vê nas imagens e se lê nas legendas; quando não há imagem, não descrevas o visual dessa publicação. Nada de adjetivos vagos.\n` +
    `summary: 2 frases com a diferença principal entre as que resultam e as que ficam aquém, com ids.\n` +
    `rivals: para cada publicação da CONCORRÊNCIA EM DESTAQUE, post_id, what (o que é, 1 frase), why (porque resultou, 1 frase: o que se vê na imagem ou na legenda que explica o resultado; usar só números que aparecem nos dados desta publicação, nunca inventar números nem médias), ` +
    `adapt (a ideia de conteúdo para a ${brand.name} fazer a sua versão sem copiar: primeira frase curta com a ideia, sem o nome do formato nem datas, específica (o tema, o produto ou a pessoa da marca a mostrar e o gancho concreto, seguindo a estrutura do gancho da concorrência) e apoiada no que já resulta nas publicações da marca acima do habitual listadas em baixo; nada genérico como "mostrar os bastidores", nada rebuscado (sem personificar produtos nem encenações); depois uma ou duas frases com o conteúdo já resolvido: os passos, a resposta ou os erros e a solução, e o que mostrar), format (Imagem única, Carrossel, Reel ou Story) e pillar (um dos pilares da marca).\n` +
    `recs: EXATAMENTE 3 recomendações para a ${brand.name}, cada uma tirada de UMA publicação da MARCA ACIMA DO HABITUAL (post_id dessa publicação; podem repetir-se publicações se houver menos de 3, com aspetos diferentes). ` +
    `aspect = o que explica o resultado nessa publicação: Grafismo (o que se vê na imagem), Gancho (a primeira linha ou o primeiro segundo), Copy (estrutura e escrita da legenda) ou Conteúdo (o tema ou a informação). ` +
    `seen = o que essa publicação fez, numa frase curta e concreta, citando entre aspas as palavras da legenda quando o aspeto é Gancho ou Copy, ou descrevendo o que se vê quando é Grafismo; ` +
    `rec = o que repetir nas próximas publicações, numa frase imperativa e específica para a marca (produto, tema, estrutura). Nada genérico ("publicar com regularidade", "apostar em vídeo"), nenhum número que não esteja nos dados.\n\nPUBLICAÇÕES`;
  const out = await see<{ summary: string; dims: ContentDim[]; rivals: RivalRead[]; recs: BrandRec[] }>(intro, items, schema, { maxTokens: 8000 });
  const ids = new Set(items.map((_, i) => [...own.good, ...own.weak, ...rivals][i].post.id));
  const rivalIds = new Set(rivals.map((r) => r.post.id));
  const goodIds = new Set(own.good.map((r) => r.post.id));
  return {
    content: { summary: out.summary, dims: out.dims.map((d) => ({ ...d, post_ids: (d.post_ids ?? []).filter((id) => ids.has(id)) })) },
    rivals: out.rivals.filter((r) => rivalIds.has(r.post_id)),
    recs: (out.recs ?? []).filter((r) => goodIds.has(r.post_id)).slice(0, 3),
  };
}
