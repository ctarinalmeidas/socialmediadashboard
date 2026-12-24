import type { Brand } from "./types";
import { BRAND_FIELDS } from "./constants";
import { catalogContext } from "./products-shared";

/** Resumo da ficha para dar contexto ao Claude. */
export function brandContext(b: Partial<Brand>): string {
  const rows = BRAND_FIELDS.map((f) => {
    const v = b[f.key as keyof Brand];
    const s = Array.isArray(v) ? v.join(", ") : (v as string) || "";
    return s ? `${f.label}: ${s}` : "";
  }).filter(Boolean);
  const links = Object.entries(b.links ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
  const voice = (b.voice_traits ?? []).filter((t) => t.trait).map((t) => `- ${t.trait}: ${t.description}${t.example ? ` (ex.: "${t.example}")` : ""}`);
  const pillars = (b.pillar_details ?? []).filter((d) => d.description || d.share !== null).map((d) => `- ${d.name}${d.share !== null ? ` (${d.share}%)` : ""}: ${d.description}${d.examples ? ` Exemplos: ${d.examples}` : ""}`);
  const personas = (b.personas ?? []).filter((x) => x.name).map((x) =>
    `- ${x.name}${x.age ? ` (${x.age})` : ""}${x.evidence === "confirmado" ? "" : " [hipótese]"}: ${x.description} Quer conseguir: ${x.job ?? ""} Deseja: ${x.needs} Impede: ${x.pains} Hesita: ${x.objections ?? ""} Acredita: ${x.beliefs ?? ""} Onde está: ${x.channels}` +
    (x.language ? `\n  Nas palavras deles: ${x.language.replace(/\n/g, " | ")}` : ""));
  const channels = (b.channels ?? []).filter((c) => c.role !== "fora").map((c) => `${c.platform} (${c.role === "foco" ? "principal" : "secundário"}${c.perWeek ? `, ${c.perWeek}/semana` : ""})`);
  const journey = (b.journey ?? []).filter((j) => j.goal || j.content).map((j) => `- ${j.stage}: objetivo ${j.goal}; conteúdo ${j.content}; canais ${j.channels}; medir ${j.kpi}`);
  return [
    `Marca: ${b.name}`, b.handle ? `Handle: @${b.handle}` : "", ...links, ...rows,
    voice.length ? `Brand voice:\n${voice.join("\n")}` : "",
    b.words_use ? `Palavras a usar: ${b.words_use}` : "", b.words_avoid ? `Palavras a evitar: ${b.words_avoid}` : "",
    pillars.length ? `Pilares em detalhe:\n${pillars.join("\n")}` : "",
    personas.length ? `Segmentos do público:\n${personas.join("\n")}` : "",
    b.objective ? `Objetivo principal: ${b.objective}${b.objective2 ? `; secundário: ${b.objective2}` : ""}` : "",
    b.wedge ? `Ângulo para ganhar: ${b.wedge}` : "",
    channels.length ? `Redes: ${channels.join(", ")}` : "",
    journey.length ? `Customer journey:\n${journey.join("\n")}` : "",
    ...siteContext(b),
    ...catalogContext(b),
    ...profileContext(b),
    ...auditContext(b),
    ...strategyContext(b),
    b.notes ? `Notas: ${b.notes}` : "",
  ].filter(Boolean).join("\n");
}

/** Auditoria da marca (página Marca): o que funciona e o que falha em cada área, sem notas. */
function auditContext(b: Partial<Brand>): string[] {
  const a = b.strat?.audit;
  if (!a) return [];
  const rows = (a.areas ?? []).map((x) => [x.works.length ? `funciona: ${x.works.slice(0, 2).join("; ")}` : "", x.fails.length ? `falha: ${x.fails.slice(0, 3).join("; ")}` : ""].filter(Boolean).join(". ")).map((t, i) => (t ? `- ${a.areas[i].area}: ${t}` : "")).filter(Boolean);
  return [a.oneLiner ? `Como a marca se apresenta: ${a.oneLiner}` : "", rows.length ? `Auditoria da marca:\n${rows.join("\n")}` : ""];
}

const MIX = [["mais", "Fazer mais"], ["manter", "Manter"], ["menos", "Fazer menos"]] as const;
const AXES = [["formal", "próxima"], ["séria", "divertida"], ["técnica", "simples"], ["contida", "entusiasta"]];
/** Decisões da página Estratégia: tom pretendido, exemplo de voz escolhido, temas a atacar e a evitar, ganchos que já funcionaram. */
function strategyContext(b: Partial<Brand>): string[] {
  const st = b.strat ?? {};
  const v = st.voice;
  const tone = v?.target?.length === 4 ? AXES.map(([a, z], i) => `${a} ${100 - v.target[i]} / ${z} ${v.target[i]}`).join("; ") : "";
  const stance = Object.entries(st.stance ?? {});
  const by = (k: string) => stance.filter(([, x]) => x === k).map(([t]) => t).join(", ");
  const mix = MIX.map(([k, label]) => { const l = (st.mix ?? []).filter((m) => m.lane === k).map((m) => m.name); return l.length ? `${label}: ${l.join("; ")}` : ""; }).filter(Boolean);
  const looks = [["usar", "Usar"], ["testar", "Testar"], ["evitar", "Evitar"]].map(([k, label]) => { const l = (st.visual ?? []).filter((m) => m.lane === k).map((m) => m.name); return l.length ? `${label}: ${l.join("; ")}` : ""; }).filter(Boolean);
  const hooks = (st.hooks ?? []).slice(0, 10).map((h) => `- "${h.text}" (${h.pattern}${h.source ? `, de ${h.source}` : ""})`);
  return [
    tone ? `Tom pretendido (0 a 100 em cada régua): ${tone}` : "",
    v?.pick ? `Legenda escolhida como exemplo da voz: "${v.pick}"` : "",
    by("atacar") ? `Temas a atacar (oportunidade): ${by("atacar")}` : "",
    by("defender") ? `Temas a defender: ${by("defender")}` : "",
    by("evitar") ? `Temas a evitar: ${by("evitar")}` : "",
    mix.length ? `Tipo de conteúdo decidido na estratégia. ${mix.join(". ")}` : "",
    looks.length ? `Linha gráfica decidida na estratégia. ${looks.join(". ")}` : "",
    hooks.length ? `Ganchos que funcionaram (usar o padrão, nunca copiar):\n${hooks.join("\n")}` : "",
  ];
}

function profileContext(b: Partial<Brand>): string[] {
  const pr = b.profile ?? {};
  const list = (label: string, v?: string[]) => (v?.length ? `${label}: ${v.join(" | ")}` : "");
  const kw = (b.keywords ?? []).filter((k) => k.primary).map((k) => `${k.pillar}: ${k.primary}${k.cluster.length ? ` (${k.cluster.join(", ")})` : ""}${k.hashtags.length ? ` ${k.hashtags.join(" ")}` : ""}`);
  const sig = (b.signals ?? []).slice(0, 15).map((s) => `- [${s.kind}] "${s.text}"${s.count > 1 ? ` (${s.count}×)` : ""}`);
  const rp = (b.repurpose ?? []).filter((r) => r.hook || r.cta || r.register).map((r) => `- ${r.platform}: abre com ${r.hook}; ${r.format}; ${r.length}; CTA ${r.cta}; registo ${r.register}`);
  const facts = (b.sources ?? []).filter((s) => s.checked && s.claim).map((s) => `- ${s.claim} (fonte: ${s.source})`);
  return [
    pr.oneLiner ? `A marca numa frase: ${pr.oneLiner}` : "",
    list("Ponto de vista", pr.pov), list("Provas (só estas podem ser usadas)", pr.proof), list("Chamadas à ação da marca", pr.ctas),
    list("NUNCA afirmar", pr.noClaims), list("Temas a evitar", pr.avoid),
    pr.emoji ? `Emojis: ${pr.emoji}` : "", pr.hashtagPolicy ? `Hashtags: ${pr.hashtagPolicy}` : "",
    kw.length ? `Palavras-chave por pilar (a principal na primeira frase):\n${kw.join("\n")}` : "",
    sig.length ? `O que o público diz, nas palavras dele:\n${sig.join("\n")}` : "",
    rp.length ? `Regras por rede:\n${rp.join("\n")}` : "",
    facts.length ? `Factos confirmados (os únicos números que se podem citar):\n${facts.join("\n")}` : "",
  ];
}


export const PT_STYLE =
  "Escreve sempre em português europeu (de Portugal), com tom profissional e direto, como uma colega sénior de social media. " +
  "Nunca inventes números, resultados, seguidores ou métricas: se não os encontraste numa fonte, diz que não há dados. " +
  "Separa claramente o que é facto (com a fonte) do que é recomendação tua.";

/** O que o site diz da marca (auditoria inicial), por área. */
function siteContext(b: Partial<Brand>): string[] {
  const facts = b.strat?.siteKnowledge?.facts ?? [];
  if (!facts.length) return [];
  const by = new Map<string, string[]>();
  for (const f of facts) by.set(f.area, [...(by.get(f.area) ?? []), f.text]);
  return [`O que o site da marca diz:\n${[...by].map(([a, xs]) => `- ${a}: ${xs.join(" ")}`).join("\n")}`];
}
