/**
 * Contas da Visão geral, calculadas só com dados guardados (calendário e publicações públicas
 * recolhidas na auditoria da manhã). Sem dados suficientes devolvem listas vazias: nunca se inventa um número.
 * Usado no cliente (Visão geral) e no servidor (leitura da manhã, para o modelo partir dos mesmos números).
 */
import type { Brand, Competitor, CompetitorPost, Post } from "./types";
import { scorePosts, type Scored } from "./outliers";
import { median, themePoints } from "./strategy";

const DAY = 86400000;
const since = (days: number) => new Date(Date.now() - days * DAY).toISOString();

/* ---------------- Ponto de situação ---------------- */

export const DONE: Post["status"][] = ["Aprovado", "Agendado", "Publicado"];
export const IN_PROD: Post["status"][] = ["Briefing", "Em produção", "Revisão interna", "Alterações pedidas"];

export function isLate(p: Post, today: string) {
  const open = !DONE.includes(p.status) && p.status !== "Rejeitado";
  if (!open) return false;
  if (p.due && p.due < today && ["Ideia", "Briefing", "Em produção", "Revisão interna", "Alterações pedidas"].includes(p.status)) return true;
  if (p.approve_by && p.approve_by < today && p.status === "Para aprovação") return true;
  return !!p.date && p.date < today && p.status !== "Ideia";
}

export function situation(posts: Post[], today: string) {
  const month = today.slice(0, 7);
  const inMonth = posts.filter((p) => p.date?.startsWith(month) && p.status !== "Ideia" && p.status !== "Rejeitado");
  return {
    planned: inMonth.length,
    done: inMonth.filter((p) => DONE.includes(p.status)),
    waiting: posts.filter((p) => p.status === "Para aprovação"),
    production: posts.filter((p) => IN_PROD.includes(p.status)),
    late: posts.filter((p) => isLate(p, today)),
  };
}

/* ---------------- Ao rubro no setor (só outras marcas) ---------------- */

export interface FormatHeat { name: string; ratio: number; n: number }
export interface SectorHeat { days: number; formats: FormatHeat[]; top: Scored[]; accounts: number }

/** Publicações dos concorrentes face ao habitual de cada conta. A própria marca fica sempre de fora. */
export function sectorHeat(competitors: Competitor[], posts: CompetitorPost[], brandId: string): SectorHeat {
  const rivals = new Set(competitors.filter((c) => c.brand_id === brandId && c.kind !== "marca").map((c) => c.id));
  const scored = scorePosts(posts.filter((p) => p.brand_id === brandId && rivals.has(p.competitor_id) && !p.competitor_id.startsWith("self-")));
  for (const days of [14, 30]) {
    const recent = scored.filter((s) => s.ratio > 0 && s.post.posted_at >= since(days));
    const accounts = new Set(recent.map((s) => s.post.competitor_id)).size;
    if (recent.length < 4) continue;
    const by = new Map<string, number[]>();
    for (const s of recent) by.set(s.post.media_type || "Publicação", [...(by.get(s.post.media_type || "Publicação") ?? []), s.ratio]);
    const formats = [...by.entries()].filter(([, v]) => v.length >= 2).map(([name, v]) => ({ name, ratio: median(v), n: v.length })).sort((a, b) => b.ratio - a.ratio);
    const top = recent.filter((s) => s.ratio >= 1.5).sort((a, b) => b.ratio - a.ratio).slice(0, 3);
    return { days, formats, top, accounts };
  }
  return { days: 30, formats: [], top: [], accounts: 0 };
}

/* ---------------- Na marca: o que funciona e o que não ---------------- */

export interface WorkRow { label: string; ratio: number; n: number }

const slot = (iso: string) => { const h = new Date(iso).getHours(); return h < 12 ? "Publicações de manhã" : h < 18 ? "Publicações à tarde" : "Publicações à noite"; };
const weekend = (iso: string) => ([0, 6].includes(new Date(iso).getDay()) ? "Publicações ao fim de semana" : "Publicações em dias úteis");
const FORMAT_LABEL: Record<string, string> = { Reel: "Reels", Carrossel: "Carrosséis", Imagem: "Imagem única", Vídeo: "Vídeos" };

/** Publicações públicas da marca (60 dias) agrupadas por formato, hora, dia e tema; mediana de cada grupo face à da conta. */
export function brandWorks(brand: Brand, db: { competitors: Competitor[]; competitor_posts: CompetitorPost[]; posts: Post[] }) {
  const own = scorePosts(db.competitor_posts.filter((p) => p.brand_id === brand.id && p.competitor_id === `self-${brand.id}`))
    .filter((s) => s.ratio > 0 && s.post.posted_at >= since(60));
  const groups = new Map<string, number[]>();
  const add = (k: string, r: number) => groups.set(k, [...(groups.get(k) ?? []), r]);
  for (const s of own) {
    add(FORMAT_LABEL[s.post.media_type] ?? s.post.media_type ?? "Outras", s.ratio);
    add(slot(s.post.posted_at), s.ratio);
    add(weekend(s.post.posted_at), s.ratio);
  }
  const rows: WorkRow[] = [...groups.entries()].filter(([, v]) => v.length >= 3).map(([label, v]) => ({ label, ratio: median(v), n: v.length }));
  for (const t of themePoints(db, brand)) if (t.mineResponse !== null && t.count >= 3) rows.push({ label: `Tema ${t.theme.name}`, ratio: t.mineResponse, n: t.count });
  return {
    posts: own.length,
    good: rows.filter((r) => r.ratio >= 1.2).sort((a, b) => b.ratio - a.ratio).slice(0, 3),
    bad: rows.filter((r) => r.ratio <= 0.8).sort((a, b) => a.ratio - b.ratio).slice(0, 3),
  };
}

export const times = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;
