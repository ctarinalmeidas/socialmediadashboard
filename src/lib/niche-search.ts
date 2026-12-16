import "server-only";
/**
 * O que as pessoas pesquisam no Google sobre cada palavra do nicho (grátis, sugestões da caixa de pesquisa do Google).
 * Não chega a palavra sozinha ("presunto"): pede frases com começos e fins habituais ("onde comprar presunto",
 * "presunto para", "como conservar presunto", "qual o melhor presunto") e fica só com frases de 2 ou mais palavras.
 * As perguntas (como, onde, qual, quanto, porque, o que, pode, é) ficam à parte.
 */

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
const QUESTION = /^(como|onde|qual|quais|quanto|quantos|quantas|quando|porque|porquê|por que|o que|pode|posso|é |e |deve|faz)/i;

async function suggest(q: string, cc: string): Promise<string[]> {
  const hl = cc === "pt" ? "pt-PT" : cc === "br" ? "pt-BR" : cc;
  try {
    const r = await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&hl=${hl}&gl=${cc}&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(8000), cache: "no-store", headers: { "User-Agent": UA } });
    if (!r.ok) return [];
    const j = (await r.json()) as [string, string[]];
    return j[1] ?? [];
  } catch { return []; }
}

export async function googleLongTail(k: string, country: string): Promise<{ searches: string[]; questions: string[] }> {
  const cc = (country || "PT").toLowerCase();
  const base = k.trim().toLowerCase();
  const asks = cc === "pt" || cc === "br"
    ? [`${base} `, `${base} para`, `${base} com`, `${base} de`, `onde comprar ${base}`, `como ${base}`, `como conservar ${base}`, `qual o melhor ${base}`, `${base} preço`, `${base} receitas`]
    : [`${base} `, `how ${base}`, `best ${base}`, `${base} for`];
  const all = (await Promise.all(asks.map((q) => suggest(q, cc)))).flat();
  const seen = new Set<string>();
  const clean = all.map((x) => x.trim().toLowerCase()).filter((x) => {
    if (seen.has(x) || x === base || x.split(/\s+/).length < 2) return false;
    seen.add(x);
    return true;
  });
  return { searches: clean.filter((x) => !QUESTION.test(x)).slice(0, 14), questions: clean.filter((x) => QUESTION.test(x)).slice(0, 10) };
}
