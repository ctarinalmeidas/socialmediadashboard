import type { BrandField, PostStatus } from "./types";

export const STATUSES: PostStatus[] = [
  "Ideia",
  "Briefing",
  "Em produção",
  "Revisão interna",
  "Para aprovação",
  "Alterações pedidas",
  "Rejeitado",
  "Aprovado",
  "Agendado",
  "Publicado",
];

/** Estados que o cliente pode ver na vista de aprovação. */
export const CLIENT_STATUSES: PostStatus[] = [
  "Para aprovação",
  "Alterações pedidas",
  "Rejeitado",
  "Aprovado",
  "Agendado",
  "Publicado",
];

/** Estados em que o brief interessa aos criativos. */
export const CREATIVE_STATUSES: PostStatus[] = [
  "Briefing",
  "Em produção",
  "Revisão interna",
  "Alterações pedidas",
  "Rejeitado",
];

export const FORMATS = [
  "Carrossel",
  "Reel",
  "Imagem única",
  "Stories",
  "Vídeo",
  "TikTok",
  "Live",
  "Texto / LinkedIn",
];

export const VIDEO_FORMATS = ["Reel", "Vídeo", "TikTok", "Stories", "Live"];

export const PLATFORMS = ["Instagram", "Facebook", "TikTok", "LinkedIn", "X", "YouTube", "Pinterest"];

export const STATUS_TONE: Record<PostStatus, string> = {
  Ideia: "neutral",
  Briefing: "sand",
  "Em produção": "peach",
  "Revisão interna": "lilac",
  "Para aprovação": "sky",
  "Alterações pedidas": "peach",
  Rejeitado: "rose",
  Aprovado: "sage",
  Agendado: "sage",
  Publicado: "ink",
};

export const BRAND_FIELDS: { key: BrandField; label: string; long?: boolean; group: string }[] = [
  { key: "sector", label: "Setor", group: "Identidade" },
  { key: "positioning", label: "Posicionamento", long: true, group: "Identidade" },
  { key: "audience", label: "Público", long: true, group: "Identidade" },
  { key: "tone", label: "Tom de voz", long: true, group: "Identidade" },
  { key: "visual", label: "Linha visual", long: true, group: "Identidade" },
  { key: "palette", label: "Paleta (hex, separados por vírgula)", group: "Identidade" },
  { key: "fonts", label: "Tipografia", group: "Identidade" },
  { key: "dos", label: "Fazer", long: true, group: "Identidade" },
  { key: "donts", label: "Evitar", long: true, group: "Identidade" },
  { key: "pillars", label: "Pilares (separados por vírgula)", group: "Estratégia" },
  { key: "strategy", label: "Estratégia", long: true, group: "Estratégia" },
  { key: "goals", label: "Objetivos", long: true, group: "Estratégia" },
  { key: "frequency", label: "Frequência", group: "Estratégia" },
  { key: "hashtags", label: "Hashtags", group: "Estratégia" },
  { key: "competitors", label: "Concorrência", long: true, group: "Estratégia" },
  { key: "opportunities", label: "Oportunidades", long: true, group: "Estratégia" },
  { key: "working", label: "O que resulta", long: true, group: "Aprendizagens" },
  { key: "notworking", label: "O que não resulta", long: true, group: "Aprendizagens" },
];

export const COUNTRIES = [
  { v: "PT", label: "Portugal" }, { v: "ES", label: "Espanha" }, { v: "BR", label: "Brasil" },
  { v: "FR", label: "França" }, { v: "GB", label: "Reino Unido" }, { v: "US", label: "Estados Unidos" },
];

/** Tamanhos recomendados (Buffer, 2026). */
export const RATIOS: { v: string; size: string; label: string }[] = [
  { v: "4:5", size: "1080×1350", label: "Vertical 4:5" },
  { v: "3:4", size: "1080×1440", label: "Vertical 3:4" },
  { v: "1:1", size: "1080×1080", label: "Quadrado 1:1" },
  { v: "9:16", size: "1080×1920", label: "Ecrã inteiro 9:16" },
  { v: "1.91:1", size: "1200×630", label: "Horizontal 1.91:1" },
  { v: "16:9", size: "1920×1080", label: "Horizontal 16:9" },
  { v: "2:3", size: "1000×1500", label: "Pin 2:3" },
];

const FULL_SCREEN = ["Reel", "Stories", "TikTok"];

/** Tamanho por defeito de uma rede, conforme o formato. */
export function defaultRatio(platform: string, format: string): string {
  if (FULL_SCREEN.includes(format) || platform === "TikTok") return "9:16";
  if (platform === "YouTube") return format === "Vídeo" ? "16:9" : "9:16";
  if (platform === "Pinterest") return "2:3";
  if (platform === "LinkedIn" && format === "Vídeo") return "16:9";
  if (platform === "X") return format === "Vídeo" ? "16:9" : "1:1";
  if (platform === "Facebook" && format === "Carrossel") return "1:1";
  return "4:5";
}
