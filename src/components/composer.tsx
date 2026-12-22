"use client";
import { CircleFadingPlus, Clapperboard, GalleryHorizontalEnd, Image as ImageIcon, Type } from "lucide-react";

/* ---------- Formato ---------- */

const MAIN_FORMATS: { v: string; label: string; icon: React.ReactNode }[] = [
  { v: "Imagem única", label: "Imagem", icon: <ImageIcon size={16} /> },
  { v: "Carrossel", label: "Carrossel", icon: <GalleryHorizontalEnd size={16} /> },
  { v: "Reel", label: "Reel ou vídeo", icon: <Clapperboard size={16} /> },
  { v: "Stories", label: "Story", icon: <CircleFadingPlus size={16} /> },
  { v: "Texto / LinkedIn", label: "Texto", icon: <Type size={16} /> },
];

/** Formatos antigos que hoje se escolhem como Reel (vídeo). */
const AS_REEL = ["Vídeo", "TikTok", "Live"];

/** Redes onde cada formato existe. */
export function allowedFor(format: string): string[] | null {
  if (format === "Stories") return ["Instagram", "Facebook"];
  if (format === "Texto / LinkedIn") return ["Facebook", "LinkedIn", "X"];
  return null;
}

/** Seletor de formato em segmentos, com o fundo branco a deslizar. */
export function FormatPicker({ value, onChange }: { value: string; onChange: (f: string) => void }) {
  const idx = MAIN_FORMATS.findIndex((f) => f.v === (AS_REEL.includes(value) ? "Reel" : value));
  const go = (k: number, el: HTMLElement) => {
    const n = (k + MAIN_FORMATS.length) % MAIN_FORMATS.length;
    onChange(MAIN_FORMATS[n].v);
    (el.parentElement?.querySelectorAll("button")[n] as HTMLButtonElement | undefined)?.focus();
  };
  return (
    <div className="fmt-icons" role="radiogroup" aria-label="Formato">
      <span className="fmt-thumb" aria-hidden style={{ transform: `translateX(${Math.max(idx, 0) * 100}%)`, opacity: idx < 0 ? 0 : 1 }} />
      {MAIN_FORMATS.map((f, k) => (
        <button key={f.v} role="radio" aria-checked={k === idx} aria-label={f.label} title={f.label} tabIndex={k === Math.max(idx, 0) ? 0 : -1}
          className={k === idx ? "on" : ""} onClick={() => onChange(f.v)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); go(k + 1, e.currentTarget); }
            if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); go(k - 1, e.currentTarget); }
          }}>
          {f.icon}
        </button>
      ))}
      <span className="fmt-name" aria-hidden key={idx}>{MAIN_FORMATS[Math.max(idx, 0)].label}</span>
    </div>
  );
}

/* ---------- Canais ---------- */

/* ---------- Dia e hora ---------- */
/* ---------- Hashtags ---------- */

/* ---------- Legenda e hashtags ---------- */
