"use client";
import { AutoText } from "./brief";
import { PlatformIcon } from "./platform-icon";
import { channelsOf } from "./strategy-builder";
import { profileOf } from "./brand-profile";
import { CAPTION_RULES } from "@/lib/caption-check";
import { uid } from "@/lib/format";
import type { Brand, KeywordSet, RepurposeRule } from "@/lib/types";

type P = { brand: Brand; save: (b: Brand) => void };
const csv = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean);
export const tagsOf = (v: string) => csv(v).map((t) => (t.startsWith("#") ? t : `#${t}`).replace(/\s+/g, ""));

/** Palavras-chave da marca, todas as redes e pilares (para a verificação das legendas). */
export function keywordsOf(brand: Brand): KeywordSet[] { return brand.keywords ?? []; }

/**
 * Palavras-chave por pilar (skill instagram-seo): o Instagram passou a procurar por palavras,
 * não por hashtags. A palavra principal vai na primeira frase da legenda, o grupo espalha-se
 * pelo texto e as hashtags ficam em 3 a 5 etiquetas. Método, nunca volumes inventados.
 */
export function KeywordsSection({ brand, save }: P) {
  const list = keywordsOf(brand);
  const pr = profileOf(brand);
  const get = (pillar: string): KeywordSet => list.find((k) => k.pillar === pillar) ?? { id: uid("kw"), pillar, primary: "", cluster: [], hashtags: [] };
  const patch = (pillar: string, p: Partial<KeywordSet>) => save({ ...brand, keywords: [...list.filter((k) => k.pillar !== pillar), { ...get(pillar), ...p }] });
  return (
    <section className="card pad col" style={{ gap: 14 }} aria-labelledby="kw-h" id="palavras">
      <div className="section-title" style={{ marginBottom: 0 }}><h2 id="kw-h">Palavras-chave</h2><span className="tiny muted">como as pessoas procuram cada pilar no Instagram e no Google</span></div>
      <p className="small muted" style={{ margin: 0 }}>
        Para encontrar: escreve o tema na pesquisa do Instagram e vê as legendas e os textos dos Reels que aparecem primeiro, os nomes de perfil dos concorrentes e o “Outras pessoas também perguntam” do Google. A palavra principal entra na primeira frase da legenda e no texto do vídeo.
      </p>
      <div className="kv">
        <div className="k">Nome no perfil</div>
        <div className="v"><AutoText editable value={pr.nameField ?? ""} label="Nome no perfil do Instagram" placeholder="Nome | o que faz, ex.: Damatta | Charcutaria portuguesa" onCommit={(nameField) => save({ ...brand, profile: { ...pr, nameField } })} /></div>
      </div>
      {brand.pillars.length === 0 ? <p className="small muted" style={{ margin: 0 }}>Define primeiro os pilares, mais acima.</p> : (
        <div className="kw-table" role="table" aria-label="Palavras-chave por pilar">
          <div className="kw-row kw-head" role="row"><span role="columnheader">Pilar</span><span role="columnheader">Palavra principal</span><span role="columnheader">Outras palavras (vírgulas)</span><span role="columnheader">Hashtags (3 a 5)</span></div>
          {brand.pillars.map((pl) => {
            const k = get(pl);
            const many = k.hashtags.length > 5;
            return (
              <div className="kw-row" role="row" key={pl}>
                <b role="cell">{pl}</b>
                <span role="cell"><input className="input sm" aria-label={`Palavra principal de ${pl}`} defaultValue={k.primary} key={k.id + "p" + k.primary} placeholder="Ex.: como cortar presunto" onBlur={(e) => e.target.value !== k.primary && patch(pl, { primary: e.target.value.trim() })} /></span>
                <span role="cell"><input className="input sm" aria-label={`Outras palavras de ${pl}`} defaultValue={k.cluster.join(", ")} key={k.id + "c" + k.cluster.join()} placeholder="presunto, tábua, receita" onBlur={(e) => patch(pl, { cluster: csv(e.target.value) })} /></span>
                <span role="cell" className="col" style={{ gap: 2 }}>
                  <input className="input sm" aria-label={`Hashtags de ${pl}`} aria-describedby={many ? `kw-w-${k.id}` : undefined} defaultValue={k.hashtags.join(" ")} key={k.id + "h" + k.hashtags.join()} placeholder="#charcutaria #presunto" onBlur={(e) => patch(pl, { hashtags: tagsOf(e.target.value.replace(/\s+#/g, ",#")) })} />
                  {many && <span id={`kw-w-${k.id}`} className="tiny warn-text">{k.hashtags.length} hashtags: o Instagram usa só 3 a 5 como etiquetas.</span>}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

const DEFAULTS: Record<string, Omit<RepurposeRule, "platform">> = {
  Instagram: { hook: "Imagem ou primeiros 3 s que param o dedo; texto no ecrã", format: "Reel ou carrossel", length: "Legenda média, primeira linha até 125 caracteres", cta: "Guardar ou enviar a alguém", register: "Próximo, visual" },
  Facebook: { hook: "Pergunta ou história curta", format: "Imagem, vídeo ou álbum", length: "Curta, primeira linha até 80 caracteres", cta: "Comentar ou partilhar; o link pode ir no texto", register: "Conversa, mais familiar" },
  TikTok: { hook: "Primeiro segundo, com movimento e texto", format: "Vídeo vertical nativo, sem marca de água de outra rede", length: "Legenda curta com palavras de pesquisa", cta: "Seguir ou ver a parte 2", register: "Solto, direto" },
  LinkedIn: { hook: "Afirmação ou número na primeira linha", format: "Texto com imagem ou documento", length: "Mais longo, linhas curtas", cta: "Comentar com a experiência", register: "Profissional, com opinião" },
  YouTube: { hook: "Título e miniatura", format: "Short ou vídeo longo", length: "Descrição com palavras-chave", cta: "Subscrever ou ver o seguinte", register: "Explicativo" },
  Pinterest: { hook: "Imagem vertical com texto", format: "Pin 2:3", length: "Título e descrição com palavras-chave", cta: "Guardar no quadro ou abrir o link", register: "Útil, inspirador" },
};

/**
 * Regras de reaproveitamento (skill cross-platform-repurposing): reaproveitar não é repetir.
 * A ideia e a voz mantêm-se; o gancho, o formato, o tamanho, a chamada à ação e o registo mudam.
 * Só aparecem as redes em foco ou a manter na estratégia.
 */
export function RepurposeRules({ brand, save }: P) {
  const active = channelsOf(brand).filter((c) => c.role !== "fora").map((c) => c.platform);
  const nets = active.length ? active : ["Instagram", "Facebook"];
  const list = brand.repurpose ?? [];
  const get = (pf: string): RepurposeRule => list.find((r) => r.platform === pf) ?? { platform: pf, hook: "", format: "", length: "", cta: "", register: "" };
  const patch = (pf: string, p: Partial<RepurposeRule>) => save({ ...brand, repurpose: [...list.filter((r) => r.platform !== pf), { ...get(pf), ...p }] });
  const FIELDS: [keyof Omit<RepurposeRule, "platform">, string][] = [["hook", "Como abre"], ["format", "Formato"], ["length", "Tamanho"], ["cta", "Chamada à ação"], ["register", "Registo"]];
  return (
    <section className="card pad col" style={{ gap: 14 }} aria-labelledby="rp-h" id="reaproveitar">
      <div className="section-title" style={{ marginBottom: 0 }}><h2 id="rp-h">De rede para rede</h2><span className="tiny muted">a mesma ideia e a mesma voz; muda o resto</span></div>
      {!active.length && <p className="small muted" style={{ margin: 0 }}>Sem redes em foco na Estratégia: mostro o Instagram e o Facebook.</p>}
      <div className="rp-grid">
        {nets.map((pf) => {
          const r = get(pf); const d = DEFAULTS[pf] ?? DEFAULTS.Instagram;
          return (
            <div key={pf} className="rp-card">
              <div className="row" style={{ gap: 8 }}><PlatformIcon name={pf} /><b>{pf}</b></div>
              <dl className="kv2">
                {FIELDS.map(([k, label]) => (
                  <div key={k} style={{ display: "contents" }}>
                    <dt>{label}</dt>
                    <dd style={{ margin: 0 }}><AutoText editable value={r[k]} label={`${label} no ${pf}`} placeholder={d[k]} onCommit={(v) => patch(pf, { [k]: v })} /></dd>
                  </div>
                ))}
              </dl>
              <p className="tiny muted" style={{ margin: 0 }}>{CAPTION_RULES[pf]?.note}</p>
            </div>
          );
        })}
      </div>
      <p className="small muted" style={{ margin: 0 }}>Antes de publicar a mesma ideia noutra rede: funciona sozinha, sem “como dissemos no Instagram”? Parece feita para esta rede? Se o público é quase o mesmo nas duas, muda o ângulo, não só o tamanho.</p>
    </section>
  );
}
