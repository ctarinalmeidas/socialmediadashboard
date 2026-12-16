/**
 * Evidência que o Claude lê antes de propor: pesquisa da marca, contas públicas (marca e concorrentes),
 * resultados das publicações e o que o cliente respondeu nas aprovações.
 * Tudo vem dos dados guardados no painel; o que não existe fica de fora (nunca se inventa).
 */
import type { Brand, Comment, Competitor, CompetitorPost, Insight, Post, BrandIntel } from "./types";
import { isShown } from "./handles";
import { interactions, scorePosts } from "./outliers";
import { hasResults, num } from "./metrics";

export interface EvidenceDb {
  posts: Post[]; comments: Comment[]; competitors: Competitor[]; competitor_posts: CompetitorPost[];
  insights: Insight[]; brand_intel: BrandIntel[];
}

const clip = (s: string, n = 160) => (s || "").replace(/\s+/g, " ").trim().slice(0, n);

export interface Evidence { text: string; counts: { results: number; feedback: number; public: number; rivals: number; research: boolean } }

export function buildEvidence(db: EvidenceDb, brand: Brand): Evidence {
  const out: string[] = [];
  const intel = db.brand_intel.filter((i) => i.brand_id === brand.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (intel?.summary) out.push(`## Pesquisa da marca (${intel.created_at.slice(0, 10)})\n${intel.summary.slice(0, 6000)}`);

  const accounts = db.competitors.filter((c) => c.brand_id === brand.id && isShown(c));
  const pub = db.competitor_posts.filter((p) => p.brand_id === brand.id);
  const scored = scorePosts(pub);
  const rivals = accounts.filter((c) => c.kind !== "marca");
  for (const c of accounts) {
    const list = scored.filter((s) => s.post.competitor_id === c.id).sort((a, b) => b.post.posted_at.localeCompare(a.post.posted_at)).slice(0, 12);
    if (!list.length && !c.brief) continue;
    const b = c.brief ?? {};
    out.push(
      `## ${c.kind === "marca" ? "Conta da própria marca" : "Concorrente"}: ${c.name}${c.followers ? ` (${c.followers} seguidores no Instagram)` : ""}\n` +
      [b.positioning && `Posicionamento: ${b.positioning}`, b.message && `Mensagem: ${b.message}`, b.themes && `Temas: ${b.themes}`, b.tone && `Tom: ${b.tone}`, b.strong && `Faz bem: ${b.strong}`, b.gap && `Falha: ${b.gap}`].filter(Boolean).join("\n") +
      (list.length ? `\nPublicações recentes (data · tipo · interações · vezes a mediana da conta · legenda):\n` +
        list.map((s) => `- ${s.post.posted_at.slice(0, 10)} · ${s.post.platform} ${s.post.media_type} · ${s.total} · ${s.ratio ? s.ratio.toFixed(1) + "×" : "?"} · ${clip(s.post.caption)}`).join("\n") : ""),
    );
  }

  const mine = db.posts.filter((p) => p.brand_id === brand.id);
  const done = mine.filter((p) => p.status === "Publicado" && hasResults(p)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
  if (done.length) {
    out.push(`## Resultados das publicações da marca (introduzidos pela equipa)\n` + done.map((p) => {
      const inter = num(p.likes) + num(p.comments) + num(p.saves) + num(p.shares);
      return `- ${p.date} · ${p.format} · ${p.platforms.join("/")} · pilar ${p.pillar || "?"}${p.intent ? ` · ${p.intent}` : ""} · alcance ${p.reach ?? "?"} · interações ${inter} (guardados ${p.saves ?? "?"}, partilhas ${p.shares ?? "?"}, comentários ${p.comments ?? "?"}) · "${clip(p.caption.split("\n")[0], 110)}"`;
    }).join("\n"));
  }

  const ids = new Set(mine.map((p) => p.id));
  const feedback = db.comments.filter((c) => ids.has(c.post_id) && c.role === "cliente" && c.text.trim()).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 40);
  const decided = mine.filter((p) => p.status === "Alterações pedidas" || p.status === "Rejeitado" || p.apr_copy === "chg" || p.apr_copy === "no" || p.apr_visual === "chg" || p.apr_visual === "no");
  if (feedback.length || decided.length) {
    const title = new Map(mine.map((p) => [p.id, p]));
    out.push(`## O que o cliente respondeu nas aprovações\n` +
      decided.slice(0, 20).map((p) => `- "${p.title}" (${p.format}, ${p.pillar || "sem pilar"}): ${p.status}`).join("\n") +
      (feedback.length ? `\nComentários do cliente, tal e qual:\n` + feedback.map((c) => `- [${title.get(c.post_id)?.title ?? "?"} · ${title.get(c.post_id)?.format ?? ""}] "${clip(c.text, 300)}"`).join("\n") : ""));
  }

  const pano = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "panorama").sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.data;
  if (pano) {
    const l = (t: string, xs: { title: string; detail: string }[]) => (xs.length ? `${t}:\n${xs.map((x) => `- ${x.title}: ${clip(x.detail, 220)}`).join("\n")}` : "");
    out.push(`## Panorama (${pano.period.from} a ${pano.period.to})\n${pano.summary}\n${[l("Funciona", pano.working), l("Não funciona", pano.not_working), l("Tendências", pano.trends)].filter(Boolean).join("\n")}`);
  }

  return {
    text: out.join("\n\n") || "Ainda não há evidência guardada no painel (sem pesquisa, sem contas públicas, sem resultados, sem respostas do cliente).",
    counts: { results: done.length, feedback: feedback.length + decided.length, public: pub.filter((p) => accounts.find((c) => c.id === p.competitor_id)?.kind === "marca").length, rivals: rivals.length, research: !!intel },
  };
}

export { interactions };
