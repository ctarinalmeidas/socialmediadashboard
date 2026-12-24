"use client";
/**
 * Marca > Público (Cat, 24/12): a descrição do público, escrita com tudo o que o painel recolheu, e os dados em que cada frase se baseia.
 * Escreve-se na auditoria; numa marca já auditada, uma vez ao abrir o separador. O texto da equipa nunca é substituído.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { AUDIENCE_ID, AUDIENCE_SOURCES, audienceData, audienceText, FEW_SAID, mayFill, saidCount, sourceLabel, type AudienceData } from "@/lib/audience-shared";
import type { Brand, Insight } from "@/lib/types";
import { AutoText } from "./brief";

type Save = (b: Brand) => void;

/** Pede a descrição, guarda-a e preenche a ficha quando ninguém a escreveu. `latest` dá a marca no momento da resposta. */
export async function readAudience(latest: () => Brand, save: Save, upsert: (t: "insights", row: Insight) => unknown): Promise<AudienceData> {
  const id = latest().id;
  const d = await postApi<AudienceData>("/api/audience", { brand_id: id });
  void upsert("insights", { id: AUDIENCE_ID(id), brand_id: id, kind: "audience", data: d as unknown as Insight["data"], sources: [], created_at: d.at });
  const b = latest(), text = audienceText(d);
  if (b.id === id && mayFill(b.audience ?? "", d) && text !== b.audience) save({ ...b, audience: text });
  return d;
}

export function AudienceProfile({ brand, save, waiting }: { brand: Brand; save: Save; /** Os comentários ainda estão a ser recolhidos. */ waiting: boolean }) {
  const { db, ready, upsert } = useStore();
  const d = audienceData(db.insights, brand.id);
  const [state, setState] = useState<"" | "busy" | "error">("");
  const latest = useRef(brand);
  useEffect(() => { latest.current = brand; });
  const audited = !!brand.strat?.auditAt;
  useEffect(() => {
    const k = `smd-publico-${brand.id}`;
    if (!isLive || !ready || d || waiting || !audited || sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    setState("busy");
    readAudience(() => latest.current, save, upsert).then(() => setState(""), () => setState("error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, d, waiting, audited, brand.id]);

  const text = audienceText(d), own = (brand.audience ?? "").trim(), other = !!text && !!own && own !== text;
  const said = d ? saidCount(d.read) : 0;
  const list = d ? AUDIENCE_SOURCES.filter(([k]) => d.read[k]).map(([k, l]) => `${l} (${d.read[k]})`).join(", ") : "";
  return (
    <section className="mk-card" aria-busy={state === "busy"}>
      <header><h2>Público</h2><Link href="/estrategia?passo=publico">Editar segmentos na Estratégia</Link></header>
      <AutoText value={brand.audience ?? ""} editable placeholder="Descrição do público" label="Público" onCommit={(v) => save({ ...brand, audience: v })} />
      {state === "busy" && <p className="mk-quiet" role="status">A descrever o público com os dados recolhidos.</p>}
      {state === "error" && !d && <p className="mk-quiet" role="status">Não foi possível descrever o público agora. A descrição volta a ser feita na próxima auditoria.</p>}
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
