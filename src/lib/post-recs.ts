/**
 * Publicações recomendadas da Visão geral (pedido da Cat a 20/12): nada de ideias genéricas como "passatempo".
 * Cada recomendação é uma publicação concreta que junta duas coisas:
 *  - o QUÊ: algo que a marca é ou vende, tirado do que o site diz e das palavras-chave do nicho (factos M1, M2…);
 *  - o PORQUÊ: o que os dados mostram que resulta (Analítica, análise de conteúdo das melhores publicações,
 *    Benchmark da concorrência, tendências do nicho, público, auditoria), com os factos F1, F2… de `planFacts`.
 * O modelo só escreve; aqui valida-se: factos que existem, pelo menos um M e um F de evidência, números que
 * existem nos dados, nenhuma mecânica genérica e o texto tem de falar de algo que está nos factos da marca citados.
 *
 * Sem dependências do servidor (testável e usado pela leitura da manhã em `panorama-run.ts`).
 */
import type { Brand } from "./types";
import { EVIDENCE_SOURCES, type Fact } from "./plan-facts";
import { keywordsOf, kwRegex, norm } from "./keywords-shared";
import { verified } from "./overview";
import { FORMATS, PLATFORMS } from "./constants";
import { productText } from "./products-shared";
import { CLICHE, noDashes, unknownClaims, VAGUE_TITLE } from "./idea-method";
import { PIECE_RULE, pieceText, properNames } from "./piece-text";
import { ideaMethod, voiceFaults, voiceText, type Voice } from "./voice-shared";

/** Um facto sobre a própria marca (o que é, o que vende, de onde vem), com a origem. */
export interface BrandFact { id: string; area: string; text: string; url?: string; /** Só nos factos de palavras-chave: a lista, para a pílula mostrar as que a publicação usa. */ kw?: string[] }

export interface PostRecEvidence { id: string; source: string; label: string; href?: string; url?: string }

export interface PostRec {
  /** A ideia, específica (nunca só o formato ou a mecânica). */
  title: string;
  /** A frase mais pequena que acompanha o título na peça (as leituras até 24/12 não têm). */
  sub?: string;
  format: string;
  platform: string;
  pillar: string;
  /** Primeira linha ou texto da capa, na voz da marca, sem o nome da marca. */
  hook: string;
  /** O que a publicação mostra, slide a slide ou cena a cena, numa ou duas frases. */
  concept: string;
  /** O conteúdo de cada slide, plano ou frame, já com a informação (desde 22/12; as leituras anteriores não têm). */
  steps?: string[];
  /** Porque esta publicação e não outra, com os números dos factos. */
  why: string;
  /** O que medir para saber se resultou (ex.: guardados, partilhas). */
  measure: string;
  /** Ids dos factos citados (M… da marca e F… dos dados). */
  facts: string[];
  /** Preenchido na validação: os factos citados, para as pílulas da interface. */
  evidence?: PostRecEvidence[];
}

/** Os códigos dos factos (F9, M2) servem só para a validação: o modelo às vezes repete-os no texto. */
export const FACT_CODE = /\s*[[(]\s*[FPM]\d+(\s*[,;e]\s*[FPM]\d+)*\s*[\])]/g;
const plain = (s: string | undefined) => (s ?? "").replace(FACT_CODE, "").replace(/ {2,}/g, " ").trim();

/** O que se vê numa recomendação, já limpo: no cartão só o motivo principal; a explicação fica à parte. Também arruma as leituras antigas. */
export function recView(r: PostRec): { reason: string; hook: string; concept: string; steps: string[]; why: string; sources: { text: string; href?: string; url?: string }[] } {
  const why = plain(r.why), first = why.match(/^.*?[.!?](?=\s+\p{Lu}|$)/u)?.[0] ?? why;
  const sources = (r.evidence ?? []).map((e) => {
    const l = plain(e.label);
    const text = /^Top:/.test(l) ? `Publicação da marca acima do habitual: ${l.slice(4).trim()}` : /^Site:/.test(l) ? `O site da marca refere “${l.slice(5).trim()}”` : /^Palavra-chave:/.test(l) ? `Palavras-chave da marca: ${l.slice(14).trim()}` : e.source === "Marca" ? l : `${e.source}: ${l}`;
    return { text, href: e.href, url: e.url };
  });
  return { reason: first || plain(r.concept), hook: plain(r.hook), concept: plain(r.concept), steps: (r.steps ?? []).map(plain).filter(Boolean), why, sources: sources.filter((s, i) => sources.findIndex((x) => x.text === s.text) === i).slice(0, 5) };
}

/** Mecânicas que servem a qualquer marca e por isso não contam como recomendação (pedido da Cat a 20/12). */
export const GENERIC = /\b(passatempos?|sorteios?|giveaways?|concursos?|ganha[r]?\s+(um|uma|o|a)\b|habilita-te|marca\s+(um|uma|dois|tr[eê]s)\s+amig|bom dia|boa semana|feliz (natal|ano|dia|p[aá]scoa)|dica do dia|curiosidade do dia|sabias que\s*\?|tag a friend)/i;

const STOP = new Set(["sobre", "como", "para", "pelos", "pelas", "entre", "desde", "quando", "porque", "mais", "menos", "muito", "muita", "todos", "todas", "nossa", "nosso", "nossas", "nossos", "marca", "produto", "produtos", "publicacao", "conteudo", "cliente", "clientes", "pessoas", "carrossel", "reel", "reels", "stories", "imagem", "video", "instagram", "facebook", "tiktok", "linkedin", "slide", "slides", "primeiro", "segundo", "terceiro", "ultimo", "mostrar", "mostra", "fazer", "feito", "feita", "cada", "esta", "este", "isto", "aquilo", "também", "tambem", "ainda", "depois", "antes", "agora", "sempre", "nunca", "melhor", "melhores", "qualidade", "sabor", "produto"]);
const words = (s: string) => norm(s).split(" ").filter((w) => w.length >= 5 && !STOP.has(w));
/** Raiz simples para comparar singular e plural ("enchidos" ~ "enchido"). */
const stem = (w: string) => w.replace(/(oes|aes|ais|eis|ois|es|s)$/, "").slice(0, 7);

/** Factos da marca: o que o site diz (por área) e as palavras-chave do núcleo e do nicho. */
export function brandFacts(brand: Pick<Brand, "strat">): BrandFact[] {
  const out: BrandFact[] = [];
  const site = brand.strat?.siteKnowledge?.facts ?? [];
  for (const f of site.filter((x) => x.area !== "Tom do site").slice(0, 28)) out.push({ id: `M${out.length + 1}`, area: f.area, text: f.text, url: f.url || undefined });
  const cat = brand.strat?.catalog;
  const today = new Date().toISOString().slice(0, 10);
  for (const p of (cat?.items ?? []).slice(0, 16)) out.push({ id: `M${out.length + 1}`, area: p.kind === "servico" ? "Serviço" : "Produto", text: productText(p, cat!.at, today).slice(0, 380) });
  const kw = keywordsOf(brand).filter((k) => k.on !== false);
  const core = kw.filter((k) => k.tier === "nucleo").slice(0, 12).map((k) => k.k);
  const niche = kw.filter((k) => k.tier === "nicho").slice(0, 12).map((k) => k.k);
  if (core.length) out.push({ id: `M${out.length + 1}`, area: "Produtos e categoria", text: `Palavras-chave do núcleo (o que a marca vende): ${core.join(", ")}.`, kw: core });
  if (niche.length) out.push({ id: `M${out.length + 1}`, area: "Processo e origem", text: `Palavras-chave do nicho (processo, origem, variações): ${niche.join(", ")}.`, kw: niche });
  return out;
}

export const brandFactsText = (m: BrandFact[]) => m.map((f) => `${f.id} [${f.area}] ${f.text}`).join("\n");

/** Pedido ao modelo. `facts` são os F de `planFacts` (mais a análise de conteúdo), `m` os factos da marca. */
export function recPrompt(brand: Brand, m: BrandFact[], facts: Fact[], context: string, voice: Voice | null = null): string {
  return (
    `És a social media strategist sénior da marca ${brand.name}. Pensa em 12 ideias e devolve só as 6 melhores, desenvolvidas, para as próximas duas semanas.\n\n${ideaMethod(voice)}\n\n` +
    `CONTEXTO DA MARCA\n${context}\n\n` +
    (voice ? `${voiceText(voice)}\n\n` : "") +
    `FACTOS DA MARCA (o que é, o que vende, de onde vem)\n${brandFactsText(m)}\n\n` +
    `DADOS (desempenho, conteúdo, concorrência, tendências, público, auditoria)\n${facts.map((f) => `${f.id} [${f.source}] ${f.text}`).join("\n")}\n\n` +
    "Regras para cada publicação:\n" +
    "1) É sobre algo ESPECÍFICO desta marca: um produto, processo, origem, prova, pessoa, loja ou história que está nos FACTOS DA MARCA (cita o M). Se trocasse o nome por outra marca do setor e continuasse a fazer sentido, está errada.\n" +
    "2) Usa um padrão que os DADOS mostram que resulta (cita pelo menos um F de Analítica, Auditoria, Concorrentes, Tendências, Público ou Ideias): o formato, o tipo de gancho, o visual ou o tema das publicações que ficaram acima do habitual, uma publicação da concorrência que resultou adaptada à marca, uma pergunta que o público faz, uma tendência do nicho.\n" +
    "3) Formato e rede escolhidos pelos dados (o que rende mais na marca ou no setor), nunca por hábito. Pilar da estratégia quando existe.\n" +
    (voice
      ? "4) title = o texto que fica escrito na peça (na capa, se for carrossel ou vídeo), tal como a marca o escreveria. hook = a primeira frase da legenda, no ritmo das legendas reais.\n"
      : "4) hook = a primeira linha da legenda ou o texto da capa, na voz da marca, até 12 palavras, sem o nome da marca, sem emojis, sem pontos de exclamação.\n") +
    "5) concept = a ideia em 1 ou 2 frases: que dúvida ou tarefa resolve e com que informação. steps = o conteúdo por ordem, um item por slide, plano ou frame (carrossel 4 a 7, vídeo 3 a 5, stories 2 a 4, imagem única 1): cada item traz a informação escrita por inteiro (o passo, a quantidade, o erro e a solução, o critério) e o que se vê, sem escrever “Slide 1”.\n" +
    "6) why = uma frase com os números dos factos citados (multiplicador face à mediana, interações, número de publicações). Só números que existem nos factos.\n" +
    "7) measure = a métrica que diz se resultou, ligada ao padrão citado (ex.: guardados, partilhas, comentários, visualizações).\n" +
    "8) Proibido: passatempos, sorteios, concursos, 'marca um amigo', datas comemorativas genéricas, bom dia, dicas genéricas, perguntas vazias ao público, inventar produtos, preços, prémios ou números que não estão nos factos.\n" +
    (voice ? "9) As 6 diferentes entre si, repartidas pelos tipos de publicação da marca na proporção em que ela os faz." : "9) As 6 diferentes entre si (temas e formatos variados). title até 10 palavras, diz a ideia e não o formato.") +
    `\n10) ${PIECE_RULE}`
  );
}

export const recSchema = {
  type: "object", additionalProperties: false, required: ["posts"],
  properties: {
    posts: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["title", "sub", "format", "platform", "pillar", "hook", "concept", "steps", "why", "measure", "facts"],
        properties: {
          title: { type: "string" }, sub: { type: "string" }, format: { type: "string" }, platform: { type: "string" }, pillar: { type: "string" },
          hook: { type: "string" }, concept: { type: "string" }, steps: { type: "array", items: { type: "string" } }, why: { type: "string" }, measure: { type: "string" },
          facts: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
};

const FORMAT_ALIAS: Record<string, string> = { imagem: "Imagem única", "imagem unica": "Imagem única", estatico: "Imagem única", story: "Stories", stories: "Stories", carrossel: "Carrossel", carousel: "Carrossel", reel: "Reel", reels: "Reel", video: "Vídeo", tiktok: "TikTok", live: "Live", texto: "Texto / LinkedIn" };
const fixFormat = (f: string) => FORMATS.find((x) => norm(x) === norm(f)) ?? FORMAT_ALIAS[norm(f)] ?? "";
const fixPlatform = (p: string) => PLATFORMS.find((x) => norm(x) === norm(p)) ?? "";

/** Porque uma proposta foi recusada (para o registo e para os testes). */
export type RecReject = "sem-factos-marca" | "sem-evidencia" | "generica" | "nao-especifica" | "numeros" | "nome-da-marca" | "repetida" | "incompleta" | "fora-do-tom";

/**
 * Valida as propostas do modelo e devolve no máximo `max`. Recusa: factos que não existem, sem M ou sem F de evidência,
 * mecânicas genéricas, texto que não fala de nada que esteja nos factos da marca citados, números no gancho ou no conceito
 * que não existem nos dados, gancho que começa pelo nome da marca, repetidas. O `why` perde as frases com números desconhecidos.
 */
export function checkRecs(raw: PostRec[], brand: Pick<Brand, "name" | "pillars">, m: BrandFact[], facts: Fact[], max = 3, voice: Voice | null = null): { ok: PostRec[]; rejected: { title: string; why: RecReject }[] } {
  const mById = new Map(m.map((x) => [x.id, x]));
  const fById = new Map(facts.map((x) => [x.id, x]));
  const allText = [...m.map((x) => x.text), ...facts.map((x) => x.text)].join("\n");
  const ok: PostRec[] = [];
  const rejected: { title: string; why: RecReject }[] = [];
  const seen = new Set<string>();
  const brandName = norm(brand.name || "");
  const names = properNames(brand.name || "", voice?.pieces.map((p) => p.caption) ?? []);
  for (const r of raw ?? []) {
    const { head: title, sub } = pieceText(plain(noDashes(r.title)), names, plain(noDashes(r.sub ?? ""))), hook = plain(noDashes(r.hook)), concept = plain(noDashes(r.concept));
    const steps = (r.steps ?? []).map((x) => plain(noDashes(x)).replace(/^(slide|plano|cena|frame)\s*\d+\s*[:.·-]\s*/i, "")).filter(Boolean).slice(0, 8);
    const reject = (why: RecReject) => rejected.push({ title, why });
    if (!title || !hook || !concept) { reject("incompleta"); continue; }
    const ids = [...new Set((r.facts ?? []).map((x) => x.trim().toUpperCase()))];
    const ms = ids.map((id) => mById.get(id)).filter((x): x is BrandFact => !!x);
    const fs = ids.map((id) => fById.get(id)).filter((x): x is Fact => !!x);
    if (!ms.length) { reject("sem-factos-marca"); continue; }
    if (!fs.some((f) => EVIDENCE_SOURCES.includes(f.source))) { reject("sem-evidencia"); continue; }
    const body = `${title} ${sub} ${hook} ${concept}`;
    if (GENERIC.test(body) || VAGUE_TITLE.test(title) || CLICHE.test(`${body} ${steps.join(" ")}`)) { reject("generica"); continue; }
    if (voiceFaults(title, voice).length) { reject("fora-do-tom"); continue; }
    if (unknownClaims(steps.join("\n"), allText).length) { reject("numeros"); continue; }
    // Específica: o texto partilha pelo menos uma palavra com significado com os factos da marca citados.
    const mStems = new Set(ms.flatMap((x) => words(x.text)).map(stem));
    if (!words(body).some((w) => mStems.has(stem(w)))) { reject("nao-especifica"); continue; }
    const said = `${sub ? `${sub}. ` : ""}${hook}. ${concept}`.replace(/\s+/g, " ").trim();
    if (verified(said, allText) !== said) { reject("numeros"); continue; }
    if (brandName && norm(hook).startsWith(brandName)) { reject("nome-da-marca"); continue; }
    const key = norm(title);
    if (seen.has(key)) { reject("repetida"); continue; }
    seen.add(key);
    const pillar = (brand.pillars ?? []).find((p) => norm(p) === norm(r.pillar || "")) ?? "";
    ok.push({
      title, ...(sub ? { sub } : {}), hook: hook.replace(/^["“”']+|["“”']+$/g, ""), concept, steps,
      format: fixFormat(r.format) || "Carrossel", platform: fixPlatform(r.platform) || "Instagram", pillar,
      why: verified(plain(r.why), allText), measure: (r.measure || "").trim(),
      facts: [...ms.map((x) => x.id), ...fs.map((x) => x.id)],
      evidence: [
        ...fs.map((f) => ({ id: f.id, source: f.source, label: f.label, href: f.href, url: f.url })),
        ...ms.slice(0, 2).map((x) => {
          const used = (x.kw ?? []).filter((k) => kwRegex(k).test(norm(body)));
          const label = x.kw ? `Palavras-chave da marca: ${(used.length ? used : x.kw).slice(0, 2).join(", ")}` : `O site da marca refere “${x.text.length > 90 ? `${x.text.slice(0, 88).replace(/\s+\S*$/, "")}…` : x.text}”`;
          return { id: x.id, source: "Marca", label, url: x.url };
        }),
      ],
    });
  }
  // Variedade: primeiro uma por formato, depois o resto pela ordem do modelo.
  const pick: PostRec[] = [];
  for (const r of ok) if (pick.length < max && !pick.some((x) => x.format === r.format)) pick.push(r);
  for (const r of ok) if (pick.length < max && !pick.includes(r)) pick.push(r);
  return { ok: pick, rejected };
}
