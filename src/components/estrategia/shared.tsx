"use client";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import type { Brand, StrategyState } from "@/lib/types";
import { stratOf } from "@/lib/strategy";

export type StepId = "auditoria" | "publico" | "voz" | "pilares" | "tipo" | "visual" | "redes" | "objetivos" | "adaptar";
export type StepProps = { brand: Brand; save: (b: Brand) => void; go?: (s: StepId) => void; after?: string };

/** Guarda uma parte do estado da Estratégia (brands.strat) sem tocar no resto. */
export const saveStrat = (brand: Brand, save: (b: Brand) => void, patch: Partial<StrategyState>) => save({ ...brand, strat: { ...stratOf(brand), ...patch } });

/** Falta de dados: diz o que falta e onde se vai buscar. Nunca números de exemplo. */
export function NeedData({ text, href, cta }: { text: string; href?: string; cta?: string }) {
  return (
    <div className="need-data">
      <span>{text}</span>
      {href && <Link href={href} className="btn sm">{cta ?? "Recolher dados"} <ArrowRight /></Link>}
    </div>
  );
}

export const x1 = (n: number | null | undefined) => (n === null || n === undefined ? "–" : `${n.toFixed(1).replace(".", ",")}×`);
export const pc = (n: number | null | undefined) => (n === null || n === undefined ? "–" : `${Math.round(n * 100)}%`);
export const n1 = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toLocaleString("pt-PT", { maximumFractionDigits: 1 }));

/** Barra dupla: a marca e a média dos concorrentes na mesma escala. */
export function VsBar({ label, me, them, fmt = n1, note }: { label: string; me: number | null; them: number | null; fmt?: (n: number | null) => string; note?: string }) {
  const max = Math.max(me ?? 0, them ?? 0, 0.0001);
  return (
    <div className="vs">
      <div className="vs-top"><span>{label}</span>{note && <span className="tiny muted">{note}</span>}</div>
      <div className="vs-line"><span className="vs-who">Marca</span><span className="vs-track"><i className="vs-me" style={{ width: me === null ? 0 : `${(me / max) * 100}%` }} /></span><b>{fmt(me)}</b></div>
      <div className="vs-line"><span className="vs-who">Concorrentes</span><span className="vs-track"><i className="vs-them" style={{ width: them === null ? 0 : `${(them / max) * 100}%` }} /></span><b>{fmt(them)}</b></div>
    </div>
  );
}

/** Compara dois valores e diz em palavras (sem números inventados: sem um dos lados, não diz nada). */
export function verdict(me: number | null, them: number | null, higherIsBetter = true): string {
  if (me === null || them === null || !them) return "";
  const r = me / them;
  if (r >= 1.2) return higherIsBetter ? "acima" : "a mais";
  if (r <= 0.8) return higherIsBetter ? "abaixo" : "a menos";
  return "em linha";
}

/** Pontuação de 1 a 5 em pontos. */
export function Score({ n, label }: { n: number; label?: string }) {
  const v = Math.max(0, Math.min(5, Math.round(n)));
  return <span className={`score s${v}`} role="img" aria-label={`${label ? label + ": " : ""}${v} em 5`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= v ? "on" : ""} />)}</span>;
}

/** Citação real com a origem; marcada como confirmada quando foi encontrada tal e qual no texto lido. */
export function Quote({ text, source, ok }: { text: string; source: string; ok?: boolean }) {
  return (
    <blockquote className="q-real">
      <span>&ldquo;{text}&rdquo;</span>
      <span className="tiny muted">{source}{ok && <> · <Check size={11} aria-hidden /> encontrada no texto</>}</span>
    </blockquote>
  );
}

const norm = (s: string) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** Verifica se uma citação existe no texto lido (legendas, site). */
export const found = (quote: string, hay: string) => { const q = norm(quote).slice(0, 80); return q.length > 8 && norm(hay).includes(q); };

/** Origem de uma citação em palavras: publicação (data e tipo), site (domínio) ou o texto dado. */
export function sourceLabel(src: string, posts: { id: string; posted_at: string; media_type: string }[]) {
  const p = posts.find((x) => x.id === src);
  if (p) return `publicação de ${p.posted_at.slice(0, 10)} (${p.media_type})`;
  if (/^https?:\/\//.test(src)) { try { return new URL(src).hostname.replace(/^www\./, ""); } catch { return src; } }
  return src || "site";
}
