import "server-only";
/**
 * Leitura da manhã (panorama): parte das publicações públicas já recolhidas pela atualização das 6h00
 * e escreve, para a Visão geral, o que está a resultar no setor (só outras marcas), o que funciona e o que
 * não funciona na marca, uma proposta e ideias para as próximas publicações. Os números vêm sempre dos dados.
 */
import { admin } from "./server";
import { apifyReady, tiktokTrends, secondsLeft } from "./apify";
import { brandContext } from "./brand-context";
import { research, structured, urlsIn } from "./claude-run";
import { interactions, scorePosts } from "./outliers";
import { readContent } from "./content-read";
import { tagBrand, tagRivals } from "./content-tags";
import { summarise } from "./panorama-data";
import { syncBrand } from "./social-sync";
import { radarForBrand } from "./radar";
import { radarWindow, type RadarData } from "./radar-shared";
import { brandWorks, diagnosis, sectorHeat, times } from "./overview";
import { planFacts, type Fact } from "./plan-facts";
import { brandNets, onBrandNet } from "./brand-nets";
import { brandFacts, checkRecs, recPrompt, recSchema, type PostRec } from "./post-recs";
import { inVoice, loadVoice } from "./voice";
import type { Brand, Competitor, CompetitorPost, Idea, Insight, PanoramaData, Post, Stat } from "./types";

const fmtN = (v: number | null) => (v == null ? "sem dado" : Math.round(v).toLocaleString("pt-PT"));
const line = (p: CompetitorPost, name: string) =>
  `[${p.id}] ${name} · ${p.platform} · ${p.posted_at.slice(0, 10)} · ${p.media_type} · ${fmtN(p.likes)} gostos, ${fmtN(p.comments)} comentários${p.views != null ? `, ${fmtN(p.views)} visualizações` : ""}${p.shares != null ? `, ${fmtN(p.shares)} partilhas` : ""} · "${p.caption.slice(0, 220).replace(/\s+/g, " ")}"`;

const item = { type: "object", additionalProperties: false, required: ["title", "detail", "basis", "post_ids", "source"], properties: { title: { type: "string" }, detail: { type: "string" }, basis: { type: "string" }, post_ids: { type: "array", items: { type: "string" } }, source: { type: "string" } } };
const schema = {
  type: "object", additionalProperties: false,
  required: ["summary", "sector", "working", "not_working", "outliers", "trends", "ideas", "proposal"],
  properties: {
    summary: { type: "string" }, working: { type: "array", items: item }, not_working: { type: "array", items: item },
    outliers: { type: "array", items: item }, trends: { type: "array", items: item }, ideas: { type: "array", items: item },
    sector: { type: "string" },
    proposal: { type: "object", additionalProperties: false, required: ["title", "detail", "basis"], properties: { title: { type: "string" }, detail: { type: "string" }, basis: { type: "string" } } },
  },
};

export async function buildPanorama(brandId: string, opts: { sync?: boolean } = {}): Promise<{ notes: string[] }> {
  const sb = admin();
  const { data: brand } = await sb.from("brands").select("*").eq("id", brandId).maybeSingle();
  if (!brand) throw new Error("Marca não encontrada.");
  const b = brand as Brand;
  const notes: string[] = [];
  if (opts.sync && apifyReady) {
    const r = await syncBrand(brandId).catch((e) => ({ errors: [e instanceof Error ? e.message : "erro"] }));
    if (r.errors.length) notes.push(...r.errors);
  } else if (!apifyReady) notes.push("Sem APIFY_TOKEN: só foram usados os dados já guardados.");

  const { data: radarRows } = await sb.from("insights").select("data, created_at").eq("brand_id", brandId).eq("kind", "radar").gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString()).order("created_at", { ascending: false }).limit(30);
  const merged = radarWindow(radarRows ?? []);
  const radarRow = merged ? { data: merged, created_at: radarRows![0].created_at as string } : null;
  const radar: RadarData | null = merged ?? null;
  const [{ data: comps }, { data: posts }, { data: cal }, { data: stats }, trends] = await Promise.all([
    sb.from("competitors").select("*").eq("brand_id", brandId),
    sb.from("competitor_posts").select("*").eq("brand_id", brandId).order("posted_at", { ascending: false }).limit(800),
    sb.from("posts").select("*").eq("brand_id", brandId),
    sb.from("stats").select("*").eq("brand_id", brandId).order("date", { ascending: false }).limit(1000),
    !radar && apifyReady && secondsLeft() > 150 ? tiktokTrends(b.country || "PT").catch(() => []) : Promise.resolve([]),
  ]);
  const accounts = (comps ?? []) as Competitor[];
  const all = (posts ?? []) as CompetitorPost[];
  const nameOf = (id: string) => accounts.find((c) => c.id === id)?.name ?? "?";
  const { rows, recent } = summarise(accounts, all);
  const own = recent.filter((p) => p.competitor_id === `self-${brandId}`).sort((x, y) => interactions(y) - interactions(x));
  const heat = sectorHeat(accounts, all, brandId);
  const works = brandWorks(b, { competitors: accounts, competitor_posts: all, posts: (cal ?? []) as Post[] });
  const diag = diagnosis(b, { posts: (cal ?? []) as Post[], competitor_posts: all, stats: (stats ?? []) as Stat[] }, new Date().toISOString().slice(0, 10));
  const pctS = (v: number | null) => (v === null || !isFinite(v) ? "sem comparação" : `${v > 0 ? "+" : ""}${Math.round(v)}%`);

  const data =
    `CONTAS (últimos 30 dias, dados públicos)\n` +
    (rows.map((r) => `- ${r.kind === "marca" ? "[MARCA] " : ""}${r.name} · ${r.platform} · ${fmtN(r.followers)} seguidores · ${r.posts} publicações · média ${fmtN(r.avgInteractions)} interações${r.rate != null ? ` · ${r.rate.toFixed(2)}% por seguidor` : ""}`).join("\n") || "Sem dados de contas.") +
    `\n\nANALÍTICA DA MARCA (30 dias face aos 30 anteriores)\n${diag.kpis.map((k) => `- ${k.label}: ${k.value === null ? "sem dado" : k.pct ? `${k.value.toFixed(2)}%` : fmtN(k.value)} (${pctS(k.chg)})`).join("\n")}\nLeituras da Analítica: ${[...diag.lines.well, ...diag.lines.bad].join(" ") || "sem leituras"}` +
    `\n\nNA MARCA: GRUPOS FACE À MEDIANA DA CONTA (60 dias, ${works.posts} publicações)\nFunciona: ${works.good.map((g) => `${g.label} ${times(g.ratio)} (${g.n})`).join("; ") || "nada acima de 1,2×"}\nNão funciona: ${works.bad.map((g) => `${g.label} ${times(g.ratio)} (${g.n})`).join("; ") || "nada abaixo de 0,8×"}` +
    `\n\nPUBLICAÇÕES DA MARCA (da melhor para a pior)\n${own.map((p) => line(p, b.name)).join("\n") || "Sem publicações recolhidas da marca."}` +
    `\n\nSETOR, SÓ OUTRAS MARCAS (${heat.days} dias, face ao habitual de cada conta)\nPor formato: ${heat.formats.map((f) => `${f.name} ${times(f.ratio)} (${f.n})`).join("; ") || "sem dados"}\nMais populares (mais interações):\n${heat.top.map((o) => `${line(o.post, nameOf(o.post.competitor_id))}${o.ratio > 0 ? ` · ${times(o.ratio)} o habitual` : ""}`).join("\n") || "Nenhuma."}` +
    `\n\nÚLTIMAS DOS CONCORRENTES\n${recent.filter((p) => !p.competitor_id.startsWith("self-")).slice(0, 40).map((p) => line(p, nameOf(p.competitor_id))).join("\n") || "Sem dados de concorrentes."}` +
    (radar
      ? `\n\nTENDÊNCIAS DOS ÚLTIMOS 30 DIAS (${radar.country}, recolhidas a ${radar.fetched_at.slice(0, 10)})\nTikTok hashtags: ${radar.tiktok.hashtags.slice(0, 10).map((h) => `${h.name}${h.views != null ? ` (${fmtN(h.views)} visualizações)` : ""}`).join(", ") || "sem dados"}\nTikTok sons: ${radar.tiktok.sounds.slice(0, 6).map((x) => x.name).join(", ") || "sem dados"}\nGoogle em alta agora: ${radar.google.now.slice(0, 8).map((g) => g.title).join(", ") || "sem dados"}\nInstagram, hashtags do setor: ${radar.instagram.tags.map((t) => `#${t.tag}${t.median != null ? ` (mediana ${fmtN(t.median)} interações nas de topo)` : ""}`).join(", ") || "sem dados"}\nTendências ligadas à marca: ${radar.ideas.slice(0, 12).map((i) => `${i.trend} (${i.source}): ${i.idea}`).join("; ") || "nenhuma"}`
      : `\n\nTENDÊNCIAS TIKTOK (${b.country || "PT"}, 30 dias)\n${trends.map((t) => `- ${t.kind} ${t.name}${t.views != null ? ` · ${fmtN(t.views)} visualizações` : ""}`).join("\n") || "Sem dados."}`);

  // Análise de conteúdo (imagens e legendas): as da marca acima e abaixo do habitual e as 6 da concorrência em destaque.
  const ownScored = scorePosts(all.filter((p) => p.competitor_id === `self-${brandId}` && p.posted_at >= new Date(Date.now() - 60 * 86400000).toISOString())).filter((x) => x.ratio > 0);
  const ownGood = ownScored.filter((x) => x.ratio >= 1.2).sort((a, c) => c.ratio - a.ratio).slice(0, 6);
  const ownWeak = ownScored.filter((x) => x.ratio <= 0.8).sort((a, c) => a.ratio - c.ratio).slice(0, 4);
  const read = await readContent(b, { good: ownGood, weak: ownWeak }, heat.top, nameOf).catch((e) => { notes.push(`Análise de conteúdo: ${e instanceof Error ? e.message : "erro"}`); return null; });
  const contentText = read ? `\n\nANÁLISE DE CONTEÚDO (imagens e legendas)\n${read.content.summary}\n${read.content.dims.map((d) => `- ${d.dim}: resulta ${d.works || "sem dados"}; fica aquém ${d.weak || "sem dados"}; concorrência ${d.sector || "sem dados"}`).join("\n")}` : "";

  const report = await research(
    `És a social media strategist sénior desta marca. Com os DADOS abaixo (públicos, recolhidos esta manhã) escreve a leitura do dia para a equipa.\n\nMARCA\n${brandContext(b)}\n\nDADOS\n${data}${contentText}\n\n` +
    "Escreve em português de Portugal, registo profissional de relatório de agência, sem adjetivos vagos nem frases genéricas. Cada afirmação tem de citar o número que a sustenta (variação, multiplicador face à mediana e número de publicações). " +
    "1) Diagnóstico em 2 ou 3 frases que cruze a ANALÍTICA (evolução das interações, taxa e frequência) com os GRUPOS (formato e tema): que tipos de conteúdo explicam a evolução e porquê (gancho, abordagem, utilidade, pessoas, produto). Nunca fales de horário nem de dia de publicação em nenhum ponto. Se a amostra de um grupo for pequena (menos de 4 publicações) ou o resultado vier de passatempos, diz que é indicativo. 2) O que está a funcionar NA MARCA (ids entre parênteses retos). 3) O que não está a funcionar na marca. " +
    `4) Ao rubro no setor: publicações de OUTRAS marcas que estão muito acima do habitual delas e o que têm em comum no conteúdo (tipo, tema, gancho, abordagem) e porque resulta. Nunca incluas publicações da marca ${b.name} neste ponto. ` +
    "5) Tendências do nicho que fazem sentido (das tendências acima e da web, com fonte). 6) Uma recomendação concreta e acionável para as próximas 4 semanas (o quê, quanto e com que frequência), a partir dos grupos 'Funciona' e 'Não funciona' e da Analítica, sobre o tipo de conteúdo (nunca horário nem dia), com o resultado esperado medido pela mesma métrica. 7) Três publicações concretas recomendadas (formato e tema), cada uma baseada num dado acima. " +
    "Nos pontos 2, 3 e 6 usa também a ANÁLISE DE CONTEÚDO (visual, copy, tipo de conteúdo, informação, pilar, tom), não só formatos e números. Usa só os números dos DADOS; não inventes métricas. Se faltarem dados, diz o que falta. Sê sucinta.",
    4,
  );
  const out = await structured<Omit<PanoramaData, "period">>(
    "Passa esta leitura para o formato pedido. summary = o diagnóstico do ponto 1, até 3 frases, com os números. sector = o ponto 4 em até 2 frases: que tipos de conteúdo estão a funcionar nas outras marcas e porquê, com os números. Cada item: title curto (até 8 palavras), detail com 1 frase, basis com o dado em que se baseia, com o número (ex.: \"Reels de receita 3,4× no setor\"; vazio se não houver), post_ids com os ids citados, source com o URL quando vem da web (senão string vazia). " +
    "outliers = só publicações de outras marcas. proposal: title com a recomendação numa frase imperativa e concreta (ex.: Substituir 2 imagens únicas por semana por carrosséis de receita), detail com o porquê e o resultado esperado numa frase, basis com os números. Máximo 3 itens por lista, 3 ideias.\n\n" + report,
    schema, { light: true },
  );
  // Garantia: o setor nunca mostra a própria marca.
  const ownIds = new Set(all.filter((p) => p.competitor_id === `self-${brandId}`).map((p) => p.id));
  out.outliers = out.outliers.filter((o) => !(o.post_ids ?? []).some((id) => ownIds.has(id)));
  const at = new Date().toISOString();
  const recs = await recommendPosts(b, {
    posts: (cal ?? []) as Post[], stats: (stats ?? []) as Stat[], competitors: accounts, competitor_posts: all, read, radar: radarRow,
  }).catch((e) => { notes.push(`Publicações recomendadas: ${e instanceof Error ? e.message : "erro"}`); return { posts: [] as PostRec[], voiced: false, note: "A análise das publicações recomendadas falhou nesta leitura." }; });
  const panorama: PanoramaData = { ...out, ...(read ? { content: read.content, rivals: read.rivals, recs: read.recs } : {}), posts: recs.posts, ...(recs.note ? { postsNote: recs.note } : {}), ...(recs.voiced ? { postsVoice: true } : {}), period: { from: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10), to: at.slice(0, 10) } };
  await sb.from("insights").insert({ id: crypto.randomUUID(), brand_id: brandId, kind: "panorama", data: panorama, sources: urlsIn(report), created_at: at });
  return { notes };
}

/**
 * Publicações recomendadas (pedido da Cat a 20/12): 3 publicações concretas, cada uma sobre algo que a marca é ou vende
 * (o que o site diz e as palavras-chave) e apoiada no que os dados mostram que resulta (os mesmos factos do "Gerar calendário",
 * mais a análise de conteúdo desta manhã). O modelo propõe 6; `checkRecs` deixa passar só as específicas e com dados.
 */
async function recommendPosts(
  b: Brand,
  d: { posts: Post[]; stats: Stat[]; competitors: Competitor[]; competitor_posts: CompetitorPost[]; read: Awaited<ReturnType<typeof readContent>>; radar: { data: RadarData; created_at: string } | null },
): Promise<{ posts: PostRec[]; note?: string; voiced?: boolean }> {
  const m = brandFacts(b);
  if (!m.length) return { posts: [], note: "Faltam os dados do site e as palavras-chave da marca: as recomendações aparecem depois da auditoria completa." };
  const sb = admin();
  const { data: ideas } = await sb.from("ideas").select("*").eq("brand_id", b.id);
  const today = new Date().toISOString().slice(0, 10);
  const to = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const insights: Insight[] = [];
  if (d.radar) insights.push({ id: "radar", brand_id: b.id, kind: "radar", data: d.radar.data as unknown as PanoramaData, sources: [], created_at: d.radar.created_at });
  // A leitura de conteúdo desta manhã ainda não está guardada: entra como panorama para o Benchmark ter o "porque resultou".
  if (d.read) insights.push({ id: "read", brand_id: b.id, kind: "panorama", data: { rivals: d.read.rivals } as PanoramaData, sources: [], created_at: new Date().toISOString() });
  const facts: Fact[] = planFacts(b, { posts: d.posts, stats: d.stats, competitors: d.competitors, competitor_posts: d.competitor_posts, insights, ideas: (ideas ?? []) as Idea[] }, today, to, today)
    .filter((f) => f.source !== "Datas" && f.source !== "Produtos");
  // Análise de conteúdo (imagens e legendas): o que se repete nas publicações da marca que resultaram.
  const add = (f: Omit<Fact, "id">) => facts.push({ ...f, id: `F${facts.length + 1}` });
  for (const dim of d.read?.content.dims ?? []) if (dim.works) add({ source: "Analítica", label: `${dim.dim} que resulta`, text: `Análise de conteúdo das publicações da marca acima do habitual, ${dim.dim}: ${dim.works}${dim.weak ? ` Fica aquém: ${dim.weak}` : ""}`, href: "/analitica" });
  const byId = new Map(d.competitor_posts.map((p) => [p.id, p]));
  for (const r of d.read?.recs ?? []) {
    const p = byId.get(r.post_id);
    if (!p) continue;
    add({ source: "Analítica", label: `${r.aspect}: “${p.caption.split("\n")[0].slice(0, 36).trim()}…”`, text: `Publicação da marca que resultou (${p.media_type}, ${p.posted_at.slice(0, 10)}, ${interactions(p).toLocaleString("pt-PT")} interações), ${r.aspect}: ${r.seen} O que repetir: ${r.rec}`, url: p.url || undefined, href: "/analitica", format: p.media_type });
  }
  if (!facts.some((f) => f.source !== "Estratégia")) return { posts: [], note: "Ainda não há publicações nem concorrentes com dados suficientes para recomendar publicações." };
  const voice = await loadVoice(b.id), nets = brandNets(b, d);
  const res = await structured<{ posts: PostRec[] }>(recPrompt(b, m, facts, brandContext(b), voice) + (nets.length ? `\n11) platform só pode ser uma das redes que a marca tem: ${nets.join(", ")}. Nunca proponhas conteúdo para outra rede.` : ""), recSchema, { effort: "medium", maxTokens: 16000 });
  // Antes da validação, cada proposta é posta ao lado das publicações reais e reescrita se não soar à marca.
  const all = res.posts ?? [];
  const said = await inVoice(voice, all.map((r, i) => ({ key: `R${i + 1}`, about: `${r.concept} Formato: ${r.format}.`, texts: [{ label: "Texto da peça", text: r.title }, { label: "Primeira frase da legenda", text: r.hook }, { label: "Frase que acompanha o título na peça", text: r.sub ?? "" }] })), [...m, ...facts].map((f) => f.text).join("\n"));
  const written = all.map((r, i) => { const [title, hook, sub] = said.get(`R${i + 1}`) ?? [r.title, r.hook, r.sub ?? ""]; return { ...r, title, hook, sub }; });
  const { ok, rejected } = checkRecs(written.map((r) => ({ ...r, platform: onBrandNet(r.platform, nets) })), b, m, facts, 3, voice);
  if (rejected.length) console.log(`[panorama] ${b.id} recomendações recusadas:`, rejected);
  return ok.length ? { posts: ok, voiced: !!voice } : { posts: [], voiced: !!voice, note: "Nenhuma proposta desta leitura estava apoiada nos dados e no que a marca vende; a próxima leitura tenta outra vez." };
}

/** Cron das 7h00: a leitura de todas as marcas, as mais antigas primeiro, até ao limite de tempo. */
export async function panoramaAll() {
  const sb = admin();
  const { data: brands } = await sb.from("brands").select("id");
  const { data: last } = await sb.from("insights").select("brand_id, created_at").eq("kind", "panorama").order("created_at", { ascending: false }).limit(200);
  const when = new Map<string, string>();
  for (const r of last ?? []) if (!when.has(r.brand_id)) when.set(r.brand_id, r.created_at);
  const order = (brands ?? []).map((x) => x.id).sort((a, c) => (when.get(a) ?? "").localeCompare(when.get(c) ?? ""));
  const out: Record<string, string> = {};
  for (const id of order) {
    if (secondsLeft() < 90) { out[id] = "fica para amanhã"; continue; }
    try { await buildPanorama(id); out[id] = "ok"; } catch (e) { out[id] = e instanceof Error ? e.message : "erro"; }
  }
  // Conteúdo das publicações novas (assunto, tipo, foco, imagem) para a Analítica: só as que ainda não foram lidas.
  for (const id of order) {
    if (secondsLeft() < 150) break;
    try { const r = await tagBrand(id, 20); if (r.added) out[`${id}:conteudo`] = `${r.added} publicações lidas`; } catch (e) { out[`${id}:conteudo`] = e instanceof Error ? e.message : "erro"; }
    try { const r = await tagRivals(id, 20); if (r.added) out[`${id}:conteudo-concorrentes`] = `${r.added} publicações lidas`; } catch (e) { out[`${id}:conteudo-concorrentes`] = e instanceof Error ? e.message : "erro"; }
  }
  // Tendências: todos os dias, com o tempo que sobra (as partes pagas só quando há crédito, ver radarPaidToday).
  {
    const { data: radars } = await sb.from("insights").select("brand_id, created_at").eq("kind", "radar").order("created_at", { ascending: false }).limit(200);
    const lastRadar = new Map<string, string>();
    for (const r of radars ?? []) if (!lastRadar.has(r.brand_id)) lastRadar.set(r.brand_id, r.created_at);
    for (const id of order) {
      const at = lastRadar.get(id);
      if (at && Date.now() - new Date(at).getTime() < 20 * 3600000) continue;
      if (secondsLeft() < 170) break;
      try { await radarForBrand(id); out[`${id}:tendencias`] = "ok"; } catch (e) { out[`${id}:tendencias`] = e instanceof Error ? e.message : "erro"; }
    }
  }
  return out;
}
