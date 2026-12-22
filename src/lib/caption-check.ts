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
