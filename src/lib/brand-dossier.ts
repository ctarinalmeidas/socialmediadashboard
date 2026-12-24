/**
 * Marca: tudo o que o painel sabe sobre a marca, numa só página pesquisável (Cat, 23/12). Só junta o que a auditoria e as recolhas já
 * guardaram, com a origem e a data de cada secção; não propõe nada (as propostas estão na Estratégia e no Brainstorm de Ideias).
 */
import { commentsOf } from "./feedback-shared";
import { aboutBrand } from "./feedback-fit-shared";
import type { AuditAreaId, Brand, CompetitorPost, Insight, Post } from "./types";
import { copyProfile, captionRange, tagsIn, withoutTags } from "./copy-profile";
import { toneWord } from "./builder";
import { FORMAT_PT } from "./competitive";
import { firstLine, normTag, tagValue, TAGS_ID, type TagsData } from "./content-shared";
import { activeKw, TIER_LABEL, type KwTier } from "./keywords-shared";
import { scorePosts } from "./outliers";
import { priceLine, productPrefs, PRODUCTS_ID, shownProducts, type ProductsData } from "./products-shared";
import { stratOf } from "./strategy";
import { piecesOf, sureCovers, voiceData, voicePosts } from "./voice-shared";

export interface DossierLine { label: string; text: string; url?: string }
export interface DossierSection { id: string; title: string; source: string; lines: DossierLine[]; href?: string; hrefLabel?: string }
export interface DossierDb { posts: Post[]; competitor_posts: CompetitorPost[]; insights: Insight[] }

export const AUDIT_AREA: Record<AuditAreaId, string> = { perfil: "Perfil e biografia", voz: "Tom de voz", publico: "Público", pilares: "Temas", formatos: "Formatos e canais", conversao: "Conversão" };
const KIND: Record<string, string> = { duvida: "Dúvida", objecao: "Objeção", pedido: "Pedido", elogio: "Elogio", queixa: "Queixa" };
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("pt-PT") : "");
const n0 = (n: number) => Math.round(n).toLocaleString("pt-PT");
const x1 = (n: number) => `${n.toLocaleString("pt-PT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}×`;
const join = (l: (string | undefined | false)[], by = " · ") => l.filter(Boolean).join(by);

export function brandDossier(brand: Brand, db: DossierDb, today: string): DossierSection[] {
  const st = stratOf(brand), a = st.audit, out: DossierSection[] = [];
  const add = (s: DossierSection) => { const lines = s.lines.filter((l) => l.text.trim()); if (lines.length) out.push({ ...s, lines }); };

  if (a) add({
    id: "diagnostico", title: "Diagnóstico", source: join(["Auditoria", day(st.auditAt)], " de "), lines: [
      { label: "Como se apresenta", text: a.oneLiner }, { label: "O que oferece", text: a.offer.join("; ") },
      ...a.areas.flatMap((x) => [
        { label: AUDIT_AREA[x.area] ?? x.area, text: x.verdict },
        { label: "Funciona", text: x.works.join("; ") }, { label: "Não funciona", text: x.fails.join("; ") },
        ...x.evidence.map((e) => ({ label: "Citação", text: `“${e.text}” (${/^https?:/.test(e.source) ? "site" : e.source})` })),
      ]),
      ...(a.goals ?? []).map((g) => ({ label: "Objetivo observado", text: join([g.goal, g.evidence], ". ") })),
    ],
  });

  const data = db.insights.find((i) => i.id === PRODUCTS_ID(brand.id))?.data as unknown as ProductsData | undefined;
  const products = shownProducts(data, productPrefs(brand)).filter((p) => !p.gone);
  const catalog = st.catalog;
  add({
    id: "produtos", title: "Produtos e serviços", href: "/marca?tab=produtos", hrefLabel: "Abrir catálogo",
    source: products.length ? join([`Site, ${products.length} registos`, day(data?.at)]) : catalog ? join([`Site, ${catalog.items.length} registos`, day(catalog.at)]) : "Site",
    lines: products.length
      ? products.map((p) => ({ label: p.name, url: p.url, text: join([p.group, priceLine(p, data!.at, today), p.text || p.detail?.description || p.short, p.detail?.composition && `${p.detail.label}: ${p.detail.composition}`, p.detail?.use && `Utilização: ${p.detail.use}`, ...(p.detail?.features ?? []).map((f) => `${f.k}: ${f.v}`)]) || "Não indicado no site" }))
      : (catalog?.items ?? []).map((p) => ({ label: p.name, text: join([p.group, priceLine(p, catalog!.at, today), p.description, p.composition, p.use, p.features]) || "Não indicado no site" })),
  });

  const said = commentsOf(db.insights, brand.id);
  add({
    id: "publico", title: "Público", source: "Comentários, site e auditoria", href: "/estrategia?passo=publico", hrefLabel: "Abrir segmentos", lines: [
      ...(brand.personas ?? []).filter((p) => p.name).map((p) => ({ label: p.name, text: join([p.age, p.description, p.job && `Quer conseguir: ${p.job}`, p.needs && `Deseja: ${p.needs}`, p.pains && `Dificuldades: ${p.pains}`, p.objections && `Hesitações: ${p.objections}`, p.channels && `Onde está: ${p.channels}`]) })),
      ...(a?.audience ?? []).map((q) => ({ label: q.confirmed ? "Segmento confirmado" : "Segmento por confirmar", text: join([q.segment, q.evidence && `${q.evidence} (${q.source})`], ". ") })),
      ...[...(brand.signals ?? [])].sort((x, y) => y.count - x.count).map((s) => ({ label: KIND[s.kind] ?? "Comentário", text: join([`“${s.text}”`, s.source, s.count > 1 && `${s.count} vezes`]) })),
      ...(said?.places ?? []).map((p) => ({ label: "Google", url: p.url, text: join([p.name, !!p.rating && `${p.rating.toLocaleString("pt-PT")} de 5`, !!p.count && `${p.count} avaliações`]) })),
      ...aboutBrand(db.insights, brand).slice(0, 200).map((c) => ({ label: join([c.platform === "Google" ? "Avaliação do Google" : `Comentário no ${c.platform}`, !!c.stars && `${c.stars} de 5`, c.date && day(c.date)]), url: c.post_url || undefined, text: `“${c.text}”` })),
    ],
  });

  const mine = st.voice?.measured?.find((m) => m.kind === "marca")?.axes ?? (a?.voicePosts?.length === 4 ? a.voicePosts : null), site = a?.voiceSite?.length === 4 ? a.voiceSite : null;
  const cp = copyProfile(brand, db.posts, db.competitor_posts, today);
  const heard = voiceData(db.insights, brand.id);
  const tones = (v: number[]) => v.map((n, i) => toneWord(i, n)).join(", ");
  add({
    id: "voz", title: "Tom de voz", source: join(["Site e legendas publicadas", cp ? `${cp.n} legendas` : ""]), lines: [
      { label: "Nas publicações", text: mine ? tones(mine) : "" }, { label: "No site", text: site ? tones(site) : "" },
      ...(a?.voiceTraits ?? []).map((t) => ({ label: t.trait, text: `“${t.quote}”` })),
      ...(brand.voice_traits ?? []).filter((t) => t.trait && !(a?.voiceTraits ?? []).some((x) => x.trait === t.trait)).map((t) => ({ label: t.trait, text: join([t.description, t.example && `“${t.example}”`]) })),
      ...(heard?.book?.families ?? []).map((f) => ({ label: f.name, text: join([f.when, `Texto da peça: ${f.cover}`, `Legenda: ${f.caption}`], " ") })),
      { label: "Assinaturas", text: (heard?.book?.signatures ?? []).map((s) => `“${s}”`).join("; ") },
      ...(heard?.book?.habits ?? []).map((h) => ({ label: "Como escreve", text: h })), ...(heard?.book?.avoid ?? []).map((h) => ({ label: "Nunca faz", text: h })),
      { label: "Palavras a usar", text: brand.words_use }, { label: "Palavras a evitar", text: brand.words_avoid },
      ...(cp ? [
        { label: "Tamanho habitual", text: `${captionRange(cp).join(" a ")} caracteres, em ${cp.paragraphs} ${cp.paragraphs === 1 ? "parágrafo" : "parágrafos"}` },
        { label: "Emojis", text: cp.emoji ? `Em ${Math.round(cp.emoji * 100)}% das legendas` : "Sem emojis nas legendas" }, { label: "Hashtags", text: `${cp.tags} por legenda` },
        { label: "Tratamento", text: cp.address === "tu" ? "Por tu" : cp.address === "voce" ? "Por você" : "" }, { label: "Chamadas à ação", text: cp.ctas.map((c) => `“${c}”`).join("; ") },
      ] : []),
    ],
  });

  // Os textos tal como foram publicados: é daqui que sai o tom de todas as recomendações (Cat, 24/12).
  const published = voicePosts(db.competitor_posts, brand.id), url = new Map(published.map((p) => [p.id, p.url]));
  const texts = piecesOf(published, sureCovers(heard));
  add({
    id: "textos", title: "Textos publicados", source: `${texts.length} publicações, sem alterações`, lines: texts.flatMap((p) => [
      { label: `${p.platform}, ${day(p.date)}`, text: p.cover ? `Na peça:\n${p.cover}` : "", url: url.get(p.id) || undefined },
      { label: p.cover ? "Legenda" : `${p.platform}, ${day(p.date)}`, text: p.caption, url: p.cover ? undefined : url.get(p.id) || undefined },
    ]),
  });

  const own = scorePosts(db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}`));
  if (own.length) {
    const tags = (db.insights.find((i) => i.id === TAGS_ID(brand.id))?.data as unknown as TagsData | undefined)?.tags ?? {};
    const share = (l: string[]) => { const c = new Map<string, number>(); l.filter(Boolean).forEach((v) => c.set(v, (c.get(v) ?? 0) + 1)); const t = [...c.values()].reduce((x, y) => x + y, 0); return [...c].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, n]) => `${k} ${Math.round((n / t) * 100)}%`).join(", "); };
    const dates = own.map((s) => s.post.posted_at).sort(), ranked = own.filter((s) => s.ratio > 0).sort((x, y) => y.ratio - x.ratio);
    const read = own.map((s) => tags[s.post.id]).filter(Boolean).map(normTag);
    const hash = new Map<string, number>(); own.forEach((s) => tagsIn(s.post.caption).forEach((t) => hash.set(t, (hash.get(t) ?? 0) + 1)));
    const line = (label: string) => (s: (typeof own)[number]) => ({ label, url: s.post.url || undefined, text: join([firstLine(withoutTags(s.post.caption)) || "Sem legenda", tags[s.post.id]?.angle, `${s.post.platform}, ${day(s.post.posted_at)}`, `${n0(s.total)} interações, ${x1(s.ratio)} o habitual`]) });
    add({
      id: "conteudo", title: "Conteúdo publicado", source: `${own.length} publicações, ${day(dates[0])} a ${day(dates[dates.length - 1])}`, href: "/analitica", hrefLabel: "Abrir a Analítica", lines: [
        { label: "Redes", text: share(own.map((s) => s.post.platform)) }, { label: "Formatos", text: share(own.map((s) => (s.post.platform === "TikTok" ? "Vídeo" : FORMAT_PT[s.post.media_type] ?? s.post.media_type))) },
        { label: "Temas", text: share(read.map((t) => tagValue(t, "subject"))) }, { label: "Objetivos", text: share(read.map((t) => tagValue(t, "goal"))) },
        { label: "Aberturas", text: share(read.map((t) => tagValue(t, "hook"))) }, { label: "Imagens", text: share(read.map((t) => tagValue(t, "image"))) },
        { label: "Hashtags mais usadas", text: [...hash].sort((x, y) => y[1] - x[1]).slice(0, 15).map(([t, n]) => `${t} (${n})`).join(", ") },
        ...ranked.slice(0, 5).map(line("Acima do habitual")), ...(ranked.length >= 8 ? ranked.slice(-3).reverse().map(line("Abaixo do habitual")) : []),
      ],
    });
  }

  const k = st.siteKnowledge;
  add({
    id: "site", title: "História e site", source: k ? join([`Site, ${k.sources.length} ${k.sources.length === 1 ? "página" : "páginas"}`, day(k.at)]) : "Site",
    lines: [{ label: "Numa frase", text: brand.profile?.oneLiner ?? "" }, ...(k?.facts ?? []).map((f) => ({ label: f.area, text: f.text, url: f.url })), ...(brand.profile?.proof ?? []).map((p) => ({ label: "Prova", text: p }))],
  });
  return out;
}

/** Palavras-chave ativas por nível, só para a cópia em texto (na página, editam-se). */
const keywordLines = (brand: Brand): DossierLine[] => (["nucleo", "nicho", "contexto"] as KwTier[]).map((t) => ({ label: TIER_LABEL[t], text: activeKw(brand, [t]).join(", ") }));

/** Tudo em texto simples, para copiar. `identity` são os campos da ficha, que a página mostra editáveis. */
export function dossierText(brand: Brand, sections: DossierSection[], identity: DossierLine[], today: string): string {
  const all = [
    { title: "Identidade", source: "Ficha da marca", lines: identity }, ...sections,
    { title: "Palavras-chave", source: "Site, redes e pesquisa", lines: keywordLines(brand) },
    { title: "Ligações", source: "Ficha da marca", lines: Object.entries(brand.links).filter(([, v]) => v).map(([l, v]) => ({ label: l, text: String(v) })) },
    { title: "Notas do cliente", source: "Equipa", lines: [{ label: "Notas", text: brand.notes }] },
  ].map((s) => ({ ...s, lines: s.lines.filter((l) => l.text.trim()) })).filter((s) => s.lines.length);
  return [`${brand.name}: informação da marca`, `Copiado a ${day(`${today}T12:00:00Z`)}`, ...all.map((s) => `\n## ${s.title} (${s.source})\n${s.lines.map((l) => `- ${l.label}: ${l.text}`).join("\n")}`)].join("\n");
}
