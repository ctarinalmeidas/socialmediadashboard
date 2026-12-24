"use client";
import { useEffect, useRef, useState } from "react";
import { BrandAudit } from "@/components/brand-audit";
import { BrandAudience, BrandConnections, BrandDiagnosis, BrandSearch, BrandSummary, BrandTone, useDossier } from "@/components/brand-dossier";
import { BrandPosts } from "@/components/brand-posts";
import { LINKS } from "@/components/brand-links";
import { NetLogo } from "@/components/platform-icon";
import { Copy, Ellipsis, Globe, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { safeUrl } from "@/lib/format";
import { stratOf } from "@/lib/strategy";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import type { TableName } from "@/lib/types";
import { BrandAvatar, ConfirmButton, Seg, useCopy } from "@/components/ui";
import { useRouter } from "next/navigation";
import { BrandReadiness } from "@/components/readiness";
import { BrandProducts } from "@/components/brand-products";
import { NewBrand } from "@/components/new-brand";
import type { Brand } from "@/lib/types";


const TABS = [
  { v: "resumo", label: "Resumo" }, { v: "publicacoes", label: "Publicações" }, { v: "produtos", label: "Produtos e serviços" }, { v: "tom", label: "Tom de voz" },
  { v: "audiencia", label: "Público" }, { v: "auditoria", label: "Auditoria" }, { v: "ligacoes", label: "Ligações" },
] as const;
type Tab = (typeof TABS)[number]["v"];
/** Âncoras de versões anteriores da página. */
const ANCHOR: Record<string, Tab> = { diagnostico: "auditoria", voz: "tom", textos: "publicacoes", conteudo: "publicacoes", produtos: "produtos", publico: "audiencia", fontes: "ligacoes", links: "ligacoes" };
/** Links antigos: a estratégia passou para a página Estratégia. */
const TO_STRATEGY: Record<string, string> = { estrategia: "pilares", publico: "publico", jornada: "publico", conteudo: "pilares" };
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
  const [tab, setTabState] = useState<Tab>("resumo");
  const [q, setQ] = useState("");
  const setTab = (t: Tab) => { setQ(""); setTabState(t); const u = new URL(location.href); u.searchParams.set("tab", t); history.replaceState(null, "", u); };
  useEffect(() => {
    const q = new URLSearchParams(location.search); const t = q.get("tab"); const h = location.hash.slice(1);
    const to = (t && TO_STRATEGY[t]) || (t === "ficha" && TO_STRATEGY[h]);
    if (to) { router.replace(`/estrategia?passo=${to}`); return; }
    if (t === "campanhas") { router.replace("/campanhas"); return; }
    if (t && TABS.some((x) => x.v === t)) setTabState(t as Tab);
    else if (ANCHOR[h]) setTabState(ANCHOR[h]);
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
        {creating && <NewBrand onClose={() => setCreating(false)} onCreated={() => router.push("/marca?auto=1")} />}
      </>
    );
  }

  const st = stratOf(brand);
  const save = (b: Brand) => upsert("brands", b);
  const goto = (t: string) => setTab(TABS.some((x) => x.v === t) ? (t as Tab) : "resumo");

  return (
    // A auditoria fica montada em todos os separadores: continua a correr ao mudar de um para outro.
    <BrandAudit key={`audit-${brand.id}`} brand={brand} save={save}>
      {(audit) => (
        <div className="mk">
          <header className="mk-head">
            <button className="mk-logo" onClick={() => logoRef.current?.click()} aria-label="Mudar logótipo" title="Mudar logótipo"><BrandAvatar brand={brand} size="lg" /></button>
            <input ref={logoRef} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const url = await upload(f, `logos/${brand.id}`).catch(() => ""); if (url) save({ ...brand, logo_url: url }); }} />
            <div className="mk-name">
              <input className="inline-input" defaultValue={brand.name} key={brand.id} onBlur={(e) => e.target.value.trim() && e.target.value !== brand.name && save({ ...brand, name: e.target.value.trim() })} aria-label="Nome da marca" />
              <div className="mk-nets">
                {LINKS.filter((l) => brand.links[l.key]).map((l) => <a key={l.key} href={safeUrl(brand.links[l.key]!) ?? undefined} target="_blank" rel="noreferrer" aria-label={`Abrir ${l.label}`} title={l.label}>{l.icon ? <NetLogo name={l.icon} size={17} /> : <Globe size={17} />}</a>)}
                {!audit.ready && <button className="linklike" onClick={() => setTab("ligacoes")}>Acrescentar links</button>}
              </div>
            </div>
            <div className="mk-do">
              <div>
                <button className="btn primary" onClick={audit.redo} disabled={audit.busy || !audit.ready}><RefreshCw className={audit.busy ? "spin" : ""} /> {audit.busy ? "Auditoria em curso" : st.audit ? "Refazer a auditoria" : "Fazer a auditoria"}</button>
                <BrandMenu brand={brand} save={save} onNew={() => setCreating(true)} onDelete={deleteBrand} />
              </div>
              {st.auditAt && !audit.busy && <span>Última a {new Date(st.auditAt).toLocaleDateString("pt-PT", { day: "numeric", month: "long", year: "numeric" })}</span>}
            </div>
          </header>
          {audit.panel}
          <div className="mk-nav">
            <div className="tabs-scroll"><Seg value={(q ? "" : tab) as Tab} onChange={setTab} options={[...TABS]} /></div>
            <label className="mk-search"><Search aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar" aria-label="Pesquisar em toda a informação da marca" />{q && <button type="button" onClick={() => setQ("")} aria-label="Limpar pesquisa"><X /></button>}</label>
          </div>
          {q.trim() ? <BrandSearch brand={brand} q={q.trim()} /> : (
            <>
              {tab === "resumo" && <><BrandReadiness brand={brand} compact onTab={goto} /><BrandSummary key={brand.id} brand={brand} save={save} /></>}
              {tab === "publicacoes" && <BrandPosts key={brand.id} brand={brand} busy={audit.busy} />}
              {tab === "produtos" && <BrandProducts key={brand.id} brand={brand} />}
              {tab === "tom" && <BrandTone key={brand.id} brand={brand} save={save} onPosts={() => setTab("publicacoes")} />}
              {tab === "audiencia" && <BrandAudience key={brand.id} brand={brand} save={save} />}
              {tab === "auditoria" && <BrandDiagnosis brand={brand} />}
              {tab === "ligacoes" && <BrandConnections key={brand.id} brand={brand} save={save} />}
            </>
          )}
          {creating && <NewBrand onClose={() => setCreating(false)} onCreated={() => router.push("/marca?auto=1")} />}
        </div>
      )}
    </BrandAudit>
  );
}

/** Ações pouco frequentes da marca. */
function BrandMenu({ brand, save, onNew, onDelete }: { brand: Brand; save: (b: Brand) => void; onNew: () => void; onDelete: () => void }) {
  const { toast } = useStore();
  const copy = useCopy(), dossier = useDossier(brand);
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => { if (ref.current) ref.current.open = false; };
  useEffect(() => {
    const out = (e: Event) => { if (ref.current?.open && !ref.current.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, []);
  return (
    <details className="mk-menu" ref={ref}>
      <summary aria-label="Mais ações" title="Mais ações"><Ellipsis /></summary>
      <div>
        <button onClick={() => { close(); onNew(); }}><Plus /> Nova marca</button>
        <button onClick={() => { close(); void copy(dossier.text()).then((ok) => toast(ok ? "Informação da marca copiada." : "O navegador não permitiu copiar.")); }}><Copy /> Copiar toda a informação</button>
        <label><input type="color" value={brand.color} onChange={(e) => save({ ...brand, color: e.target.value })} /> Cor da marca no painel</label>
        <ConfirmButton className="danger" confirmLabel="Apagar a marca e tudo o que tem?" onConfirm={onDelete}><Trash2 /> Apagar marca</ConfirmButton>
      </div>
    </details>
  );
}
