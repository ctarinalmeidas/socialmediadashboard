"use client";
/**
 * Peças da página Concorrentes (Cat, 21/12): Resumo e Recomendações de conteúdo.
 * Contas em `src/lib/competitive.ts`. Só dados recolhidos; sem dados, lugares reservados.
 */
import { Lightbulb } from "lucide-react";
import { fmt } from "@/lib/metrics";
import { uid } from "@/lib/format";
import { useStore } from "@/lib/store";
import { TAG_DIM_LABEL, setMedians, type ContentPlan, type ContentRec, type SetRow, type TagPlan, type TagRec } from "@/lib/competitive";
import { firstLine as capLine, type PostTags } from "@/lib/content-shared";
import type { RivalIdea } from "@/lib/rival-ideas-shared";
import type { Brand } from "@/lib/types";
import { Media } from "./ui";
import type { Scored } from "@/lib/outliers";
import { Help, Placeholder } from "./analytics";

const pc = (x: number, d = 0) => `${(x * 100).toLocaleString("pt-PT", { maximumFractionDigits: d })}%`;
const rate = (x: number | null) => (x == null ? "–" : `${x.toLocaleString("pt-PT", { maximumFractionDigits: x < 10 ? 2 : 1 })}%`);
const n1 = (n: number) => n.toLocaleString("pt-PT", { maximumFractionDigits: 1 });

const HELP = {
  ritmo: "Publicações por semana no período, em todas as redes recolhidas.",
  taxa: "Interações (gostos, comentários e partilhas) a dividir pelos seguidores da rede, por publicação. Sem acesso às contas, é a medida usada pelas ferramentas de benchmark.",
  porPub: "Mediana das interações por publicação.",
  quota: "Parte das interações de todo o conjunto (marca e concorrentes) que coube a cada conta no período.",
};

function Kpi({ label, help, value, note }: { label: string; help: string; value: string; note: string }) {
  return (
    <div className="card ao-tile">
      <span className="ao-label">{label}<Help label={label} text={help} /></span>
      <strong className="ao-big">{value}</strong>
      <span className="ao-foot"><span className="tiny muted">{note}</span></span>
    </div>
  );
}

/** Quatro indicadores: a marca face à mediana dos concorrentes. */
export function CompetitiveSummary({ rows, brand }: { rows: SetRow[]; brand: Brand }) {
  const self = rows.find((r) => r.self && r.n > 0);
  const m = setMedians(rows);
  const rivals = rows.filter((r) => !r.self && r.n > 0).length;
  if (!rivals) return null;
  const v = (x: number | null | undefined, f: (n: number) => string) => (x == null ? "–" : f(x));
  return (
    <div className="ao-tiles cp-tiles">
      <Kpi label="Publicações por semana" help={HELP.ritmo} value={v(self?.perWeek, n1)} note={`${brand.name} · concorrentes ${v(m.perWeek, n1)}`} />
      <Kpi label="Taxa de interação" help={HELP.taxa} value={rate(self?.rate ?? null)} note={`${brand.name} · concorrentes ${rate(m.rate)}`} />
      <Kpi label="Interações por publicação" help={HELP.porPub} value={v(self?.perPost, (n) => fmt(Math.round(n)))} note={`${brand.name} · concorrentes ${v(m.perPost, (n) => fmt(Math.round(n)))}`} />
      <Kpi label="Quota de interações" help={HELP.quota} value={v(self?.share, (n) => pc(n))} note={`${brand.name} · ${rivals} ${rivals === 1 ? "concorrente" : "concorrentes"}`} />
    </div>
  );
}

/**
 * Recomendações de conteúdo (Cat, 21/12 14:33): um resumo formal e simples que junta as análises dos concorrentes
 * com o estado atual da página da marca, e as recomendações a seguir na gestão da página. Só números calculados.
 */
export function ContentRecommendations({ plan, brand, onPost, nameOf }: { plan: ContentPlan; brand: Brand; onPost: (id: string) => void; nameOf: (id: string) => string }) {
  const { upsert, toast } = useStore();
  const save = (r: ContentRec) => {
    upsert("ideas", { id: uid("i_"), brand_id: brand.id, title: r.idea?.title ?? r.action, source: "Concorrência", pillar: r.idea?.pillar ?? "", format: r.idea?.format ?? "", link: r.examples[0]?.post.url ?? "", notes: `${r.why} Como aplicar: ${r.how}`, used: false, created_at: new Date().toISOString() });
    toast("Guardada no banco de ideias do calendário.");
  };
  if (!plan.now && !plan.recs.length) return <div className="card pad"><Placeholder kind="text" note="Aparece quando houver publicações recolhidas da marca e dos concorrentes" /></div>;
  return (
    <>
      <section className="card pad cr-sum">
        <h2>Resumo</h2>
        <div className="cr-sum-cols">
          {plan.now && <div><span className="cr-k">{brand.name} hoje</span><p>{plan.now}</p></div>}
          {plan.rivals && <div><span className="cr-k">O que resulta nos concorrentes</span><p>{plan.rivals}</p></div>}
          {plan.strengths && <div><span className="cr-k">O que já distingue a {brand.name}</span><p>{plan.strengths}</p></div>}
        </div>
      </section>
      <section className="card pad cr-sum">
        <h2>Recomendações de conteúdo</h2>
        {!plan.recs.length ? <p className="small muted" style={{ margin: 0 }}>Sem diferenças suficientes entre a marca e os concorrentes neste período para recomendar mudanças.</p> : (
          <ol className="cr-list">
            {plan.recs.map((r, i) => (
              <li key={r.action} className="cr-item">
                <span className="cr-n" aria-hidden>{i + 1}</span>
                <div className="cr-body">
                  <div className="cr-head">
                    <b className="cr-action">{r.action}</b>
                    <button className="cr-save" onClick={() => save(r)} aria-label={`Guardar como ideia: ${r.action}`} title="Guardar como ideia"><Lightbulb /></button>
                  </div>
                  <p className="cr-why">{r.why}</p>
                  <details className="cr-more">
                    <summary>{r.examples.length ? `Como aplicar e ${r.examples.length} exemplos` : "Como aplicar"}</summary>
                    <p className="cr-why">{r.how}</p>
                    {r.examples.length > 0 && (
                      <div className="pa-ex">
                        {r.examples.map((x) => (
                          <button key={x.post.id} onClick={() => onPost(x.post.id)} aria-label={`Ver a publicação de ${nameOf(x.post.competitor_id)}`}>
                            <Media url={x.post.media_url} seed={x.post.id} className="pa-thumb" />
                          </button>
                        ))}
                      </div>
                    )}
                  </details>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

const RECKIND: Record<TagRec["kind"], string> = { mais: "Fazer mais", manter: "Manter", reduzir: "Reduzir" };

/**
 * Recomendações pelo conteúdo das publicações (Cat, 21/12 14:55): objetivo, tema, abertura e imagem, lidos nas
 * publicações da marca e dos concorrentes. Resumo simples, a estrutura que mais resulta nos concorrentes e as
 * recomendações, cada uma com publicações reais e o que cada uma mostra.
 */
export function TagRecommendations({ plan, brand, onPost, nameOf, rivalTag, selfTag, ideas = {}, busy = false }: { plan: TagPlan; brand: Brand; onPost: (id: string) => void; nameOf: (id: string) => string; rivalTag: (id: string) => PostTags | undefined; selfTag: (id: string) => PostTags | undefined; ideas?: Record<string, RivalIdea>; busy?: boolean }) {
  const { upsert, toast } = useStore();
  const save = (r: TagRec, idea?: RivalIdea) => {
    const notes = idea ? [`Abertura: ${idea.hook}`, `Imagem: ${idea.visual}`, `Estrutura: ${idea.structure.join(" / ")}`, `Porquê: ${r.why}`].join("\n") : `${r.why} ${r.how}`;
    upsert("ideas", { id: uid("i_"), brand_id: brand.id, title: idea?.title ?? r.action, source: "Concorrência", pillar: idea?.theme ?? (r.dim === "subject" ? r.value : ""), format: "", link: r.examples[0]?.post.url ?? "", notes, used: false, created_at: new Date().toISOString() });
    toast("Guardada no banco de ideias do calendário.");
  };
  const ex = (x: Scored, own: boolean) => {
    const t = (own ? selfTag : rivalTag)(x.post.id);
    return (
      <button key={x.post.id} className="cr-ex" onClick={() => onPost(x.post.id)} aria-label={`Ver a publicação de ${own ? brand.name : nameOf(x.post.competitor_id)}`}>
        <Media url={x.post.media_url} seed={x.post.id} className="cr-ex-img">{x.ratio >= 1.2 && <span className="rv-x">{`×${x.ratio.toLocaleString("pt-PT", { maximumFractionDigits: 1 })}`}</span>}</Media>
        <span className="tiny"><b>{own ? brand.name : nameOf(x.post.competitor_id)}</b></span>
        <span className="tiny cr-ex-cap">{capLine(x.post.caption) || "Sem legenda"}</span>
        {t?.angle && <span className="tiny muted cr-ex-cap">{t.angle}</span>}
      </button>
    );
  };
  return (
    <>
      <section className="card pad cr-sum">
        <h2>Resumo</h2>
        <div className="cr-sum-cols">
          {plan.now && <div><span className="cr-k">{brand.name} hoje</span><p>{plan.now}</p></div>}
          {plan.rivals && <div><span className="cr-k">O que resulta nos concorrentes</span><p>{plan.rivals}</p></div>}
          {plan.strengths && <div><span className="cr-k">O que já resulta na {brand.name}</span><p>{plan.strengths}</p></div>}
        </div>
        {plan.recipe.length > 0 && (
          <p className="cr-recipe"><span className="cr-k">Estrutura com melhores resultados nos concorrentes</span>{plan.recipe.map((r) => r.value).join(" · ")}</p>
        )}
        <span className="tiny muted">{plan.n.brand} publicações da {brand.name} e {plan.n.rivals} dos concorrentes lidas.</span>
      </section>
      <section className="card pad cr-sum">
        <h2>Recomendações de conteúdo</h2>
        {!plan.recs.length ? <p className="small muted" style={{ margin: 0 }}>O conteúdo da {brand.name} e o dos concorrentes não mostram diferenças suficientes neste período para recomendar mudanças.</p> : (
          <ol className="cr-list">
            {plan.recs.slice(0, 4).map((r, i) => {
              const idea = ideas[`${r.kind}:${r.dim}:${r.value}`];
              const base = idea ? [...r.examples, ...r.mine].filter((x) => idea.basedOn.includes(x.post.id)) : [];
              const exs = idea && base.length ? base : [...r.examples, ...r.mine];
              return (
                <li key={r.kind + r.value} className="cr-item">
                  <span className="cr-n" aria-hidden>{i + 1}</span>
                  <div className="cr-body">
                    <div className="cr-head">
                      <div className="col" style={{ gap: 2, minWidth: 0 }}>
                        <b className="cr-action">{idea ? idea.title : r.action}</b>
                        <span className="tiny muted">{idea ? `${r.action} · ${TAG_DIM_LABEL[r.dim]}` : `${RECKIND[r.kind]} · ${TAG_DIM_LABEL[r.dim]}`}</span>
                      </div>
                      {r.kind !== "reduzir" && <button className="cr-save" onClick={() => save(r, idea)} aria-label={`Guardar como ideia: ${idea?.title ?? r.action}`} title="Guardar como ideia"><Lightbulb /></button>}
                    </div>
                    {idea ? (
                      <div className="cr-idea">
                        <p className="cr-hook">{idea.hook}</p>
                        <p className="cr-why">{idea.visual}</p>
                      </div>
                    ) : (
                      <>
                        <p className="cr-why">{r.why}</p>
                        {busy && r.kind !== "reduzir" && <span className="tiny muted">A preparar a publicação proposta…</span>}
                      </>
                    )}
                    {(idea || r.how || exs.length > 0) && (
                      <details className="cr-more">
                        <summary>{idea ? "Estrutura, porquê e publicações de base" : exs.length ? `Como aplicar e ${exs.length} exemplos` : "Como aplicar"}</summary>
                        {idea && (
                          <dl className="cr-post">
                            <dt>Tema</dt><dd>{idea.theme}</dd>
                            <dt>Estrutura</dt><dd><ol className="cr-steps">{idea.structure.map((x) => <li key={x}>{x}</li>)}</ol></dd>
                            <dt>Porquê</dt><dd>{r.why}</dd>
                          </dl>
                        )}
                        {!idea && r.how && <p className="cr-why">{r.how}</p>}
                        {exs.length > 0 && <div className="cr-exs">{exs.map((x) => ex(x, x.post.competitor_id === `self-${brand.id}`))}</div>}
                      </details>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </>
  );
}
