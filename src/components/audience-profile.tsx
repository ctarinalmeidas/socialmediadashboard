"use client";
/**
 * Marca > Público (Cat, 24/12): a descrição do público, escrita com tudo o que o painel recolheu, e os dados em que cada frase se baseia.
 * Escreve-se na auditoria; numa marca já auditada, uma vez ao abrir o separador. O texto da equipa nunca é substituído.
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { AUDIENCE_ID, AUDIENCE_RULE, AUDIENCE_SOURCES, audienceData, audienceText, FEW_SAID, mayFill, saidCount, sourceLabel, type AudienceData } from "@/lib/audience-shared";
import { audienceComments } from "@/lib/feedback-fit-shared";
import type { Brand, BrandIntel, Insight } from "@/lib/types";
import { AutoText } from "./brief";

type Save = (b: Brand) => void;
/** Marca, no separador do navegador, que a descrição desta marca já foi pedida. */
export const AUDIENCE_KEY = (brandId: string) => `smd-publico-${AUDIENCE_RULE}-${brandId}`;

/** Marcas com a auditoria a decorrer: a descrição fica para a última etapa. */
export const auditing = new Set<string>();

/** Pede a descrição, guarda-a e preenche a ficha quando ninguém a escreveu. `latest` dá a marca no momento da resposta. */
export async function readAudience(latest: () => Brand, save: Save, upsert: (t: "insights", row: Insight) => unknown, proposed: string[] = []): Promise<AudienceData> {
  const id = latest().id;
  const d = await postApi<AudienceData>("/api/audience", { brand_id: id });
  void upsert("insights", { id: AUDIENCE_ID(id), brand_id: id, kind: "audience", data: d as unknown as Insight["data"], sources: [], created_at: d.at });
  const b = latest(), text = audienceText(d);
  if (b.id === id && mayFill(b.audience ?? "", d, proposed) && text !== b.audience) save({ ...b, audience: text });
  return d;
}

/** Os textos do Público propostos por auditorias antigas, que ninguém escreveu à mão. */
export const proposedAudience = (intel: Pick<BrandIntel, "brand_id" | "proposal">[], brandId: string) => intel.filter((i) => i.brand_id === brandId).map((i) => i.proposal?.audience ?? "").filter(Boolean);

export function AudienceProfile({ brand, save, waiting }: { brand: Brand; save: Save; /** Os comentários ainda estão a ser recolhidos. */ waiting: boolean }) {
  const { db, ready, upsert } = useStore();
  const kept = audienceData(db.insights, brand.id);
  // Uma descrição anterior à escolha dos comentários refaz-se sozinha, tal como uma feita antes de chegar a maior parte deles.
  const said0 = useMemo(() => audienceComments(db.insights, brand).length, [db.insights, brand]);
  const late = !!kept && said0 >= 5 && said0 >= 2 * saidCount(kept.read);
  const d = kept?.rule === AUDIENCE_RULE ? kept : undefined, old = kept && !d ? audienceText(kept) : "";
  const [state, setState] = useState<"" | "busy" | "error">("");
  const latest = useRef(brand);
  useEffect(() => { latest.current = brand; });
  const audited = !!brand.strat?.auditAt || !!brand.strat?.auditSkip || db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}`).length >= 6;
  const proposed = proposedAudience(db.brand_intel, brand.id);
  useEffect(() => {
    const k = AUDIENCE_KEY(brand.id) + (late ? `-${said0}` : "");
    if (!isLive || !ready || (d && !late) || waiting || !audited || auditing.has(brand.id) || sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    setState("busy");
    const run = () => readAudience(() => latest.current, save, upsert, proposed);
    // O limite gratuito do modelo é por minuto: se falhar, tenta outra vez sozinho.
    run().catch(() => new Promise((r) => setTimeout(r, 70000)).then(run)).then(() => setState(""), () => setState("error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, d, late, waiting, audited, brand.id]);

  // O texto da leitura anterior não se mostra enquanto a nova não chega.
  const text = audienceText(d), own = (brand.audience ?? "").trim() === old.trim() ? "" : (brand.audience ?? "").trim(), other = !!text && !!own && own !== text;
  const said = d ? saidCount(d.read) : 0;
  const list = d ? AUDIENCE_SOURCES.filter(([k]) => d.read[k]).map(([k, l]) => `${l} (${d.read[k]})`).join(", ") : "";
  return (
    <section className="mk-card" aria-busy={state === "busy"}>
      <header><h2>Público</h2><Link href="/estrategia?passo=publico">Editar segmentos na Estratégia</Link></header>
      {own && <AutoText value={brand.audience ?? ""} editable placeholder="" label="Público" onCommit={(v) => save({ ...brand, audience: v })} />}
      {!own && text && <p>{text}</p>}
      {!d && (state || !own) && (
        <p className="mk-quiet" role="status">
          {state === "busy" ? "O painel está a descrever o público com os dados recolhidos. Demora cerca de um minuto."
            : state === "error" ? "A descrição não ficou pronta. O painel volta a tentar na próxima visita."
              : isLive && audited && waiting ? "O painel está a recolher os comentários e as avaliações para descrever o público."
                : "O painel descreve o público automaticamente no fim da auditoria."}
        </p>
      )}
      {d && other && (
        <div className="mk-alt">
          <h3>Descrição a partir dos dados</h3>
          <p>{text}</p>
          <button className="btn sm" onClick={() => save({ ...brand, audience: text })}>Usar esta descrição</button>
        </div>
      )}
      {d && (
        <>
          <div className="mk-facts mk-proofs">
            {d.parts.map((p) => (
              <div key={p.aspect}>
                <h3>{p.aspect}</h3>
                <ul>{p.proofs.map((f, i) => (
                  <li key={i}>
                    <span className="mk-proof">{f.quote ? `“${f.text}”` : f.text}</span>
                    {f.url ? <a href={f.url} target="_blank" rel="noreferrer">{sourceLabel(f.source)}<ArrowUpRight aria-hidden /></a> : <small>{sourceLabel(f.source)}</small>}
                  </li>
                ))}</ul>
              </div>
            ))}
          </div>
          <p className="mk-quiet mk-small">
            {said < FEW_SAID ? `${said === 0 ? "Sem comentários nem avaliações com texto" : said === 1 ? "Com apenas 1 comentário ou avaliação" : `Com apenas ${said} comentários e avaliações`}, a descrição baseia-se sobretudo no que a marca publica e diz. ` : ""}
            Dados lidos: {list}.
          </p>
        </>
      )}
    </section>
  );
}
