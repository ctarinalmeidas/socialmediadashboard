"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { isRival } from "@/lib/handles";
import { isLive } from "@/lib/api-client";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, FileText, Lightbulb, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { buildEvidence } from "@/lib/evidence";
import { addDays, today, uid } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { stratOf } from "@/lib/strategy";
import { ToolStatus } from "../tool-ui";
import { Seg } from "../ui";
import { saveStrat, type StepProps } from "./shared";
import { gscOpportunities, parseGsc, type GscRow } from "@/lib/gsc";

type Src = "Google Trends" | "Perguntas do público" | "Reddit e fóruns" | "Meta Ad Library" | "Avaliações Google" | "Concorrentes" | "Google Search Console";
type Opp = { title: string; type: string; source: Src; evidence: string; url: string; potential: "alto" | "medio" | "baixo"; pillar: string; idea: string; format: string };
type Out = { sources: { source: Src; status: "lido" | "sem_acesso" | "sem_dados"; note: string }[]; opportunities: Opp[] };

export const OPP_TYPES: Record<string, { label: string; tone: string }> = {
  lacuna: { label: "Lacuna de conteúdo", tone: "t-peach" },
  novo_pilar: { label: "Novo pilar", tone: "t-sage" },
  expansao: { label: "Expansão de tema", tone: "t-sky" },
  territorio: { label: "Território inexplorado", tone: "t-lilac" },
  pergunta: { label: "Pergunta do público", tone: "t-sand" },
  tendencia: { label: "Tendência de pesquisa", tone: "t-sage" },
  evitar: { label: "A evitar", tone: "t-rose" },
  perda_trafego: { label: "Perda de tráfego", tone: "t-rose" },
  ctr_baixo: { label: "CTR abaixo do esperado", tone: "t-peach" },
};
const SOURCES: { name: Src; what: string }[] = [
  { name: "Google Trends", what: "Pesquisas a subir no mercado" },
  { name: "Perguntas do público", what: "Perguntas feitas no Google e em FAQ" },
  { name: "Reddit e fóruns", what: "Conversas e dúvidas reais" },
  { name: "Meta Ad Library", what: "Anúncios ativos dos concorrentes" },
  { name: "Avaliações Google", what: "Elogios e queixas repetidos" },
  { name: "Concorrentes", what: "Publicações públicas recolhidas" },
];
const POT = { alto: "Potencial alto", medio: "Potencial médio", baixo: "Potencial baixo" } as const;
const STATUS = { lido: "Analisada", sem_acesso: "Sem acesso", sem_dados: "Sem dados" } as const;

/**
 * Oportunidades de conteúdo: o Claude pesquisa fontes gratuitas (Trends, perguntas do público, Reddit,
 * Meta Ad Library, avaliações) e cruza com as publicações; cada cartão vai para o banco de ideias ou vira briefing.
 */
export function Oportunidades({ brand, save }: StepProps) {
  const { db, upsert, toast } = useStore();
  const router = useRouter();
  const t = useTool<Out>("oportunidades");
  const ev = useMemo(() => buildEvidence(db, brand), [db, brand]);
  const saved = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "oportunidades").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const ai = t.data ?? (saved?.data as unknown as Out | undefined);
  const gsc = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "gsc").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const gscRows = (gsc?.data as unknown as { rows?: GscRow[] } | undefined)?.rows ?? [];
  const gscOpps: Opp[] = useMemo(() => gscOpportunities(gscRows).map((o) => ({ ...o, source: "Google Search Console" as Src, pillar: "", idea: "", format: "" })), [gscRows]);
  const out: Out | undefined = ai || gscOpps.length ? { sources: ai?.sources ?? [], opportunities: [...gscOpps, ...(ai?.opportunities ?? [])] } : undefined;
  const keyOf = (o: Opp) => o.source === "Google Search Console" ? `gsc:${o.title}` : `${saved?.id ?? "novo"}:${o.title}`;
  const fileRef = useRef<HTMLInputElement>(null);
  const importGsc = async (files: FileList | null) => {
    if (!files?.length) return;
    const rows = (await Promise.all([...files].map(async (f) => parseGsc(await f.text())))).flat();
    if (!rows.length) { toast("Não foi possível ler o ficheiro. Use o CSV exportado em Search Console, Desempenho, Exportar."); return; }
    await upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "gsc", data: { rows } as unknown as never, sources: [], created_at: new Date().toISOString() });
    toast(`Search Console importado: ${rows.length} linhas.`);
  };
  const opps = stratOf(brand).opps ?? {};
  const [view, setView] = useState<"abertas" | "feita" | "descartada">("abertas");
  const [type, setType] = useState("");
  const [pot, setPot] = useState("");
  const rivals = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)).map((c) => c.name).join(", ");

  const run = async () => {
    const r = await t.run({ brand, evidence: ev.text, rivals });
    if (r) upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "oportunidades", data: r as unknown as never, sources: r.opportunities.map((o) => o.url).filter(Boolean), created_at: new Date().toISOString() });
  };
  const stale = !saved || Date.now() - new Date(saved.created_at).getTime() > 7 * 86400000;
  useEffect(() => {
    const flag = `smd-opps-${brand.id}`;
    if (!stale || !isLive || t.busy || !ev.counts.public || sessionStorage.getItem(flag)) return;
    sessionStorage.setItem(flag, "1");
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale, ev.counts.public]);
  const mark = (o: Opp, v: "feita" | "descartada" | null) => {
    const next = { ...opps }; if (v) next[keyOf(o)] = v; else delete next[keyOf(o)];
    saveStrat(brand, save, { opps: next });
  };
  const toIdeas = async (o: Opp) => {
    await upsert("ideas", { id: uid("id"), brand_id: brand.id, title: o.idea || o.title, source: o.source === "Concorrentes" ? "Concorrência" : "Tendência", pillar: brand.pillars.includes(o.pillar) ? o.pillar : "", format: o.format, link: o.url, notes: `${OPP_TYPES[o.type]?.label ?? ""}: ${o.title}\n${o.evidence}`, used: false, created_at: new Date().toISOString(), stage: "ideia" });
    toast("Enviada para o banco de ideias do calendário.");
  };
  const toBrief = async (o: Opp) => {
    const p = emptyPost(uid("p_"), brand.id, addDays(today(), 7));
    await upsert("posts", { ...p, title: o.idea || o.title, pillar: brand.pillars.includes(o.pillar) ? o.pillar : p.pillar, format: o.format || p.format, status: "Briefing", concept: `${o.idea}\n\nOportunidade (${OPP_TYPES[o.type]?.label ?? o.type}): ${o.title}\nEvidência: ${o.evidence}${o.url ? `\nFonte: ${o.url}` : ""}` });
    mark(o, "feita");
    router.push(`/publicacao/${p.id}?editar=1`);
  };

  const list = (out?.opportunities ?? []).filter((o) => (view === "abertas" ? !opps[keyOf(o)] : opps[keyOf(o)] === view) && (!type || o.type === type) && (!pot || o.potential === pot))
    .sort((a, b) => ["alto", "medio", "baixo"].indexOf(a.potential) - ["alto", "medio", "baixo"].indexOf(b.potential));
  const count = (v: typeof view) => (out?.opportunities ?? []).filter((o) => (v === "abertas" ? !opps[keyOf(o)] : opps[keyOf(o)] === v)).length;
  const st = (n: Src) => out?.sources.find((s) => s.source === n);

  return (
    <section className="strat-block opp" aria-labelledby="opp-h">
      <div className="strat-block-h">
        <h3 id="opp-h">Oportunidades de conteúdo no mercado</h3>
        {saved && <span className="tiny muted">Pesquisa de {saved.created_at.slice(0, 10)}, refeita todas as semanas</span>}
      </div>
      <ToolStatus t={t} busyText="A pesquisar Google Trends, perguntas do público, Reddit, Meta Ad Library e avaliações. Pode demorar até dois minutos." />

      <div className="opp-sources">
        {SOURCES.map((s) => {
          const x = st(s.name);
          return (
            <div key={s.name} className={`opp-src ${x?.status ?? ""}`} title={x?.note}>
              <b className="small">{s.name}</b>
              <span className="tiny muted">{s.what}</span>
              <span className={`tiny opp-state ${x?.status ?? "none"}`}>{x ? STATUS[x.status] : "Por pesquisar"}</span>
            </div>
          );
        })}
        <button className={`opp-src gsc ${gscRows.length ? "lido" : "locked"}`} onClick={() => fileRef.current?.click()} title="Search Console, Desempenho, Exportar, Transferir CSV. Escolha os ficheiros Consultas.csv e Páginas.csv do zip.">
          <b className="small">Google Search Console</b>
          <span className="tiny muted">Perda de tráfego, CTR abaixo do esperado, perguntas e lacunas</span>
          <span className={`tiny opp-state ${gscRows.length ? "lido" : "none"}`}>{gscRows.length ? `Importado a ${new Date(gsc!.created_at).toLocaleDateString("pt-PT")}: ${gscRows.length} linhas` : "Importar CSV (Consultas e Páginas)"}</span>
        </button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" multiple hidden onChange={(e) => { importGsc(e.target.files); e.target.value = ""; }} />
      </div>

      {out && (
        <>
          <div className="row wrap" style={{ gap: 8 }}>
            <Seg value={view} onChange={setView} options={[{ v: "abertas", label: `Abertas ${count("abertas")}` }, { v: "feita", label: `Concluídas ${count("feita")}` }, { v: "descartada", label: `Descartadas ${count("descartada")}` }]} />
            <span className="spacer" />
            <select className="select sm" value={pot} onChange={(e) => setPot(e.target.value)} aria-label="Filtrar por potencial"><option value="">Todo o potencial</option><option value="alto">Potencial alto</option><option value="medio">Potencial médio</option><option value="baixo">Potencial baixo</option></select>
            <select className="select sm" value={type} onChange={(e) => setType(e.target.value)} aria-label="Filtrar por tipo de oportunidade"><option value="">Todos os tipos</option>{Object.entries(OPP_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          </div>
          {!list.length ? <p className="small muted" style={{ margin: 0 }}>Sem oportunidades nesta vista.</p> : (
            <div className="opp-grid">
              {list.map((o) => (
                <article key={o.title} className={`opp-card pot-${o.potential}`}>
                  <div className="row wrap" style={{ gap: 6 }}>
                    <span className={`chip ${OPP_TYPES[o.type]?.tone ?? ""}`}>{OPP_TYPES[o.type]?.label ?? o.type}</span>
                    <span className="spacer" />
                    <span className={`opp-pot ${o.potential}`}>{POT[o.potential]}</span>
                  </div>
                  <h4>{o.title}</h4>
                  <p className="small opp-ev">{o.evidence}</p>
                  <span className="tiny muted row" style={{ gap: 6 }}>{o.source}{o.url && <a href={o.url} target="_blank" rel="noreferrer" className="linklike" aria-label={`Abrir a fonte: ${o.source}`}><ExternalLink size={12} /></a>}</span>
                  {o.idea && <p className="small opp-idea"><b>Proposta:</b> {o.idea}{o.format ? ` (${o.format}${o.pillar ? `, ${o.pillar}` : ""})` : ""}</p>}
                  <div className="row wrap" style={{ gap: 6, marginTop: "auto" }}>
                    {view === "abertas" ? (
                      <>
                        {o.type !== "evitar" && <button className="btn primary sm" onClick={() => toBrief(o)}><FileText /> Criar briefing</button>}
                        {o.type !== "evitar" && <button className="btn sm" onClick={() => toIdeas(o)}><Lightbulb /> Enviar para o banco de ideias</button>}
                        <button className="btn ghost sm" onClick={() => mark(o, "feita")}><Check /> Concluir</button>
                        <button className="btn ghost sm" onClick={() => mark(o, "descartada")}><X /> Descartar</button>
                      </>
                    ) : <button className="btn ghost sm" onClick={() => mark(o, null)}>Reabrir</button>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
