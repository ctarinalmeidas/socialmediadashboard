import "server-only";
/**
 * Publicações concretas para as Recomendações da concorrência (ver `rival-ideas-shared.ts`).
 * O cliente calcula as recomendações (`tagPlan`) e envia, para cada uma, as publicações reais que a sustentam;
 * o modelo escreve uma publicação para a marca que segue o mesmo padrão, sobre um tema que a marca já trabalha,
 * e o servidor só guarda as que passam `checkIdea`. Serviço gratuito: Gemini no nível gratuito (ou o Claude, se houver chave).
 */
import { admin } from "./server";
import { structured } from "./claude-run";
import { brandContext } from "./brand-context";
import { ideaMethod, voiceFaults, voiceText, type Voice } from "./voice-shared";
import { PIECE_RULE, pieceText, properNames } from "./piece-text";
import { inVoice, loadVoice } from "./voice";
import { activeKw } from "./keywords-shared";
import { TAGS_ID, type TagsData } from "./content-shared";
import { RIVAL_IDEAS_ID, checkIdea, ideasKey, type IdeaAsk, type RivalIdea, type RivalIdeasData } from "./rival-ideas-shared";
import type { Brand } from "./types";

const S = { type: "string" };
const schema = {
  type: "object", additionalProperties: false, required: ["ideas"],
  properties: {
    ideas: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["key", "theme", "title", "sub", "hook", "visual", "structure", "basedOn"],
        properties: { key: S, theme: S, title: S, sub: S, hook: S, visual: S, structure: { type: "array", items: S }, basedOn: { type: "array", items: S } },
      },
    },
  },
};

const n1 = (x: number) => x.toLocaleString("pt-PT", { maximumFractionDigits: 1 });

function prompt(b: Brand, asks: IdeaAsk[], themes: string[], voice: Voice | null): string {
  const recs = asks.map((a) => [
    `### Recomendação ${a.key}: ${a.action} (${a.question}: ${a.value})`,
    `Dados: ${a.why}`,
    `Publicações que sustentam a recomendação:`,
    ...a.sources.map((s) => `- id ${s.id} | ${s.account} | ${s.format} | ${n1(s.ratio)} vezes o habitual da conta\n  Legenda: ${s.caption.slice(0, 400)}\n  O que mostra: ${s.angle}\n  O que se vê: ${s.visual}`),
  ].join("\n"));
  return [
    `Contexto da marca:\n${brandContext(b)}`,
    `Temas da marca (o campo theme tem de ser exatamente um destes): ${themes.join(", ")}`,
    `Para cada recomendação abaixo, propõe UMA publicação concreta para a ${b.name}, pronta a briefar, que siga o padrão das publicações que a sustentam mas sobre um tema da marca.`,
    ideaMethod(voice),
    ...(voice ? [voiceText(voice)] : []),
    `Regras:`,
    `- Específica: nomeia o produto, a receita, o momento ou o lugar concreto. Nada de "partilhar dicas" ou "mostrar o produto": diz qual dica e qual produto, em que cena.`,
    voice ? `- title: o texto que fica escrito na peça, tal como a marca o escreveria.` : `- title: a ideia numa frase (até 90 caracteres).`,
    `- ${PIECE_RULE}`,
    `- hook: a primeira frase da legenda, já escrita, no tom da marca, sem o nome da marca, sem números que não estejam nos dados.`,
    `- visual: o que se vê, em concreto (enquadramento, objetos, pessoas, luz), numa frase.`,
    `- structure: 3 a 5 partes por ordem, cada uma com a informação concreta (o passo, a quantidade, o erro e a solução) e começada pela parte (ex.: "Capa: …", "Slide 2: …", "Plano 1: …", "Legenda: …", "Fecho: …").`,
    `- basedOn: os ids das publicações em que te baseaste (só ids da lista).`,
    `- Nunca copies uma legenda; adapta o padrão. Nunca inventes números, prémios, preços nem promoções. Nunca propõe passatempos ou sorteios.`,
    `- key: o número da recomendação.`,
    ``,
    ...recs,
  ].join("\n");
}

/** Escreve e guarda as publicações propostas. Devolve as que passaram a validação. */
export async function buildRivalIdeas(brandId: string, asks: IdeaAsk[]): Promise<RivalIdeasData> {
  const sb = admin();
  const [{ data: brand }, { data: tags }] = await Promise.all([
    sb.from("brands").select("*").eq("id", brandId).maybeSingle(),
    sb.from("insights").select("data").eq("id", TAGS_ID(brandId)).maybeSingle(),
  ]);
  if (!brand) throw new Error("Marca não encontrada.");
  const b = brand as Brand;
  const themes = [...new Set([...((tags?.data as TagsData | undefined)?.subjects ?? []), ...activeKw(b, ["nucleo", "nicho"], 30)])];
  const list = asks.filter((a) => a.sources.length).slice(0, 6);
  const at = new Date().toISOString();
  const data: RivalIdeasData = { key: ideasKey(asks), at, ideas: {} };
  if (list.length && themes.length) {
    const voice = await loadVoice(brandId);
    data.voice = !!voice;
    const names = properNames(b.name, voice?.pieces.map((p) => p.caption) ?? []);
    const res = await structured<{ ideas: (RivalIdea & { key: string })[] }>(prompt(b, list, themes, voice), schema, { effort: "medium", maxTokens: 6000 });
    const factsOf = (a: IdeaAsk) => [a.why, ...a.sources.map((s) => `${s.caption} ${s.angle} ${s.visual} ${n1(s.ratio)}`)].join(" ");
    const said = await inVoice(voice, (res.ideas ?? []).map((i) => ({ key: String(i.key).trim(), about: `${i.theme}. ${i.visual}`, texts: [{ label: "Texto da peça", text: i.title }, { label: "Primeira frase da legenda", text: i.hook }, { label: "Frase que acompanha o título na peça", text: i.sub ?? "" }] })), list.map(factsOf).join("\n"));
    for (const a of list) {
      const x = (res.ideas ?? []).find((i) => String(i.key).trim() === a.key);
      if (!x) continue;
      const [t, hook, s] = said.get(a.key) ?? [x.title, x.hook, x.sub ?? ""];
      const { head: title, sub } = pieceText(t, names, s);
      if (voiceFaults(title, voice).length) continue;
      const facts = factsOf(a);
      const ok = checkIdea({ ...x, title, sub, hook }, { themes, brandName: b.name, sourceIds: a.sources.map((s) => s.id), facts });
      if (ok) data.ideas[a.key] = ok;
    }
  }
  await sb.from("insights").upsert({ id: RIVAL_IDEAS_ID(brandId), brand_id: brandId, kind: "rivalideas", data, sources: [], created_at: at });
  return data;
}
