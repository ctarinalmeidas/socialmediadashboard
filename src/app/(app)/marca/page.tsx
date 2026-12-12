"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { Globe, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { AutoText } from "@/components/brief";
import { BrandAvatar, ConfirmButton, Modal, Seg } from "@/components/ui";
import { IntegrationsPanel } from "@/components/integrations";
import { AudienceSection, JourneySection, VoiceSection } from "@/components/brand-strategy";
import { ContentHub, StrategyHub } from "@/components/brand-hub";
import { ProfileEssence, ProfileRules } from "@/components/brand-profile";
import { AudienceSignals } from "@/components/audience-signals";
import { Campaigns } from "@/components/campaigns";
import { PlatformIcon } from "@/components/platform-icon";
import { BRAND_FIELDS } from "@/lib/constants";
import { NewBrand } from "@/components/new-brand";
import { BrandResearch } from "@/components/brand-research";
import type { Brand, BrandLinks } from "@/lib/types";
import { COUNTRIES } from "@/lib/constants";
import { fieldValue, setField } from "@/lib/brand";

const LINKS: { key: keyof BrandLinks; label: string; icon: string }[] = [
  { key: "site", label: "Site", icon: "" },
  { key: "instagram", label: "Instagram", icon: "Instagram" },
  { key: "facebook", label: "Facebook", icon: "Facebook" },
  { key: "tiktok", label: "TikTok", icon: "TikTok" },
  { key: "linkedin", label: "LinkedIn", icon: "LinkedIn" },
  { key: "youtube", label: "YouTube", icon: "YouTube" },
];

type Tab = "estrategia" | "identidade" | "publico" | "conteudo" | "campanhas" | "ligacoes";
const TABS: { v: Tab; label: string }[] = [
  { v: "estrategia", label: "Estratégia" }, { v: "identidade", label: "Identidade" }, { v: "publico", label: "Público" },
  { v: "conteudo", label: "Conteúdo" }, { v: "campanhas", label: "Campanhas" }, { v: "ligacoes", label: "Ligações" },
];
/** Links antigos (?tab=ficha#secção) continuam a funcionar. */
const OLD: Record<string, Tab> = { ficha: "identidade", publico: "publico", jornada: "publico" };
/** Campos tratados noutras secções (voz, público, pilares, plano de comunicação, aprendizagens). */
const ELSEWHERE = new Set(["tone", "audience", "pillars", "dos", "donts", "goals", "positioning", "strategy", "frequency", "hashtags", "opportunities", "working", "notworking", "competitors"]);
const SECTIONS = [
  { id: "links", label: "Links" }, { id: "dados", label: "Dados" }, { id: "essencia", label: "Essência" }, { id: "voz", label: "Voz" },
  { id: "guardrails", label: "Guardrails" }, { id: "referencias", label: "Referências" }, { id: "notas", label: "Notas" },
];

export default function BrandPage() {
  const { brand, db, setBrandId, upsert, remove, upload } = useStore();
  const [creating, setCreating] = useState(false);
  const [tab, setTabState] = useState<Tab>("estrategia");
  const setTab = (t: Tab) => { setTabState(t); const u = new URL(location.href); u.searchParams.set("tab", t); history.replaceState(null, "", u); };
  useEffect(() => {
    const q = new URLSearchParams(location.search); const t = q.get("tab"); const h = location.hash.slice(1);
    if (t === "ficha" && OLD[h]) setTabState(OLD[h]);
    else if (t && TABS.some((x) => x.v === t)) setTabState(t as Tab);
    else if (t && OLD[t]) setTabState(OLD[t]);
    if (q.get("pesquisar")) setTabState("identidade");
  }, []);
  const logoRef = useRef<HTMLInputElement>(null);
  const [auto, setAuto] = useState(false);
  useEffect(() => { const q = new URLSearchParams(location.search); if (q.get("nova")) setCreating(true); if (q.get("pesquisar")) setAuto(true); }, []);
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
        {creating && <NewBrand onClose={() => setCreating(false)} onCreated={() => { setAuto(true); setTabState("identidade"); }} />}
      </>
    );
  }

  const filled = BRAND_FIELDS.filter((f) => fieldValue(brand, f.key).trim()).length;
  const pct = Math.round((filled / BRAND_FIELDS.length) * 100);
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
          <div className="col" style={{ width: 180, gap: 6 }}>
            <span className="small muted">Ficha preenchida: {pct}%</span>
            <div className="progress"><i style={{ width: `${pct}%` }} /></div>
          </div>
        </div>
        {brand.palette.length > 0 && (
          <div className="row" style={{ marginTop: 16, gap: 8 }}>
            {brand.palette.map((c) => <span key={c} title={c} style={{ width: 34, height: 34, borderRadius: 10, background: c, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.08)" }} />)}
          </div>
        )}
      </div>

      <div className="tabs-scroll"><Seg value={tab} onChange={setTab} options={TABS} /></div>
      {tab === "estrategia" && <StrategyHub brand={brand} save={save} go={(t) => { setTab(t as Tab); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
      {tab === "conteudo" && <ContentHub brand={brand} save={save} />}
      {tab === "campanhas" && <Campaigns brand={brand} />}
      {tab === "ligacoes" && <IntegrationsPanel />}
      {tab === "publico" && (
        <>
          <section id="publico" className="col" style={{ gap: 12 }} aria-label="Segmentos"><AudienceSection brand={brand} save={save} /></section>
          <AudienceSignals brand={brand} save={save} />
          <section id="jornada" className="col" style={{ gap: 12 }}><h2 className="sec-h">Customer journey</h2><JourneySection brand={brand} save={save} /></section>
        </>
      )}
      {tab === "identidade" && (
        <>
          <nav className="anchor-nav" aria-label="Secções da identidade">
            {SECTIONS.map((x) => <a key={x.id} href={`#${x.id}`}>{x.label}</a>)}
          </nav>

          <BrandResearch brand={brand} auto={auto} />

          <div className="card pad" id="links">
            <div className="section-title"><h2>Links</h2><span className="muted small">o Claude usa-os para pesquisar a marca</span></div>
            <div className="grid g3" style={{ gap: 12 }}>
              {LINKS.map((l) => (
                <label key={l.key} className="field">
                  <span className="row" style={{ gap: 6 }}>{l.icon ? <PlatformIcon name={l.icon} size={13} /> : <Globe size={13} />} {l.label}</span>
                  <input className="input" defaultValue={brand.links[l.key] ?? ""} key={brand.id + l.key} placeholder="https://"
                    onBlur={(e) => { const v = e.target.value.trim(); if (v !== (brand.links[l.key] ?? "")) save({ ...brand, links: { ...brand.links, [l.key]: v || undefined } }); }} />
                </label>
              ))}
              <label className="field">
                <span>País do mercado</span>
                <select className="input" value={brand.country || "PT"} onChange={(e) => save({ ...brand, country: e.target.value })}>
                  {COUNTRIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
                </select>
              </label>
            </div>
          </div>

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

          <ProfileEssence brand={brand} save={save} />
          <section id="voz" className="col" style={{ gap: 12 }}><h2 className="sec-h">Voz</h2><VoiceSection brand={brand} save={save} /></section>
          <ProfileRules brand={brand} save={save} />

          <div className="card pad" id="notas">
            <div className="section-title"><h2>Notas do cliente</h2></div>
            <AutoText value={brand.notes} editable placeholder="Contactos, orçamento, campanhas, ficheiros…" onCommit={(notes) => save({ ...brand, notes })} />
          </div>
        </>
      )}

      <div className="row">
        <span className="spacer" />
        <button className="btn" onClick={() => setCreating(true)}><Plus /> Nova marca</button>
        <ConfirmButton className="btn danger" confirmLabel="Apagar a marca e tudo o que tem?" onConfirm={() => { db.posts.filter((p) => p.brand_id === brand.id).forEach((p) => remove("posts", p.id)); remove("brands", brand.id); setBrandId("all"); }}><Trash2 /> Apagar marca</ConfirmButton>
      </div>
      {creating && <NewBrand onClose={() => setCreating(false)} onCreated={() => { setAuto(true); setTabState("identidade"); }} />}
    </>
  );
}
