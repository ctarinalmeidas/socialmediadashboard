"use client";
/**
 * Banco de ideias, no Calendário (Cat, 22/12: "só dentro do Calendário"). Recebe tudo o que se guarda nas outras páginas.
 * Estados: por usar, no calendário, publicadas (com o resultado) e de parte. Filtros por origem e por pilar.
 * Cada ideia mostra de onde veio (com ligação de volta) e o que o painel diz sobre o mesmo tema.
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, BookOpen, Compass, ExternalLink, Home, Lightbulb, MessageCircle, MessagesSquare, Package, Plus, Trash2, TrendingUp, User, Users, type LucideIcon } from "lucide-react";
import { useStore } from "@/lib/store";
import { FORMATS } from "@/lib/constants";
import { dayMonth, today, uid } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { fmt } from "@/lib/metrics";
import { planFacts, type Fact, type FactSource } from "@/lib/plan-facts";
import { briefOf, IDEA_STATES, originsOf, postOf, relatedFacts, reopened, sourceOf, stateOf, usedBy, type IdeaState } from "@/lib/idea-bank";
import { bsIdeaOf, postOfIdea } from "@/lib/brainstorm-shared";
import type { Brand, Idea, IdeaPage } from "@/lib/types";
import { ConfirmButton, Seg } from "./ui";

/** O mesmo ícone que cada página tem no menu. */
const PAGE_ICON: Record<IdeaPage, LucideIcon> = {
  "Visão geral": Home, "Estratégia": Compass, "Analítica": BarChart3, "Concorrentes": Users, "Tendências": TrendingUp,
  "Blogs": BookOpen, "Reuniões": MessagesSquare, "Brainstorm": Lightbulb, "Equipa": User, "Cliente": MessageCircle,
};
const PAGES = Object.keys(PAGE_ICON) as IdeaPage[];
const FACT_ICON: Partial<Record<FactSource, LucideIcon>> = { "Estratégia": Compass, "Auditoria": Compass, "Público": Compass, "Analítica": BarChart3, "Concorrentes": Users, "Tendências": TrendingUp, "Produtos": Package };
const PAGE_SIZE = 8;
const EMPTY: Record<IdeaState, string> = {
  usar: "Sem ideias por usar. O que se guardar na Visão geral, Estratégia, Analítica, Concorrentes e Tendências aparece aqui.",
  calendario: "Nenhuma ideia do banco está no calendário.",
  publicada: "Nenhuma ideia do banco foi publicada até agora.",
  parte: "Nenhuma ideia posta de parte.",
};

export function IdeaBank({ brand }: { brand: Brand }) {
  const { db, upsert } = useStore();
  const [state, setState] = useState<IdeaState>("usar");
  const [page, setPage] = useState<IdeaPage | "">("");
  const [pillar, setPillar] = useState("");
  const [sel, setSel] = useState("");
  const [all, setAll] = useState(false);
  const [title, setTitle] = useState("");
  const [who, setWho] = useState<"Equipa" | "Cliente">("Equipa");
  const root = useRef<HTMLElement>(null);
  const narrow = useNarrow();

  const ideas = useMemo(() => db.ideas.filter((i) => i.brand_id === brand.id).map((i) => ({ i, state: stateOf(i, db.posts), pages: [...new Set(originsOf(i).map((o) => o.page))] }))
    .sort((a, b) => b.i.created_at.localeCompare(a.i.created_at)), [db.ideas, db.posts, brand.id]);
  const inState = ideas.filter((x) => x.state === state);
  const pages = PAGES.filter((p) => inState.some((x) => x.pages.includes(p)));
  const pillars = [...new Set([...brand.pillars, ...inState.map((x) => x.i.pillar)])].filter(Boolean);
  const list = inState.filter((x) => (!page || x.pages.includes(page)) && (!pillar || (pillar === "-" ? !x.i.pillar : x.i.pillar === pillar)));
  const shown = all ? list : list.slice(0, PAGE_SIZE);
  // No computador há sempre uma ideia aberta ao lado; no telemóvel abre-se ao carregar.
  const cur = list.find((x) => x.i.id === sel) ?? (narrow ? undefined : list[0]);
  const thin = brand.pillars.filter((p) => !ideas.some((x) => x.state === "usar" && x.i.pillar === p));
  const facts = useMemo(() => { const t = today(); return planFacts(brand, db, t, t, t); }, [brand, db]);

  // Chegada pelo aviso "Ver ideia": abre a ideia certa, no estado em que está.
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("ideia");
    const hit = id ? ideas.find((x) => x.i.id === id) : undefined;
    if (hit) { setState(hit.state); setSel(hit.i.id); setAll(ideas.filter((x) => x.state === hit.state).findIndex((x) => x.i.id === id) >= PAGE_SIZE); }
    if (hit || location.hash === "#ideias") requestAnimationFrame(() => root.current?.scrollIntoView({ block: "start" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (s: IdeaState) => { setState(s); setPage(""); setPillar(""); setSel(""); setAll(false); };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const at = new Date().toISOString();
    const row: Idea = { id: uid("i_"), brand_id: brand.id, title: title.trim(), source: sourceOf(who), pillar: "", format: "", link: "", notes: "", used: false, created_at: at, stage: "ideia", score: { from: [{ page: who, section: "", href: "", why: "", url: "", at }] } };
    upsert("ideas", row);
    go("usar");
    setSel(row.id);
    setTitle("");
  };

  return (
    <section ref={root} id="ideias" className="card pad ib" aria-labelledby="ideias-h">
      <div className="ib-head">
        <h2 id="ideias-h">Banco de ideias</h2>
        <Seg value={state} onChange={go} options={IDEA_STATES.map((s) => ({ v: s.v, label: <>{s.label} <span className="ib-n">{ideas.filter((x) => x.state === s.v).length}</span></> }))} />
      </div>

      <form className="ib-add" onSubmit={add}>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nova ideia" aria-label="Nova ideia" />
        <select className="select" value={who} onChange={(e) => setWho(e.target.value as "Equipa" | "Cliente")} aria-label="Origem da nova ideia"><option value="Equipa">Da equipa</option><option value="Cliente">Do cliente</option></select>
        <button className="btn icon-btn" type="submit" disabled={!title.trim()} aria-label="Guardar a nova ideia" title="Guardar a nova ideia"><Plus /></button>
      </form>

      {inState.length > 0 && (
        <div className="ib-filters">
          <div className="ib-pages" role="group" aria-label="Filtrar por origem">
            <button aria-pressed={!page} onClick={() => setPage("")}>Todas</button>
            {pages.map((p) => { const I = PAGE_ICON[p]; return <button key={p} aria-pressed={page === p} onClick={() => setPage(page === p ? "" : p)}><I aria-hidden /> {p} <span className="ib-n">{inState.filter((x) => x.pages.includes(p)).length}</span></button>; })}
          </div>
          {pillars.length > 0 && (
            <select className="select ib-pil" value={pillar} onChange={(e) => setPillar(e.target.value)} aria-label="Filtrar por pilar">
              <option value="">Todos os pilares</option>
              {pillars.map((p) => <option key={p} value={p}>{p}</option>)}
              <option value="-">Sem pilar</option>
            </select>
          )}
        </div>
      )}

      {list.length === 0 ? <p className="ib-empty">{inState.length ? "Nenhuma ideia com estes filtros." : EMPTY[state]}</p> : (
        <div className="ib-body">
          <div className="ib-side">
            <ul className="ib-list" aria-label={IDEA_STATES.find((s) => s.v === state)!.label}>
              {shown.map(({ i, pages: from }) => {
                const on = cur?.i.id === i.id;
                return (
                  <li key={i.id}>
                    <button className={`ib-row${on ? " on" : ""}`} aria-expanded={on} onClick={() => setSel(narrow && on ? "" : i.id)}>
                      <span className="ib-ico" aria-hidden>{from.slice(0, 2).map((p) => { const I = PAGE_ICON[p]; return <I key={p} />; })}</span>
                      <span className="ib-t">
                        <span>{i.title}</span>
                        <span className="tiny muted">{[from.join(" e "), i.pillar, i.format].filter(Boolean).join(" · ")}</span>
                      </span>
                    </button>
                    {narrow && on && <Detail key={i.id} i={i} state={state} brand={brand} facts={facts} onState={go} />}
                  </li>
                );
              })}
            </ul>
            {list.length > PAGE_SIZE && <button className="btn ghost sm" onClick={() => setAll(!all)}>{all ? "Mostrar menos" : `Mostrar todas (${list.length})`}</button>}
          </div>
          {!narrow && cur && <Detail key={cur.i.id} i={cur.i} state={cur.state} brand={brand} facts={facts} onState={go} />}
        </div>
      )}

      {thin.length > 0 && <p className="tiny muted">Pilares sem ideias por usar: {thin.join(", ")}.</p>}
    </section>
  );
}

function useNarrow() {
  const [n, setN] = useState(false);
  useEffect(() => {
    const m = matchMedia("(max-width: 1000px)");
    const f = () => setN(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return n;
}

function Detail({ i, state, brand, facts, onState }: { i: Idea; state: IdeaState; brand: Brand; facts: Fact[]; onState: (s: IdeaState) => void }) {
  const { db, upsert, remove, toast } = useStore();
  const router = useRouter();
  const [title, setTitle] = useState(i.title);
  const [notes, setNotes] = useState(i.notes);
  const post = postOf(i, db.posts);
  const related = useMemo(() => relatedFacts(i, facts, brand.name), [i, facts, brand.name]);
  const origins = originsOf(i);
  const manual = origins.every((o) => o.page === "Equipa" || o.page === "Cliente");
  const patch = (p: Partial<Idea>) => upsert("ideas", { ...i, ...p });

  const toPost = async () => {
    // Vinda do Brainstorm: leva os slides, a legenda, as hashtags e as referências.
    const full = bsIdeaOf(db.insights, brand.id, i.title);
    const p = full ? postOfIdea(full, brand.id, uid("p_"), uid) : { ...emptyPost(uid("p_"), brand.id, ""), title: i.title, pillar: i.pillar, format: i.format || "Carrossel", concept: briefOf(i) };
    await upsert("posts", p);
    await upsert("ideas", usedBy(i, p.id));
    toast("A ideia passou a publicação. Falta escolher a data.");
    router.push(`/publicacao/${p.id}?editar=1`);
  };

  return (
    <div className="ib-det">
      <textarea className="ib-title" rows={1} value={title} onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))} onBlur={() => { const t = title.trim(); if (!t) setTitle(i.title); else if (t !== i.title) patch({ title: t }); }} aria-label="Título da ideia" />
      <div className="ib-meta">
        <select className="select" value={i.pillar} onChange={(e) => patch({ pillar: e.target.value })} aria-label="Pilar">
          <option value="">Sem pilar</option>
          {[...new Set([...brand.pillars, i.pillar])].filter(Boolean).map((p) => <option key={p}>{p}</option>)}
        </select>
        <select className="select" value={i.format} onChange={(e) => patch({ format: e.target.value })} aria-label="Formato">
          <option value="">Formato por definir</option>
          {[...new Set([...FORMATS, i.format])].filter(Boolean).map((f) => <option key={f}>{f}</option>)}
        </select>
      </div>

      {state === "publicada" && post && (
        <section>
          <h3>Resultado</h3>
          <dl className="ib-res">
            {([["Gostos", post.likes], ["Comentários", post.comments], ["Partilhas", post.shares], ["Visualizações", post.views]] as const).filter(([, v]) => typeof v === "number").map(([l, v]) => <div key={l}><dt>{l}</dt><dd>{fmt(v!)}</dd></div>)}
          </dl>
          {![post.likes, post.comments, post.shares, post.views].some((v) => typeof v === "number") && <p className="small muted">Os números aparecem depois da próxima recolha.</p>}
        </section>
      )}

      <section>
        <h3>De onde veio</h3>
        {origins.map((o) => {
          const I = PAGE_ICON[o.page] ?? User;
          return (
            <div key={`${o.page}${o.section}`} className="ib-from">
              <I aria-hidden />
              <div>
                <span className="small">{o.href ? <Link href={o.href} className="ib-link">{o.page}{o.section ? `, ${o.section}` : ""}</Link> : o.page === "Cliente" ? "Pedido do cliente" : "Ideia da equipa"}</span>
                <span className="tiny muted"> · {dayMonth(o.at.slice(0, 10))}</span>
                {o.url && <a href={o.url} target="_blank" rel="noreferrer" className="ib-src" aria-label="Abrir a fonte" title="Abrir a fonte"><ExternalLink aria-hidden /></a>}
                {o.why && !manual && <p className="small ib-why">{o.why}</p>}
              </div>
            </div>
          );
        })}
        {manual && <textarea className="textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== i.notes && patch({ notes })} placeholder="Notas" aria-label="Notas da ideia" />}
      </section>

      <section>
        <h3>O que o painel diz sobre este tema</h3>
        {related.length ? related.map((f) => {
          const I = FACT_ICON[f.source] ?? Compass;
          return (
            <div key={f.id} className="ib-from">
              <I aria-hidden />
              <div>
                <span className="small">{f.href ? <Link href={f.href} className="ib-link">{f.source}</Link> : f.source}</span>
                <p className="small ib-why">{f.text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, dayMonth)}</p>
              </div>
            </div>
          );
        }) : <p className="small muted">Ainda sem dados sobre este tema nas outras páginas.</p>}
      </section>

      <div className="ib-act">
        {(state === "usar" || state === "parte") && <button className="btn primary sm" onClick={toPost}>Passar ao calendário</button>}
        {(state === "calendario" || state === "publicada") && post && <Link className="btn primary sm" href={`/publicacao/${post.id}`}>Abrir publicação</Link>}
        {state === "calendario" && <span className="tiny muted">{post ? `${post.status}${post.date ? `, ${dayMonth(post.date)}` : ", sem data"}` : ""}</span>}
        {state === "usar" && <button className="btn ghost sm" onClick={() => { patch({ stage: "parte" }); toast("Ideia posta de parte."); }}>Pôr de parte</button>}
        {(state === "parte" || state === "calendario") && <button className="btn ghost sm" onClick={() => { upsert("ideas", reopened(i)); onState("usar"); }}>Voltar a usar</button>}
        <span className="spacer" />
        {(state === "usar" || state === "parte") && <ConfirmButton className="btn ghost sm icon-btn" label={`Apagar a ideia: ${i.title}`} confirmLabel="Apagar?" onConfirm={() => remove("ideas", i.id)}><Trash2 /></ConfirmButton>}
      </div>
    </div>
  );
}
