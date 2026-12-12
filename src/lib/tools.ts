import { brandContext } from "./brand-context";
import { CAPTION_RULES, GOALS } from "./caption-check";
import { FORMATS } from "./constants";
import type { Brand } from "./types";

/**
 * Ferramentas do painel feitas a partir das skills instaladas em .claude/skills e das skills de social media.
 * Cada uma tem um esquema JSON (resposta garantida) e um pedido que segue o método da skill.
 * Regra comum: o Claude propõe, a pessoa decide; nada de números ou provas inventados.
 */

type Body = Record<string, unknown> & { brand?: Partial<Brand>; evidence?: string };
export interface Tool { schema: Record<string, unknown>; prompt: (b: Body) => string; effort: "low" | "medium" | "high"; system?: string; maxTokens?: number; needs?: (b: Body) => string | null }

const obj = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, properties, required: Object.keys(properties) });
const arr = (items: unknown) => ({ type: "array", items });
const S = { type: "string" };
const I = { type: "integer" };
const B = { type: "boolean" };
const en = (values: string[]) => ({ type: "string", enum: values });

const ctx = (b: Body) => `Ficha da marca:\n${brandContext(b.brand ?? {})}\n\nEvidência guardada no painel:\n${String(b.evidence ?? "").slice(0, 40000)}`;
const str = (v: unknown, n = 4000) => String(v ?? "").slice(0, n);
const HONEST = "Usa só a evidência dada. Quando uma afirmação não tem apoio na evidência, marca-a como hipótese. Nunca inventes números, resultados, citações nem provas.";
export const INTENTS = ["educar", "entreter", "inspirar", "ligar", "promover"];
const AREAS = ["publico", "posicionamento", "voz", "pilares", "formatos", "copy", "grafismo", "redes", "ritmo"];

export const TOOLS: Record<string, Tool> = {
  /** skills audience-research, customer-research, customer-persona-builder */
  publico: {
    effort: "medium",
    system: HONEST,
    schema: obj({
      summary: S,
      segments: arr(obj({ name: S, age: S, role: en(["decide", "segue", "ambos"]), description: S, job: S, needs: S, pains: S, objections: S, beliefs: S, channels: S, language: S, confirmed: B, basis: S })),
      gaps: arr(S),
    }),
    prompt: (b) =>
      "Define os segmentos do público desta marca para as redes sociais (2 a 4), pelo método de audience-research: cada segmento é um grupo com um trabalho a fazer (o que tenta conseguir), não uma demografia.\n" +
      "Para cada um: name (curto e concreto), age, role (decide = quem compra; segue = quem segue e partilha), description, job, needs (o resultado que deseja), pains (o que o impede), objections (porque hesita), beliefs, channels (onde está e em que modo), " +
      "language (frases reais do público copiadas tal e qual da evidência, uma por linha; vazio se não houver), confirmed (true só se a evidência sustenta o segmento), basis (que evidência o sustenta, ou 'hipótese').\n" +
      "gaps: o que falta saber e como descobrir (perguntas para o cliente, sítios onde ouvir o público).\n\n" + ctx(b),
  },

  /** skills product-marketing (posicionamento), brand-identity-designer, voice-builder, writing-style-and-tone */
  posicionamento: {
    effort: "medium",
    system: HONEST,
    schema: obj({
      oneLiner: S, wedge: S, wedgeWhy: S,
      pov: arr(S), proof: arr(S),
      voice: arr(obj({ trait: S, description: S, example: S })),
      words_use: S, words_avoid: S, noClaims: arr(S),
      basis: S,
    }),
    prompt: (b) =>
      "Propõe o posicionamento e a voz desta marca nas redes (método de product-marketing e voice-builder):\n" +
      "- oneLiner: o que a marca é, numa frase que um estranho percebe.\n" +
      "- wedge: o ângulo para ganhar, o espaço que os concorrentes da evidência não ocupam e esta marca pode ocupar; wedgeWhy: porquê, citando o que se viu nos concorrentes.\n" +
      "- pov: 2 a 4 opiniões fortes que a marca pode defender.\n" +
      "- proof: só provas que existem na evidência ou na ficha (factos, prémios, anos, números com fonte). Vazio se não houver.\n" +
      "- voice: 3 ou 4 traços, cada um com descrição no formato 'é X, não é Y' e um exemplo de frase para uma legenda.\n" +
      "- words_use e words_avoid: listas separadas por vírgulas (palavras do público em words_use; jargão, clichés e palavras com ar de texto gerado por IA em words_avoid).\n" +
      "- noClaims: afirmações que a marca não pode fazer (saúde, preço, superlativos sem prova…).\n" +
      "- basis: em que evidência te apoiaste.\n\n" + ctx(b),
  },

  /** skills content-pillars, content-strategy, content-marketing-strategist */
  pilares: {
    effort: "medium",
    system: HONEST,
    schema: obj({
      summary: S,
      pillars: arr(obj({ name: S, description: S, share: I, intent: en(INTENTS), segment: S, goal: S, formats: S, examples: arr(S), why: S })),
      signature: S,
    }),
    prompt: (b) =>
      "Propõe 3 a 5 pilares de conteúdo para esta marca (método de content-pillars): cada pilar é um tema recorrente que serve ao mesmo tempo um objetivo da marca e uma necessidade de um segmento do público.\n" +
      "Regras: nomes curtos e próprios da marca (evita nomes genéricos como 'Educativo' ou 'Produto' sozinhos); a mistura deve inclinar para valor e ligação, com promoção como minoria (até 20%); as percentagens (share) somam 100; " +
      "um pilar é a assinatura (o que só esta marca pode fazer), indicado em signature.\n" +
      "Para cada pilar: description (o que entra e o que não entra), share, intent principal, segment (segmento do público que serve), goal (objetivo da marca que serve), formats (formatos que funcionam para ele), " +
      "examples (3 ideias concretas de publicação), why (a evidência: o que resultou na marca ou nos concorrentes, o que o público pergunta; ou 'hipótese').\n" +
      (b.current ? `Pilares atuais, para manter, afinar ou substituir: ${str(b.current, 1500)}\n` : "") +
      "\n" + ctx(b),
  },

  /** skills social-strategy, social-media-strategist, content-calendar */
  redes: {
    effort: "medium",
    system: HONEST,
    schema: obj({
      channels: arr(obj({ platform: en(["Instagram", "Facebook", "TikTok", "LinkedIn", "YouTube", "Pinterest"]), role: en(["foco", "manter", "fora"]), perWeek: I, why: S })),
      rhythm: arr(obj({ day: I, platform: S, pillar: S, format: S, series: S })),
      reactive: I,
      summary: S,
    }),
    prompt: (b) =>
      "Propõe onde a marca deve estar e com que ritmo (método de social-strategy e content-calendar):\n" +
      `- Capacidade real da equipa: ${Number(b.capacity) || 4} publicações por semana no total. Nunca passes disto.\n` +
      "- channels: cada rede com role foco (1 ou 2 no máximo), manter ou fora; perWeek para cada uma; why com a evidência (onde está o público, o que resultou, o que fazem os concorrentes).\n" +
      `- rhythm: o esqueleto semanal das redes em foco e a manter. day: 0 = segunda … 6 = domingo; pillar tem de ser um dos pilares da marca; format (um de: ${FORMATS.join(", ")}); ` +
      "series: nome de uma rubrica fixa (só em 1 ou 2 lugares; vazio nos outros). O pilar de assinatura fica nos melhores dias. Varia os formatos.\n" +
      "- reactive: percentagem a deixar livre para tendências e momentos (entre 20 e 30).\n" +
      `Pilares da marca: ${(b.brand?.pillars ?? []).join(", ") || "(sem pilares definidos)"}\n\n` + ctx(b),
  },

  /** skills analytics-and-reporting, content-audit, performance-report, experimentation-and-ab-testing, competitor-benchmark */
  afinar: {
    effort: "high",
    system: HONEST + " Cada sugestão tem de citar a evidência concreta que a justifica (publicação, comentário do cliente, concorrente). Sem evidência, não sugiras.",
    maxTokens: 12000,
    schema: obj({
      summary: S,
      working: arr(obj({ title: S, evidence: S })),
      notWorking: arr(obj({ title: S, evidence: S })),
      suggestions: arr(obj({
        area: en(AREAS), title: S, evidence: S, change: S, confidence: en(["forte", "média", "fraca"]),
        action: obj({ kind: en(["nenhuma", "percentagem_pilar", "evitar_palavras", "usar_palavras", "nota_funciona", "nota_nao_funciona"]), pillar: S, share: I, text: S }),
      })),
      test: obj({ hypothesis: S, variable: S, how: S, measure: S }),
    }),
    prompt: (b) =>
      "Lê o que já aconteceu com esta marca e diz o que mudar (método de content-audit e analytics-and-reporting).\n" +
      "1. working e notWorking: padrões que se repetem (pilares, formatos, ganchos, temas, horários), cada um com a evidência.\n" +
      "2. suggestions: 3 a 8 mudanças concretas, por área (publico, posicionamento, voz, pilares, formatos, copy, grafismo, redes, ritmo). " +
      "Para grafismo e copy usa sobretudo o que o cliente pediu nas aprovações. change = o que fazer, em uma ou duas frases. confidence: forte só com vários casos.\n" +
      "   action, quando a mudança se pode aplicar já no painel: percentagem_pilar (pillar = nome exato de um pilar, share = nova %), evitar_palavras / usar_palavras (text = palavras separadas por vírgula), " +
      "nota_funciona / nota_nao_funciona (text = frase curta para as notas da equipa). Caso contrário kind = nenhuma e os outros campos vazios ou 0.\n" +
      "3. test: um teste A/B para a próxima quinzena (uma só variável), com a medida de sucesso.\n" +
      "Poucos dados = poucas sugestões e confidence fraca. Diz isso no summary.\n\n" + ctx(b),
    needs: (b) => (/Resultados das publicações|O que o cliente respondeu|Publicações recentes/.test(String(b.evidence)) ? null : "Ainda não há resultados, respostas do cliente nem publicações públicas recolhidas. Publica, regista resultados ou sincroniza as contas e volta aqui."),
  },

  /** skills batch-content-plan, content-calendar, seasonal-and-moment-marketing, content-strategy */
  plano: {
    effort: "medium",
    system: HONEST,
    maxTokens: 16000,
    schema: obj({
      summary: S,
      items: arr(obj({ date: S, time: S, platform: S, format: S, pillar: S, intent: en(INTENTS), title: S, hook: S, concept: S, cta: S, reactive: B, idea: S, why: S })),
    }),
    prompt: (b) =>
      `Planeia as publicações de ${str(b.from, 10)} a ${str(b.to, 10)} para esta marca (método de batch-content-plan):\n` +
      `- Quantidade: cerca de ${Number(b.perWeek) || 4} por semana, segundo o ritmo semanal da marca quando existe. Não planeies dias que já têm publicação na mesma rede.\n` +
      "- Mistura: a maior parte valor e ligação; promover no máximo 1 em cada 5 e nunca duas seguidas. Roda formatos. Respeita as percentagens dos pilares.\n" +
      `- Deixa cerca de ${Number(b.reactive) || 20}% como lugares reativos (reactive = true, title 'Reativo: …' com o tipo de momento a apanhar, sem gancho fechado).\n` +
      "- Usa as datas-chave que encaixam na marca (não todas) e as ideias por usar do banco (idea = id da ideia usada, ou vazio).\n" +
      "- Cada item é um brief que a equipa executa sem mais conversa: title curto, hook (a primeira linha da legenda, que prende sem saudação), concept (o que mostrar, 1 a 3 frases), cta (uma só ação), why (pilar e objetivo que serve).\n" +
      `- date no formato AAAA-MM-DD, dentro do período; time HH:MM ou vazio; platform uma das redes da marca; format exatamente um de: ${FORMATS.join(", ")}; pillar exatamente um dos pilares (${(b.brand?.pillars ?? []).join(", ")}).\n\n` +
      `Ritmo semanal (dia 0 = segunda): ${str(b.rhythm, 3000) || "(sem ritmo definido)"}\n` +
      `Já no calendário neste período:\n${str(b.existing, 4000) || "(nada)"}\n` +
      `Datas-chave do período:\n${str(b.keyDates, 2000) || "(nenhuma)"}\n` +
      `Ideias por usar (id · título · pilar · formato):\n${str(b.ideas, 4000) || "(nenhuma)"}\n` +
      (b.notes ? `Notas da social media manager para este período: ${str(b.notes, 2000)}\n` : "") +
      "\n" + ctx(b),
  },

  /** skills copy-editing, copywriting (sinais de IA), caption-writer, brand-review, marketing-psychology */
  "copy-rever": {
    effort: "medium",
    schema: obj({
      score: I, verdict: S,
      good: arr(obj({ point: S, quote: S })),
      fixes: arr(obj({ area: en(["voz", "gancho", "clareza", "porque-importa", "prova", "especificidade", "emoção", "chamada-à-ação", "rede", "regras-da-marca", "sinais-de-IA"]), quote: S, problem: S, fix: S })),
      levers: arr(obj({ name: S, how: S, honest: B })),
    }),
    system: "Revês legendas como uma editora sénior: diretas, específicas, a citar a frase exata. Não reescreves a legenda toda aqui.",
    prompt: (b) => {
      const rule = CAPTION_RULES[str(b.platform, 20)] ?? CAPTION_RULES.Instagram;
      return `Revê esta legenda para o ${str(b.platform, 20)} desta marca.\n` +
        "Passa pelas sete passagens de copy-editing (clareza, voz, porque-importa, prova, especificidade, emoção, risco na chamada à ação), pelas regras da rede e pelas regras da marca (palavras a evitar, afirmações proibidas, provas permitidas).\n" +
        "Procura sinais de texto gerado por IA: 'não é X, é Y', listas 'sem X, sem Y', perguntas retóricas seguidas de resposta ('O resultado?'), dois pontos de revelação, travessões, tudo em três, frases do mesmo tamanho, vocabulário vazio (jornada, mergulhar, elevar, desbloquear, experiência única).\n" +
        `Regras do ${str(b.platform, 20)}: a primeira linha tem de prender e caber em ${rule.fold} caracteres; até ${rule.tags[1]} hashtags; ${rule.links ? "links funcionam" : "links não são clicáveis"}. ${rule.note}\n` +
        "score: 1 a 10 (9-10 pronta a publicar; 7-8 pequenos acertos; 5-6 falhas claras; abaixo disso, reescrever). verdict: uma frase.\n" +
        "good: o que está certo para esta marca, com a frase citada. fixes: cada problema com a frase exata (quote), o problema e a correção concreta. Máximo 8, os mais importantes primeiro.\n" +
        "levers: alavancas de psicologia em uso ou possíveis (prova social, reciprocidade, curiosidade, aversão à perda…), honest = false se a alavanca enganar o leitor.\n\n" +
        `Objetivo da publicação: ${str(b.goal, 200) || "não indicado"}\nPublicação: ${str(b.title, 200)} · ${str(b.format, 40)} · pilar ${str(b.pillar, 60)}\nIdeia: ${str(b.concept, 800)}\n\nLegenda:\n${str(b.caption, 4000)}\nHashtags: ${str(b.hashtags, 500)}\n\n` +
        `Ficha da marca:\n${brandContext(b.brand ?? {})}`;
    },
    needs: (b) => (str(b.caption).trim() ? null : "Escreve primeiro a legenda."),
  },

  /** skills caption-writer, copywriting, ad-creative (ângulos) */
  "copy-alternativas": {
    effort: "medium",
    system: "Escreves legendas no tom de voz da marca, nunca com ar de texto gerado por IA: sem emojis em excesso, sem frases feitas, sem travessões, sem promessas que a marca não pode cumprir.",
    schema: obj({ options: arr(obj({ angle: S, caption: S, hashtags: S, why: S })), recommended: I }),
    prompt: (b) => {
      const platform = str(b.platform, 20) || "Instagram";
      const rule = CAPTION_RULES[platform] ?? CAPTION_RULES.Instagram;
      const goal = GOALS.find((g) => g.v === b.goal) ?? GOALS[0];
      return `Escreve 3 legendas diferentes para o ${platform} (ângulos realmente diferentes: dor, desejo, prova, curiosidade, bastidores, história; não a mesma reescrita).\n` +
        `A primeira linha tem de prender e caber em ${rule.fold} caracteres; até ${rule.tags[1]} hashtags relevantes; ${rule.links ? "links funcionam" : "links não são clicáveis, usa \"link na bio\""}. ${rule.note}\n` +
        `Objetivo: ${goal.label}. Uma só chamada à ação, ligada a esse objetivo. A primeira linha nunca é uma saudação nem descreve a imagem.\n\n` +
        `Publicação: ${str(b.title, 200)} · ${str(b.format, 40)} · pilar ${str(b.pillar, 60)}\nIdeia: ${str(b.concept, 800)}\nTexto nas imagens: ${str(b.slides, 1500)}\n` +
        (str(b.caption).trim() ? `Legenda atual (para melhorar, se servir):\n${str(b.caption, 3000)}\n` : "") +
        `\nFicha da marca:\n${brandContext(b.brand ?? {})}\n\n` +
        "angle = nome curto do ângulo; caption = legenda completa sem hashtags; hashtags separadas por espaço (ou vazio); why = porque serve o objetivo; recommended = índice (0 a 2) da que recomendas.";
    },
  },

  "copy-melhorar": {
    effort: "medium",
    schema: obj({ caption: S, hashtags: S, changes: arr(obj({ before: S, after: S, why: S })) }),
    system: "Editas sem reescrever do zero: manténs a mensagem, o argumento e as palavras boas da autora. Nunca acrescentas factos, números ou promessas que não estejam no texto ou na ficha.",
    prompt: (b) => {
      const rule = CAPTION_RULES[str(b.platform, 20)] ?? CAPTION_RULES.Instagram;
      return `Afina esta legenda para o ${str(b.platform, 20)} (método copy-editing: sete passagens, uma de cada vez, e no fim tira os sinais de texto gerado por IA).\n` +
        `A primeira linha tem de prender e caber em ${rule.fold} caracteres; até ${rule.tags[1]} hashtags; uma só chamada à ação${str(b.goal) ? `, ligada ao objetivo: ${str(b.goal, 100)}` : ""}. Sem travessões. Respeita o tom de voz e as palavras a evitar da marca.\n` +
        (b.focus ? `Foco pedido pela pessoa: ${str(b.focus, 300)}\n` : "") +
        "caption = a legenda afinada sem hashtags; hashtags = separadas por espaço; changes = cada mudança com o antes, o depois e o porquê (máximo 8).\n\n" +
        `Legenda:\n${str(b.caption, 4000)}\nHashtags: ${str(b.hashtags, 500)}\n\nFicha da marca:\n${brandContext(b.brand ?? {})}`;
    },
    needs: (b) => (str(b.caption).trim() ? null : "Escreve primeiro a legenda."),
  },

  /** skills hook-writer, social */
  "copy-ganchos": {
    effort: "low",
    schema: obj({ hooks: arr(obj({ type: S, line: S, why: S })) }),
    prompt: (b) => {
      const rule = CAPTION_RULES[str(b.platform, 20)] ?? CAPTION_RULES.Instagram;
      return `Escreve 6 primeiras linhas alternativas para esta publicação no ${str(b.platform, 20)} (método hook-writer). Tipos diferentes: pergunta que o público faz, número concreto (só se existir na ficha), contraste com o que se costuma pensar, história em curso, erro comum, resultado.\n` +
        `Cada uma até ${rule.fold} caracteres, sem saudação, sem descrever a imagem, sem travessões, no tom de voz da marca. type = nome do tipo; why = porque prende este público.\n\n` +
        `Publicação: ${str(b.title, 200)} · ${str(b.format, 40)}\nIdeia: ${str(b.concept, 800)}\nLegenda atual:\n${str(b.caption, 2000)}\n\nFicha da marca:\n${brandContext(b.brand ?? {})}`;
    },
  },

  /** skills cross-platform-repurposing, content-recycling */
  reaproveitar: {
    effort: "medium",
    schema: obj({ items: arr(obj({ platform: S, format: S, title: S, hook: S, concept: S, changes: S, daysAfter: I })) }),
    prompt: (b) =>
      "Propõe 2 a 4 versões desta publicação para outras redes ou formatos (método cross-platform-repurposing: adaptar, nunca copiar). " +
      "Cada versão muda o que a rede pede (abertura, formato, duração, registo, chamada à ação), segundo as regras por rede da marca quando existem. " +
      `Só redes da marca: ${(b.brand?.channels ?? []).filter((c) => c.role !== "fora").map((c) => c.platform).join(", ") || "Instagram, Facebook, TikTok, LinkedIn"}.\n` +
      "title, hook (primeira linha), concept (o que mostrar), changes (o que muda face à original e porquê), daysAfter (quantos dias depois da original publicar).\n\n" +
      `Publicação original: ${str(b.title, 200)} · ${str(b.format, 40)} · ${str(b.platforms, 100)} · pilar ${str(b.pillar, 60)}\nIdeia: ${str(b.concept, 1000)}\nTexto das imagens: ${str(b.slides, 1500)}\nLegenda:\n${str(b.caption, 3000)}\n\n` +
      `Ficha da marca:\n${brandContext(b.brand ?? {})}`,
  },

  /** skills customer-research, audience-research */
  sinais: {
    effort: "low",
    schema: obj({ items: arr(obj({ kind: en(["duvida", "objecao", "pedido", "elogio", "queixa"]), text: S, count: I, segment: S })), themes: arr(S) }),
    system: "Classificas o que o público disse. text tem de ser copiado tal e qual do material, sem corrigir nem resumir.",
    prompt: (b) =>
      "Lê estes comentários, mensagens ou avaliações e tira os sinais do público (método de customer-research): dúvidas, objeções, pedidos, elogios e queixas.\n" +
      "Junta os que dizem o mesmo num só item com count = quantas vezes aparece; text = a frase mais clara, copiada tal e qual. segment = nome de um segmento da marca a que pertence, ou vazio. " +
      "Ignora spam, emojis soltos e marcações sem texto. themes: 2 a 5 temas que se repetem.\n" +
      `Segmentos da marca: ${(b.brand?.personas ?? []).map((p) => p.name).filter(Boolean).join(", ") || "(nenhum)"}\n\nMaterial:\n${str(b.text, 20000)}`,
    needs: (b) => (str(b.text).trim().length > 20 ? null : "Cola primeiro os comentários."),
  },
};
