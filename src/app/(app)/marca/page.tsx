"use client";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { Globe, Plus, Sparkles, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { AutoText } from "@/components/brief";
import { BrandAvatar, ConfirmButton, Modal, Seg } from "@/components/ui";
import { AudienceSection, CompetitorsSection, JourneySection, PillarsSection, VoiceSection } from "@/components/brand-strategy";
import { PlatformIcon } from "@/components/platform-icon";
import { BRAND_FIELDS } from "@/lib/constants";
import { emptyBrand } from "@/lib/seed";
import { uid } from "@/lib/format";
import type { Brand, BrandLinks } from "@/lib/types";
import { fieldValue, setField } from "@/lib/brand";

const LINKS: { key: keyof BrandLinks; label: string; icon: string }[] = [
  { key: "site", label: "Site", icon: "" },
  { key: "instagram", label: "Instagram", icon: "Instagram" },
  { key: "facebook", label: "Facebook", icon: "Facebook" },
  { key: "tiktok", label: "TikTok", icon: "TikTok" },
  { key: "linkedin", label: "LinkedIn", icon: "LinkedIn" },
  { key: "youtube", label: "YouTube", icon: "YouTube" },
];

function NewBrand({ onClose }: { onClose: () => void }) {
  const { upsert, setBrandId } = useStore();
  const [name, setName] = useState("");
  const [color, setColor] = useState("#c2643b");
  const [site, setSite] = useState("");
  const [ig, setIg] = useState("");
  const create = () => {
    if (!name.trim()) return;
    const b: Brand = { ...emptyBrand(uid("b_"), name.trim(), color), links: { site: site.trim() || undefined, instagram: ig.trim() || undefined } };
    upsert("brands", b);
    setBrandId(b.id);
    onClose();
  };
  return (
    <Modal onClose={onClose}>
      <div className="col" style={{ padding: 24, gap: 14 }}>
        <h2>Nova marca</h2>
        <label className="field"><span>Nome</span><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Cor</span><input className="input" type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ height: 38, padding: 4 }} /></label>
        <label className="field"><span>Site</span><input className="input" placeholder="https://" value={site} onChange={(e) => setSite(e.target.value)} /></label>
        <label className="field"><span>Instagram</span><input className="input" placeholder="https://instagram.com/…" value={ig} onChange={(e) => setIg(e.target.value)} /></label>
        <p className="small muted">Depois podes pedir ao Claude para pesquisar estes links e preencher a ficha.</p>
        <div className="row"><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={create}>Criar marca</button></div>
      </div>
    </Modal>
  );
}

type Tab = "geral" | "voz" | "pilares" | "publico" | "jornada" | "concorrentes";
const TABS: { v: Tab; label: string }[] = [
  { v: "geral", label: "Geral" }, { v: "voz", label: "Brand voice" }, { v: "pilares", label: "Pilares" },
  { v: "publico", label: "Público-alvo" }, { v: "jornada", label: "Customer journey" }, { v: "concorrentes", label: "Concorrentes" },
];
const ELSEWHERE = new Set(["tone", "audience", "pillars", "dos", "donts"]);

export default function BrandPage() {
  const { brand, db, setBrandId, upsert, remove, upload } = useStore();
  const [creating, setCreating] = useState(false);
  const [tab, setTabState] = useState<Tab>("geral");
  const setTab = (t: Tab) => { setTabState(t); const u = new URL(location.href); u.searchParams.set("tab", t); history.replaceState(null, "", u); };
  useEffect(() => { const t = new URLSearchParams(location.search).get("tab") as Tab | null; if (t && TABS.some((x) => x.v === t)) setTabState(t); }, []);
  const logoRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (new URLSearchParams(location.search).get("nova")) setCreating(true); }, []);

  if (!brand) {
    return (
      <>
        <div className="page-head"><div><h1>Marcas</h1><p>Escolhe uma marca para ver e editar a ficha.</p></div><span className="spacer" /><button className="btn primary" onClick={() => setCreating(true)}><Plus /> Nova marca</button></div>
        <div className="grid g3">
          {db.brands.map((b) => (
            <button key={b.id} className="card pad row" style={{ cursor: "pointer", textAlign: "left" }} onClick={() => setBrandId(b.id)}>
              <BrandAvatar brand={b} size="lg" />
              <div className="col" style={{ gap: 2 }}><b>{b.name}</b><span className="small muted">{b.sector || "Ficha por preencher"}</span></div>
            </button>
          ))}
        </div>
        {creating && <NewBrand onClose={() => setCreating(false)} />}
      </>
    );
  }

  const filled = BRAND_FIELDS.filter((f) => fieldValue(brand, f.key).trim()).length;
  const pct = Math.round((filled / BRAND_FIELDS.length) * 100);
  const save = (b: Brand) => upsert("brands", b);
  const generalFields = BRAND_FIELDS.filter((f) => !ELSEWHERE.has(f.key));
  const groups = [...new Set(generalFields.map((f) => f.group))];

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
              {brand.placeholder && <span className="chip">Marca de exemplo</span>}
            </div>
          </div>
          <div className="col" style={{ width: 180, gap: 6 }}>
            <span className="small muted">Ficha preenchida: {pct}%</span>
            <div className="progress"><i style={{ width: `${pct}%` }} /></div>
          </div>
          <Link className="btn primary" href="/marca/inteligencia"><Sparkles /> Pesquisar com Claude</Link>
        </div>
        {brand.palette.length > 0 && (
          <div className="row" style={{ marginTop: 16, gap: 8 }}>
            {brand.palette.map((c) => <span key={c} title={c} style={{ width: 34, height: 34, borderRadius: 10, background: c, boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.08)" }} />)}
          </div>
        )}
      </div>

      <div className="row"><Seg value={tab} onChange={setTab} options={TABS} /></div>
      {tab === "voz" && <VoiceSection brand={brand} save={save} />}
      {tab === "pilares" && <PillarsSection brand={brand} save={save} />}
      {tab === "publico" && <AudienceSection brand={brand} save={save} />}
      {tab === "jornada" && <JourneySection brand={brand} save={save} />}
      {tab === "concorrentes" && <CompetitorsSection brand={brand} />}
      {tab === "geral" && (
        <>
      <div className="card pad">
        <div className="section-title"><h2>Links</h2><span className="muted small">o Claude usa-os para pesquisar a marca</span></div>
        <div className="grid g3" style={{ gap: 12 }}>
          {LINKS.map((l) => (
            <label key={l.key} className="field">
              <span className="row" style={{ gap: 6 }}>{l.icon ? <PlatformIcon name={l.icon} size={13} /> : <Globe size={13} />} {l.label}</span>
              <input className="input" defaultValue={brand.links[l.key] ?? ""} key={brand.id + l.key} placeholder="https://"
                onBlur={(e) => { const v = e.target.value.trim(); if (v !== (brand.links[l.key] ?? "")) save({ ...brand, links: { ...brand.links, [l.key]: v || undefined } }); }} />
            </label>
          ))}
        </div>
      </div>

      {groups.map((g) => (
        <div key={g} className="card pad">
          <div className="section-title"><h2>{g}</h2></div>
          <div className="kv">
            {generalFields.filter((f) => f.group === g).map((f) => (
              <Fragment key={f.key}>
                <div className="k">{f.label.replace(/ \(.*\)$/, "")}</div>
                <div className="v"><AutoText value={fieldValue(brand, f.key)} editable placeholder={f.label} onCommit={(v) => save(setField(brand, f.key, v))} /></div>
              </Fragment>
            ))}
          </div>
        </div>
      ))}

      <div className="card pad">
        <div className="section-title"><h2>Notas do cliente</h2></div>
        <AutoText value={brand.notes} editable placeholder="Contactos, orçamento, campanhas, ficheiros…" onCommit={(notes) => save({ ...brand, notes })} />
      </div>

        </>
      )}

      <div className="row">
        <label className="row small muted" style={{ cursor: "pointer" }}><input type="checkbox" checked={brand.placeholder} onChange={(e) => save({ ...brand, placeholder: e.target.checked })} /> Marca de exemplo</label>
        <span className="spacer" />
        <button className="btn" onClick={() => setCreating(true)}><Plus /> Nova marca</button>
        <ConfirmButton className="btn danger" confirmLabel="Apagar a marca e tudo o que tem?" onConfirm={() => { db.posts.filter((p) => p.brand_id === brand.id).forEach((p) => remove("posts", p.id)); remove("brands", brand.id); setBrandId("all"); }}><Trash2 /> Apagar marca</ConfirmButton>
      </div>
      {creating && <NewBrand onClose={() => setCreating(false)} />}
    </>
  );
}
