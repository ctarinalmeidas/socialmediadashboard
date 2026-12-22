/**
 * O nível das ideias em todo o painel (pedido da Cat a 22/12): nem genéricas ("benefícios da laranja") nem rebuscadas
 * ("o currículo da couve"). Assuntos simples e úteis, com o conteúdo desenvolvido até ao fim. Usado pelo Brainstorm, pelas
 * Publicações recomendadas da Visão geral, pelo Gerar calendário e pela adaptação do conteúdo dos concorrentes.
 */
export const IDEA_METHOD =
  "COMO É UMA BOA IDEIA\n" +
  "- Simples no assunto, completa no conteúdo. Parte de uma dúvida, tarefa ou decisão real de quem compra este tipo de produto ou serviço e resolve-a na própria publicação.\n" +
  "- Traz a informação, não a promessa: os passos, as quantidades, os erros e a solução de cada um, os critérios de escolha, a comparação, a ordem por que se faz. Quem lê fica a saber fazer alguma coisa. Nunca “dicas para…” sem as dicas, nem “descubra como…” sem o como.\n" +
  "- Percebe-se à primeira. Proibido personificar produtos, encenar (cartas, currículos, entrevistas, julgamentos, convites), metáforas, trocadilhos, enredos e títulos enigmáticos.\n" +
  "- Replica o que já resultou: o mesmo mecanismo da publicação do concorrente ou da tendência (receita curta, erros comuns, comparação, antes e depois, plano da semana), aplicado ao produto da marca para resolver o que a Analítica mostra. Nunca copia frases.\n" +
  "- Tem um motivo claro para guardar, partilhar ou comentar.\n" +
  "TESTE ANTES DE ESCREVER: a frase “depois desta publicação, a pessoa já sabe ___” completa-se com uma coisa concreta? Se não, desenvolve ou troca a ideia.\n" +
  "EXEMPLOS DO NÍVEL PEDIDO (de uma mercearia de fruta; servem só para mostrar o desenvolvimento, nunca copies os temas)\n" +
  "- Genérica, a rejeitar: “Benefícios da laranja”. Rebuscada, a rejeitar: “O currículo da couve”.\n" +
  "- Boa: “Três erros que deixam o batido de couve amargo”. Capa com a pergunta; slide 2: usar o talo, o erro, e retirá-lo, a solução; slide 3: couve a mais, uma folha por cada duas laranjas; slide 4: juntar o gelo no início, juntá-lo no fim; fecho: a receita certa.\n" +
  "- Boa: “Uma cesta, cinco pequenos-almoços”. Um plano de segunda a sexta que começa pelas folhas, porque duram menos, e deixa as laranjas para o fim da semana.\n" +
  "FACTOS\n" +
  "- Conhecimento geral e consensual sobre o uso do tipo de produto pode ser usado sem fonte. Nunca alegações de saúde, nutrição, segurança ou resultados.\n" +
  "- Tudo o que é próprio da marca (preços, ingredientes, prazos, origem, prémios, lojas, entregas) só se estiver nos dados. Se a ideia precisar e não estiver, não o escrevas: põe-no na lista do que falta confirmar.\n" +
  "ESCRITA: português de Portugal, registo profissional e natural, frases curtas. Sem travessões, sem “não é X, é Y”, sem vocabulário vazio (jornada, elevar, desbloquear, mergulhar, experiência única, explosão de sabor, o segredo de), sem pontos de exclamação em série.";

/** Frases feitas e encenações que não passam. */
export const CLICHE = /\b(jornadas?|desbloque\w+|mergulh(e|a|ar) n|eleve |elevar o seu|experi[eê]ncia [uú]nica|explos[aã]o de sabor(es)?|o segredo (de|do|da|para)|n[aã]o vai acreditar|prepare-se para|bem-vind[oa]s? ao mundo|curr[ií]culo d|carta aberta|querid[oa] di[aá]rio|entrevista exclusiva com (o|a) (?!nossa|nosso)|era uma vez|se (o|a) \w+ (falasse|pudesse falar))/i;
/** Títulos que prometem um tema e não dizem nada. */
export const VAGUE_TITLE = /^(benef[ií]cios|vantagens|a import[aâ]ncia|curiosidades|dicas|tudo sobre|conhe[cç]a|descubra|celebr\w+|o melhor d)[\s:]/i;

/**
 * Números que parecem dados (percentagens, preços, anos, clientes…) têm de existir nos factos. Quantidades de uma receita,
 * passos ou segundos são conteúdo e passam.
 */
const CLAIM = /(\d[\d.,]*)\s*(%|×|x a |€|eur\b|euros?\b|anos?\b|clientes?\b|seguidores\b|pr[eé]mios?\b|lojas?\b|kcal\b|calorias\b|vezes mais\b|em cada\b|mil\b|milh[oõ]es\b)|€\s*(\d[\d.,]*)/gi;
export function unknownClaims(text: string, facts: string): string[] {
  const num = (s: string) => s.replace(/[.\s](?=\d{3}\b)/g, "").replace(/[.,]$/, "").replace(".", ",").replace(/,0+$/, "");
  const known = new Set((facts.match(/\d[\d.,]*/g) ?? []).map(num));
  return [...text.matchAll(CLAIM)].filter((m) => !known.has(num(m[1] ?? m[3]))).map((m) => m[0].trim());
}

/** Porque um texto não serve; vazio quando passa. */
export function writingFaults(title: string, body: string, facts: string): string[] {
  const all = `${title}\n${body}`;
  const out: string[] = [];
  if (VAGUE_TITLE.test(title.trim())) out.push(`o título “${title}” é genérico: tem de dizer o que a pessoa fica a saber`);
  const c = all.match(CLICHE);
  if (c) out.push(`frase feita ou encenação (“${c[0].trim()}”)`);
  const n = unknownClaims(all, facts);
  if (n.length) out.push(`números que não estão nos dados (${[...new Set(n)].join(", ")})`);
  return out;
}

/** Os modelos usam travessões mesmo quando se pede que não: passam a vírgula. Só pontuação entre palavras, nunca hífenes nem intervalos. */
export const noDashes = (s: string) => (s || "").replace(/\s+[—–]\s+/g, ", ").replace(/(\p{L})[—–](\p{L})/gu, "$1, $2").trim();
