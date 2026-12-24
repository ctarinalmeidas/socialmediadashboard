/**
 * Tom real da marca (Cat, 24/12: as recomendações não soavam nada às publicações da marca). A referência deixa de ser uma descrição do tom:
 * passa a ser o que a marca já publicou, completo e sem alterações.
 *  1. Recolha: legendas inteiras (`competitor_posts.caption`) e o texto escrito em cada peça, transcrito tal e qual da imagem (`voice.ts`).
 *  2. Leitura: tipos de publicação que a marca repete, assinaturas e hábitos, sempre confirmados nos textos recolhidos.
 *  3. Uso: todos os pedidos que escrevem publicações levam os textos reais (`voiceText`) e o método de ideias adaptado à marca (`ideaMethod`).
 *  4. Controlo: regras medidas nos textos reais (`voiceFaults`) e comparação lado a lado com eles (`inVoice` em `voice.ts`).
 * Guardado em `insights` id `voice-<marca>` (`kind = 'voice'`, sem migração). Sem servidor nem React.
 */
import type { CompetitorPost, Insight } from "./types";
import { hasEmoji, withoutTags } from "./copy-profile";
import { IDEA_METHOD } from "./idea-method";
import { scorePosts } from "./outliers";
import { PIECE_RULE, pieceText, properNames } from "./piece-text";

export const VOICE_ID = (brandId: string) => `voice-${brandId}`;
/** Muda quando a leitura muda de método: os textos transcritos ficam, a leitura refaz-se. */
export const VOICE_VERSION = 2;
/** Abaixo disto não há hábito para seguir. */
export const MIN_PIECES = 6;
export const MAX_PIECES = 120;
/** Amostra mínima pedida pela Cat (24/12): com menos do que isto no último ano, entram as publicações anteriores. */
export const SAMPLE_MIN = 30;
/** Uma imagem que não abriu volta a ser tentada passado este tempo. */
const RETRY_MS = 3 * 86400000;

export interface VoiceFamily { name: string; when: string; cover: string; caption: string; posts: string[] }
export interface VoiceBook { families: VoiceFamily[]; signatures: string[]; habits: string[]; avoid: string[] }
export interface VoiceData {
  /** Texto escrito em cada peça, tal e qual ("" = lida e sem texto). Chave = id da publicação. */
  covers: Record<string, string>;
  /**
   * Confirmação de cada texto: cada imagem é lida duas vezes em separado. "ok" = as duas leituras coincidem (ou uma terceira desempatou);
   * "duvida" = não coincidem, por isso o texto não serve de referência ao tom.
   * "equipa" = corrigido à mão em Marca > Publicações.
   */
  checks?: Record<string, "ok" | "duvida" | "equipa">;
  /** Imagens que não abriram, com a data da tentativa: não contam como lidas nem como peças sem texto. */
  closed?: Record<string, string>;
  book?: VoiceBook;
  /** Publicações que a leitura já teve em conta. */
  read?: number;
  bookAt?: string;
  v?: number;
}
export interface VoicePiece { id: string; cover: string; caption: string; platform: string; type: string; date: string; ratio: number }
export interface Voice { pieces: VoicePiece[]; book: VoiceBook }

/** Publicações da marca do último ano, das mais recentes para as mais antigas, sem a mesma legenda repetida noutra rede. */
export function voicePosts(posts: CompetitorPost[], brandId: string, now = Date.now()): CompetitorPost[] {
  const since = new Date(now - 365 * 86400000).toISOString(), seen = new Set<string>();
  const all = posts
    .filter((p) => p.competitor_id === `self-${brandId}` && p.posted_at && (p.caption || p.media_url))
    .sort((a, b) => b.posted_at.localeCompare(a.posted_at))
    .filter((p) => { const k = plain(withoutTags(p.caption)); if (!k) return true; if (seen.has(k)) return false; seen.add(k); return true; });
  return all.slice(0, Math.min(MAX_PIECES, Math.max(SAMPLE_MIN, all.filter((p) => p.posted_at >= since).length)));
}

export const voiceData = (insights: Pick<Insight, "id" | "data">[], brandId: string): VoiceData | undefined => insights.find((i) => i.id === VOICE_ID(brandId))?.data as unknown as VoiceData | undefined;

/** O texto da imagem ainda por ler e confirmar. */
export const unread = (posts: CompetitorPost[], d: VoiceData | undefined, now = Date.now()) => posts.filter((p) => p.media_url && !d?.checks?.[p.id] && !(now - Date.parse(d?.closed?.[p.id] ?? "") < RETRY_MS));
/** Os textos de peças que servem de referência: fora os que duas leituras não confirmaram. */
export const sureCovers = (d: VoiceData | undefined): Record<string, string> => Object.fromEntries(Object.entries(d?.covers ?? {}).filter(([id]) => d?.checks?.[id] !== "duvida"));
/** Duas transcrições dizem o mesmo: as mesmas palavras, acentos e pontuação que muda o sentido; maiúsculas e quebras de linha não contam. */
export const sameText = (a: string, b: string) => { const k = (s: string) => (s || "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}?!%€]+/gu, " ").replace(/\s*([?!%€])\s*/g, "$1").trim(); return k(a) === k(b); };
/** Legenda que a rede entregou cortada ("… ver mais"): não serve de referência. */
export const cutCaption = (s: string) => /(…|\.{3})\s*(ver mais|mais|see more|more)\s*$/i.test(s.trim());
/** A leitura faz-se com 6 ou mais publicações e refaz-se, na auditoria, quando a amostra ou o método mudaram. */
export const bookDue = (n: number, d: VoiceData | undefined) => n >= MIN_PIECES && (!d?.book || d.v !== VOICE_VERSION || n !== d.read);

export function piecesOf(posts: CompetitorPost[], covers: Record<string, string>): VoicePiece[] {
  const ratio = new Map(scorePosts(posts).map((s) => [s.post.id, s.ratio]));
  return posts.map((p) => ({ id: p.id, cover: covers[p.id] ?? "", caption: cutCaption(p.caption) ? "" : p.caption, platform: p.platform, type: p.media_type, date: p.posted_at.slice(0, 10), ratio: ratio.get(p.id) ?? 0 })).filter((p) => p.cover || p.caption.trim());
}

/** A voz pronta a usar; null enquanto a marca não tiver leitura. */
export function voiceOf(db: { insights: Pick<Insight, "id" | "data">[]; competitor_posts: CompetitorPost[] }, brandId: string): Voice | null {
  const d = voiceData(db.insights, brandId);
  if (!d?.book) return null;
  const pieces = piecesOf(voicePosts(db.competitor_posts, brandId), sureCovers(d));
  return pieces.length >= MIN_PIECES ? { pieces, book: d.book } : null;
}

/** Os nomes próprios da marca, para os textos das peças em maiúsculas passarem a maiúsculas e minúsculas normais. */
export const namesOf = (brand: string, posts: Pick<CompetitorPost, "caption">[]) => properNames(brand, posts.map((p) => withoutTags(p.caption)));

/* ---------- Medidas ---------- */

export const plain = (s: string) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const wordsIn = (s: string) => plain(s).split(" ").filter(Boolean).length;
/** Títulos de artigo ou de pesquisa. "O que nos foi ensinado" não entra: só as formas que abrem uma explicação. */
const ARTICLE = /^(como\s+\p{L}+(ar|er|ir|or)\b|onde\s+(comprar|encontrar)|porqu[eê]\b|por que\b|qual (é )?(o|a)\b|quais\b|o (impacto|papel|poder|segredo|guia)\b|a (import[aâ]ncia|diferen[cç]a|arte)\b|guia\b|tudo sobre|benef[ií]cios|vantagens|\d+ (dicas|erros|formas|raz[oõ]es|passos|maneiras|motivos)|(dois|tr[eê]s|quatro|cinco|seis|sete) (dicas|erros|formas|raz[oõ]es|passos|maneiras|motivos))/iu;
const firstLine = (s: string) => withoutTags(s).split("\n").map((x) => x.trim()).find(Boolean) ?? "";
const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " / ").trim();

/** As frases curtas que servem de modelo ao texto da peça: o que está escrito nas imagens; sem texto nas imagens, a primeira linha das legendas. */
export function lines(v: Voice): { kind: "peça" | "legenda"; texts: string[] } {
  const covers = v.pieces.map((p) => p.cover).filter(Boolean);
  if (covers.length >= MIN_PIECES) return { kind: "peça", texts: covers };
  return { kind: "legenda", texts: v.pieces.map((p) => firstLine(p.caption)).filter(Boolean) };
}
function measures(v: Voice) {
  const { kind, texts } = lines(v), n = texts.length || 1, len = texts.map(wordsIn).sort((a, b) => a - b);
  const share = (f: (s: string) => boolean) => texts.filter(f).length / n;
  return { kind, n: texts.length, mid: len[Math.floor((len.length - 1) / 2)] ?? 0, max: len[Math.round((len.length - 1) * 0.9)] ?? 0, article: share((s) => ARTICLE.test(s)), question: share((s) => s.includes("?")), colon: share((s) => s.includes(":")), exclaim: share((s) => s.includes("!")), emoji: share(hasEmoji) };
}

/** Porque um texto de peça não podia estar no feed da marca; vazio quando passa. `caption`, se existir, só se verifica contra a cópia. */
export function voiceFaults(title: string, v: Voice | null | undefined, caption = ""): string[] {
  if (!v) return [];
  const m = measures(v), out: string[] = [], t = title.trim();
  if (m.n >= MIN_PIECES) {
    if (m.article < 0.1 && ARTICLE.test(t)) out.push(`“${t}” é um título de artigo ou de pesquisa; a marca não escreve assim nas publicações`);
    if (m.question < 0.05 && t.includes("?")) out.push("a marca não usa perguntas no texto das peças");
    if (m.colon < 0.05 && t.includes(":")) out.push("a marca não usa dois pontos no texto das peças");
    if (wordsIn(t) > m.max + 3) out.push(`o texto da peça tem ${wordsIn(t)} palavras; a marca usa até ${m.max}`);
  }
  const mine = plain(t);
  // Uma assinatura da marca pode repetir-se dentro do texto; a peça inteira não.
  const signed = new Set(v.book.signatures.map(plain));
  if (mine && v.pieces.some((p) => plain(p.cover) === mine || (wordsIn(t) >= 3 && !signed.has(mine) && plain(pieceText(p.cover).head) === mine))) out.push("repete o texto de uma peça já publicada");
  if (copied(caption, v)) out.push("copia uma frase inteira de uma legenda já publicada");
  return out;
}
/** Uma frase longa que já existe, tal e qual, numa legenda publicada (as assinaturas e as chamadas à ação habituais não contam). */
function copied(caption: string, v: Voice): boolean {
  if (!caption) return false;
  const all = v.pieces.map((p) => plain(p.caption));
  return withoutTags(caption).split(/\n|(?<=[.!?])\s+/).map(plain).some((s) => s.split(" ").length >= 9 && all.filter((c) => c.includes(s)).length === 1);
}

/* ---------- Texto para os pedidos ---------- */

/** Legendas completas, a variar os tipos de publicação e a começar pelas de melhor resultado. Entram inteiras ou não entram. */
export function samples(v: Voice, max: number, chars: number): VoicePiece[] {
  const byRatio = [...v.pieces].filter((p) => withoutTags(p.caption).length > 15).sort((a, b) => b.ratio - a.ratio);
  const lists = [...v.book.families.map((f) => byRatio.filter((p) => f.posts.includes(p.id))), byRatio];
  const out: VoicePiece[] = [];
  let left = chars;
  for (let i = 0; i < byRatio.length && out.length < max; i++) for (const l of lists) {
    const p = l[i];
    if (!p || out.includes(p) || out.length >= max || p.caption.length > left) continue;
    out.push(p); left -= p.caption.length;
  }
  return out;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** `full = false`: só o texto das peças e os tipos, para os pedidos que ainda não escrevem legendas. */
export function voiceText(v: Voice | null | undefined, full = true): string {
  if (!v) return "";
  const m = measures(v), b = v.book, by = new Map(v.pieces.map((p) => [p.id, p])), total = b.families.reduce((t, f) => t + f.posts.length, 0) || 1;
  const text = (p: VoicePiece) => (m.kind === "peça" ? p.cover : firstLine(p.caption));
  const seen = new Set<string>();
  const fam = b.families.map((f) => {
    const ex = f.posts.map((id) => by.get(id)).filter((p): p is VoicePiece => !!p && !!text(p)).slice(0, 14);
    ex.forEach((p) => seen.add(p.id));
    return `• ${f.name} (${pct(f.posts.length / total)} das publicações). Quando: ${f.when} Texto da peça: ${f.cover} Legenda: ${f.caption}\n${ex.map((p) => `   «${oneLine(text(p))}»`).join("\n")}`;
  });
  const rest = v.pieces.filter((p) => !seen.has(p.id) && text(p)).slice(0, 20);
  return [
    `VOZ REAL DA MARCA (transcrita de ${v.pieces.length} publicações, sem alterações; é a referência do tom e vale mais do que qualquer descrição)`,
    `Tipos de publicação que a marca faz, com o texto ${m.kind === "peça" ? "escrito nas peças" : "da primeira linha das legendas"} (a barra separa linhas):\n${fam.join("\n")}`,
    rest.length ? `Outras:\n${rest.map((p) => `   «${oneLine(text(p))}»`).join("\n")}` : "",
    b.signatures.length ? `Assinaturas que se repetem e podem voltar a usar-se tal e qual: ${b.signatures.map((s) => `«${s}»`).join(" ")}` : "",
    b.habits.length ? `Como escreve:\n${b.habits.map((h) => `- ${h}`).join("\n")}` : "",
    b.avoid.length ? `O que nunca faz:\n${b.avoid.map((h) => `- ${h}`).join("\n")}` : "",
    `Medido: o texto habitual tem ${m.mid} palavras e raramente passa de ${m.max}; ${pct(m.question)} são perguntas, ${pct(m.exclaim)} têm ponto de exclamação, ${pct(m.article)} são títulos do género “Como fazer…” ou “Onde comprar…”.`,
    full ? `Legendas completas, tal como foram publicadas:\n${samples(v, 12, 14000).map((p) => `<legenda peça="${oneLine(p.cover).replace(/"/g, "'")}">\n${p.caption.trim()}\n</legenda>`).join("\n")}` : "",
    "COMO USAR A VOZ\n" +
    "- Cada publicação pertence a um dos tipos acima, na proporção em que a marca os faz. O título é o texto que fica escrito na peça: tem de poder estar no meio da lista sem se notar a diferença (mesma construção, comprimento, emoção e pontuação). Escreve-o em maiúsculas e minúsculas normais, mesmo que nas peças esteja todo em maiúsculas: isso é do design.\n" +
    `- Nas propostas com title e sub: ${PIECE_RULE}\n` +
    "- Os dados escolhem o assunto, o produto e o formato; nunca a frase. Uma pesquisa do Google, uma palavra-chave ou uma conclusão da Analítica não se escreve no título nem na legenda: o que ela decidiu explica-se nos campos de justificação.\n" +
    "- A legenda segue o ritmo, o tamanho, o tratamento, os emojis e o fecho das legendas acima. Frases novas, nunca copiadas.\n" +
    "- Se a marca não faz tutoriais nem listas, não proponhas tutoriais nem listas. Se faz receitas, a receita vai completa.",
  ].filter(Boolean).join("\n\n");
}

/**
 * O método das ideias quando se conhece a voz: ficam o rigor e o assunto concreto; a forma passa a ser a da marca. Os exemplos e a proibição de
 * metáforas do método geral empurravam todas as marcas para o mesmo título de tutorial.
 */
export function ideaMethod(v: Voice | null | undefined): string {
  if (!v) return IDEA_METHOD;
  const facts = IDEA_METHOD.slice(IDEA_METHOD.indexOf("FACTOS\n"), IDEA_METHOD.indexOf("ESCRITA:"));
  return (
    "COMO É UMA BOA IDEIA\n" +
    "- Parece uma publicação que esta marca faria amanhã e traz um assunto que ainda não tratou: um produto, um momento à mesa ou de uso, um gesto do processo, uma pessoa, uma receita, conforme o que ela publica.\n" +
    "- Nem genérica nem rebuscada. Uma frase com emoção só serve se partir de uma cena ou de um produto concreto desta marca; se servisse a outra marca qualquer, troca-a.\n" +
    "- Fica desenvolvida até ao fim no tipo de publicação a que pertence: uma receita leva ingredientes e passos; uma frase sobre uma imagem leva a cena bem descrita e a legenda completa. Não acrescentes explicações onde a marca não as dá.\n" +
    "- Replica o mecanismo do que já resultou, dito à maneira da marca. Nunca copia frases dos concorrentes.\n" +
    facts +
    "ESCRITA: português de Portugal, na voz real da marca. Sem travessões e sem frases de texto gerado por IA."
  );
}
