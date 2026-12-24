/**
 * O texto de uma peça, sempre com a mesma apresentação (Cat, 24/12): a frase principal e a que a acompanha, em maiúsculas e minúsculas normais,
 * venha o texto como vier do design ("CADA FATIA, uma memória"). Só muda a apresentação: a transcrição guardada fica tal e qual.
 */
export interface PieceText { head: string; sub: string }

const LETTER = /\p{L}/gu;
const letters = (s: string) => (s.match(LETTER) ?? []).length;
const allCaps = (s: string) => letters(s) > 0 && s === s.toUpperCase() && s !== s.toLowerCase();
const key = (w: string) => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/** Nomes próprios e siglas da marca, com a grafia que mais usa a meio das frases das legendas (Envendos, DOP). */
export function properNames(brand: string, captions: string[]): Map<string, string> {
  const seen = new Map<string, Map<string, number>>();
  for (const c of captions) for (const line of c.split("\n")) {
    const ws = line.split(/\s+/).filter(Boolean);
    ws.forEach((w, i) => {
      const prev = ws[i - 1] ?? "", next = ws[i + 1] ?? "", bare = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
      // O início das frases e as palavras de um trecho em maiúsculas não dizem nada sobre a grafia.
      if (!bare || /^[#@]/.test(w) || !prev || !/[\p{L}\p{N},;)]$/u.test(prev)) return;
      if (allCaps(w) && [prev, next].some((x) => letters(x) > 1 && allCaps(x))) return;
      const m = seen.get(key(w)) ?? new Map<string, number>();
      m.set(bare, (m.get(bare) ?? 0) + 1);
      seen.set(key(w), m);
    });
  }
  const out = new Map<string, string>();
  for (const [k, m] of seen) {
    const [best, n] = [...m].sort((a, b) => b[1] - a[1])[0];
    if (best !== k && n > (m.get(k) ?? 0)) out.set(k, best);
  }
  for (const w of brand.split(/\s+/)) if (letters(w) > 2) out.set(key(w), w);
  return out;
}

/** Um trecho em maiúsculas passa a maiúsculas e minúsculas normais; o resto fica como está. */
function calm(s: string, names: Map<string, string>): string {
  const text = s.replace(/\s+/g, " ").trim();
  let out = text;
  if (allCaps(text) && letters(text) > 3) out = text.split(" ").map((w) => { const k = key(w), n = names.get(k); return n ? w.toLowerCase().replace(k, n) : w.toLowerCase(); }).join(" ");
  out = out.replace(/(^|[^.][.!?]\s+)([^\p{L}\p{N}]*)(\p{Ll})/gu, (_, a: string, b: string, c: string) => a + b + c.toUpperCase());
  // Um só ponto no fim de uma frase única não acrescenta nada; as reticências e as duas frases seguidas ficam.
  if (/[^.]\.$/.test(out) && !/[.!?]\s/.test(out)) out = out.slice(0, -1);
  return out.replace(/[,;:]$/, "");
}

/** Junta as palavras seguidas com o mesmo peso (em maiúsculas ou não). */
function runs(line: string): string[] {
  const out: { caps: boolean; words: string[] }[] = [];
  for (const w of line.split(/\s+/).filter(Boolean)) {
    const last = out[out.length - 1], neutral = letters(w) === 0 || (letters(w) === 1 && !!last), caps = allCaps(w);
    if (last && (neutral || last.caps === caps || !letters(last.words.join("")))) { last.words.push(w); if (!neutral) last.caps = caps; } else out.push({ caps, words: [w] });
  }
  // Uma sigla isolada (DOP, IGP) não é outra frase: só conta um início ou um fim em maiúsculas com duas ou mais palavras.
  const strong = (r: { caps: boolean; words: string[] }) => r.caps && r.words.length >= 2 && letters(r.words.join("")) >= 6;
  return out.length === 2 && out.some(strong) ? out.map((r) => r.words.join(" ")) : [line];
}

/** `sub`, quando já vem à parte, vale mais do que o que se deduz do texto. */
export function pieceText(text: string, names: Map<string, string> = new Map(), sub = ""): PieceText {
  const lines = (text || "").split(/\s*\n\s*/).map((l) => l.trim()).filter((l) => letters(l) || /\d/.test(l)).flatMap(runs);
  const caps = lines.filter(allCaps), rest = lines.filter((l) => !allCaps(l));
  // Com pesos diferentes, as maiúsculas são a frase principal; com o mesmo peso, o texto é uma só frase.
  const split = caps.length > 0 && rest.length > 0 && caps.some((l) => letters(l) > 3);
  const head = calm((split ? caps : lines).join(" "), names), second = calm(sub, names) || (split ? calm(rest.join(" "), names) : "");
  return { head, sub: second.toLowerCase() === head.toLowerCase() ? "" : second };
}

/** O que se pede ao modelo em todas as recomendações. */
export const PIECE_RULE =
  "title leva só a frase principal da peça e sub a frase mais pequena que a acompanha (o remate ou a assinatura, como a marca faz; até 8 palavras). " +
  "Preenche sempre as duas; sub não repete o title nem explica a ideia. As duas em maiúsculas e minúsculas normais e sem ponto final.";
/** Para as notas do banco de ideias e do briefing. */
export const pieceNote = (title: string, sub?: string) => (sub ? `Na peça: “${title}”, “${sub}”` : "");
