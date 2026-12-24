import "server-only";
/**
 * Refinar uma ideia, no servidor. Caminhos: um pedido. Peças: um pedido, uma correção se faltarem variantes e a comparação com as publicações
 * reais (`inVoice`). Corre no Gemini gratuito: 1 pedido para os caminhos e 2 a 3 por cada conjunto de variantes.
 */
import { brandContext } from "./brand-context";
import { structured } from "./claude-run";
import { secondsLeft } from "./apify";
import { inVoice } from "./voice";
import { BLOCKS, checkPieces, checkRoutes, piecesPrompt, piecesSchema, routesPrompt, routesSchema, type Block, type Checked, type RawPieces, type RawRoute, type RefineAsk, type Route } from "./refine-shared";

const SYSTEM = "Transformas uma ideia numa publicação pronta a produzir, apoiada nos dados e na voz real da marca. Nunca inventas factos sobre a marca.";
const id = () => crypto.randomUUID().slice(0, 8);

export async function refineRoutes(r: RefineAsk): Promise<{ routes: Route[] }> {
  const out = await structured<{ routes: RawRoute[] }>(routesPrompt(r, brandContext(r.ask.brand)), routesSchema, { system: SYSTEM, effort: "medium", maxTokens: 8000 });
  const routes = checkRoutes(out.routes, r, id);
  if (!routes.length) throw new Error("Nenhum caminho ficou apoiado nos dados da marca. Peça outros ou siga a ideia original.");
  return { routes };
}

export async function refinePieces(r: RefineAsk): Promise<Checked["set"]> {
  const context = brandContext(r.ask.brand), blocks = r.blocks ?? BLOCKS, ask = piecesPrompt(r, context);
  const run = (prompt: string, b: Block[], light = false) => structured<RawPieces>(prompt, piecesSchema(b), { system: SYSTEM, effort: "medium", maxTokens: 16000, light });
  const first = checkPieces(await run(ask, blocks), r, id), set = first.set;
  // Escolher exige pelo menos duas variantes. O que falhou volta uma vez, com o motivo.
  const short = blocks.filter((b) => set[b].length < (b === "scripts" ? 1 : 2));
  if (short.length && secondsLeft() > 80) {
    const again = await run(`${piecesPrompt({ ...r, blocks: short }, context)}\nA tentativa anterior falhou nestes pontos, corrige-os:\n${first.faults.slice(0, 12).map((f) => `- ${f}`).join("\n")}`, short, true).catch((e) => { console.warn("[refinar] correção:", e instanceof Error ? e.message : e); return null; });
    if (again) { const more = checkPieces(again, r, id).set; for (const b of short) (set[b] as unknown[]).push(...more[b]); if (!set.tags.length) set.tags = more.tags; }
  }
  if (!blocks.some((b) => set[b].length)) throw new Error("As variantes não passaram na verificação com os dados da marca. Peça outra vez.");

  // Cada texto ao lado das publicações reais: o que não soar à marca é reescrito.
  const v = r.ask.voice ?? null, about = `${r.route?.name}. ${r.route?.text} Formato: ${r.route?.format}.`;
  const facts = [...r.ask.points.map((p) => `${p.title} ${p.detail}`), ...r.ask.facts.map((f) => f.text), r.idea.caption, r.idea.brief].join("\n");
  const lead = r.now?.title || set.heads[0]?.title || r.idea.title;
  const said = await inVoice(v, [
    ...set.heads.map((h) => ({ key: `T-${h.id}`, about, texts: [{ label: "Texto da peça", text: h.title }, { label: "Frase que o acompanha", text: h.text }] })),
    ...set.captions.map((c) => ({ key: `L-${c.id}`, about, texts: [{ label: "Texto da peça (não alterar)", text: lead }, { label: "Legenda", text: c.text }] })),
    ...set.scripts.map((s) => ({ key: `S-${s.id}`, about, texts: [{ label: "Texto da peça (não alterar)", text: lead }, ...s.slides.flatMap((x, k) => [{ label: `Parte ${k + 1}, título`, text: x.title }, { label: `Parte ${k + 1}, texto`, text: x.text }])] })),
  ], facts);
  // A reescrita passa pela mesma verificação; se falhar, fica o texto que já tinha passado.
  const ok = (raw: RawPieces) => { const c = checkPieces(raw, r, id); return !c.faults.length; };
  return {
    ...set,
    heads: set.heads.map((h) => { const t = said.get(`T-${h.id}`), next = t ? { title: t[0], text: t[1] } : h; return ok({ heads: [next] }) ? { ...h, ...next } : h; }),
    captions: set.captions.map((c) => { const text = said.get(`L-${c.id}`)?.[1] ?? c.text; return ok({ captions: [{ name: c.name, text }] }) ? { ...c, text } : c; }),
    scripts: set.scripts.map((s) => { const t = said.get(`S-${s.id}`); if (!t) return s; const slides = s.slides.map((x, k) => ({ ...x, title: t[1 + k * 2] ?? x.title, text: t[2 + k * 2] ?? x.text })); return ok({ scripts: [{ name: s.name, slides }] }) ? { ...s, slides } : s; }),
  };
}
