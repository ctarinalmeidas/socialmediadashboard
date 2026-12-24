"use client";
/**
 * Marca: a informação da marca, separada por assunto (Cat, 24/12: "melhor organizada", sem informação desnecessária). Cada separador mostra
 * só o seu tema; a pesquisa percorre tudo. As publicações estão em `brand-posts.tsx` e os produtos em `brand-products.tsx`.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { useStore } from "@/lib/store";
import { BRAND_FIELDS } from "@/lib/constants";
import { fieldValue, setField } from "@/lib/brand";
import { AUDIT_AREA, brandDossier, dossierText, type DossierLine } from "@/lib/brand-dossier";
import { captionRange, copyProfile } from "@/lib/copy-profile";
import { piecesOf, sureCovers, voiceData, voicePosts } from "@/lib/voice-shared";
import { stratOf } from "@/lib/strategy";
import { audienceClaims } from "@/lib/audience-shared";
import { fitData, fitKey } from "@/lib/feedback-fit-shared";
import { today } from "@/lib/format";
import type { Brand } from "@/lib/types";
import { AutoText } from "./brief";
import { AudienceProfile } from "./audience-profile";
import { BrandComments } from "./brand-comments";
import { BrandAssets } from "./brand-assets";
import { ReadLogList } from "./brand-audit";
import { BrandKeywords } from "./brand-keywords";
import { BrandLinksCard } from "./brand-links";
import { BrandResearch } from "./brand-research";
import { IntegrationsPanel } from "./integrations";
import { PieceCopy } from "./piece-copy";
import { Media } from "./ui";

type Save = (b: Brand) => void;
const label = (l: string) => l.replace(/ \(.*\)$/, "");
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Campos com separador ou página própria. */
const ELSEWHERE = new Set(["audience", "tone", "pillars", "goals", "working", "notworking", "competitors", "strategy", "frequency", "opportunities"]);
const None = ({ title, text }: { title: string; text: string }) => <div className="mk-none"><h2>{title}</h2><p>{text}</p></div>;

/** Tudo o que se sabe da marca, para a pesquisa e a cópia integral. */
export function useDossier(brand: Brand) {
  const { db } = useStore(), now = today();
  return useMemo(() => {
    const sections = brandDossier(brand, { posts: db.posts, competitor_posts: db.competitor_posts, insights: db.insights }, now);
    const identity: DossierLine[] = BRAND_FIELDS.map((f) => ({ label: label(f.label), text: fieldValue(brand, f.key) })).filter((l) => l.text.trim());
    return { all: [{ id: "identidade", title: "Identidade", source: "Ficha da marca", lines: identity }, ...sections], text: () => dossierText(brand, sections, identity, now) };
  }, [brand, db.posts, db.competitor_posts, db.insights, now]);
}

/** Resultados da pesquisa em toda a informação da marca. */
export function BrandSearch({ brand, q }: { brand: Brand; q: string }) {
  const { all } = useDossier(brand);
  const words = fold(q).split(/\s+/).filter(Boolean);
  const found = all.map((s) => ({ ...s, lines: s.lines.filter((l) => { const t = fold(`${s.title} ${l.label} ${l.text}`); return words.every((w) => t.includes(w)); }) })).filter((s) => s.lines.length);
  if (!found.length) return <None title={`Sem resultados para “${q}”`} text="A pesquisa percorre a ficha, as publicações, os produtos, o site e a auditoria." />;
  return (
    <div className="mk-stack">
      {found.map((s) => (
        <section key={s.id} className="mk-card">
          <header><h2>{s.title}</h2><span>{s.lines.length}</span></header>
          <dl className="mk-dl">
            {s.lines.slice(0, 40).map((l, i) => <div key={i}><dt>{l.label}</dt><dd>{l.text}{l.url && <a href={l.url} target="_blank" rel="noreferrer" aria-label={`Abrir a origem: ${l.label}`}><ArrowUpRight /></a>}</dd></div>)}
          </dl>
        </section>
      ))}
    </div>
  );
}

export function BrandSummary({ brand, save }: { brand: Brand; save: Save }) {
  const { db } = useStore();
  const st = stratOf(brand), know = st.siteKnowledge;
  const [empty, setEmpty] = useState(false);
  const [review, setReview] = useState(false);
  const [more, setMore] = useState(false);
  const fields = BRAND_FIELDS.filter((f) => !ELSEWHERE.has(f.key));
  const filled = fields.filter((f) => fieldValue(brand, f.key).trim()), blank = fields.filter((f) => !fieldValue(brand, f.key).trim());
  const intel = db.brand_intel.filter((i) => i.brand_id === brand.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const proposed = intel ? BRAND_FIELDS.filter((f) => f.key !== "audience").filter((f) => { const v = intel.proposal[f.key]?.trim(); return v && v !== fieldValue(brand, f.key).trim(); }).length : 0;
  const one = brand.profile?.oneLiner || st.audit?.oneLiner || "";
  const areas = [...new Set((know?.facts ?? []).map((f) => f.area))].map((a) => ({ area: a, facts: know!.facts.filter((f) => f.area === a) }));
  return (
    <div className="mk-stack">
      <section className="mk-card">
        {one && <p className="mk-one">{one}</p>}
        <dl className="mk-fields">
          {(empty ? fields : filled).map((f) => <div key={f.key} className={f.long ? "wide" : ""}><dt>{label(f.label)}</dt><dd>{f.key === "palette" && brand.palette.length > 0 && <span className="mk-sw" aria-hidden>{brand.palette.map((c) => <i key={c} style={{ background: c }} />)}</span>}<AutoText value={fieldValue(brand, f.key)} editable placeholder="Por preencher" label={label(f.label)} onCommit={(v) => save(setField(brand, f.key, v))} /></dd></div>)}
        </dl>
        {(blank.length > 0 || proposed > 0) && (
          <div className="mk-acts">
            {proposed > 0 && <button className="btn sm" aria-expanded={review} onClick={() => setReview(!review)}>Rever {proposed} {proposed === 1 ? "campo proposto" : "campos propostos"}</button>}
            {blank.length > 0 && <button className="btn ghost sm" aria-expanded={empty} onClick={() => setEmpty(!empty)}>{empty ? "Ocultar campos vazios" : `Preencher ${blank.length} ${blank.length === 1 ? "campo" : "campos"}`}</button>}
          </div>
        )}
        {review && <div className="mk-flat" id="proposta"><BrandResearch brand={brand} /></div>}
      </section>
      {areas.length > 0 && (
        <section className="mk-card">
          <header><h2>O que o site diz</h2><span>{know!.sources.length} {know!.sources.length === 1 ? "página lida" : "páginas lidas"}</span></header>
          <div className="mk-facts">
            {areas.map(({ area, facts }) => (
              <div key={area}><h3>{area}</h3><ul>{facts.slice(0, more ? undefined : 3).map((f) => <li key={f.text}>{f.url ? <a href={f.url} target="_blank" rel="noreferrer">{f.text}</a> : f.text}</li>)}</ul></div>
            ))}
          </div>
          {areas.some((a) => a.facts.length > 3) && <div className="mk-acts"><button className="btn ghost sm" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Mostrar menos" : "Mostrar tudo"}</button></div>}
        </section>
      )}
      <div className="mk-card mk-flat" id="palavras"><BrandKeywords brand={brand} compact /></div>
      <div className="mk-card mk-flat"><BrandAssets brand={brand} save={save} /></div>
      <section className="mk-card" id="notas"><header><h2>Notas do cliente</h2></header><AutoText value={brand.notes} editable placeholder="Contactos, orçamento, campanhas, ficheiros" label="Notas do cliente" onCommit={(v) => save({ ...brand, notes: v })} /></section>
    </div>
  );
}

/** Como a marca escreve, com as publicações reais que o mostram. */
export function BrandTone({ brand, save, onPosts }: { brand: Brand; save: Save; onPosts: () => void }) {
  const { db } = useStore(), now = today();
  const data = voiceData(db.insights, brand.id), book = data?.book;
  const posts = useMemo(() => voicePosts(db.competitor_posts, brand.id), [db.competitor_posts, brand.id]);
  const pieces = useMemo(() => new Map(piecesOf(posts, sureCovers(data)).map((p) => [p.id, p])), [posts, data]);
  const media = new Map(posts.map((p) => [p.id, p.media_url]));
  const cp = copyProfile(brand, db.posts, db.competitor_posts, now);
  const total = book?.families.reduce((n, f) => n + f.posts.length, 0) || 1;
  const facts: [string, string][] = cp ? ([
    ["Tamanho da legenda", `${captionRange(cp).join(" a ")} caracteres`], ["Tratamento", cp.address === "tu" ? "Por tu" : cp.address === "voce" ? "Por você" : ""],
    ["Emojis", cp.emoji ? `Em ${Math.round(cp.emoji * 100)}% das legendas` : "Não usa"], ["Hashtags", `${cp.tags} por legenda`], ["Chamadas à ação", cp.ctas.slice(0, 3).map((c) => `“${c}”`).join(", ")],
  ] as [string, string][]).filter(([, v]) => v) : [];
  return (
    <div className="mk-stack">
      <section className="mk-card">
        <header><h2>Tom de voz</h2>{book && <button className="linklike" onClick={onPosts}>A partir de {data?.read ?? pieces.size} publicações</button>}</header>
        <AutoText value={fieldValue(brand, "tone")} editable placeholder="Descrição do tom" label="Tom de voz" onCommit={(v) => save(setField(brand, "tone", v))} />
        {facts.length > 0 && <dl className="mk-nums">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      </section>
      {!book ? <None title="Tom por ler" text="A leitura faz-se na auditoria, com pelo menos 6 publicações da marca." /> : (
        <>
          {book.signatures.length > 0 && <section className="mk-card"><header><h2>Assinaturas</h2></header><ul className="mk-sign">{book.signatures.map((s) => <li key={s}>{s}</li>)}</ul></section>}
          <section className="mk-card">
            <header><h2>Tipos de publicação</h2></header>
            <div className="mk-fam">
              {book.families.map((f) => (
                <article key={f.name}>
                  <div className="mk-fam-t"><h3>{f.name}</h3><span>{Math.round((f.posts.length / total) * 100)}%</span></div>
                  <p>{f.when}</p>
                  <div className="mk-fam-x">
                    {f.posts.filter((id) => pieces.has(id)).slice(0, 3).map((id) => { const p = pieces.get(id)!; return <figure key={id}><Media url={media.get(id)} seed={id} /><figcaption>{p.cover ? <PieceCopy brand={brand} text={p.cover} /> : p.caption}</figcaption></figure>; })}
                  </div>
                  <dl><dt>Texto da peça</dt><dd>{f.cover}</dd><dt>Legenda</dt><dd>{f.caption}</dd></dl>
                </article>
              ))}
            </div>
          </section>
          <div className="mk-two">
            {book.habits.length > 0 && <section className="mk-card"><header><h2>Como escreve</h2></header><ul className="mk-list">{book.habits.map((h) => <li key={h}>{h}</li>)}</ul></section>}
            {book.avoid.length > 0 && <section className="mk-card"><header><h2>O que nunca faz</h2></header><ul className="mk-list">{book.avoid.map((h) => <li key={h}>{h}</li>)}</ul></section>}
          </div>
        </>
      )}
    </div>
  );
}

const SIGNAL: Record<string, string> = { duvida: "Dúvidas", objecao: "Objeções", pedido: "Pedidos", elogio: "Elogios", queixa: "Queixas" };

export function BrandAudience({ brand, save }: { brand: Brand; save: Save }) {
  const st = stratOf(brand), personas = (brand.personas ?? []).filter((p) => p.name);
  const { db } = useStore();
  // Um segmento tirado de um comentário sem relação com a marca não se mostra.
  const claims = new Set(audienceClaims(brand, { insights: [], competitor_posts: [], brand_intel: [] }).filter((x) => fitData(db.insights, brand.id)?.marks[fitKey(x.source, x.text)]?.fit === "fora").map((x) => x.text));
  const seen = (st.audit?.audience ?? []).filter((s) => !claims.has([s.segment, s.evidence].filter(Boolean).join(". ")));
  const signals = [...(brand.signals ?? [])].sort((a, b) => b.count - a.count);
  const kinds = [...new Set(signals.map((s) => s.kind))];
  const [reading, setReading] = useState(true);
  return (
    <div className="mk-stack">
      <AudienceProfile brand={brand} save={save} waiting={reading} />
      {personas.length > 0 && (
        <div className="mk-grid">
          {personas.map((p) => (
            <section key={p.id} className="mk-card">
              <header><h2>{p.name}</h2><span>{p.age}</span></header>
              {p.description && <p>{p.description}</p>}
              <dl className="mk-pairs">{([["Objetivo", p.job], ["O que deseja", p.needs], ["Dificuldades", p.pains], ["Hesitações", p.objections], ["Onde está", p.channels]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            </section>
          ))}
        </div>
      )}
      {!personas.length && seen.length > 0 && (
        <section className="mk-card"><header><h2>Segmentos observados</h2></header><dl className="mk-pairs">{seen.map((s) => <div key={s.segment}><dt>{s.segment}</dt><dd>{s.evidence}</dd></div>)}</dl></section>
      )}
      {kinds.length > 0 && (
        <section className="mk-card">
          <header><h2>Dúvidas e opiniões</h2></header>
          <div className="mk-facts">{kinds.map((k) => <div key={k}><h3>{SIGNAL[k] ?? "Comentários"}</h3><ul>{signals.filter((s) => s.kind === k).slice(0, 5).map((s) => <li key={s.text}>“{s.text}”</li>)}</ul></div>)}</div>
        </section>
      )}
      <BrandComments brand={brand} onReading={setReading} />
    </div>
  );
}

export function BrandDiagnosis({ brand }: { brand: Brand }) {
  const st = stratOf(brand), a = st.audit;
  if (!a) return <None title="Sem auditoria" text="A auditoria lê o site, as publicações e os comentários e diz o que funciona em cada área." />;
  return (
    <div className="mk-stack">
      <div className="mk-grid">
        {a.areas.map((x) => (
          <section key={x.area} className="mk-card">
            <header><h2>{AUDIT_AREA[x.area] ?? x.area}</h2></header>
            <p>{x.verdict}</p>
            {x.works.length > 0 && <div className="mk-wf"><h3>Funciona</h3><ul className="mk-list">{x.works.map((t) => <li key={t}>{t}</li>)}</ul></div>}
            {x.fails.length > 0 && <div className="mk-wf"><h3>A melhorar</h3><ul className="mk-list">{x.fails.map((t) => <li key={t}>{t}</li>)}</ul></div>}
            {x.evidence.length > 0 && <details className="mk-ev"><summary>{x.evidence.length} {x.evidence.length === 1 ? "citação" : "citações"}</summary><ul className="mk-list">{x.evidence.map((e) => <li key={e.text}>“{e.text}”</li>)}</ul></details>}
          </section>
        ))}
      </div>
      {(st.readLog ?? []).length > 0 && <details className="mk-card mk-src"><summary>Fontes lidas na auditoria</summary><ReadLogList log={st.readLog} /></details>}
    </div>
  );
}

export function BrandConnections({ brand, save }: { brand: Brand; save: Save }) {
  return <div className="mk-stack"><div className="mk-card"><BrandLinksCard brand={brand} save={save} bare /></div><IntegrationsPanel /></div>;
}
