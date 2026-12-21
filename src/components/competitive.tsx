"use client";
/**
 * Peças da página Concorrentes (Cat, 21/12): Resumo e Recomendações de conteúdo.
 * Contas em `src/lib/competitive.ts`. Só dados recolhidos; sem dados, lugares reservados.
 */
import { Lightbulb } from "lucide-react";
import { fmt } from "@/lib/metrics";
import { uid } from "@/lib/format";
import { useStore } from "@/lib/store";
import { setMedians, type ContentPlan, type ContentRec, type SetRow } from "@/lib/competitive";
import type { Brand } from "@/lib/types";
import { Media } from "./ui";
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
      <div className="card pad col cr-summary" style={{ gap: 14 }}>
        <div className="section-title"><h2>Resumo</h2><span className="tiny muted">a página da {brand.name} face aos concorrentes analisados</span></div>
        <div className="cr-blocks">
          {plan.now && <div><span className="cr-k">A {brand.name} hoje</span><p>{plan.now}</p></div>}
          {plan.rivals && <div><span className="cr-k">O que resulta nos concorrentes</span><p>{plan.rivals}</p></div>}
          {plan.strengths && <div><span className="cr-k">O que já distingue a {brand.name}</span><p>{plan.strengths}</p></div>}
        </div>
      </div>
      <div className="card pad col" style={{ gap: 14 }}>
        <div className="section-title"><h2>Recomendações de conteúdo</h2><span className="tiny muted">o que seguir na gestão da página, por ordem de prioridade</span></div>
        {!plan.recs.length ? <p className="small muted" style={{ margin: 0 }}>Sem diferenças suficientes entre a marca e os concorrentes neste período para recomendar mudanças.</p> : (
          <ol className="cr-list">
            {plan.recs.map((r, i) => (
              <li key={r.action} className="cr-item">
                <span className="cr-n" aria-hidden>{i + 1}</span>
                <div className="col" style={{ gap: 6, minWidth: 0 }}>
                  <b className="cr-action">{r.action}</b>
                  <p className="small"><span className="muted">Porquê. </span>{r.why}</p>
                  <p className="small"><span className="muted">Como aplicar. </span>{r.how}</p>
                  {r.examples.length > 0 && (
                    <div className="pa-ex">
                      {r.examples.map((x) => (
                        <button key={x.post.id} onClick={() => onPost(x.post.id)} aria-label={`Ver a publicação de ${nameOf(x.post.competitor_id)}`}>
                          <Media url={x.post.media_url} seed={x.post.id} className="pa-thumb" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button className="btn sm cr-save" onClick={() => save(r)} aria-label={`Guardar como ideia: ${r.action}`}><Lightbulb /> Guardar como ideia</button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  );
}
