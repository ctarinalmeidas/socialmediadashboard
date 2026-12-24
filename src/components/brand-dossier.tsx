"use client";
/** Marca > Informação: tudo o que se sabe da marca numa página só, com pesquisa, índice e cópia integral. Conteúdo em `lib/brand-dossier.ts`. */
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, Copy, RefreshCw, Search, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { BRAND_FIELDS } from "@/lib/constants";
import { fieldValue, setField } from "@/lib/brand";
import { brandDossier, dossierText, type DossierLine } from "@/lib/brand-dossier";
import { activeKw } from "@/lib/keywords-shared";
import { stratOf } from "@/lib/strategy";
import { today } from "@/lib/format";
import type { Brand } from "@/lib/types";
import { AutoText } from "./brief";
import { BrandAssets } from "./brand-assets";
import { BrandKeywords } from "./brand-keywords";
import { BrandLinksCard } from "./brand-links";
import { BrandResearch } from "./brand-research";
import { ReadLogList } from "./brand-audit";

/** Campos que têm secção ou página própria. */
const ELSEWHERE = new Set(["audience", "pillars", "goals", "working", "notworking", "competitors", "strategy", "frequency", "opportunities"]);
const FEW = 14;
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function BrandDossier({ brand, save, audit }: { brand: Brand; save: (b: Brand) => void; audit: { redo: () => void; busy: boolean; ready: boolean } }) {
  const { db, toast } = useStore();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const now = today(), st = stratOf(brand);
  const sections = useMemo(() => brandDossier(brand, { posts: db.posts, competitor_posts: db.competitor_posts, insights: db.insights }, now), [brand, db.posts, db.competitor_posts, db.insights, now]);
  const fields = BRAND_FIELDS.filter((f) => !ELSEWHERE.has(f.key) || fieldValue(brand, f.key).trim());
  const label = (l: string) => l.replace(/ \(.*\)$/, "");
  const identity: DossierLine[] = fields.map((f) => ({ label: label(f.label), text: fieldValue(brand, f.key) }));

  const words = fold(q).split(/\s+/).filter(Boolean);
  const hit = (...parts: string[]) => { const t = fold(parts.join(" ")); return words.every((w) => t.includes(w)); };
  const shown = sections.map((s) => ({ ...s, lines: s.lines.filter((l) => hit(s.title, l.label, l.text)) })).filter((s) => s.lines.length);
  const idFields = fields.filter((f) => hit("Identidade", f.label, fieldValue(brand, f.key)));
  const kw = !words.length || hit("Palavras-chave", activeKw(brand, ["nucleo", "nicho", "contexto"], 200).join(" "));
  const images = !words.length || hit("Logótipo e imagens"), notes = !words.length || hit("Notas do cliente", brand.notes);
  const sources = !words.length || hit("Fontes e ligações", Object.values(brand.links).join(" "), (st.readLog ?? []).map((l) => l.url).join(" "));
  const intel = db.brand_intel.filter((i) => i.brand_id === brand.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const review = intel ? BRAND_FIELDS.filter((f) => { const v = intel.proposal[f.key]?.trim(); return v && v !== fieldValue(brand, f.key).trim(); }).length : 0;

  const diag = shown.find((s) => s.id === "diagnostico"), rest = shown.filter((s) => s !== diag);
  const index = [diag && { id: diag.id, title: diag.title }, idFields.length > 0 && { id: "identidade", title: "Identidade" }, ...rest.map((s) => ({ id: s.id, title: s.title })), kw && { id: "palavras", title: "Palavras-chave" }, images && { id: "imagens", title: "Logótipo e imagens" }, notes && { id: "notas", title: "Notas do cliente" }, sources && { id: "fontes", title: "Fontes e ligações" }].filter((x): x is { id: string; title: string } => !!x);
  const copyAll = async () => {
    try { await navigator.clipboard.writeText(dossierText(brand, sections, identity, now)); toast("Informação da marca copiada."); } catch { toast("O navegador não permitiu copiar."); }
  };

  const section = (s: (typeof shown)[number]) => {
    const all = words.length > 0 || open.has(s.id), lines = all ? s.lines : s.lines.slice(0, FEW);
    return (
      <section key={s.id} id={s.id} className="bd-sec">
        <header><h2>{s.title}</h2><span>{s.source}</span>{s.href && <Link href={s.href}>{s.hrefLabel}</Link>}</header>
        <dl>
          {lines.map((l, i) => (
            <div key={i}>
              <dt>{l.label !== lines[i - 1]?.label && l.label}</dt>
              <dd>{l.text}{l.url && <a href={l.url} target="_blank" rel="noreferrer" aria-label={`Abrir a origem: ${l.label}`} title="Abrir a origem"><ArrowUpRight /></a>}</dd>
            </div>
          ))}
        </dl>
        {s.lines.length > lines.length && <button type="button" className="btn ghost sm" onClick={() => setOpen(new Set(open).add(s.id))}>Ver mais {s.lines.length - lines.length}</button>}
      </section>
    );
  };

  return (
    <div className="bd">
      <div className="bd-top">
        <label className="bi-search"><Search aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar em toda a informação da marca" aria-label="Pesquisar em toda a informação da marca" />{q && <button type="button" onClick={() => setQ("")} aria-label="Limpar pesquisa"><X /></button>}</label>
        <button type="button" className="btn" onClick={() => void copyAll()}><Copy /> Copiar tudo</button>
      </div>
      <div className="bd-cols">
        <nav className="bd-index" aria-label="Secções">{index.map((x) => <a key={x.id} href={`#${x.id}`}>{x.title}</a>)}</nav>
        <div className="bd-main">
          {!index.length && <p className="muted" role="status">Sem resultados para “{q}”.</p>}
          {diag && section(diag)}
          {idFields.length > 0 && (
            <section id="identidade" className="bd-sec">
              <header><h2>Identidade</h2><span>Ficha da marca, editável</span></header>
              <dl>
                {idFields.map((f) => <div key={f.key}><dt>{label(f.label)}</dt><dd><AutoText value={fieldValue(brand, f.key)} editable placeholder="Por preencher" label={label(f.label)} onCommit={(v) => save(setField(brand, f.key, v))} /></dd></div>)}
              </dl>
              {!words.length && <details className="bd-more" id="proposta"><summary>{review ? `Rever ${review} ${review === 1 ? "campo proposto" : "campos propostos"} a partir do site` : "Leitura do site e das redes"}</summary><BrandResearch brand={brand} /></details>}
            </section>
          )}
          {rest.map(section)}
          {kw && <div id="palavras" className="bd-sec bd-tool"><BrandKeywords brand={brand} /></div>}
          {images && <div className="bd-sec bd-tool"><BrandAssets brand={brand} save={save} /></div>}
          {notes && <section id="notas" className="bd-sec"><header><h2>Notas do cliente</h2><span>Equipa</span></header><AutoText value={brand.notes} editable placeholder="Contactos, orçamento, campanhas, ficheiros" label="Notas do cliente" onCommit={(v) => save({ ...brand, notes: v })} /></section>}
          {sources && (
            <section id="fontes" className="bd-sec bd-tool">
              <header><h2>Fontes e ligações</h2><span>{st.auditAt ? `Auditoria de ${new Date(st.auditAt).toLocaleDateString("pt-PT")}` : "Sem auditoria"}</span><button type="button" className="btn sm" onClick={audit.redo} disabled={audit.busy || !audit.ready}><RefreshCw /> {st.audit ? "Refazer a auditoria completa" : "Fazer a auditoria"}</button></header>
              <BrandLinksCard brand={brand} save={save} bare />
              <ReadLogList log={st.readLog} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
