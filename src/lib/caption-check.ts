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

export function checkCaption(caption: string, hashtags: string, platform: string): Check[] {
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
  return out;
}
