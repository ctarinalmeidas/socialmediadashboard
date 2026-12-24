import "server-only";
/**
 * Brainstorm no servidor: lê o que a equipa cola (link ou imagem) e gera as ideias por secção (as que combinam um, dois, três ou quatro pontos).
 * 1. Opções curtas para cada secção; 2. as melhores de cada secção, desenvolvidas até ao fim, em pedidos paralelos; 3. se faltarem ideias,
 * as que falharam a validação voltam uma vez ao modelo com o motivo. Só ficam as que passam; se ainda faltarem, o painel pede o resto.
 * Corre no Gemini gratuito, com 3 a 6 pedidos por atualização.
 */
import { brandContext } from "./brand-context";
import { see, structured } from "./claude-run";
import { instagramPost, secondsLeft } from "./apify";
import { isSocial, readPage } from "./web-reach";
import {
  developPrompt, faultsOf, finish, fitSections, ideasSchema, missing, optionsPrompt, optionsSchema, repairPrompt, sectionsOf, tidy,
  type BrainstormAsk, type BsIdea, type Option, type RawIdea,
} from "./brainstorm-shared";
import { inVoice } from "./voice";
import type { Brand } from "./types";

const SYSTEM = "Escreves publicações completas, apoiadas em dados e na voz da marca. Nunca inventas factos sobre a marca. Quando a informação concreta não cabe na ideia, escolhes outra ideia.";

const MAX_CALL = 24000;

export async function generateIdeas(ask: BrainstormAsk): Promise<{ ideas: BsIdea[] }> {
  const context = brandContext(ask.brand);
  const at = new Date().toISOString();
  const plan = sectionsOf(ask);
  if (!plan.length) return { ideas: [] };
  const { options } = await structured<{ options: Option[] }>(optionsPrompt(ask, context), optionsSchema, { system: SYSTEM, effort: "medium", maxTokens: 16000 });
  if (!options?.length) throw new Error("Não foi possível gerar ideias com estes pontos. Tente outra combinação.");
  const uses = (l: string[] | undefined) => ask.points.filter((p) => (l ?? []).some((x) => String(x).trim().toUpperCase() === p.key)).length;

  // Uma secção por pedido, ao mesmo tempo: cada uma recebe só as suas opções, por isso não repetem o assunto entre si.
  const runs = await Promise.allSettled(plan.map((s) => structured<{ ideas: RawIdea[] }>(developPrompt(ask, options.filter((o) => uses(o.insights) === s.size), context, s), ideasSchema, { system: SYSTEM, effort: "medium", maxTokens: MAX_CALL })));
  const failed = runs.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed.length === runs.length) throw failed[0].reason;
  for (const f of failed) console.warn("[brainstorm] secção sem resposta:", f.reason instanceof Error ? f.reason.message : f.reason);

  const good: RawIdea[] = [], bad: { idea: RawIdea; faults: string[] }[] = [];
  let k = 0;
  runs.forEach((r, j) => {
    if (r.status !== "fulfilled") return;
    for (const x of (r.value.ideas ?? []).slice(0, plan[j].want + 2)) {
      const i = tidy({ ...x, key: `I${++k}` }, ask), f = faultsOf(i, ask, true, plan[j].size);
      if (f.length) bad.push({ idea: i, faults: f }); else good.push(i);
    }
  });
  const fit = () => fitSections(good, (i) => uses(i.insights), ask.need ?? missing([], ask.points.length));
  const total = plan.reduce((t, s) => t + s.want, 0);
  if (bad.length && fit().length < total) {
    console.log("[brainstorm] a corrigir:", bad.map((b) => `${b.idea.title}: ${b.faults.join("; ")}`));
    let fixed: RawIdea[] = [];
    if (secondsLeft() > 70) {
      const r = await structured<{ ideas: RawIdea[] }>(repairPrompt(ask, bad.slice(0, 8), context), ideasSchema, { light: true, system: SYSTEM, effort: "low", maxTokens: MAX_CALL }).catch((e) => { console.warn("[brainstorm] correção:", e instanceof Error ? e.message : e); return { ideas: [] as RawIdea[] }; });
      fixed = (r.ideas ?? []).map((x) => tidy(x, ask));
    }
    for (const b of bad) {
      const f = fixed.find((x) => x.key?.trim().toUpperCase() === b.idea.key);
      const ok = [f, b.idea].find((x): x is RawIdea => !!x && !faultsOf(x, ask, false).length);
      if (ok) good.push(ok);
    }
  }
  const ideas = fit();
  if (!ideas.length) throw new Error("Nenhuma ideia ficou apoiada nos dados da marca. Tente outra combinação de pontos ou atualize as ideias.");
  // Por fim, cada ideia ao lado das publicações reais: o que não soar à marca é reescrito, e só fica se continuar a passar a validação.
  const facts = [...ask.points.map((p) => `${p.title} ${p.detail}`), ...ask.facts.map((f) => f.text)].join("\n");
  const said = await inVoice(ask.voice ?? null, ideas.map((i) => ({
    key: i.key, about: `${i.brief} Formato: ${i.format}.`,
    texts: [{ label: "Texto da peça", text: i.title }, { label: "Legenda", text: i.caption }, ...i.slides.flatMap((s, k) => [...(k ? [{ label: `Slide ${k + 1}, título`, text: s.title }] : []), { label: `Slide ${k + 1}, texto`, text: s.text }])],
  })), facts);
  const written = ideas.map((i) => {
    const t = ask.voice && said.get(i.key);
    if (!t) return i;
    const [title, caption, first, ...rest] = t;
    const next = tidy({ ...i, title, caption, slides: i.slides.map((s, k) => (k ? { ...s, title: rest[(k - 1) * 2], text: rest[(k - 1) * 2 + 1] } : { ...s, title, text: first })) }, ask);
    return faultsOf(next, ask, false).length > faultsOf(i, ask, false).length ? i : next;
  });
  return { ideas: written.map((i) => finish(i, ask, `bi_${crypto.randomUUID().slice(0, 12)}`, at)) };
}

/* ---------- O que a equipa cola ---------- */

export interface ReadOut { title: string; note: string; detail: string; img: string; ok: boolean }
const S = { type: "string" };
const readSchema = { type: "object", additionalProperties: false, required: ["title", "detail"], properties: { title: S, detail: S } };
const what = "title = o que interessa replicar, em até 9 palavras, concreto (ex.: Composição organizada por cor). detail = 2 ou 3 frases: o que é, como está construído (abertura, estrutura, imagem) e o que pode servir a uma publicação. Só o que se vê ou se lê aqui; nada inventado.";
const forBrand = (b: Partial<Brand>) => (b.name ? `Para a marca ${b.name}${b.sector ? ` (${b.sector})` : ""}. ` : "");

async function oembed(url: string): Promise<{ text: string; img: string; who: string } | null> {
  const host = new URL(url).hostname.replace(/^www\./, "");
  const end = /tiktok\.com$/.test(host) ? "https://www.tiktok.com/oembed" : /(youtube\.com|youtu\.be)$/.test(host) ? "https://www.youtube.com/oembed" : "";
  if (!end) return null;
  try {
    const r = await fetch(`${end}?format=json&url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(10000), cache: "no-store" });
    if (!r.ok) return null;
    const j = await r.json() as { title?: string; author_name?: string; thumbnail_url?: string };
    return j.title ? { text: j.title, img: j.thumbnail_url ?? "", who: j.author_name ?? "" } : null;
  } catch { return null; }
}

/** Lê um link: vídeo do TikTok ou do YouTube, publicação do Instagram ou página. Sem leitura possível, diz isso e não inventa. */
export async function readLink(url: string, brand: Partial<Brand>): Promise<ReadOut> {
  let host = "";
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) throw new Error(); host = u.hostname.replace(/^www\./, ""); } catch { throw new Error("O link não é válido."); }
  const none: ReadOut = { title: `Referência de ${host}`, note: `${host} · não foi possível ler`, detail: `Link indicado pela equipa que não foi possível ler: ${url}. Não se sabe o que contém.`, img: "", ok: false };
  let text = "", img = "", who = host;
  const o = await oembed(url);
  if (o) { text = o.text; img = o.img; who = o.who || host; }
  else if (/instagram\.com$/.test(host) && /\/(p|reel|tv)\//.test(url)) {
    const p = await instagramPost(url).catch(() => null);
    if (p) { text = p.caption; img = p.media_url; who = `@${p.handle}`; }
  } else if (!isSocial(url)) {
    const r = await readPage(url);
    if (r.log.status === "lida" || r.log.status === "leitor") text = r.text.slice(0, 12000);
  }
  if (!text && !img) return none;
  const ask = `${forBrand(brand)}Resume esta referência para um brainstorm de conteúdo. ${what}`;
  const out = await see<{ title: string; detail: string }>(ask, [{ label: `Origem: ${who}\nTexto:\n${text || "(sem texto)"}`, image: img || undefined }], readSchema, { light: true }).catch(() => null);
  return { title: out?.title?.trim() || text.split("\n")[0].slice(0, 80) || none.title, note: `Link adicionado · ${who}`, detail: `Referência indicada pela equipa (${who}): ${out?.detail ?? ""} ${text ? `Texto original: “${text.slice(0, 700)}”` : ""}`.trim(), img, ok: true };
}

export async function readImage(url: string, brand: Partial<Brand>): Promise<ReadOut> {
  const out = await see<{ title: string; detail: string }>(`${forBrand(brand)}Lê esta imagem de inspiração para um brainstorm de conteúdo. ${what}`, [{ label: "Imagem de inspiração escolhida pela equipa", image: url }], readSchema, { light: true });
  return { title: out.title.trim(), note: "Imagem adicionada", detail: `Imagem de inspiração escolhida pela equipa: ${out.detail}`, img: url, ok: true };
}
