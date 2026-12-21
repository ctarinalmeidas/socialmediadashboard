"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { BrandKeywords, SiteKnowledgeCard } from "@/components/brand-keywords";
import { Globe, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { ContentFormulaCard } from "@/components/content-formula";
import { isLive, postApi } from "@/lib/api-client";
import type { TableName } from "@/lib/types";
import { AutoText } from "@/components/brief";
import { BrandAvatar, ConfirmButton, Modal, Seg } from "@/components/ui";
import { IntegrationsPanel } from "@/components/integrations";
import { BrandLinksCard } from "@/components/brand-links";
import { BrandResearch } from "@/components/brand-research";
import { BrandAssets } from "@/components/brand-assets";
import { useRouter } from "next/navigation";
import { PlatformIcon } from "@/components/platform-icon";
import { BRAND_FIELDS } from "@/lib/constants";
import { BrandReadiness } from "@/components/readiness";
import { NewBrand } from "@/components/new-brand";
import type { Brand, BrandLinks } from "@/lib/types";
import { COUNTRIES } from "@/lib/constants";
import { fieldValue, setField } from "@/lib/brand";


type Tab = "ficha" | "ligacoes";
const TABS: { v: Tab; label: string }[] = [
  { v: "ficha", label: "Ficha" }, { v: "ligacoes", label: "Ligações" },
];
/** Links antigos: a estratégia passou para a página Estratégia. */
const TO_STRATEGY: Record<string, string> = { estrategia: "auditoria", publico: "publico", jornada: "publico", conteudo: "pilares" };
/** Campos tratados noutras secções (voz, público, pilares, plano de comunicação, aprendizagens). */
const ELSEWHERE = new Set(["audience", "pillars", "goals", "working", "notworking", "competitors"]);
const SECTIONS = [
  { id: "proposta", label: "Ficha proposta" }, { id: "imagens", label: "Logótipo e imagens" }, { id: "palavras", label: "Site e palavras-chave" }, { id: "estrutura", label: "Estrutura que funciona" }, { id: "dados", label: "Dados" }, { id: "notas", label: "Notas" },
];

export default function BrandPage() {
  const { brand, db, setBrandId, upsert, remove, upload, toast } = useStore();

  /** Apaga a marca e tudo o que está ligado a ela (dados, registo e ficheiros), sem deixar memória. */
  const deleteBrand = async () => {
    if (!brand) return;
    const id = brand.id;
    if (isLive) {
      try {
        const r = await postApi<{ brand: string; rows: Record<string, number>; files: number }>("/api/brands/delete", { brand_id: id });
        const total = Object.values(r.rows).reduce((a, b) => a + b, 0);
        toast(`${r.brand} apagada: ${total} registos e ${r.files} ficheiros.`);
        setBrandId("all");
        window.location.assign("/");
      } catch (e) {
        toast(e instanceof Error ? e.message : "Não foi possível apagar a marca.");
      }
      return;
    }
    const postIds = new Set(db.posts.filter((p) => p.brand_id === id).map((p) => p.id));
    for (const t of Object.keys(db) as TableName[]) {
      if (t === "brands" || t === "log") continue;
      for (const r of db[t] as { id: string; brand_id?: string; post_id?: string }[]) {
        if (r.brand_id === id || (r.post_id && postIds.has(r.post_id))) await remove(t, r.id);
      }
    }
    await remove("brands", id);
    setBrandId("all");
  };
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [tab, setTabState] = useState<Tab>("ficha");
  const setTab = (t: Tab) => { setTabState(t); const u = new URL(location.href); u.searchParams.set("tab", t); history.replaceState(null, "", u); };
  useEffect(() => {
    const q = new URLSearchParams(location.search); const t = q.get("tab"); const h = location.hash.slice(1);
    const to = (t && TO_STRATEGY[t]) || (t === "ficha" && TO_STRATEGY[h]) || (q.get("pesquisar") ? "auditoria" : "");
    if (to) { router.replace(`/estrategia?passo=${to}`); return; }
    if (t === "campanhas") { router.replace("/campanhas"); return; }
    if (t === "identidade") setTabState("ficha");
    else if (t && TABS.some((x) => x.v === t)) setTabState(t as Tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const logoRef = useRef<HTMLInputElement>(null);
  useEffect(() => { const q = new URLSearchParams(location.search); if (q.get("nova")) setCreating(true); }, []);
  useEffect(() => { if (!location.hash) return; const t = setTimeout(() => document.querySelector(location.hash)?.scrollIntoView({ behavior: "smooth", block: "start" }), 500); return () => clearTimeout(t); }, []);

  if (!brand) {
    return (
      <>
        <div className="page-head"><div><h1>Marcas</h1></div><span className="spacer" /><button className="btn primary" onClick={() => setCreating(true)}><Plus /> Nova marca</button></div>
        <div className="grid g3">
          {db.brands.map((b) => (
            <button key={b.id} className="card pad row" style={{ cursor: "pointer", textAlign: "left" }} onClick={() => setBrandId(b.id)}>
              <BrandAvatar brand={b} size="lg" />
              <div className="col" style={{ gap: 2 }}><b>{b.name}</b><span className="small muted">{b.sector || "Ficha por preencher"}</span></div>
            </button>
          ))}
        </div>
        {creating && <NewBrand onClose={() => setCreating(false)} onCreated={() => router.push("/estrategia?passo=auditoria&auto=1")} />}
      </>
    );
  }

  const save = (b: Brand) => upsert("brands", b);
  const generalFields = BRAND_FIELDS.filter((f) => !ELSEWHERE.has(f.key));

  return (
    <>
      <div className="card pad" style={{ background: `linear-gradient(120deg, ${brand.color}1f, rgba(255,255,255,0.9) 55%)` }}>
        <div className="row" style={{ gap: 16, alignItems: "flex-start" }}>
          <button className="btn ghost" style={{ padding: 0, height: "auto" }} onClick={() => logoRef.current?.click()} title="Mudar logótipo">
            <BrandAvatar brand={brand} size="lg" />
          </button>
          <input ref={logoRef} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) save({ ...brand, logo_url: await upload(f, `logos/${brand.id}`) }); }} />
          <div className="col" style={{ flex: 1, gap: 4 }}>
            <input className="inline-input" style={{ fontSize: 26, fontWeight: 650 }} defaultValue={brand.name} key={brand.id} onBlur={(e) => e.target.value.trim() && e.target.value !== brand.name && save({ ...brand, name: e.target.value.trim() })} aria-label="Nome da marca" />
            <div className="row small muted" style={{ gap: 6 }}>
              @<input className="inline-input" style={{ width: 160 }} defaultValue={brand.handle} key={brand.id + "h"} placeholder="handle" onBlur={(e) => save({ ...brand, handle: e.target.value.replace(/^@/, "").trim() })} aria-label="Handle" />
              <input type="color" value={brand.color} onChange={(e) => save({ ...brand, color: e.target.value })} aria-label="Cor da marca" style={{ width: 22, height: 22, border: 0, background: "none", padding: 0, marginLeft: 8 }} title="Cor da marca" />
            </div>
          </div>
        </div>
        {brand.palette.length > 0 && (
          <div className="row" style={{ marginTop: 16, gap: 8 }}>
            {brand.palette.map((c) => <span key={c} title={c} style={{ width: 34, height: 34, borderRadius: 10, background: c, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.08)" }} />)}
          </div>
        )}
      </div>

      <BrandReadiness brand={brand} />

      <div className="tabs-scroll"><Seg value={tab} onChange={setTab} options={TABS} /></div>
      {tab === "ligacoes" && <IntegrationsPanel />}
      {tab === "ficha" && (
        <>
          <nav className="anchor-nav" aria-label="Secções da identidade">
            {SECTIONS.map((x) => <a key={x.id} href={`#${x.id}`}>{x.label}</a>)}
          </nav>

          <BrandLinksCard brand={brand} save={save} />
          <BrandResearch brand={brand} />
          <BrandAssets brand={brand} save={save} />
          <div id="palavras" className="col" style={{ gap: 14 }}><SiteKnowledgeCard brand={brand} /><BrandKeywords brand={brand} /></div>
          <ContentFormulaCard brand={brand} />

          <div className="card pad" id="dados">
            <div className="section-title"><h2>Dados da marca</h2></div>
            <div className="kv">
              {generalFields.map((f) => (
                <Fragment key={f.key}>
                  <div className="k">{f.label.replace(/ \(.*\)$/, "")}</div>
                  <div className="v"><AutoText value={fieldValue(brand, f.key)} editable placeholder={f.label} onCommit={(v) => save(setField(brand, f.key, v))} /></div>
                </Fragment>
              ))}
            </div>
          </div>

          <div className="card pad" id="notas">
            <div className="section-title"><h2>Notas do cliente</h2></div>
            <AutoText value={brand.notes} editable placeholder="Contactos, orçamento, campanhas, ficheiros…" onCommit={(notes) => save({ ...brand, notes })} />
          </div>
        </>
      )}

      <div className="row">
        <span className="spacer" />
        <button className="btn" onClick={() => setCreating(true)}><Plus /> Nova marca</button>
        <ConfirmButton className="btn danger" confirmLabel="Apagar a marca e tudo o que tem?" onConfirm={deleteBrand}><Trash2 /> Apagar marca</ConfirmButton>
      </div>
      {creating && <NewBrand onClose={() => setCreating(false)} onCreated={() => router.push("/estrategia?passo=auditoria&auto=1")} />}
    </>
  );
}
