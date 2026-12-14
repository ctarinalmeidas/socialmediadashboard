/**
 * Verificação rápida de uma legenda, rede a rede, sem IA.
 * Regras da skill caption-writer: a primeira linha decide tudo (tem de caber antes do "…mais"),
 * hashtags com conta, links onde funcionam e uma só chamada à ação.
 * Os números são aproximados e mudam com as redes: rever de três em três meses.
 */

export interface CaptionRule { fold: number; tags: [number, number]; links: boolean; note: string }

export const CAPTION_RULES: Record<string, CaptionRule> = {
  Instagram: { fold: 125, tags: [0, 5], links: false, note: "Guardados e envios por mensagem são o que mais conta." },
  Facebook: { fold: 80, tags: [0, 2], links: true, note: "Hashtags quase não ajudam. Conversa e partilhas contam mais." },
  LinkedIn: { fold: 140, tags: [0, 5], links: true, note: "Tempo de leitura e comentários na primeira hora. Linhas curtas ajudam." },
  TikTok: { fold: 100, tags: [0, 5], links: false, note: "Palavras que as pessoas pesquisam na legenda ajudam a pesquisa do TikTok." },
  YouTube: { fold: 100, tags: [0, 3], links: true, note: "O título e as primeiras linhas da descrição são o que aparece." },
  X: { fold: 280, tags: [0, 2], links: true, note: "O texto todo, com hashtags e links, tem de caber em 280 caracteres." },
  Pinterest: { fold: 100, tags: [0, 5], links: true, note: "Palavras-chave no título e na descrição contam mais do que hashtags." },
};

export const GOALS = [
  { v: "guardados", label: "Guardados", cta: "Guarde para mais tarde" },
  { v: "comentarios", label: "Comentários", cta: "E por aí, como fazem?" },
  { v: "partilhas", label: "Partilhas", cta: "Envie a quem precisa de saber" },
  { v: "cliques", label: "Cliques", cta: "Link na bio" },
  { v: "notoriedade", label: "Notoriedade", cta: "" },
  { v: "venda", label: "Venda", cta: "Encomende já" },
];

const GREETING = /^(ol[áa]|bom dia|boa tarde|boa noite|feliz|happy|hoje [ée] dia|sabia que)\b/i;
const CTA = /\b(guarde|guarda|partilhe|partilha|envie|envia|comente|comenta|diga-nos|conte-nos|link na bio|clique|clica|encomende|compre|compra|saiba mais|reserve|inscreva|subscreva|siga|segue)\b/gi;

export interface Check { ok: boolean; text: string }

export function firstLine(caption: string): string {
  return caption.trim().split(/\n/)[0]?.trim() ?? "";
}

/** Regras da marca que a verificação aplica (Identidade, Conteúdo > palavras-chave e fontes). */
export interface BrandCheck { banned?: string[]; noClaims?: string[]; keywords?: string[]; sources?: { claim: string; checked: boolean }[] }

const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Sinais de texto gerado por IA (skill copywriting, references/ai-tells.md, adaptado ao português).
 * Cada padrão aparece uma vez na lista, com o trecho encontrado.
 */
const TELLS: { re: RegExp; text: string }[] = [
  { re: /\bn[ãa]o [ée] (s[óo] |apenas |sobre )?[^.!?\n]{1,60}[,.;:]\s*[ée](?=\s)/i, text: "“Não é X, é Y”: diz logo o que é, com a razão concreta." },
  { re: /\bn[ãa]o (s[óo]|apenas) [^.!?\n]{1,60},? mas (tamb[ée]m )?/i, text: "“Não só X, mas também Y”: escolhe o mais forte e di-lo." },
  { re: /\bsem [^,.\n]{1,30}, sem [^,.\n]{1,30}/i, text: "Lista “sem X, sem Y”: diz o que acontece em vez do que não acontece." },
  { re: /\b(o resultado|o segredo|a verdade|a melhor parte|a diferen[çc]a|o truque|porqu[êe])\?\s/i, text: "Pergunta retórica seguida da resposta (“O resultado?”): apaga a pergunta e fica com a resposta." },
  { re: /\b(o segredo|a melhor parte|uma palavra|a verdade|spoiler)\s*:/i, text: "Revelação com dois pontos: escreve como frase normal." },
  { re: /\s[—–]\s|[—]/, text: "Travessão: numa legenda soa a texto gerado. Usa ponto, vírgula ou parênteses." },
  { re: /\b(mergulh(ar|e|a)|jornada|elevar|eleve|desbloque(ar|ie)|potenci(ar|e)|no mundo (acelerado|de hoje|atual)|experi[êe]ncia [úu]nica|verdadeiramente|inesquec[íi]vel|transforma(r|dor)|descobr(e|a) o poder|fascinante|revolucion[áa]ri[oa]|incr[íi]vel)\b/i, text: "Vocabulário vazio que soa a IA" },
  { re: /(!.*){3,}/s, text: "Muitos pontos de exclamação. Um chega." },
];

export function aiTells(caption: string): Check[] {
  return TELLS.flatMap((t) => {
    const m = caption.match(t.re);
    if (!m) return [];
    const word = t.text.startsWith("Vocabulário") ? `: “${m[0].trim()}”. Troca por uma palavra concreta.` : "";
    return [{ ok: false, text: t.text + word }];
  });
}

export function checkCaption(caption: string, hashtags: string, platform: string, brand?: BrandCheck): Check[] {
  const rule = CAPTION_RULES[platform] ?? CAPTION_RULES.Instagram;
  const text = caption.trim();
  if (!text) return [];
  const out: Check[] = [];
  const first = firstLine(text);
  out.push(first.length <= rule.fold
    ? { ok: true, text: `A primeira linha cabe antes do “…mais” (${first.length} de ${rule.fold} caracteres).` }
    : { ok: false, text: `A primeira linha passa do “…mais” (${first.length} de ${rule.fold} caracteres). Encurta-a para prender logo.` });
  if (GREETING.test(first)) out.push({ ok: false, text: "Começa com uma saudação ou uma data. A primeira linha deve dar uma razão para ler a segunda." });
  const tags = (hashtags + " " + text).match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0;
  const [, max] = rule.tags;
  out.push(tags <= max
    ? { ok: true, text: tags ? `${tags} ${tags === 1 ? "hashtag" : "hashtags"}: dentro do que funciona no ${platform}.` : `Sem hashtags.` }
    : { ok: false, text: `${tags} hashtags. No ${platform} funcionam até ${max}; mais do que isso parece spam.` });
  if (!rule.links && /https?:\/\/|www\./i.test(text)) out.push({ ok: false, text: `Os links não são clicáveis na legenda do ${platform}. Usa “link na bio”.` });
  const ctas = new Set((text.match(CTA) ?? []).map((x) => x.toLowerCase()));
  if (ctas.size === 0) out.push({ ok: false, text: "Sem chamada à ação. Diz o que queres que a pessoa faça (guardar, comentar, enviar, clicar)." });
  else if (ctas.size > 2) out.push({ ok: false, text: "Várias chamadas à ação. Uma só funciona melhor." });
  else out.push({ ok: true, text: "Tem uma chamada à ação." });
  out.push(...aiTells(text));
  if (brand) {
    const t = norm(text);
    const hit = (list?: string[]) => (list ?? []).filter((w) => w.trim() && t.includes(norm(w.replace(/[“”"]/g, "").trim())));
    const banned = hit(brand.banned);
    if (banned.length) out.push({ ok: false, text: `Usa palavras que a marca evita: ${banned.join(", ")}.` });
    const claims = hit(brand.noClaims);
    if (claims.length) out.push({ ok: false, text: `Faz uma afirmação que a marca não pode fazer: ${claims.join(", ")}.` });
    const kws = (brand.keywords ?? []).filter(Boolean);
    if ((platform === "Instagram" || platform === "TikTok") && kws.length) {
      const k = kws.find((w) => norm(text.slice(0, 160)).includes(norm(w)));
      out.push(k ? { ok: true, text: `A palavra-chave “${k}” aparece no início: ajuda a pesquisa.` } : { ok: false, text: `Nenhuma palavra-chave da marca na primeira frase (ex.: “${kws[0]}”). Ajuda a pesquisa no ${platform}.` });
    }
    if (/\d+(?:[.,]\d+)?\s?%|\b\d{2,}[.,]?\d*\s?(?:mil|milhões|pessoas|portugueses|anos)\b/i.test(text)) {
      const ok = (brand.sources ?? []).some((s) => s.checked && s.claim && /\d/.test(s.claim) && t.includes(norm(s.claim).match(/\d+(?:[.,]\d+)?/)?.[0] ?? "§"));
      out.push(ok ? { ok: true, text: "O número da legenda está nos factos confirmados." } : { ok: false, text: "Tem um número ou estatística. Confirma a fonte original em Marca > Conteúdo > Factos e fontes antes de publicar." });
    }
  }
  return out;
}

import type { Brand } from "./types";
export function brandCheck(b?: Brand | null): BrandCheck | undefined {
  if (!b) return undefined;
  const pr = b.profile ?? {};
  return { banned: [...(pr.banned ?? []), ...(b.words_avoid ?? "").split(",").map((w) => w.trim()).filter(Boolean)], noClaims: pr.noClaims, keywords: (b.keywords ?? []).flatMap((k) => [k.primary, ...k.cluster]).filter(Boolean), sources: b.sources };
}
