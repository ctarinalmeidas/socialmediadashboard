"use client";
import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { AutoText } from "./brief";
import { ConfirmButton } from "./ui";
import { Placeholder } from "./analytics";
import { PlatformIcon } from "./platform-icon";
import { channelsOf } from "./strategy-builder";
import { profileOf } from "./brand-profile";
import { FORMATS, PLATFORMS } from "@/lib/constants";
import { uid } from "@/lib/format";
import { fmt, hasResults, num } from "@/lib/metrics";
import { emptyPost } from "@/lib/seed";
import type { Brand, CampaignAsset, CampaignBrief, Project } from "@/lib/types";

const STATUS: Project["status"][] = ["Em curso", "Em dia", "Em risco", "Em pausa", "Concluído"];
const TYPES = ["Campanha", "Rubrica", "Lançamento", "Data especial"];
const FUNNEL = ["Notoriedade", "Consideração", "Decisão", "Fidelização"];

/**
 * Campanhas e rubricas da marca (skill campaign-plan): um brief com objetivo mensurável,
 * público, mensagem, redes, peças e KPI. Cada peça passa a publicação no calendário
 * (ligada pela campanha), e os resultados vêm dessas publicações, nunca escritos à mão.
 */
export function Campaigns({ brand }: { brand: Brand }) {
  const { db, upsert } = useStore();
  const list = db.projects.filter((p) => p.brand_id === brand.id && p.type !== "Arranque").sort((a, b) => (a.status === "Concluído" ? 1 : 0) - (b.status === "Concluído" ? 1 : 0) || b.created_at.localeCompare(a.created_at));
  const [open, setOpen] = useState<string | null>(list[0]?.id ?? null);
  const add = () => {
    const p: Project = { id: uid("pj"), brand_id: brand.id, name: "Nova campanha", type: "Campanha", status: "Em curso", due: "", start: "", description: "", steps: [], created_at: new Date().toISOString(), brief: {} };
    upsert("projects", p); setOpen(p.id);
  };
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="section-title" style={{ marginBottom: -4 }}>
        <h2 className="sec-h">Campanhas e rubricas</h2><span className="tiny muted">cada peça vira publicação no calendário</span>
        <span className="spacer" /><button className="btn primary sm" onClick={add}><Plus /> Campanha</button>
      </div>
      {list.length === 0 && <div className="card empty"><p>Sem campanhas. Uma campanha tem um objetivo com número e data, uma mensagem central e as peças que a contam.</p></div>}
      {list.map((p) => <CampaignCard key={p.id} p={p} brand={brand} open={open === p.id} toggle={() => setOpen(open === p.id ? null : p.id)} />)}
    </div>
  );
}

function CampaignCard({ p, brand, open, toggle }: { p: Project; brand: Brand; open: boolean; toggle: () => void }) {
  const { db, upsert, remove, toast } = useStore();
  const b: CampaignBrief = p.brief ?? {};
  const save = (x: Partial<Project>) => upsert("projects", { ...p, ...x });
  const setB = (x: Partial<CampaignBrief>) => save({ brief: { ...b, ...x } });
  const posts = db.posts.filter((x) => x.project_id === p.id);
  const published = posts.filter((x) => x.status === "Publicado");
  const withData = published.filter(hasResults);
  const inter = withData.reduce((a, x) => a + num(x.likes) + num(x.comments) + num(x.saves) + num(x.shares), 0);
  const views = withData.reduce((a, x) => a + num(x.views), 0);
  const stepsDone = p.steps.filter((s) => s.done).length;
  const segments = (brand.personas ?? []).filter((x) => x.name);
  const nets = channelsOf(brand).filter((c) => c.role !== "fora").map((c) => c.platform);
  const netOptions = nets.length ? nets : PLATFORMS;
  const assets = b.assets ?? [];
  const support = b.support ?? [];
  const proof = profileOf(brand).proof ?? [];

  const setAsset = (id: string, x: Partial<CampaignAsset>) => setB({ assets: assets.map((a) => (a.id === id ? { ...a, ...x } : a)) });
  const toPost = (a: CampaignAsset) => {
    const post = { ...emptyPost(uid("p_"), brand.id, ""), title: a.name || p.name, format: a.format || "Carrossel", platforms: [a.platform || "Instagram"], project_id: p.id, objective: b.objective ?? "", kpi: b.kpi ?? "", concept: b.message ?? "" };
    upsert("posts", post);
    setAsset(a.id, { postId: post.id });
    toast("Peça criada no calendário. Falta escolher a data.");
  };

  return (
    <section className="card camp" aria-labelledby={`cp-${p.id}`}>
      <button className="camp-head" onClick={toggle} aria-expanded={open} aria-controls={`cb-${p.id}`}>
        <div className="col" style={{ gap: 2, flex: 1, minWidth: 0, textAlign: "left" }}>
          <span className="tiny muted">{p.type} · {p.status}{p.start || p.due ? ` · ${[p.start, p.due].filter(Boolean).join(" a ")}` : ""}</span>
          <b id={`cp-${p.id}`}>{p.name}</b>
          {b.message && <span className="small muted">{b.message}</span>}
        </div>
        <span className="small muted">{posts.length} publicações{p.steps.length ? ` · ${stepsDone}/${p.steps.length} passos` : ""}</span>
        <ChevronDown className={`chev ${open ? "up" : ""}`} aria-hidden />
      </button>
      {open && (
        <div id={`cb-${p.id}`} className="camp-body">
          <div className="camp-grid">
            <label className="field"><span>Nome</span><input className="input" defaultValue={p.name} key={p.id + p.name} onBlur={(e) => e.target.value.trim() && e.target.value !== p.name && save({ name: e.target.value.trim() })} /></label>
            <label className="field"><span>Tipo</span><select className="input" value={p.type} onChange={(e) => save({ type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="field"><span>Estado</span><select className="input" value={p.status} onChange={(e) => save({ status: e.target.value as Project["status"] })}>{STATUS.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="field"><span>Início</span><input className="input" type="date" value={p.start ?? ""} onChange={(e) => save({ start: e.target.value })} /></label>
            <label className="field"><span>Fim</span><input className="input" type="date" value={p.due} onChange={(e) => save({ due: e.target.value })} /></label>
          </div>

          <h3 className="camp-h">Brief</h3>
          <div className="kv">
            <div className="k">Em uma frase</div><div className="v"><AutoText editable label="Resumo da campanha" value={b.summary ?? p.description} placeholder="O que é esta campanha, numa frase" onCommit={(summary) => setB({ summary })} /></div>
            <div className="k">Objetivo</div><div className="v"><AutoText editable label="Objetivo" value={b.objective ?? ""} placeholder="Com número e data. Ex.: 25 receitas partilhadas com #sabeacasa até 31 de janeiro" onCommit={(objective) => setB({ objective })} /></div>
            <div className="k">KPI principal</div>
            <div className="v row" style={{ gap: 8, flexWrap: "wrap" }}>
              <input className="input sm" style={{ flex: 1, minWidth: 160 }} aria-label="KPI principal" defaultValue={b.kpi ?? ""} key={p.id + "k" + b.kpi} placeholder="Ex.: partilhas, visualizações, cliques" onBlur={(e) => setB({ kpi: e.target.value })} />
              <input className="input sm" style={{ width: 110 }} inputMode="decimal" aria-label="Alvo" defaultValue={b.target ?? ""} key={p.id + "t" + b.target} placeholder="Alvo" onBlur={(e) => setB({ target: e.target.value ? Number(e.target.value.replace(",", ".")) || null : null })} />
            </div>
            <div className="k">Para quem</div>
            <div className="v row" style={{ gap: 8, flexWrap: "wrap" }}>
              <select className="input sm" style={{ flex: "1 1 180px", width: "auto" }} aria-label="Segmento do público" value={b.segment ?? ""} onChange={(e) => setB({ segment: e.target.value })}>
                <option value="">Segmento</option>{segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select className="input sm" style={{ flex: "1 1 140px", width: "auto" }} aria-label="Fase do funil" value={b.stage ?? ""} onChange={(e) => setB({ stage: e.target.value })}>
                <option value="">Fase</option>{FUNNEL.map((s) => <option key={s}>{s}</option>)}
              </select>
              {!segments.length && <a href="/estrategia?passo=publico" className="small linklike">Criar segmentos no Público</a>}
            </div>
            <div className="k">Mensagem central</div><div className="v"><AutoText editable label="Mensagem central" value={b.message ?? ""} placeholder="Uma frase que a campanha inteira repete" onCommit={(message) => setB({ message })} /></div>
          </div>

          <div className="col" style={{ gap: 8 }}>
            <div className="row"><h3 className="camp-h" style={{ margin: 0 }}>Mensagens de apoio</h3><span className="spacer" /><button className="btn sm" onClick={() => setB({ support: [...support, { id: uid("ms"), text: "", proof: "" }] })}><Plus /> Mensagem</button></div>
            {support.length === 0 && <p className="small muted" style={{ margin: 0 }}>3 ou 4, cada uma com a prova que a sustenta.</p>}
            {support.map((m) => (
              <div key={m.id} className="support-row">
                <input className="input sm" aria-label="Mensagem de apoio" defaultValue={m.text} placeholder="Mensagem" onBlur={(e) => setB({ support: support.map((x) => (x.id === m.id ? { ...x, text: e.target.value } : x)) })} />
                {proof.length ? (
                  <select className="input sm" aria-label="Prova" value={m.proof} onChange={(e) => setB({ support: support.map((x) => (x.id === m.id ? { ...x, proof: e.target.value } : x)) })}>
                    <option value="">Prova (da Identidade)</option>{proof.map((x) => <option key={x}>{x}</option>)}
                  </select>
                ) : <input className="input sm" aria-label="Prova" defaultValue={m.proof} placeholder="Prova" onBlur={(e) => setB({ support: support.map((x) => (x.id === m.id ? { ...x, proof: e.target.value } : x)) })} />}
                <button className="btn ghost sm icon-btn" aria-label="Apagar mensagem" onClick={() => setB({ support: support.filter((x) => x.id !== m.id) })}><Trash2 /></button>
              </div>
            ))}
          </div>

          <div className="col" style={{ gap: 8 }}>
            <div className="row"><h3 className="camp-h" style={{ margin: 0 }}>Peças</h3><span className="spacer" /><button className="btn sm" onClick={() => setB({ assets: [...assets, { id: uid("as"), name: "", format: "Reel", platform: netOptions[0], must: true }] })}><Plus /> Peça</button></div>
            {assets.length === 0 && <p className="small muted" style={{ margin: 0 }}>Tudo o que a campanha precisa: reel, carrossel, stories, anúncio. Cada peça passa a publicação com um clique.</p>}
            {assets.map((a) => {
              const post = a.postId ? db.posts.find((x) => x.id === a.postId) : undefined;
              return (
                <div key={a.id} className="asset-row">
                  <input className="input sm" aria-label="Peça" defaultValue={a.name} placeholder="Ex.: Reel de 30 s com a receita" onBlur={(e) => setAsset(a.id, { name: e.target.value })} />
                  <select className="input sm" aria-label="Formato" value={a.format} onChange={(e) => setAsset(a.id, { format: e.target.value })}>{FORMATS.map((f) => <option key={f}>{f}</option>)}</select>
                  <select className="input sm" aria-label="Rede" value={a.platform} onChange={(e) => setAsset(a.id, { platform: e.target.value })}>{netOptions.map((f) => <option key={f}>{f}</option>)}</select>
                  <label className="small row" style={{ gap: 4 }}><input type="checkbox" checked={a.must} onChange={(e) => setAsset(a.id, { must: e.target.checked })} /> Essencial</label>
                  {post ? <Link className="btn sm ghost" href={`/publicacao/${post.id}`}><PlatformIcon name={a.platform} size={13} /> {post.status}{post.date ? ` · ${post.date.slice(8, 10)}/${post.date.slice(5, 7)}` : ""}</Link>
                    : <button className="btn sm" onClick={() => toPost(a)}>Criar publicação</button>}
                  <button className="btn ghost sm icon-btn" aria-label="Apagar peça" onClick={() => setB({ assets: assets.filter((x) => x.id !== a.id) })}><Trash2 /></button>
                </div>
              );
            })}
          </div>

          <div className="col" style={{ gap: 8 }}>
            <h3 className="camp-h" style={{ margin: 0 }}>Resultados</h3>
            {withData.length === 0 ? <Placeholder kind="text" note={published.length ? "As publicações desta campanha ainda não têm números." : "Aparecem quando as publicações da campanha estiverem publicadas."} /> : (
              <div className="grid g3">
                <div className="kpi-mini"><span className="tiny muted">Publicadas</span><b>{published.length} de {posts.length}</b></div>
                <div className="kpi-mini"><span className="tiny muted">Interações</span><b>{fmt(inter)}</b></div>
                <div className="kpi-mini"><span className="tiny muted">Visualizações</span><b>{views ? fmt(views) : "–"}</b></div>
              </div>
            )}
            {b.target ? <p className="small muted" style={{ margin: 0 }}>Alvo: {fmt(b.target)} {b.kpi}. O número atual de {b.kpi || "KPI"} lê-se na Analítica ou no Relatório.</p> : null}
            <span className="lbl">Aprendizagens</span>
            <AutoText editable label="Aprendizagens" value={b.learnings ?? ""} placeholder="No fim: o que resultou, o que não repetir. Vai para “O que está a funcionar” na Estratégia." onCommit={(learnings) => setB({ learnings })} />
          </div>
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <ConfirmButton className="btn danger sm" confirmLabel="Apagar a campanha? As publicações ficam." onConfirm={() => { posts.forEach((x) => upsert("posts", { ...x, project_id: "" })); remove("projects", p.id); }}><Trash2 /> Apagar campanha</ConfirmButton>
          </div>
        </div>
      )}
    </section>
  );
}
