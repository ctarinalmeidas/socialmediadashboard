"use client";
/**
 * Página Brainstorm de Ideias (plano aprovado pela Cat a 23/12). À esquerda as conclusões de cada página do painel, com o número que as
 * sustenta; ao centro a mesa onde se cruzam até quatro; por baixo as publicações que saem delas, só com a copy, e a semana do calendário
 * para onde se arrastam. Tudo o que se arrasta tem também um botão. Sem imagens nos cartões e só em tons neutros, a pedido dela.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, Bookmark, CalendarPlus, Check, ChevronLeft, ChevronRight, Copy, GripVertical, ImagePlus, Plus, RefreshCw, Search, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { addDays, dayMonth, today, uid } from "@/lib/format";
import { resizeImage } from "@/lib/backend";
import { findIdea, usedBy } from "@/lib/idea-bank";
import {
  addBatch, buildAsk, DAILY_NEED, dailyPoints, finish, fitSections, ideasFor, MAX_POINTS, missing, noteOfIdea, openIdeas, pointId, pointsFor, postOfIdea, relatedIdeas, sizeOf, TAG_LABEL, tidy,
  type BrainstormAsk, type BrainstormData, type BsIdea, type BsSlide, type Point, type PointSource, type RawIdea, type TagOrigin,
} from "@/lib/brainstorm-shared";
import { LEAN_LABEL, MIN_PER_SOURCE, POINT_SOURCES, shortReason, SOURCE_LABEL, type Lean } from "@/lib/conclusions";
import { useOpportunities } from "@/lib/use-opportunities";
import { useBrainstorm } from "@/lib/use-brainstorm";
import { useVoice } from "@/lib/use-voice";
import { useDrag } from "@/lib/use-drag";
import { norm } from "@/lib/keywords-shared";
import { creativeKind, frameName } from "@/lib/posts";
import type { Brand, Post } from "@/lib/types";
import { ToolStatus } from "./tool-ui";
import { usePiece } from "./piece-copy";
import { useIdeaBank } from "./save-idea";

const GROUP = ["", "A partir de um dado", "Cruzam dois dados", "Cruzam três dados", "Cruzam quatro dados"];
const LIST = 15;
const GRID = 12;
type Read = { title: string; note: string; detail: string; img: string; ok: boolean };
type Dragged = { t: "ponto"; p: Point } | { t: "ideia"; i: BsIdea };
/** Pedidos em curso, por marca: continuam quando se sai da página, e ao voltar o estado é o verdadeiro. */
const running = new Set<string>(), watchers = new Set<() => void>();
const setRunning = (id: string, on: boolean) => { if (on) running.add(id); else running.delete(id); watchers.forEach((f) => f()); };
const watch = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
/** Pedidos seguidos, no máximo, para cada secção chegar às quatro ideias. */
const ROUNDS = 3;
/** Só para testes visuais locais: respostas injetadas no navegador, com a mesma validação das reais. */
type Mock = (ask: BrainstormAsk) => { ideas: RawIdea[] };
const mockOf = () => (isLive || typeof window === "undefined" ? undefined : (window as unknown as { __smdTool?: Record<string, Mock> }).__smdTool?.brainstorm);
const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const dow = (d: string) => DOW[new Date(`${d}T12:00:00`).getDay()];
const draftOf = (i: BsIdea) => ({ title: i.title, page: "Brainstorm" as const, section: "Ideias", href: `/brainstorm?ideia=${i.id}`, why: noteOfIdea(i), pillar: i.pillar, format: i.format });

/** O que se faz com uma ideia, igual no cartão, ao arrastar e na ficha: guardar no banco ou criar a publicação. */
function useIdeaActions(brand: Brand, save: ReturnType<typeof useBrainstorm>["save"]) {
  const { db, upsert, toast } = useStore();
  const bank = useIdeaBank(brand);
  const patch = (id: string, p: Partial<BsIdea>) => save((d) => ({ ...d, ideas: d.ideas.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
  const saved = (i: BsIdea) => !!bank.savedAs(draftOf(i));
  const keep = (i: BsIdea, only = false) => {
    if (saved(i)) { if (only) return toast("Esta ideia já está no banco de ideias."); bank.undo(draftOf(i)); if (i.state === "guardada") patch(i.id, { state: undefined }); return; }
    bank.save(draftOf(i));
    if (i.state !== "usada") patch(i.id, { state: "guardada" });
  };
  const create = async (i: BsIdea, date = ""): Promise<Post> => {
    const old = findIdea(db.ideas, brand.id, i.title), at = new Date().toISOString(), d = draftOf(i);
    const p = postOfIdea(i, brand.id, uid("p_"), uid, date);
    await upsert("posts", p);
    // Fica no banco como usada, ligada à publicação: apagar a publicação volta a deixá-la por usar.
    await upsert("ideas", usedBy(old ?? { id: uid("i_"), brand_id: brand.id, title: i.title, source: "Brainstorm", pillar: i.pillar, format: i.format, link: "", notes: d.why, used: false, created_at: at, stage: "ideia", signal: "", score: { from: [{ page: "Brainstorm", section: d.section, href: d.href, why: d.why, url: "", at }] } }, p.id));
    patch(i.id, { state: "usada", post: p.id });
    return p;
  };
  const postOf = (i: BsIdea) => (i.post ? db.posts.find((p) => p.id === i.post) : undefined);
  return { patch, saved, keep, create, postOf };
}

export function BrainstormPage({ brand }: { brand: Brand }) {
  const { db, toast, upload, upsert } = useStore();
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
  const busy = useSyncExternalStore(watch, () => running.has(brand.id), () => false);
  const touched = useRef(false);
  const file = useRef<HTMLInputElement>(null);
  const ideas = useMemo(() => openIdeas(data), [data]);
  const shown = ideasFor(data, selected);
  const full = !missing(shown, selected.length).some(Boolean);
  const open = data.ideas.find((i) => i.id === params.get("ideia"));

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

  const schedule = async (i: BsIdea, date: string) => {
    const old = act.postOf(i);
    const label = `${dow(date)}, ${dayMonth(date)}`;
    if (old) await upsert("posts", { ...old, date, updated_at: new Date().toISOString() });
    const p = old ?? await act.create(i, date);
    toast(`No calendário: ${label}.`, { label: "Abrir publicação", href: `/publicacao/${p.id}?editar=1` });
  };
  const drag = useDrag<Dragged>((x, to) => {
    if (x.t === "ponto") { if (to === "mesa" && !isOn(x.p)) toggle(x.p); return; }
    if (to === "banco") act.keep(x.i, true);
    else if (to.startsWith("dia:")) void schedule(x.i, to.slice(4));
  });

  /** `daily`: as ideias do dia, a partir das conclusões mais recentes de cada origem. Senão, as da combinação que está na mesa. */
  const generate = async (daily = false) => {
    const points = daily ? dailyPoints(auto, data) : selected, mock = mockOf();
    if (running.has(brand.id) || !points.length) return;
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
    if (!due || running.has(brand.id) || sessionStorage.getItem(flag)) return;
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
    if (!refill || touched.current || running.has(brand.id) || sessionStorage.getItem(situation)) return;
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

  if (open) return <Detail key={open.id} brand={brand} i={open} save={save} />;

  const card = (i: BsIdea) => (
    <IdeaCard key={i.id} brand={brand} i={i} on={!!focus && i.points.some((p) => p.id === focus)} dim={!!focus && !i.points.some((p) => p.id === focus)} saved={act.saved(i)} post={act.postOf(i)} drag={drag.bind({ t: "ideia", i }, i.title)}
      onKeep={() => act.keep(i)} onCreate={async () => { const p = await act.create(i); toast("A ideia passou a publicação. Falta escolher a data."); router.push(`/publicacao/${p.id}?editar=1`); }} />
  );
  const focused = library.find((p) => p.id === focus) ?? ideas.flatMap((i) => i.points).find((p) => p.id === focus);
  const pool = focus ? ideas.filter((i) => i.points.some((p) => p.id === focus)) : from ? ideas.filter((i) => i.points.some((p) => p.source === from)) : ideas;
  const near = selected.length ? relatedIdeas(data, selected) : [];
  const groups = [4, 3, 2, 1].map((n) => ({ n, list: shown.filter((i) => i.points.length === n) })).filter((g) => g.list.length);

  return (
    <div className="bi">
      <div className="page-head bi-head">
        <h1>Brainstorm de Ideias</h1>
        <span className="spacer" />
        <Freshness brand={brand} data={data} />
      </div>

      <div className="bi-cols">
        <Library brand={brand} list={library} uses={uses} isOn={isOn} onToggle={toggle} onIdeas={(p) => { if (selected.length) choose([]); setFrom(""); setFocus(p.id); document.getElementById("bi-ideias")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); }} drag={(p) => drag.bind({ t: "ponto", p }, p.title)} now={now}
          onDrop={(p) => save((d) => ({ ...d, inputs: d.inputs.filter((x) => x.id !== p.id), selected: d.selected?.filter((x) => x.id !== p.id) ?? null }))} />

        <div className="bi-main">
          <section className={`bi-table${drag.active?.t === "ponto" ? " ready" : ""}${drag.over === "mesa" ? " over" : ""}`} data-drop="mesa" aria-label="Mesa: dados a cruzar">
            <div className="bi-slots">
              {Array.from({ length: MAX_POINTS }, (_, k) => {
                const p = selected[k];
                return p ? (
                  <article key={p.id} className="bi-slot on">
                    <span>{SOURCE_LABEL[p.source]}</span><b>{p.title}</b><small>{p.note}</small>
                    <button type="button" onClick={() => toggle(p)} aria-label={`Retirar da mesa: ${p.title}`}><X /></button>
                  </article>
                ) : <div key={k} className="bi-slot" aria-hidden>{k === selected.length ? <><Plus /><span>{k ? "Cruzar com outro dado" : "Arraste um dado para aqui"}</span></> : null}</div>;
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

          <section id="bi-ideias" className="bi-out" aria-label="Ideias de publicação" aria-busy={busy}>
            <ToolStatus t={{ busy, ...end }} busyText="A cruzar os dados da marca. Demora alguns minutos; pode continuar noutra página do painel." />
            {selected.length ? (
              <>
                {groups.map((g) => <div key={g.n}><h2 className="bi-h">{GROUP[g.n]} <span>{g.list.length}</span></h2><div className="bi-grid">{g.list.map(card)}</div></div>)}
                {!groups.length && !busy && <p className="muted bi-none">Esta combinação ainda não tem ideias.</p>}
                {near.length > 0 && <div><h2 className="bi-h">Outras ideias com estes dados <span>{near.length}</span></h2><div className="bi-grid">{near.slice(0, more).map(card)}</div></div>}
              </>
            ) : (
              <>
                <div className="bi-oh">
                  <h2 className="bi-h">{focused ? "Ideias a partir deste dado" : "Ideias"} <span>{pool.length}</span></h2>
                  {focused ? <button type="button" className="bi-focus" onClick={() => setFocus("")}><span>{focused.title}</span><X aria-label="Mostrar todas as ideias" /></button> : ideas.length > 0 && (
                    <div className="bi-tabs" role="group" aria-label="Filtrar ideias por origem">
                      {(["", ...POINT_SOURCES] as (PointSource | "")[]).filter((s) => !s || ideas.some((i) => i.points.some((p) => p.source === s))).map((s) => <button key={s} type="button" aria-pressed={from === s} onClick={() => { setFrom(s); setMore(GRID); }}>{s ? SOURCE_LABEL[s] : "Todas"}</button>)}
                    </div>
                  )}
                </div>
                {pool.length ? <div className="bi-grid">{pool.slice(0, more).map(card)}</div> : !busy && <p className="muted bi-none">{auto.length ? "Cruze dados na mesa para gerar as primeiras ideias." : "As ideias aparecem depois da primeira recolha de dados da marca."}</p>}
              </>
            )}
            {(selected.length ? near.length : pool.length) > more && <button className="btn bi-more" onClick={() => setMore(more + GRID)}>Ver mais ideias</button>}
          </section>
        </div>
      </div>
      {ideas.length > 0 && <Week posts={db.posts.filter((p) => p.brand_id === brand.id)} now={now} active={drag.active?.t === "ideia"} over={drag.over} bank={db.ideas.filter((x) => x.brand_id === brand.id && !x.used && x.stage !== "parte").length} />}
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

type DragProps = ReturnType<ReturnType<typeof useDrag<Dragged>>["bind"]>;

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

function IdeaCard({ brand, i, saved, post, on, dim, drag, onKeep, onCreate }: { brand: Brand; i: BsIdea; saved: boolean; post?: Post; on: boolean; dim: boolean; drag: DragProps; onKeep: () => void; onCreate: () => void }) {
  const raw = cover(i), piece = usePiece(brand)(raw.h, raw.t), c = { h: piece.head, t: piece.sub }, sources = [...new Set(i.points.map((p) => SOURCE_LABEL[p.source]))];
  return (
    <article className={`bi-card${on ? " on" : ""}${dim ? " dim" : ""}`} {...drag}>
      <Link href={`/brainstorm?ideia=${i.id}`} className="bi-copy" draggable={false} aria-label={`Abrir a ideia: ${i.title}`}><b className={[...c.h].length > 48 ? "long" : ""}>{c.h}</b>{c.t && <span>{c.t}</span>}</Link>
      <div className="bi-meta"><b>{i.format}</b><span>{sources.join(" + ")}</span></div>
      <div className="bi-act" data-nodrag>
        {post ? <Link className="btn sm" href={`/publicacao/${post.id}`}>{post.date ? `${dow(post.date)}, ${dayMonth(post.date)}` : "Abrir publicação"}</Link> : <button type="button" className="btn sm" onClick={onCreate}>Criar a ideia</button>}
        <button type="button" className="bi-ic" aria-pressed={saved} onClick={onKeep} aria-label={saved ? "Retirar do banco de ideias" : "Adicionar ao banco de ideias"} title={saved ? "No banco de ideias. Retirar" : "Adicionar ao banco de ideias"}><Bookmark fill={saved ? "currentColor" : "none"} /></button>
      </div>
    </article>
  );
}

/** A semana do calendário e o banco de ideias, sempre à mão para receber uma ideia arrastada. */
function Week({ posts, now, active, over, bank }: { posts: Post[]; now: string; active: boolean; over: string; bank: number }) {
  const [w, setW] = useState(0);
  const days = Array.from({ length: 7 }, (_, k) => addDays(now, w * 7 + k));
  return (
    <section className={`bi-week${active ? " ready" : ""}`} aria-label="Calendário e banco de ideias">
      <button type="button" className="bi-ic" onClick={() => setW(w - 1)} disabled={w === 0} aria-label="Semana anterior"><ChevronLeft /></button>
      <div className="bi-days">
        {days.map((d) => {
          const l = posts.filter((p) => p.date === d && p.status !== "Rejeitado");
          return (
            <div key={d} className={`bi-day${over === `dia:${d}` ? " over" : ""}`} data-drop={`dia:${d}`}>
              <span>{d === now ? "Hoje" : dow(d)} <b>{Number(d.slice(8))}</b></span>
              {l.slice(0, 2).map((p) => <Link key={p.id} href={`/publicacao/${p.id}`} title={p.title}>{p.title || "Sem título"}</Link>)}
              {l.length > 2 && <small>mais {l.length - 2}</small>}
            </div>
          );
        })}
      </div>
      <button type="button" className="bi-ic" onClick={() => setW(w + 1)} disabled={w >= 7} aria-label="Semana seguinte"><ChevronRight /></button>
      <Link href="/calendario#ideias" className={`bi-bank${over === "banco" ? " over" : ""}`} data-drop="banco"><Bookmark aria-hidden /><span>Banco de ideias</span><b>{bank}</b></Link>
    </section>
  );
}

/* ---------- Ficha da ideia ---------- */

const partLabel = (i: BsIdea, k: number) => {
  const kind = creativeKind(i.format), n = i.slides.length;
  if (kind === "image") return "Texto e imagem";
  const name = kind === "video" ? "Plano" : frameName(i.format);
  return `${name} ${k + 1}${i.slides[k].time ? ` · ${i.slides[k].time}` : kind === "carousel" && k === 0 ? " · Capa" : kind === "carousel" && k === n - 1 ? " · Fecho" : ""}`;
};

/** Texto que se edita no próprio sítio; guarda ao sair do campo. */
function Edit({ value, onSave, label, className = "", placeholder = "" }: { value: string; onSave: (v: string) => void; label: string; className?: string; placeholder?: string }) {
  const [v, setV] = useState(value);
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setV(value); } }, [value]);
  const ref = useRef<HTMLTextAreaElement>(null);
  // A altura acompanha o texto em todos os navegadores.
  useLayoutEffect(() => { const el = ref.current; if (el) { el.style.height = "0"; el.style.height = `${el.scrollHeight}px`; } }, [v]);
  return <textarea ref={ref} className={`bi-edit ${className}`} rows={1} value={v} placeholder={placeholder} aria-label={label} onChange={(e) => setV(e.target.value)} onBlur={() => { const t = v.trim(); if (t !== value) { last.current = t; onSave(t); } }} />;
}

function Detail({ brand, i, save }: { brand: Brand; i: BsIdea; save: ReturnType<typeof useBrainstorm>["save"] }) {
  const { toast } = useStore();
  const router = useRouter();
  const act = useIdeaActions(brand, save);
  const [date, setDate] = useState("");
  const [tag, setTag] = useState("");
  const saved = act.saved(i), post = act.postOf(i), size = sizeOf(i.platform, i.format);
  const patch = (p: Partial<BsIdea>) => act.patch(i.id, p);
  const slide = (k: number, p: Partial<BsSlide>) => patch({ slides: i.slides.map((s, j) => (j === k ? { ...s, ...p } : s)) });
  const move = (k: number, to: number) => { if (to < 0 || to >= i.slides.length || to === k) return; const l = [...i.slides], [s] = l.splice(k, 1); l.splice(to, 0, s); patch({ slides: l }); };
  const drag = useDrag<number>((k, to) => { if (to.startsWith("slide:")) move(k, Number(to.slice(6))); });
  const create = async () => { const p = await act.create(i, date); toast(date ? `No calendário: ${dow(date)}, ${dayMonth(date)}.` : "A ideia passou a publicação. Falta escolher a data."); router.push(`/publicacao/${p.id}?editar=1`); };
  const dismiss = () => { patch({ state: "dispensada" }); toast("Ideia dispensada. Não volta a ser proposta."); router.replace("/brainstorm"); };
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); toast("Copiado."); } catch { toast("Não foi possível copiar."); } };
  const addTag = (e: React.FormEvent) => { e.preventDefault(); const t = `#${tag.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "").toLowerCase()}`; setTag(""); if (t.length > 1 && !i.tags.some((x) => x.tag === t)) patch({ tags: [...i.tags, { tag: t, from: "equipa" }] }); };
  const why = (Object.keys(TAG_LABEL) as TagOrigin[]).filter((o) => i.tags.some((t) => t.from === o)).map((o) => TAG_LABEL[o].toLowerCase());

  return (
    <div className="bi bi-det">
      <Link href="/brainstorm" className="bi-back"><ChevronLeft aria-hidden /> Todas as ideias</Link>
      <header className="bi-dh">
        <div><span className="muted">{[i.format, i.platform, size ? `${size.ratio}, ${size.px}` : "", i.pillar].filter(Boolean).join(" · ")}</span><h1>{i.title}</h1></div>
        <div className="bi-dact">
          {post ? <Link className="btn primary" href={`/publicacao/${post.id}`}>Abrir publicação</Link> : i.state !== "dispensada" && (
            <>
              <button className="btn ghost" onClick={dismiss}>Dispensar</button>
              <button className="btn" aria-pressed={saved} onClick={() => act.keep(i)}><Bookmark fill={saved ? "currentColor" : "none"} /> {saved ? "No banco de ideias" : "Adicionar ao banco de ideias"}</button>
              <input type="date" className="input bi-date" value={date} min={today()} onChange={(e) => setDate(e.target.value)} aria-label="Data da publicação (opcional)" />
              <button className="btn primary" onClick={create}><CalendarPlus /> Criar a ideia</button>
            </>
          )}
        </div>
      </header>

      <ol className="bi-slides">
        {i.slides.map((s, k) => (
          <li key={k} className={drag.over === `slide:${k}` ? "over" : ""} data-drop={`slide:${k}`}>
            <div className="bi-sh">
              {i.slides.length > 1 && <span className="bi-grip" {...drag.bind(k, s.title || partLabel(i, k))} aria-hidden><GripVertical /></span>}
              <span>{partLabel(i, k)}</span>
              {i.slides.length > 1 && <><button type="button" className="bi-ic" onClick={() => move(k, k - 1)} disabled={k === 0} aria-label={`Mover para trás: ${partLabel(i, k)}`}><ArrowUp /></button><button type="button" className="bi-ic" onClick={() => move(k, k + 1)} disabled={k === i.slides.length - 1} aria-label={`Mover para a frente: ${partLabel(i, k)}`}><ArrowDown /></button></>}
            </div>
            <div className="bi-sc">
              <Edit className="big" value={s.title} label={`Título: ${partLabel(i, k)}`} placeholder="Título" onSave={(v) => slide(k, { title: v })} />
              <Edit value={s.text} label={`Texto: ${partLabel(i, k)}`} placeholder="Texto" onSave={(v) => slide(k, { text: v })} />
            </div>
            {(s.voice || creativeKind(i.format) === "video") && <Edit className="note" value={s.voice} label={`Voz off: ${partLabel(i, k)}`} placeholder="Voz off" onSave={(v) => slide(k, { voice: v })} />}
            <Edit className="note" value={s.visual} label={`Indicações para o designer: ${partLabel(i, k)}`} placeholder="Indicações para o designer" onSave={(v) => slide(k, { visual: v })} />
          </li>
        ))}
      </ol>

      <div className="bi-dcols">
        <section className="card bi-pn">
          <h2>Briefing</h2>
          <Edit value={i.brief} label="Briefing" onSave={(v) => patch({ brief: v })} />
          {i.objective && <><h3>Objetivo</h3><p>{i.objective}</p></>}
          {i.audio && <><h3>Áudio</h3><p>{i.audio}</p></>}
          {i.confirm.length > 0 && <><h3>A confirmar com a marca</h3><ul>{i.confirm.map((c) => <li key={c}>{c}</li>)}</ul></>}
        </section>
        <section className="card bi-pn">
          <div className="bi-ph"><h2>Legenda</h2><button type="button" className="bi-ic" onClick={() => copy([i.caption, i.tags.map((t) => t.tag).join(" ")].filter(Boolean).join("\n\n"))} aria-label="Copiar a legenda e as hashtags" title="Copiar"><Copy /></button></div>
          <Edit value={i.caption} label="Legenda" onSave={(v) => patch({ caption: v })} />
          <h3>Hashtags</h3>
          <div className="bi-tags">
            {i.tags.map((t) => <span key={t.tag} title={TAG_LABEL[t.from]}>{t.tag}<button type="button" onClick={() => patch({ tags: i.tags.filter((x) => x.tag !== t.tag) })} aria-label={`Retirar ${t.tag}`}><X /></button></span>)}
            <form onSubmit={addTag}><input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Acrescentar" aria-label="Acrescentar hashtag" /></form>
          </div>
          {why.length > 0 && <p className="small muted">Escolhidas por: {why.join("; ")}.</p>}
        </section>
        <section className="card bi-pn">
          <h2>O que cada dado decidiu</h2>
          <ul className="bi-dec">
            {i.points.map((p) => (
              <li key={p.id}>
                <span className="muted small">{SOURCE_LABEL[p.source]}</span>
                {i.decided?.[p.id] && <b>{i.decided[p.id]}</b>}
                <p>{p.href ? <Link href={p.href}>{p.title}</Link> : p.url ? <a href={p.url} target="_blank" rel="noreferrer">{p.title}</a> : p.title}<small>{p.note}</small></p>
              </li>
            ))}
            {i.evidence.map((e) => <li key={e.label}><span className="muted small">{e.source}</span><p>{e.href ? <Link href={e.href}>{e.label}</Link> : e.label}</p></li>)}
          </ul>
        </section>
      </div>
      {drag.layer}
    </div>
  );
}
