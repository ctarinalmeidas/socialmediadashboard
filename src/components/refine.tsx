"use client";
/**
 * O momento de estratégia (pedido da Cat a 24/12): uma ideia escolhida é refinada aqui, com tudo o que o painel sabe da marca, antes de passar
 * para o calendário. Uma decisão por passo (caminho, texto, slides, imagem, legenda, dia), sempre com variantes, e a publicação a formar-se ao lado.
 * Regras, pedidos e validação em `lib/refine-shared.ts`.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Bookmark, Check, ChevronLeft, ChevronRight, Copy, GripVertical, RefreshCw, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { addDays, dayMonth, today, uid } from "@/lib/format";
import { buildAsk, TAG_LABEL, type BrainstormData, type BsIdea, type BsSlide, type Point } from "@/lib/brainstorm-shared";
import {
  addPieces, applied, bestSlots, checkPieces, checkRoutes, knownAbout, knownLabel, manyParts, OWN, ownRoute, partName, pickKey, postOfRefined, refineOf, routeOf, setOf,
  type Block, type Checked, type PieceSet, type RawPieces, type RawRoute, type Refine, type RefineAsk, type Route,
} from "@/lib/refine-shared";
import { planFacts } from "@/lib/plan-facts";
import { isRunning, setRunning, useRunning } from "@/lib/running";
import { useDrag } from "@/lib/use-drag";
import { creativeKind, frameName } from "@/lib/posts";
import type { useBrainstorm } from "@/lib/use-brainstorm";
import type { Brand } from "@/lib/types";
import { isDarkPreview, NetworkPreview, Phone } from "./network-preview";
import { ToolStatus } from "./tool-ui";
import { useIdeaActions } from "./brainstorm";

type Step = "caminho" | Block | "data";
/** Só para testes visuais locais: respostas injetadas no navegador, com a mesma validação das reais. */
type Mocks = { refineRoutes?: (r: RefineAsk) => { routes: RawRoute[] }; refinePieces?: (r: RefineAsk) => RawPieces };
const mocks = (): Mocks => (isLive || typeof window === "undefined" ? {} : (window as unknown as { __smdTool?: Mocks }).__smdTool ?? {});
const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const dow = (d: string) => DOW[new Date(`${d}T12:00:00`).getDay()];
const NONE: string[] = [];

export function RefinePage({ brand, i, data, save, auto, nets }: { brand: Brand; i: BsIdea; data: BrainstormData; save: ReturnType<typeof useBrainstorm>["save"]; auto: Point[]; nets: string[] }) {
  const { db, toast } = useStore();
  const router = useRouter();
  const act = useIdeaActions(brand, save);
  const now = today();
  const r = refineOf(i), route = routeOf(i, r), set = setOf(i, r), done = useMemo(() => applied(i, r), [i]); // eslint-disable-line react-hooks/exhaustive-deps
  const [step, setStep] = useState<Step>("caminho");
  const [end, setEnd] = useState({ error: "", setup: false });
  const [sel, setSel] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLOListElement>(null);
  // No telemóvel, o passo em que se está fica sempre à vista.
  useEffect(() => { const b = bar.current, el = b?.querySelector<HTMLElement>("[aria-current]"); if (b && el) b.scrollLeft = el.offsetLeft - b.offsetLeft - 40; }, [step]);
  const key = `refinar-${i.id}`, busy = useRunning(key);
  const facts = useMemo(() => planFacts(brand, db, now, addDays(now, 30), now), [brand, db, now]);
  const known = useMemo(() => knownAbout(i, auto, facts, brand.name), [i.id, auto, facts, brand.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const saved = act.saved(i), post = act.postOf(i);

  const up = (fn: (x: Refine) => Refine) => save((d) => ({ ...d, ideas: d.ideas.map((x) => (x.id === i.id ? { ...x, refine: { ...fn(refineOf(x)), at: new Date().toISOString() } } : x)) }));
  const upSet = (fn: (s: PieceSet) => PieceSet, id = r.route) => { if (id) up((x) => ({ ...x, sets: { ...x.sets, [id]: fn(setOf(i, x, id)) } })); };

  const steps: { v: Step; label: string }[] = [
    { v: "caminho", label: "Estratégia" }, { v: "heads", label: "Texto" }, ...(route && manyParts(route.format) ? [{ v: "scripts" as const, label: partName(route.format) }] : []),
    { v: "looks", label: "Imagem" }, { v: "captions", label: "Legenda" }, { v: "data", label: "Dia e hora" },
  ];
  const at = Math.max(0, steps.findIndex((s) => s.v === step)), cur = steps[at].v;
  const ready = (v: Step) => (v === "caminho" ? !!route : v === "data" ? !!post : !!set[pickKey(v)]);
  const go = (v: Step) => { setStep(v); setSel(0); const y = top.current?.getBoundingClientRect().top ?? 0; if (y < 0) top.current?.scrollIntoView({ block: "start" }); };

  const ask = (): RefineAsk => ({ ask: { ...buildAsk(brand, db, known, data, now, []), avoid: [], liked: [], dropped: [] }, idea: { ...i, refine: undefined } });
  const run = async (work: () => Promise<void>, can: boolean) => {
    if (isRunning(key)) return;
    if (!isLive && !can) return setEnd({ error: "", setup: true });
    setRunning(key, true);
    setEnd({ error: "", setup: false });
    try { await work(); } catch (e) {
      const msg = e instanceof Error ? e.message : "", setup = /GEMINI_API_KEY|ANTHROPIC_API_KEY/.test(msg);
      setEnd({ error: setup ? "" : msg || "Não foi possível concluir. Tente outra vez.", setup });
    } finally { setRunning(key, false); }
  };
  const askRoutes = (note = "") => run(async () => {
    const q: RefineAsk = { ...ask(), note, seen: r.routes.map((x) => x.name) }, m = mocks().refineRoutes;
    const got = m ? checkRoutes(m(q).routes, q, () => uid()) : (await postApi<{ routes: Route[] }>("/api/brainstorm", { action: "caminhos", refine: q })).routes;
    // Os novos aparecem primeiro; o escolhido e os que já têm variantes nunca se perdem.
    up((x) => ({ ...x, routes: [...got, ...x.routes].filter((y, k) => k < 6 || y.id === x.route || x.sets[y.id]) }));
  }, !!mocks().refineRoutes);
  const askPieces = (t: Route, blocks?: Block[], note = "") => run(async () => {
    const old = setOf(i, r, t.id), seen = (blocks ?? (["heads", "looks", "captions"] as Block[])).flatMap((b) => (b === "heads" ? old.heads.map((h) => h.title) : b === "captions" ? old.captions.map((c) => c.text.split("\n")[0]) : old[b].map((x) => ("name" in x ? x.name : ""))));
    const q: RefineAsk = { ...ask(), route: t, blocks: blocks ?? (["heads", "scripts", "looks", "captions"] as Block[]).filter((b) => b !== "scripts" || manyParts(t.format)), note, seen, now: blocks ? { ...done, refine: undefined } : undefined }, m = mocks().refinePieces;
    const got = m ? checkPieces(m(q), q, () => uid()).set : await postApi<Checked["set"]>("/api/brainstorm", { action: "pecas", refine: q });
    upSet((s) => addPieces(s, got, !blocks), t.id);
  }, !!mocks().refinePieces);

  // Ao abrir uma ideia ainda sem caminhos, pedem-se logo (uma vez por sessão): foi para isso que se escolheu.
  useEffect(() => {
    if (r.routes.length || post || isRunning(key) || sessionStorage.getItem(`smd-${key}`) || (!isLive && !mocks().refineRoutes)) return;
    sessionStorage.setItem(`smd-${key}`, "1");
    void askRoutes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const next = () => {
    const to = steps[at + 1]?.v;
    if (!to || !route) return;
    if (cur === "caminho" && !set.made && !post) void askPieces(route);
    go(to);
  };
  const create = async (dated: boolean) => {
    const p = postOfRefined(i, r, brand.id, uid("p_"), uid, dated ? r.date : "", dated ? r.time : "");
    await act.create(i, p);
    toast(dated && r.date ? `No calendário: ${dow(r.date)}, ${dayMonth(r.date)}.` : "A publicação ficou no calendário, sem data.");
    router.push(`/publicacao/${p.id}?editar=1`);
  };
  const dismiss = () => { act.patch(i.id, { state: "dispensada" }); toast("Ideia dispensada. Não volta a ser proposta."); router.replace("/brainstorm"); };

  const view = useMemo(() => { let n = 0; return postOfRefined(i, r, brand.id, `ver-${i.id}`, () => `v${n++}`, r.date, r.time); }, [i, brand.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = Math.min(sel, Math.max(0, view.slides.length - 1));
  const waiting = busy && cur !== "caminho" && cur !== "data" && !set.made;

  return (
    <div className="bi rf" ref={top}>
      <div className="rf-top">
        <Link href="/brainstorm" className="bi-back"><ChevronLeft aria-hidden /> Todas as ideias</Link>
        <span className="spacer" />
        {!post && <button className="btn ghost sm" onClick={dismiss}>Dispensar</button>}
        <button type="button" className="bi-ic" aria-pressed={saved} onClick={() => act.keep(i)} aria-label={saved ? "Retirar do banco de ideias" : "Adicionar ao banco de ideias"} title={saved ? "No banco de ideias. Retirar" : "Adicionar ao banco de ideias"}><Bookmark fill={saved ? "currentColor" : "none"} /></button>
        {post && <Link className="btn primary" href={`/publicacao/${post.id}`}>Abrir publicação</Link>}
      </div>
      <h1>{i.title}</h1>

      <ol className="rf-steps" ref={bar}>
        {steps.map((s, k) => (
          <li key={s.v}><button type="button" aria-current={s.v === cur ? "step" : undefined} disabled={k > 0 && !route} onClick={() => go(s.v)}><span aria-hidden>{ready(s.v) && s.v !== cur ? <Check /> : k + 1}</span>{s.label}</button></li>
        ))}
      </ol>

      <div className="rf-cols">
        <section className="rf-main" aria-busy={busy}>
          {cur === "caminho" && <Routes i={i} r={r} known={known} busy={busy} onPick={(id) => up((x) => ({ ...x, route: id }))} onMore={askRoutes} status={<ToolStatus t={{ busy, ...end }} busyText="A cruzar a ideia com os dados da marca. Demora cerca de um minuto." />} />}
          {cur !== "caminho" && cur !== "data" && (
            <>
              {(busy || end.error || end.setup) && <ToolStatus t={{ busy, ...end }} busyText={waiting ? "A preparar as variantes com o tom e os dados da marca. Demora um a dois minutos." : "A preparar outras variantes."} />}
              <Options key={cur} b={cur} set={set} route={route!} onSet={upSet} sel={shown} onSel={setSel} />
              <More busy={busy} made={!!set.made} onAsk={(note) => (set.made ? askPieces(route!, [cur], note) : askPieces(route!))} />
            </>
          )}
          {cur === "data" && <When brand={brand} i={i} r={r} route={route!} done={done} now={now} onSet={(p) => up((x) => ({ ...x, ...p }))} />}

          <div className="rf-foot">
            {at > 0 && <button className="btn" onClick={() => go(steps[at - 1].v)}><ChevronLeft /> Voltar</button>}
            <span className="spacer" />
            {cur !== "data" && <button className="btn primary" disabled={!ready(cur)} onClick={next}>Continuar <ChevronRight /></button>}
            {cur === "data" && !post && <><button className="btn ghost" onClick={() => create(false)}>Guardar sem data</button><button className="btn primary" disabled={!r.date} onClick={() => create(true)}>Passar para o calendário</button></>}
            {cur === "data" && post && <Link className="btn primary" href={`/publicacao/${post.id}`}>Abrir publicação</Link>}
          </div>
        </section>

        <aside className="rf-view" aria-label="Pré-visualização da publicação">
          <Phone platform={view.platforms[0]} dark={isDarkPreview(view, view.platforms[0])}><NetworkPreview post={view} brand={brand} platform={view.platforms[0]} versions={[]} sel={shown} onSel={setSel} /></Phone>
          <span className="small muted">{view.format}, {view.platforms[0]}</span>
        </aside>
      </div>
    </div>
  );
}

/* ---------- Estratégia ---------- */

function Routes({ i, r, known, busy, status, onPick, onMore }: { i: BsIdea; r: Refine; known: Point[]; busy: boolean; status: React.ReactNode; onPick: (id: string) => void; onMore: (note: string) => void }) {
  return (
    <>
      <h2>Como fazer esta ideia</h2>
      {status}
      <div className="rf-opts" role="radiogroup" aria-label="Caminhos">
        {[...r.routes, ownRoute(i)].map((x) => (
          <article key={x.id} className={`rf-opt${r.route === x.id ? " on" : ""}`}>
            <button type="button" role="radio" aria-checked={r.route === x.id} onClick={() => onPick(x.id)}>
              <span className="rf-k">{x.format}, {x.platform}</span>
              <b>{x.name}</b>
              <span>{x.text}</span>
              {(x.audience || x.objective) && <dl>{x.audience && <div><dt>Para quem</dt><dd>{x.audience}</dd></div>}{x.objective && <div><dt>Objetivo</dt><dd>{x.objective}</dd></div>}{x.because && <div><dt>Porquê</dt><dd>{x.because}</dd></div>}</dl>}
            </button>
            {x.id !== OWN && x.cites.length > 0 && <p className="rf-cites">{x.cites.map((c) => (c.href ? <Link key={c.label} href={c.href}><small>{c.source}</small> {c.label}</Link> : <span key={c.label}><small>{c.source}</small> {c.label}</span>))}</p>}
          </article>
        ))}
      </div>
      <More busy={busy} made label={r.routes.length ? "Outros caminhos" : "Propor caminhos"} onAsk={onMore} />
      {known.length > 0 && (
        <section className="rf-known">
          <h3>O que a marca já sabe sobre este tema</h3>
          <ul>
            {known.map((p) => {
              const body = <><b>{p.title}</b>{(i.decided?.[p.id] ?? p.note) && <small>{i.decided?.[p.id] ?? p.note}</small>}</>;
              return <li key={p.id}><span>{knownLabel(p)}</span>{p.href ? <Link href={p.href}>{body}</Link> : p.url ? <a href={p.url} target="_blank" rel="noreferrer">{body}</a> : <div>{body}</div>}{p.figure && <em>{p.figure}</em>}</li>;
            })}
          </ul>
        </section>
      )}
    </>
  );
}

/** Pedir mais variantes, com ou sem uma indicação escrita. */
function More({ busy, made, onAsk, label }: { busy: boolean; made: boolean; onAsk: (note: string) => void; label?: string }) {
  const [v, setV] = useState("");
  return (
    <form className="rf-more" onSubmit={(e) => { e.preventDefault(); if (!busy) { onAsk(v.trim()); setV(""); } }}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="O que mudar, por exemplo: mais curto (opcional)" aria-label="O que mudar nas próximas variantes" />
      <button className="btn sm" disabled={busy}><RefreshCw className={busy ? "spin" : ""} /> {label ?? (made ? "Mais variantes" : "Criar variantes")}</button>
    </form>
  );
}

/* ---------- Variantes ---------- */

const TITLE: Record<Block, string> = { heads: "O texto da peça", scripts: "Como se desenvolve", looks: "A imagem", captions: "A legenda" };

function Options({ b, set, route, onSet, sel, onSel }: { b: Block; set: PieceSet; route: Route; onSet: (fn: (s: PieceSet) => PieceSet) => void; sel: number; onSel: (k: number) => void }) {
  const pk = pickKey(b), on = set[pk], pick = (id: string) => onSet((s) => ({ ...s, [pk]: id }));
  const edit = <T extends { id: string }>(l: T[], id: string, p: Partial<T>) => l.map((x) => (x.id === id ? { ...x, ...p } : x));
  const wrap = (id: string, label: string, view: React.ReactNode, form: React.ReactNode) => (
    <article key={id} className={`rf-opt rf-${b}${on === id ? " on" : ""}`}>
      {on === id ? <div className="rf-in"><span className="rf-ok"><Check aria-hidden /> Escolhida</span>{form}</div> : <button type="button" role="radio" aria-checked={false} aria-label={`Escolher: ${label}`} onClick={() => pick(id)}>{view}</button>}
    </article>
  );
  const script = set.scripts.find((s) => s.id === set.script);
  return (
    <>
      <h2>{TITLE[b]}</h2>
      {b === "scripts" ? (
        <>
          {set.scripts.length > 0 && <div className="rf-opts" role="radiogroup" aria-label={TITLE[b]}>
            {set.scripts.map((s) => (
              <article key={s.id} className={`rf-opt${on === s.id ? " on" : ""}`}><button type="button" role="radio" aria-checked={on === s.id} onClick={() => { pick(s.id); onSel(0); }}><span className="rf-k">{s.slides.length} {partName(route.format).toLowerCase()}</span><b>{s.name}</b><span>{s.slides.slice(1).map((x) => x.title).filter(Boolean).join(" · ")}</span></button></article>
            ))}
          </div>}
          {script && <Slides key={script.id} set={set} slides={script.slides} route={route} sel={sel} onSel={onSel} onSave={(slides) => onSet((s) => ({ ...s, scripts: edit(s.scripts, script.id, { slides }) }))} />}
        </>
      ) : (
        <div className="rf-opts" role="radiogroup" aria-label={TITLE[b]}>
          {b === "heads" && set.heads.map((h) => wrap(h.id, h.title, <><b className="big">{h.title}</b>{h.text && <span>{h.text}</span>}</>,
            <><Edit required className="big" value={h.title} label="Frase principal" placeholder="Frase principal" onSave={(v) => onSet((s) => ({ ...s, heads: edit(s.heads, h.id, { title: v }) }))} /><Edit value={h.text} label="Frase que a acompanha" placeholder="Frase que a acompanha" onSave={(v) => onSet((s) => ({ ...s, heads: edit(s.heads, h.id, { text: v }) }))} /></>))}
          {b === "looks" && set.looks.map((x) => wrap(x.id, x.name, <><b>{x.name}</b><span>{x.text}</span></>,
            <><b>{x.name}</b><Edit required value={x.text} label="Indicações para a imagem" onSave={(v) => onSet((s) => ({ ...s, looks: edit(s.looks, x.id, { text: v }) }))} /></>))}
          {b === "captions" && set.captions.map((x) => wrap(x.id, x.name, <><span className="rf-k">{x.name}</span><span className="pre">{x.text}</span></>,
            <><span className="rf-k">{x.name}</span><Edit required value={x.text} label="Legenda" onSave={(v) => onSet((s) => ({ ...s, captions: edit(s.captions, x.id, { text: v }) }))} /></>))}
        </div>
      )}
      {b === "captions" && <Tags set={set} onSet={onSet} />}
    </>
  );
}

function Tags({ set, onSet }: { set: PieceSet; onSet: (fn: (s: PieceSet) => PieceSet) => void }) {
  const { toast } = useStore();
  const [tag, setTag] = useState("");
  const text = set.captions.find((c) => c.id === set.caption)?.text ?? "";
  const add = (e: React.FormEvent) => { e.preventDefault(); const t = `#${tag.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "").toLowerCase()}`; setTag(""); if (t.length > 1) onSet((s) => (s.tags.some((x) => x.tag === t) ? s : { ...s, tags: [...s.tags, { tag: t, from: "equipa" }] })); };
  const copy = async () => { try { await navigator.clipboard.writeText([text, set.tags.map((t) => t.tag).join(" ")].filter(Boolean).join("\n\n")); toast("Copiado."); } catch { toast("Não foi possível copiar."); } };
  return (
    <div className="bi-tags">
      {set.tags.map((t) => <span key={t.tag} title={TAG_LABEL[t.from]}>{t.tag}<button type="button" onClick={() => onSet((s) => ({ ...s, tags: s.tags.filter((x) => x.tag !== t.tag) }))} aria-label={`Retirar ${t.tag}`}><X /></button></span>)}
      <form onSubmit={add}><input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Nova hashtag" aria-label="Acrescentar hashtag" /></form>
      <span className="spacer" />
      <button type="button" className="bi-ic" onClick={copy} disabled={!text} aria-label="Copiar a legenda e as hashtags" title="Copiar a legenda e as hashtags"><Copy /></button>
    </div>
  );
}

const label = (format: string, s: BsSlide, k: number, n: number) => {
  const kind = creativeKind(format);
  return `${kind === "video" ? "Plano" : frameName(format)} ${k + 1}${s.time ? ` · ${s.time}` : kind === "carousel" && k === 0 ? " · Capa" : kind === "carousel" && k === n - 1 ? " · Fecho" : ""}`;
};

/** As partes da publicação, editáveis e por ordem (arrastar ou setas). A capa leva o texto escolhido no passo anterior. */
function Slides({ set, slides, route, sel, onSel, onSave }: { set: PieceSet; slides: BsSlide[]; route: Route; sel: number; onSel: (k: number) => void; onSave: (l: BsSlide[]) => void }) {
  const head = set.heads.find((h) => h.id === set.head), video = creativeKind(route.format) === "video";
  const patch = (k: number, p: Partial<BsSlide>) => onSave(slides.map((s, j) => (j === k ? { ...s, ...p } : s)));
  const move = (k: number, to: number) => { if (k < 1 || to < 1 || to >= slides.length || to === k) return; const l = [...slides], [s] = l.splice(k, 1); l.splice(to, 0, s); onSave(l); onSel(to); };
  const drag = useDrag<number>((k, to) => { if (to.startsWith("slide:")) move(k, Number(to.slice(6))); });
  return (
    <ol className="rf-slides">
      {slides.map((s, k) => {
        const name = label(route.format, s, k, slides.length);
        return (
          <li key={k} className={`${drag.over === `slide:${k}` ? "over" : ""}${sel === k ? " on" : ""}`} data-drop={k ? `slide:${k}` : undefined} onFocus={() => onSel(k)} onClick={() => onSel(k)}>
            <div className="bi-sh">
              {k > 0 && <span className="bi-grip" {...drag.bind(k, s.title || name)} aria-hidden><GripVertical /></span>}
              <span>{name}</span>
              {k > 0 && <><button type="button" className="bi-ic" onClick={(e) => { e.stopPropagation(); move(k, k - 1); }} disabled={k === 1} aria-label={`Mover para cima: ${name}`}><ArrowUp /></button><button type="button" className="bi-ic" onClick={(e) => { e.stopPropagation(); move(k, k + 1); }} disabled={k === slides.length - 1} aria-label={`Mover para baixo: ${name}`}><ArrowDown /></button></>}
            </div>
            {k === 0 ? <div className="rf-cap"><b>{head?.title}</b>{head?.text && <span>{head.text}</span>}</div> : <>
              <Edit className="mid" value={s.title} label={`Título: ${name}`} placeholder="Título" onSave={(v) => patch(k, { title: v })} />
              <Edit value={s.text} label={`Texto: ${name}`} placeholder="Texto" onSave={(v) => patch(k, { text: v })} />
              <Edit className="note" value={s.visual} label={`O que se vê: ${name}`} placeholder="O que se vê" onSave={(v) => patch(k, { visual: v })} />
            </>}
            {(video || s.voice) && <Edit className="note" value={s.voice} label={`Voz off: ${name}`} placeholder="Voz off" onSave={(v) => patch(k, { voice: v })} />}
          </li>
        );
      })}
      {drag.layer}
    </ol>
  );
}

/** Texto que se edita no próprio sítio; guarda ao sair do campo. */
function Edit({ value, onSave, label, className = "", placeholder = "", required }: { required?: boolean; value: string; onSave: (v: string) => void; label: string; className?: string; placeholder?: string }) {
  const [v, setV] = useState(value);
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setV(value); } }, [value]);
  const ref = useRef<HTMLTextAreaElement>(null);
  // A altura acompanha o texto em todos os navegadores.
  useLayoutEffect(() => { const el = ref.current; if (el) { el.style.height = "0"; el.style.height = `${el.scrollHeight}px`; } }, [v]);
  return <textarea ref={ref} className={`bi-edit ${className}`} rows={1} value={v} placeholder={placeholder} aria-label={label} onChange={(e) => setV(e.target.value)} onBlur={() => { const t = v.trim(); if (!t && required) return setV(value); if (t !== value) { last.current = t; onSave(t); } }} />;
}

/* ---------- Dia e hora ---------- */

function When({ brand, i, r, route, done, now, onSet }: { brand: Brand; i: BsIdea; r: Refine; route: Route; done: BsIdea; now: string; onSet: (p: Partial<Refine>) => void }) {
  const { db } = useStore();
  const [w, setW] = useState(0);
  const slots = useMemo(() => bestSlots(brand.id, db, route.platform, now), [brand.id, db, route.platform, now]);
  const offset = (new Date(`${now}T12:00:00`).getDay() + 6) % 7, days = Array.from({ length: 14 }, (_, k) => addDays(now, k - offset + w * 14));
  const posts = db.posts.filter((p) => p.brand_id === brand.id && p.status !== "Rejeitado");
  const rows: [string, string[]][] = [["Para quem", route.audience ? [route.audience] : NONE], ["Objetivo", done.objective ? [done.objective] : NONE], ["Áudio", i.audio ? [i.audio] : NONE], ["A confirmar com a marca", i.confirm]];
  return (
    <>
      <h2>Quando publicar</h2>
      {slots.length > 0 && (
        <div className="rf-when" role="group" aria-label="Dias sugeridos">
          {slots.map((s) => <button key={s.date} type="button" aria-pressed={r.date === s.date} onClick={() => onSet({ date: s.date, time: s.time })}><b>{dow(s.date)}, {dayMonth(s.date)}, {s.time}</b><span>{s.why}</span></button>)}
        </div>
      )}
      <div className="rf-cal">
        <div className="rf-calh">
          <button type="button" className="bi-ic" onClick={() => setW(w - 1)} disabled={w === 0} aria-label="Semanas anteriores"><ChevronLeft /></button>
          <b>{dayMonth(days[0])} a {dayMonth(days[13])}</b>
          <button type="button" className="bi-ic" onClick={() => setW(w + 1)} disabled={w >= 5} aria-label="Semanas seguintes"><ChevronRight /></button>
          <span className="spacer" />
          <label>Hora <input type="time" className="input" value={r.time ?? ""} onChange={(e) => onSet({ time: e.target.value })} /></label>
        </div>
        <div className="rf-days">
          {days.map((d) => {
            const l = posts.filter((p) => p.date === d);
            return <button key={d} type="button" aria-pressed={r.date === d} disabled={d < now} onClick={() => onSet({ date: d })} aria-label={`${dow(d)}, ${dayMonth(d)}${l.length ? `, ${l.length} ${l.length === 1 ? "publicação" : "publicações"}` : ""}`}><span>{dow(d)} <b>{Number(d.slice(8))}</b></span>{l.slice(0, 2).map((p) => <small key={p.id}>{p.title || "Sem título"}</small>)}{l.length > 2 && <small>mais {l.length - 2}</small>}</button>;
          })}
        </div>
      </div>
      {rows.some(([, v]) => v.length) && <dl className="rf-sum">{rows.filter(([, v]) => v.length).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v.join("; ")}</dd></div>)}</dl>}
    </>
  );
}
