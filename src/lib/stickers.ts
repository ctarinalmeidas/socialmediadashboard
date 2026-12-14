import type { Slide } from "./types";

/** Stickers dos stories do Instagram e do Facebook, com os nomes que a Meta usa em português. */
export const STICKERS = [
  { v: "poll", label: "Sondagem", ph: "Pergunta da sondagem", opts: ["Sim", "Não"] },
  { v: "question", label: "Perguntas", ph: "Faz-me uma pergunta" },
  { v: "quiz", label: "Quiz", ph: "Pergunta do quiz", opts: ["", "", ""] },
  { v: "slider", label: "Barra de emoji", ph: "O que achas?", opts: ["😍"] },
  { v: "countdown", label: "Contagem decrescente", ph: "Nome do evento", opts: [""] },
  { v: "link", label: "Link", ph: "Texto do link", opts: [""] },
  { v: "addyours", label: "Adiciona o teu", ph: "Mostra-nos a tua tábua" },
  { v: "mention", label: "Menção", ph: "@conta" },
  { v: "location", label: "Localização", ph: "Nome do local" },
] as const;

export type StickerKind = (typeof STICKERS)[number]["v"];

export const stickerDef = (k: string) => STICKERS.find((s) => s.v === k);

/** O tipo do sticker: o escolhido, senão deduzido do texto antigo (campo livre). */
export function stickerKindOf(s: Slide): StickerKind | "" {
  if (s.stickerKind && stickerDef(s.stickerKind)) return s.stickerKind as StickerKind;
  const t = (s.sticker ?? "").toLowerCase();
  if (!t.trim()) return "";
  if (t.includes("sondagem")) return "poll";
  if (t.includes("quiz")) return "quiz";
  if (t.includes("contagem")) return "countdown";
  if (t.includes("link") || t.includes("http")) return "link";
  if (t.startsWith("@")) return "mention";
  return "question";
}

/** O texto do sticker sem o nome do tipo à frente ("Sondagem: Doce ou salgado?" → "Doce ou salgado?"). */
export function stickerText(s: Slide): string {
  const t = (s.sticker ?? "").trim();
  if (s.stickerKind) return t;
  return t.replace(/^(sondagem|pergunta|perguntas|quiz|contagem( decrescente)?|link)\s*[:·-]\s*/i, "");
}

/** Linha curta para textos (brief copiado, link do design). */
export function stickerLine(s: Slide): string {
  const k = stickerKindOf(s);
  if (!k) return "";
  const d = stickerDef(k)!;
  const opts = (s.stickerOpts ?? []).filter((o) => o.trim());
  return [d.label, stickerText(s), opts.length ? `(${opts.join(" / ")})` : ""].filter(Boolean).join(": ").replace(/: \(/, " (");
}
