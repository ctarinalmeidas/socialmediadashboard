"use client";
/**
 * Página Brainstorm de Ideias (plano aprovado pela Cat a 23/12; navegação simplificada a 24/12, "muito difícil de navegar e bastante confusa").
 * Uma tarefa de cada vez, em três separadores: Ideias (escolher), Cruzar dados (as conclusões e a mesa) e Em preparação (as que já se começou a refinar).
 * Uma ideia escolhida passa sempre pelo momento de estratégia (`refine.tsx`) e só daí vai para o calendário.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Bookmark, Check, ImagePlus, Plus, RefreshCw, Search, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { dayMonth, today, uid } from "@/lib/format";
import { resizeImage } from "@/lib/backend";
import { findIdea, usedBy } from "@/lib/idea-bank";
import {
  addBatch, buildAsk, DAILY_NEED, dailyPoints, finish, fitSections, ideasFor, MAX_POINTS, missing, noteOfIdea, openIdeas, pointId, pointsFor, relatedIdeas, tidy,
  type BrainstormAsk, type BrainstormData, type BsIdea, type Point, type PointSource, type RawIdea,
} from "@/lib/brainstorm-shared";
import { fitNetwork, ownNetworks } from "@/lib/networks";
import { isRunning, setRunning, useRunning } from "@/lib/running";
import { LEAN_LABEL, MIN_PER_SOURCE, POINT_SOURCES, shortReason, SOURCE_LABEL, type Lean } from "@/lib/conclusions";
import { useOpportunities } from "@/lib/use-opportunities";
import { useBrainstorm } from "@/lib/use-brainstorm";
import { useVoice } from "@/lib/use-voice";
import { useDrag } from "@/lib/use-drag";
import { norm } from "@/lib/keywords-shared";
import type { Brand, Post } from "@/lib/types";
import { ToolStatus } from "./tool-ui";
import { usePiece } from "./piece-copy";
import { useIdeaBank } from "./save-idea";
import { RefinePage } from "./refine";

const GROUP = ["", "A partir de um dado", "Cruzam dois dados", "Cruzam três dados", "Cruzam quatro dados"];
const LIST = 15;
const GRID = 12;
type Read = { title: string; note: string; detail: string; img: string; ok: boolean };
type View = "ideias" | "cruzar" | "preparar";
/** Pedidos seguidos, no máximo, para cada secção chegar às quatro ideias. */
const ROUNDS = 3;
/** Só para testes visuais locais: respostas injetadas no navegador, com a mesma validação das reais. */
type Mock = (ask: BrainstormAsk) => { ideas: RawIdea[] };
const mockOf = () => (isLive || typeof window === "undefined" ? undefined : (window as unknown as { __smdTool?: Record<string, Mock> }).__smdTool?.brainstorm);
const draftOf = (i: BsIdea) => ({ title: i.title, page: "Brainstorm" as const, section: "Ideias", href: `/brainstorm?ideia=${i.id}`, why: noteOfIdea(i), pillar: i.pillar, format: i.format });

/** O que se faz com uma ideia, igual no cartão, ao arrastar e na ficha: guardar no banco ou criar a publicação. */
export function useIdeaActions(brand: Brand, save: ReturnType<typeof useBrainstorm>["save"]) {
  const { db, upsert } = useStore();
  const bank = useIdeaBank(brand);
  const patch = (id: string, p: Partial<BsIdea>) => save((d) => ({ ...d, ideas: d.ideas.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
  const saved = (i: BsIdea) => !!bank.savedAs(draftOf(i));
  const keep = (i: BsIdea) => {
    if (saved(i)) { bank.undo(draftOf(i)); if (i.state === "guardada") patch(i.id, { state: undefined }); return; }
    bank.save(draftOf(i));
    if (i.state !== "usada") patch(i.id, { state: "guardada" });
  };
  /** A publicação sai sempre do momento de estratégia (`refine.tsx`), já com as escolhas feitas. */
  const create = async (i: BsIdea, p: Post) => {
    const old = findIdea(db.ideas, brand.id, i.title), at = new Date().toISOString(), d = draftOf(i);
    await upsert("posts", p);
    // Fica no banco como usada, ligada à publicação: apagar a publicação volta a deixá-la por usar.
    await upsert("ideas", usedBy(old ?? { id: uid("i_"), brand_id: brand.id, title: i.title, source: "Brainstorm", pillar: i.pillar, format: i.format, link: "", notes: d.why, used: false, created_at: at, stage: "ideia", signal: "", score: { from: [{ page: "Brainstorm", section: d.section, href: d.href, why: d.why, url: "", at }] } }, p.id));
    patch(i.id, { state: "usada", post: p.id });
  };
  const postOf = (i: BsIdea) => (i.post ? db.posts.find((p) => p.id === i.post) : undefined);
  return { patch, saved, keep, create, postOf };
}

export function BrainstormPage({ brand }: { brand: Brand }) {
  const { db, toast, upload } = useStore();
  const { data, save } = useBrainstorm(brand);
  const voice = useVoice(brand);
  const router = useRouter();
  const params = useSearchParams();
  const now = today();
  const auto = useMemo(() => pointsFor(brand, db, now), [brand, db.posts, db.competitor_posts, db.competitors, db.insights, db.ideas, db.stats, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected = useMemo(() => data.selected ?? [], [data.selected]);
  const act = useIdeaActions(brand, save);
  const [text, setText] = useState("");
  const [reading, setReading] = useState(false);
  const [end, setEnd] = useState({ error: "", setup: false });
  const [focus, setFocus] = useState<string>("");
  const [from, setFrom] = useState<PointSource | "">("");
  const [more, setMore] = useState(GRID);
  const busy = useRunning(brand.id);
  const touched = useRef(false);
  const file = useRef<HTMLInputElement>(null);
  // As ideias antigas para uma rede que a marca não tem passam para a rede principal.
  const nets = useMemo(() => ownNetworks(brand, db.competitor_posts, db.competitors), [brand, db.competitor_posts, db.competitors]);
  const ideas = useMemo(() => openIdeas(data).map((i) => fitNetwork(i, nets)), [data, nets]);
  const shown = ideasFor(data, selected).map((i) => fitNetwork(i, nets));
  const full = !missing(shown, selected.length).some(Boolean);
  const found = data.ideas.find((i) => i.id === params.get("ideia"));
  const open = found && fitNetwork(found, nets);
  const doing = ideas.filter((i) => i.refine && !act.postOf(i));
  const asked = params.get("vista") as View | null;
  const view: View = asked === "cruzar" || (asked === "preparar" && doing.length) ? asked : "ideias";
  const go = (v: View) => { setMore(GRID); router.replace(v === "ideias" ? "/brainstorm" : `/brainstorm?vista=${v}`, { scroll: false }); };

  /** Conclusões por origem, com as da equipa à frente. As da mesa continuam na lista, assinaladas. */
  const library = useMemo(() => {
    const seen = new Set<string>();
    return [...data.inputs, ...auto].filter((p) => !seen.has(p.id) && seen.add(p.id));
  }, [auto, data.inputs]);
  const uses = useMemo(() => { const m = new Map<string, number>(); for (const i of ideas) for (const p of i.points) m.set(p.id, (m.get(p.id) ?? 0) + 1); return m; }, [ideas]);

  const choose = (l: Point[]) => { touched.current = true; setFocus(""); save((d) => ({ ...d, selected: l })); };
  const isOn = (p: Point) => selected.some((x) => x.id === p.id);
  const toggle = (p: Point) => {
    if (isOn(p)) return choose(selected.filter((x) => x.id !== p.id));
    if (selected.length >= MAX_POINTS) return toast(`A mesa leva até ${MAX_POINTS} dados. Retire um para juntar este.`);
    choose([...selected, p]);
  };
  const addOwn = (p: Point) => {
    const isFull = selected.length >= MAX_POINTS;
    touched.current = true;
    save((d) => ({ ...d, inputs: [p, ...d.inputs.filter((x) => x.id !== p.id)].slice(0, 24), selected: isFull ? selected : [...selected.filter((x) => x.id !== p.id), p] }));
    if (isFull) toast(`A mesa já tem ${MAX_POINTS} dados. Este ficou na lista.`);
  };

  const drag = useDrag<Point>((p, to) => { if (to === "mesa" && !isOn(p)) toggle(p); });

  /** `daily`: as ideias do dia, a partir das conclusões mais recentes de cada origem. Senão, as da combinação que está na mesa. */
  const generate = async (daily = false) => {
    const points = daily ? dailyPoints(auto, data) : selected, mock = mockOf();
    if (isRunning(brand.id) || !points.length) return;
    if (!isLive && !mock) return setEnd({ error: "", setup: true });
    setRunning(brand.id, true);
    setEnd({ error: "", setup: false });
    let cur: BrainstormData = data, fill = daily || !full;
    try {
      for (let k = 0; k < (daily ? 1 : ROUNDS); k++) {
        const need = daily ? DAILY_NEED : missing(fill ? ideasFor(cur, points) : [], points.length);
        if (!need.some(Boolean)) break;
        const ask = buildAsk(brand, db, points, cur, now, need);
        const got = mock
          ? fitSections(mock(ask).ideas.map((x) => finish(tidy(x, ask), ask, uid("bi_"), new Date().toISOString())), (i) => i.points.length, need)
          : (await postApi<{ ideas: BsIdea[] }>("/api/brainstorm", { action: "ideias", ask })).ideas;
        if (!got.length) break;
        const add = fill, mark = daily ? { daily: now } : {};
        cur = addBatch(cur, got, points, add);
        save((d) => ({ ...addBatch(d, got, points, add), ...mark }));
        fill = true;
      }
      if (!daily && missing(ideasFor(cur, points), points.length).some(Boolean)) setEnd({ error: "Ainda faltam ideias em algumas combinações. Use “Completar ideias” para pedir as restantes.", setup: false });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "", setup = /GEMINI_API_KEY|ANTHROPIC_API_KEY/.test(msg);
      setEnd({ error: setup ? "" : msg || "Não foi possível gerar as ideias.", setup });
    } finally { setRunning(brand.id, false); }
  };

  // As ideias da manhã fazem-se no servidor, a seguir à leitura das 7h00. Se hoje ainda não chegaram (marca nova, leitura falhada), pedem-se
  // ao abrir a página, uma vez por sessão. Antes das 9h00 espera-se pelo servidor, exceto numa marca ainda sem ideias.
  const due = !open && !voice.waiting && data.daily !== now && auto.length >= 3 && (new Date().getHours() >= 9 || !data.ideas.length) && (isLive || !!mockOf());
  useEffect(() => {
    const flag = `smd-brainstorm-dia-${brand.id}-${now}${voice.ready ? "-voz" : ""}`;
    if (!due || isRunning(brand.id) || sessionStorage.getItem(flag)) return;
    sessionStorage.setItem(flag, "1");
    void generate(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due, brand.id, now, voice.ready]);

  // Depois de dispensar uma ideia da combinação que está na mesa, a secção completa-se sozinha (um pedido por situação e por sessão).
  const away = data.ideas.filter((i) => i.state === "dispensada").length;
  const covered = selected.length > 0 && shown.some((i) => i.points.length === selected.length);
  const refill = !open && covered && !full && (isLive || !!mockOf());
  const situation = `smd-brainstorm-${brand.id}-${selected.map((p) => p.id).join("|")}-${away}`;
  useEffect(() => { if (open) touched.current = false; }, [open]);
  useEffect(() => {
    if (!refill || touched.current || isRunning(brand.id) || sessionStorage.getItem(situation)) return;
    sessionStorage.setItem(situation, "1");
    void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refill, situation, brand.id]);

  const read = async (action: "link" | "imagem", url: string, own: Point) => {
    if (!isLive) return addOwn(own);
    setReading(true);
    try {
      const r = await postApi<Read>("/api/brainstorm", { action, url, brand: { id: brand.id, name: brand.name, sector: brand.sector } });
      addOwn({ ...own, title: r.title, note: r.note, detail: r.detail, img: r.img || own.img });
      if (!r.ok) toast("Não foi possível ler este link. Escreva numa frase o que interessa replicar.");
    } catch (e) {
      addOwn(own);
      toast(e instanceof Error && e.message ? e.message : "Não foi possível ler a referência.");
    } finally { setReading(false); }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v || reading) return;
    setText("");
    const url = v.match(/https?:\/\/\S+/)?.[0] ?? (/^[\w-]+(\.[\w-]+)+\/\S*$/.test(v) ? `https://${v}` : "");
    if (!url) return addOwn({ id: pointId("Texto ou link", v), source: "Texto ou link", title: v, note: "Indicado pela equipa", detail: `Pedido da equipa: ${v}`, own: true });
    const said = v.replace(url, "").trim(), clean = (u: string) => u.split(/[?#]/)[0].replace(/\/$/, "").replace("://www.", "://");
    let host = url;
    try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { return toast("O link não é válido."); }
    // Uma publicação que o painel já recolheu não precisa de voltar a ser lida.
    const known = db.competitor_posts.find((p) => p.brand_id === brand.id && p.url && clean(p.url) === clean(url));
    const base: Point = { id: `lin-${clean(url).slice(-60)}`, source: "Texto ou link", title: said || `Referência de ${host}`, note: `Link adicionado · ${host}`, detail: `Referência indicada pela equipa: ${url}. ${said}`, url, own: true };
    if (known) return addOwn({ ...base, title: said || (known.caption.split("\n")[0].slice(0, 80) || base.title), note: `Link adicionado · @${known.handle}`, detail: `${base.detail} Legenda: “${known.caption.slice(0, 600)}”`, img: known.media_url || undefined });
    void read("link", url, base);
  };
  const pickImage = async (f: File | undefined) => {
    if (!f) return;
    setReading(true);
    try {
      // Reduzida antes de guardar: o modelo consegue lê-la e não pesa no armazenamento.
      const small = await (await fetch(await resizeImage(f))).blob();
      const url = await upload(new File([small], `${f.name.replace(/\.\w+$/, "")}.jpg`, { type: small.type || "image/jpeg" }), `brands/${brand.id}/brainstorm`);
      await read("imagem", url, { id: `img-${uid()}`, source: "Texto ou link", title: "Imagem de referência", note: "Imagem adicionada", detail: "Imagem de inspiração escolhida pela equipa.", img: url, own: true });
    } catch { /* a loja já avisou */ } finally { setReading(false); if (file.current) file.current.value = ""; }
  };

  if (open) return <RefinePage key={open.id} brand={brand} i={open} data={data} save={save} auto={auto} nets={nets} />;

  const card = (i: BsIdea) => <IdeaCard key={i.id} brand={brand} i={i} saved={act.saved(i)} post={act.postOf(i)} onKeep={() => act.keep(i)} />;
  const focused = library.find((p) => p.id === focus) ?? ideas.flatMap((i) => i.points).find((p) => p.id === focus);
  const pool = focus ? ideas.filter((i) => i.points.some((p) => p.id === focus)) : from ? ideas.filter((i) => i.points.some((p) => p.source === from)) : ideas;
  const near = selected.length ? relatedIdeas(data, selected).map((i) => fitNetwork(i, nets)) : [];
  const groups = [4, 3, 2, 1].map((n) => ({ n, list: shown.filter((i) => i.points.length === n) })).filter((g) => g.list.length);
  const origins = POINT_SOURCES.filter((s) => ideas.some((i) => i.points.some((p) => p.source === s)));
  const wait = <ToolStatus t={{ busy, ...end }} busyText="A cruzar os dados da marca. Demora alguns minutos; pode continuar noutra página do painel." />;

  return (
    <div className="bi">
      <div className="page-head bi-head">
        <h1>Brainstorm de Ideias</h1>
        <span className="spacer" />
        <Freshness brand={brand} data={data} />
      </div>
      <nav className="bi-views" aria-label="Brainstorm de Ideias">
        {([["ideias", "Ideias", ideas.length], ["cruzar", "Cruzar dados", 0], ["preparar", "Em preparação", doing.length]] as [View, string, number][]).filter(([v, , n]) => v !== "preparar" || n > 0).map(([v, label, n]) => (
          <button key={v} type="button" aria-current={view === v ? "page" : undefined} onClick={() => go(v)}>{label}{n > 0 && <span>{n}</span>}</button>
        ))}
      </nav>

      {view === "ideias" && (
        <section className="bi-out" aria-label="Ideias de publicação" aria-busy={busy}>
          {focused ? <div className="bi-oh"><span className="muted">A partir de</span><button type="button" className="bi-focus" onClick={() => setFocus("")}><span>{focused.title}</span><X aria-label="Mostrar todas as ideias" /></button></div> : origins.length > 1 && (
            <div className="bi-tabs" role="group" aria-label="Filtrar ideias por origem">
              {(["", ...origins] as (PointSource | "")[]).map((s) => <button key={s} type="button" aria-pressed={from === s} onClick={() => { setFrom(s); setMore(GRID); }}>{s ? SOURCE_LABEL[s] : "Todas"}</button>)}
            </div>
          )}
          {wait}
          {pool.length ? <div className="bi-grid">{pool.slice(0, more).map(card)}</div> : !busy && <p className="muted bi-none">{auto.length ? "Ainda não há ideias. Use “Cruzar dados” para gerar as primeiras." : "As ideias aparecem depois da primeira recolha de dados da marca."}</p>}
          {pool.length > more && <button className="btn bi-more" onClick={() => setMore(more + GRID)}>Ver mais ideias</button>}
        </section>
      )}

      {view === "preparar" && <section className="bi-out" aria-label="Ideias em preparação"><div className="bi-grid">{doing.map(card)}</div></section>}

      {view === "cruzar" && (
        <div className="bi-cols">
          <Library brand={brand} list={library} uses={uses} isOn={isOn} onToggle={toggle} onIdeas={(p) => { setFrom(""); setFocus(p.id); go("ideias"); window.scrollTo({ top: 0 }); }} drag={(p) => drag.bind(p, p.title)} now={now}
            onDrop={(p) => save((d) => ({ ...d, inputs: d.inputs.filter((x) => x.id !== p.id), selected: d.selected?.filter((x) => x.id !== p.id) ?? null }))} />

          <div className="bi-main">
            <section className={`bi-table${drag.active ? " ready" : ""}${drag.over === "mesa" ? " over" : ""}`} data-drop="mesa" aria-label="Mesa: dados a cruzar">
              <div className="bi-slots">
                {Array.from({ length: MAX_POINTS }, (_, k) => {
                  const p = selected[k];
                  return p ? (
                    <article key={p.id} className="bi-slot on">
                      <span>{SOURCE_LABEL[p.source]}</span><b>{p.title}</b><small>{p.note}</small>
                      <button type="button" onClick={() => toggle(p)} aria-label={`Retirar da mesa: ${p.title}`}><X /></button>
                    </article>
                  ) : <div key={k} className="bi-slot" aria-hidden>{k === selected.length ? <><Plus /><span>{k ? "Cruzar com outro dado" : "Escolha um dado da lista"}</span></> : null}</div>;
                })}
              </div>
              <div className="bi-bar">
                <form className="bi-ask" onSubmit={submit}>
                  <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Escrever uma necessidade ou colar um link" aria-label="Escrever uma necessidade ou colar um link" />
                  <input ref={file} type="file" accept="image/*" hidden onChange={(e) => pickImage(e.target.files?.[0])} />
                  <button type="button" className="bi-ic" onClick={() => file.current?.click()} disabled={reading} aria-label="Adicionar uma imagem de referência" title="Adicionar imagem"><ImagePlus /></button>
                  {text.trim() && <button className="btn sm" disabled={reading}>Adicionar</button>}
                </form>
                {selected.length > 0 && <button className="btn ghost" onClick={() => choose([])}>Limpar mesa</button>}
                {selected.length > 0 && <button className={`btn${full ? "" : " primary"}`} onClick={() => generate()} disabled={busy || reading}><RefreshCw className={busy ? "spin" : ""} /> {full ? "Atualizar ideias" : covered ? "Completar ideias" : "Gerar ideias"}</button>}
              </div>
              {reading && <p className="tool-busy small" role="status"><span className="tool-dot" aria-hidden />A ler a referência.</p>}
            </section>

            <section className="bi-out" aria-label="Ideias desta combinação" aria-busy={busy}>
              {wait}
              {groups.map((g) => <div key={g.n}><h2 className="bi-h">{GROUP[g.n]} <span>{g.list.length}</span></h2><div className="bi-grid">{g.list.map(card)}</div></div>)}
              {selected.length > 0 && !groups.length && !busy && <p className="muted bi-none">Esta combinação ainda não tem ideias.</p>}
              {near.length > 0 && <div><h2 className="bi-h">Outras ideias com estes dados <span>{near.length}</span></h2><div className="bi-grid">{near.slice(0, more).map(card)}</div></div>}
              {near.length > more && <button className="btn bi-more" onClick={() => setMore(more + GRID)}>Ver mais ideias</button>}
            </section>
          </div>
        </div>
      )}
      {drag.layer}
    </div>
  );
}

/** Quando os dados foram lidos: a leitura da manhã e as ideias feitas a partir dela. */
function Freshness({ brand, data }: { brand: Brand; data: BrainstormData }) {
  const { db } = useStore();
  const at = db.insights.filter((i) => i.brand_id === brand.id && ["panorama", "radar", "refresh"].includes(i.kind)).map((i) => i.created_at).sort().pop();
  const f = (d: string) => new Date(d).toLocaleString("pt-PT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  if (!at && !data.at) return null;
  return <span className="small muted">{[at ? `Dados de ${f(at)}` : "", data.at ? `ideias de ${f(data.at)}` : ""].filter(Boolean).join(" · ")}</span>;
}

/* ---------- Conclusões ---------- */

type DragProps = ReturnType<ReturnType<typeof useDrag<Point>>["bind"]>;

function Library({ brand, list, uses, isOn, onToggle, onIdeas, onDrop, drag, now }: { brand: Brand; list: Point[]; uses: Map<string, number>; isOn: (p: Point) => boolean; onToggle: (p: Point) => void; onIdeas: (p: Point) => void; onDrop: (p: Point) => void; drag: (p: Point) => DragProps; now: string }) {
  const { db } = useStore();
  const opp = useOpportunities(brand), csv = useRef<HTMLInputElement>(null);
  const count = useMemo(() => new Map(POINT_SOURCES.map((s) => [s, list.filter((p) => p.source === s).length])), [list]);
  const tabs = POINT_SOURCES.filter((s) => s !== "Texto ou link" || count.get(s));
  const [picked, setPicked] = useState<PointSource | null>(null);
  const src = picked && tabs.includes(picked) ? picked : tabs.find((s) => count.get(s)) ?? "Analítica";
  const [lean, setLean] = useState<Lean | "">("");
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const find = norm(q);
  const inSource = find ? list.filter((p) => norm(`${p.title} ${p.note}`).includes(find)) : list.filter((p) => p.source === src);
  const leans = (Object.keys(LEAN_LABEL) as Lean[]).filter((l) => inSource.some((p) => p.lean === l));
  const kind = leans.length > 1 && lean && leans.includes(lean) ? lean : "";
  const view = kind ? inSource.filter((p) => p.lean === kind) : inSource;
  const why = find ? "" : shortReason(src, brand, db, count.get(src) ?? 0, now);
  return (
    <aside className="bi-lib" aria-label="Conclusões dos dados">
      <label className="bi-search"><Search aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar nas conclusões" aria-label="Procurar nas conclusões" />{q && <button type="button" onClick={() => setQ("")} aria-label="Limpar a procura"><X /></button>}</label>
      <div className="bi-src" role="group" aria-label="Origem das conclusões">
        {tabs.map((s) => <button key={s} type="button" aria-pressed={!find && src === s} onClick={() => { setPicked(s); setLean(""); setAll(false); setQ(""); }}><span>{SOURCE_LABEL[s]}</span><b>{count.get(s)}</b></button>)}
      </div>
      {leans.length > 1 && <div className="bi-tabs sm" role="group" aria-label="Tipo de conclusão"><button type="button" aria-pressed={!kind} onClick={() => setLean("")}>Todas</button>{leans.map((l) => <button key={l} type="button" aria-pressed={kind === l} onClick={() => setLean(l)}>{LEAN_LABEL[l]}</button>)}</div>}
      <ul className="bi-list">
        {(all || find ? view : view.slice(0, Math.max(LIST, MIN_PER_SOURCE))).map((p) => {
          const on = isOn(p), n = uses.get(p.id) ?? 0, href = p.href ?? p.url;
          return (
            <li key={p.id} className={`bi-pt${on ? " on" : ""}`} {...drag(p)}>
              <button type="button" className="bi-pt-b" aria-pressed={on} onClick={() => onToggle(p)} title={on ? "Retirar da mesa" : "Levar para a mesa"}>
                {find && <span className="bi-pt-s">{SOURCE_LABEL[p.source]}</span>}
                <span className="bi-pt-t"><b>{p.title}</b>{p.figure && <em>{p.figure}</em>}</span>
                <small>{p.note}</small>
              </button>
              <span className="bi-pt-f" data-nodrag>
                {n > 0 ? <button type="button" onClick={() => onIdeas(p)}>{n === 1 ? "1 ideia" : `${n} ideias`}</button> : <span />}
                {on && <span className="bi-on"><Check aria-hidden /> Na mesa</span>}
                {p.opp && !on && <button type="button" onClick={() => opp.discard(p.opp!)}>Descartar</button>}
                {p.own && !on && <button type="button" onClick={() => onDrop(p)}>Retirar da lista</button>}
                {href && (href.startsWith("/") ? <Link href={href} aria-label={`Abrir a origem: ${p.title}`} title="Abrir a origem"><ArrowUpRight /></Link> : <a href={href} target="_blank" rel="noreferrer" aria-label={`Abrir a origem: ${p.title}`} title="Abrir a origem"><ArrowUpRight /></a>)}
              </span>
            </li>
          );
        })}
      </ul>
      {!find && !all && view.length > LIST && <button type="button" className="btn ghost bi-more" onClick={() => setAll(true)}>Ver mais {view.length - LIST}</button>}
      {find && !view.length && <p className="small muted">Sem conclusões com “{q}”.</p>}
      {why && <p className="small muted bi-why">{why}</p>}
      {!find && src === "Público" && (
        <div className="bi-opp">
          <span className="small muted" role="status">{opp.busy ? "Pesquisa semanal em curso." : opp.at ? `Pesquisa de mercado de ${new Date(opp.at).toLocaleDateString("pt-PT")}` : ""}</span>
          <button type="button" className="btn ghost sm" onClick={() => csv.current?.click()} title="Search Console, Desempenho, Exportar, Transferir CSV: Consultas.csv e Páginas.csv">{opp.gscAt ? "Atualizar Search Console (CSV)" : "Importar Search Console (CSV)"}</button>
          {opp.discarded > 0 && <button type="button" className="btn ghost sm" onClick={opp.restore}>Repor {opp.discarded} {opp.discarded === 1 ? "descartada" : "descartadas"}</button>}
          <input ref={csv} type="file" accept=".csv,text/csv" multiple hidden onChange={(e) => { void opp.importGsc(e.target.files); e.target.value = ""; }} />
        </div>
      )}
    </aside>
  );
}

/* ---------- Ideias ---------- */

/** O que se lê primeiro na publicação: o texto da capa e a frase que o acompanha. */
const cover = (i: BsIdea) => { const s = i.slides[0]; const h = s?.title || i.title; return { h, t: s?.text || (norm(h) !== norm(i.title) ? i.title : i.slides[1]?.title ?? "") }; };

function IdeaCard({ brand, i, saved, post, onKeep }: { brand: Brand; i: BsIdea; saved: boolean; post?: Post; onKeep: () => void }) {
  const raw = cover(i), c = usePiece(brand)(raw.h, raw.t), sources = [...new Set(i.points.map((p) => SOURCE_LABEL[p.source]))], href = `/brainstorm?ideia=${i.id}`;
  return (
    <article className="bi-card">
      <Link href={href} className="bi-copy" aria-label={`Abrir a ideia: ${i.title}`}><b className={[...c.head].length > 48 ? "long" : ""}>{c.head}</b>{c.sub && <span>{c.sub}</span>}</Link>
      <div className="bi-meta"><b>{i.format}</b><span>{sources.join(" + ")}</span></div>
      <div className="bi-act">
        {post ? <Link className="btn sm" href={`/publicacao/${post.id}`}>{post.date ? dayMonth(post.date) : "Abrir publicação"}</Link> : <Link className="btn sm" href={href}>{i.refine ? "Continuar" : "Refinar ideia"}</Link>}
        <button type="button" className="bi-ic" aria-pressed={saved} onClick={onKeep} aria-label={saved ? "Retirar do banco de ideias" : "Adicionar ao banco de ideias"} title={saved ? "No banco de ideias. Retirar" : "Adicionar ao banco de ideias"}><Bookmark fill={saved ? "currentColor" : "none"} /></button>
      </div>
    </article>
  );
}
