import "server-only";
/**
 * Brainstorm no servidor: lê o que a equipa cola (link ou imagem) e gera as ideias em dois passos, com uma só correção.
 * 1. Muitas opções curtas a partir dos pontos e dos dados; 2. as melhores, desenvolvidas até ao fim; 3. as que falham a validação
 * voltam uma vez ao modelo com o motivo, e só ficam as que passam. Corre no Gemini gratuito, com cerca de 3 pedidos por atualização.
 */
import { brandContext } from "./brand-context";
import { see, structured } from "./claude-run";
import { instagramPost, secondsLeft } from "./apify";
import { isSocial, readPage } from "./web-reach";
import {
  developPrompt, faultsOf, finish, ideasSchema, IDEAS_N, optionsPrompt, optionsSchema, repairPrompt, sameIdea, tidy,
  type BrainstormAsk, type BsIdea, type Option, type RawIdea,
} from "./brainstorm-shared";
import type { Brand } from "./types";

const SYSTEM = "Escreves ideias de conteúdo simples, úteis e completas, apoiadas em dados. Nunca inventas factos sobre a marca. Quando a informação concreta não cabe na ideia, escolhes outra ideia.";

export async function generateIdeas(ask: BrainstormAsk): Promise<{ ideas: BsIdea[]; dropped: number }> {
  const context = brandContext(ask.brand);
  const at = new Date().toISOString();
  const { options } = await structured<{ options: Option[] }>(optionsPrompt(ask, context), optionsSchema, { system: SYSTEM, effort: "medium", maxTokens: 16000 });
  if (!options?.length) throw new Error("Não foi possível gerar ideias com estes pontos. Tente outra combinação.");
  const { ideas } = await structured<{ ideas: RawIdea[] }>(developPrompt(ask, options.slice(0, 16), context), ideasSchema, { system: SYSTEM, effort: "medium", maxTokens: 32000 });
  const seen = (ideas ?? []).slice(0, IDEAS_N + 2).map((x, k) => tidy({ ...x, key: `I${k + 1}` }, ask));
  const good: RawIdea[] = [], bad: { idea: RawIdea; faults: string[] }[] = [];
  const take = (i: RawIdea) => { if (!good.some((g) => sameIdea(g.title, i.title))) good.push(i); };
  for (const i of seen) { const f = faultsOf(i, ask); if (f.length) bad.push({ idea: i, faults: f }); else take(i); }
  if (bad.length) {
    console.log("[brainstorm] a corrigir:", bad.map((b) => `${b.idea.title}: ${b.faults.join("; ")}`));
    let fixed: RawIdea[] = [];
    if (secondsLeft() > 70) {
      const r = await structured<{ ideas: RawIdea[] }>(repairPrompt(ask, bad, context), ideasSchema, { system: SYSTEM, effort: "low", maxTokens: 24000 }).catch((e) => { console.warn("[brainstorm] correção:", e instanceof Error ? e.message : e); return { ideas: [] as RawIdea[] }; });
      fixed = (r.ideas ?? []).map((x) => tidy(x, ask));
    }
    for (const b of bad) {
      const f = fixed.find((x) => x.key?.trim().toUpperCase() === b.idea.key);
      const ok = [f, b.idea].find((x): x is RawIdea => !!x && !faultsOf(x, ask, false).length);
      if (ok) take(ok);
    }
  }
  if (!good.length) throw new Error("Nenhuma ideia ficou apoiada nos dados da marca. Tente outra combinação de pontos ou atualize as ideias.");
  return { ideas: good.slice(0, IDEAS_N).map((i) => finish(i, ask, `bi_${crypto.randomUUID().slice(0, 12)}`, at)), dropped: seen.length - good.length };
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
  const out = await see<{ title: string; detail: string }>(ask, [{ label: `Origem: ${who}\nTexto:\n${text || "(sem texto)"}`, image: img || undefined }], readSchema).catch(() => null);
  return { title: out?.title?.trim() || text.split("\n")[0].slice(0, 80) || none.title, note: `Link adicionado · ${who}`, detail: `Referência indicada pela equipa (${who}): ${out?.detail ?? ""} ${text ? `Texto original: “${text.slice(0, 700)}”` : ""}`.trim(), img, ok: true };
}

export async function readImage(url: string, brand: Partial<Brand>): Promise<ReadOut> {
  const out = await see<{ title: string; detail: string }>(`${forBrand(brand)}Lê esta imagem de inspiração para um brainstorm de conteúdo. ${what}`, [{ label: "Imagem de inspiração escolhida pela equipa", image: url }], readSchema);
  return { title: out.title.trim(), note: "Imagem adicionada", detail: `Imagem de inspiração escolhida pela equipa: ${out.detail}`, img: url, ok: true };
}
