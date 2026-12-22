"use client";
/**
 * Página Brainstorm (plano aprovado pela Cat a 22/12). Em cima os insights escolhidos, somados; por baixo as sugestões e um só campo
 * para escrever ou colar; depois as ideias, agrupadas por quantos insights combinam. Cada ideia abre a ficha completa.
 * Pedidos dela: nada de painéis de memória nem de adequação à marca no ecrã (são regras de `brainstorm-shared.ts`), linguagem profissional.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BarChart3, Bookmark, CalendarPlus, ChevronLeft, Copy, ImagePlus, Link2, PenLine, RefreshCw, TrendingUp, Users, X, type LucideIcon } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { today, uid } from "@/lib/format";
import { resizeImage } from "@/lib/backend";
import { findIdea, usedBy } from "@/lib/idea-bank";
import {
  addBatch, buildAsk, defaultPoints, finish, fitSections, ideasFor, imagePool, MAX_POINTS, missing, noteOfIdea, pointId, pointsFor, postOfIdea, SHOWN_IMAGES, sizeOf, spreadPoints, TAG_LABEL, tidy, withImages,
  type BrainstormAsk, type BrainstormData, type BsIdea, type Point, type PointSource, type RawIdea, type TagOrigin,
} from "@/lib/brainstorm-shared";
import { useBrainstorm } from "@/lib/use-brainstorm";
import { creativeKind, frameName } from "@/lib/posts";
import type { Brand } from "@/lib/types";
import { ToolStatus } from "./tool-ui";
import { useIdeaBank } from "./save-idea";
import { Media } from "./ui";

const ICON: Record<PointSource, LucideIcon> = { "Analítica": BarChart3, "Tendências": TrendingUp, "Concorrentes": Users, "Banco de ideias": Bookmark, "Necessidade da marca": PenLine, "Texto ou link": Link2 };
const EV_ICON: Record<string, LucideIcon> = { "Analítica": BarChart3, "Auditoria": BarChart3, "Tendências": TrendingUp, "Concorrentes": Users, "Público": Users };
const TAG_ICON: Record<TagOrigin, LucideIcon> = { marca: BarChart3, nicho: TrendingUp, concorrentes: Users };
const GROUP = ["", "A partir de um insight", "Combinam dois insights", "Combinam três insights", "Combinam quatro insights"];
const CHIPS = 6;
type Read = { title: string; note: string; detail: string; img: string; ok: boolean };
/** Pedidos em curso, por marca: continuam quando se sai da página, e ao voltar o estado é o verdadeiro. */
const running = new Set<string>(), watchers = new Set<() => void>();
const setRunning = (id: string, on: boolean) => { if (on) running.add(id); else running.delete(id); watchers.forEach((f) => f()); };
const watch = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
/** Pedidos seguidos, no máximo, para cada secção chegar às quatro ideias. */
const ROUNDS = 3;
/** Só para testes visuais locais: respostas injetadas no navegador, com a mesma validação das reais. */
type Mock = (ask: BrainstormAsk) => { ideas: RawIdea[] };
const mockOf = () => (isLive || typeof window === "undefined" ? undefined : (window as unknown as { __smdTool?: Record<string, Mock> }).__smdTool?.brainstorm);
const when = (d: string) => new Date(d).toLocaleString("pt-PT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function BrainstormPage({ brand }: { brand: Brand }) {
  const { db, toast, upload } = useStore();
  const { data, save } = useBrainstorm(brand);
  const params = useSearchParams();
  const now = today();
  const auto = useMemo(() => pointsFor(brand, db, now), [brand, db.posts, db.competitor_posts, db.competitors, db.insights, db.ideas, db.stats, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected = data.selected ?? defaultPoints(auto);
  const rest = useMemo(() => {
    const on = new Set(selected.map((p) => p.id));
    const seen = new Set<string>();
    return [...data.inputs, ...spreadPoints(auto)].filter((p) => !on.has(p.id) && !seen.has(p.id) && seen.add(p.id));
  }, [auto, data.inputs, selected]);
  const [all, setAll] = useState(false);
  const [text, setText] = useState("");
  const [reading, setReading] = useState(false);
  const [end, setEnd] = useState({ error: "", setup: false });
  const busy = useSyncExternalStore(watch, () => running.has(brand.id), () => false);
  const t = { busy, ...end };
  const touched = useRef(false);
  const file = useRef<HTMLInputElement>(null);
  const shown = ideasFor(data, selected);
  const covered = shown.some((i) => i.points.length === selected.length);
  const full = !missing(shown, selected.length).some(Boolean);
  const open = data.ideas.find((i) => i.id === params.get("ideia"));

  const choose = (l: Point[]) => { touched.current = true; save((d) => ({ ...d, selected: l })); };
  const add = (p: Point) => {
    if (selected.length >= MAX_POINTS) return toast(`Até ${MAX_POINTS} insights de cada vez. Retire um para juntar este.`);
    choose([...selected, p]);
  };
  const addOwn = (p: Point) => {
    const full = selected.length >= MAX_POINTS;
    touched.current = true;
    save((d) => ({ ...d, inputs: [p, ...d.inputs.filter((x) => x.id !== p.id)].slice(0, 24), selected: full ? selected : [...selected.filter((x) => x.id !== p.id), p] }));
    if (full) toast(`Já há ${MAX_POINTS} insights escolhidos. Este ficou nas sugestões.`);
  };

  /** Com as secções completas, troca as ideias todas; com alguma por completar, só pede as que faltam. */
  const generate = async () => {
    const points = selected, mock = mockOf();
    if (running.has(brand.id) || !points.length) return;
    if (!isLive && !mock) return setEnd({ error: "", setup: true });
    setRunning(brand.id, true);
    setEnd({ error: "", setup: false });
    let cur: BrainstormData = { ...data, selected: data.selected ?? points }, fill = !full;
    try {
      for (let k = 0; k < ROUNDS; k++) {
        const have = fill ? ideasFor(cur, points) : [];
        const need = missing(have, points.length);
        if (!need.some(Boolean)) break;
        const ask = buildAsk(brand, db, points, cur, now, need);
        const got = mock
          ? fitSections(mock(ask).ideas.map((x) => finish(tidy(x, ask), ask, uid("bi_"), new Date().toISOString())), (i) => i.points.length, need)
          : (await postApi<{ ideas: BsIdea[] }>("/api/brainstorm", { action: "ideias", ask })).ideas;
        if (!got.length) break;
        const batch = withImages(got, imagePool(brand, db, now), have), add = fill;
        cur = addBatch(cur, batch, points, add);
        save((d) => addBatch({ ...d, selected: d.selected ?? points }, batch, points, add));
        fill = true;
      }
      if (missing(ideasFor(cur, points), points.length).some(Boolean)) setEnd({ error: "Algumas secções ainda têm menos de quatro ideias. Use “Completar ideias” para pedir as que faltam.", setup: false });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      const setup = /GEMINI_API_KEY|ANTHROPIC_API_KEY/.test(msg);
      setEnd({ error: setup ? "" : msg || "Não foi possível gerar as ideias.", setup });
    } finally { setRunning(brand.id, false); }
  };

  // Ao abrir a página e depois de dispensar uma ideia, as secções completam-se sozinhas (um pedido por situação e por sessão).
  // Enquanto se escolhem insights não: aí é a pessoa que decide quando gerar.
  const away = data.ideas.filter((i) => i.state === "dispensada").length;
  const refill = !open && !full && (covered || (!data.ideas.length && selected.length >= 2)) && (isLive || !!mockOf());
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
    if (!url) return addOwn({ id: pointId("Necessidade da marca", v), source: "Necessidade da marca", title: v, note: "Indicada pela equipa", detail: `Pedido da equipa: ${v}`, own: true });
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
      // Reduzida antes de guardar: chega para inspiração e o modelo consegue lê-la.
      const small = await (await fetch(await resizeImage(f))).blob();
      const url = await upload(new File([small], `${f.name.replace(/\.\w+$/, "")}.jpg`, { type: small.type || "image/jpeg" }), `brands/${brand.id}/brainstorm`);
      await read("imagem", url, { id: `img-${uid()}`, source: "Texto ou link", title: "Imagem de referência", note: "Imagem adicionada", detail: "Imagem de inspiração escolhida pela equipa.", img: url, own: true });
    } catch { /* a loja já avisou */ } finally { setReading(false); if (file.current) file.current.value = ""; }
  };

  if (open) return <Detail key={open.id} brand={brand} i={open} save={save} />;

  const groups = [4, 3, 2, 1].map((n) => ({ n, list: shown.filter((i) => i.points.length === n) })).filter((g) => g.list.length);
  const run = (
    <button className={`btn${full ? "" : " primary"}`} onClick={generate} disabled={t.busy || reading || !selected.length}>
      <RefreshCw className={t.busy ? "spin" : ""} /> {full ? "Atualizar ideias" : covered ? "Completar ideias" : "Gerar ideias"}
    </button>
  );
  return (
    <div className="bs">
      <div className="page-head"><h1>Brainstorm</h1></div>

      <section aria-label="Insights escolhidos">
        {selected.length ? (
          <div className="bs-sum">
            {selected.map((p) => <PointCard key={p.id} p={p} onRemove={() => choose(selected.filter((x) => x.id !== p.id))} />)}
          </div>
        ) : <p className="bs-none">{auto.length ? "Escolha um ou mais insights para combinar." : "Os insights aparecem depois da primeira recolha de dados da marca. Entretanto, pode escrever uma necessidade ou colar um link."}</p>}
        {rest.length > 0 && (
          <div className="bs-chips">
            <span className="muted">Adicionar insights</span>
            {(all ? rest : rest.slice(0, CHIPS)).map((p) => { const I = ICON[p.source]; return <button key={p.id} type="button" className="bs-chip" title={`${p.source} · ${p.note}`} onClick={() => add(p)}><I aria-hidden /><span>{p.title}</span></button>; })}
            {rest.length > CHIPS && <button type="button" className="bs-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Ver menos" : `Ver mais ${rest.length - CHIPS}`}</button>}
          </div>
        )}
        <form className="bs-ask" onSubmit={submit}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Escrever uma ideia, uma necessidade ou colar um link" aria-label="Escrever uma ideia, uma necessidade ou colar um link" />
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => pickImage(e.target.files?.[0])} />
          <button type="button" className="bs-img" onClick={() => file.current?.click()} disabled={reading} aria-label="Adicionar uma imagem de referência" title="Adicionar imagem"><ImagePlus /></button>
          <button className="btn primary" disabled={reading || !text.trim()}>Adicionar</button>
        </form>
        {reading && <p className="tool-busy small" role="status"><span className="tool-dot" aria-hidden />A ler a referência.</p>}
      </section>

      <section className="bs-ideas" aria-label="Ideias" aria-busy={t.busy}>
        <ToolStatus t={t} busyText="A cruzar os insights com os dados da marca. Demora alguns minutos; pode continuar noutra página do painel." />
        {!groups.length && <div className="bs-gh"><h2>Ideias</h2><span className="spacer" />{run}</div>}
        {!groups.length && !t.busy && selected.length > 0 && <p className="bs-none">Ainda não há ideias com esta combinação.</p>}
        {groups.map((g, k) => (
          <div key={g.n} className="bs-group">
            <div className="bs-gh"><h2>{GROUP[g.n]} <span>{g.list.length}</span></h2><span className="spacer" />{k === 0 && <>{data.at && <span className="small muted">{when(data.at)}</span>}{run}</>}</div>
            <div className="bs-grid">{g.list.map((i) => <IdeaCard key={i.id} i={i} />)}</div>
          </div>
        ))}
      </section>
    </div>
  );
}

function PointCard({ p, onRemove }: { p: Point; onRemove: () => void }) {
  const I = ICON[p.source];
  const body = <><span className="bs-src"><I aria-hidden /> {p.source}</span><b>{p.title}</b><small>{p.note}</small></>;
  return (
    <article className="bs-pt">
      {p.img ? <Media url={p.img} seed={p.id} className="bs-pt-img" /> : <span className="bs-pt-img ic" aria-hidden><I /></span>}
      {p.href ? <Link href={p.href} className="bs-pt-t">{body}</Link> : p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="bs-pt-t">{body}</a> : <div className="bs-pt-t">{body}</div>}
      <button type="button" className="bs-x" onClick={onRemove} aria-label={`Retirar: ${p.title}`}><X /></button>
    </article>
  );
}

/** O dado mais forte da ideia, para o cartão. */
const reason = (i: BsIdea) => i.evidence[0] ?? i.points.filter((p) => p.source !== "Necessidade da marca" && p.source !== "Texto ou link").map((p) => ({ source: p.source as string, label: p.note }))[0];

function IdeaCard({ i }: { i: BsIdea }) {
  const r = reason(i), I = r ? EV_ICON[r.source] ?? BarChart3 : null;
  return (
    <Link href={`/brainstorm?ideia=${i.id}`} className="bs-card">
      {i.images[0] ? <Media url={i.images[0].url} seed={i.id} className="bs-cover" /> : <span className="bs-cover q">{i.slides[0]?.title || i.title}</span>}
      <span className="bs-card-t">
        <b>{i.title}</b>
        <span>{i.format}{i.state === "usada" ? " · No calendário" : i.state === "guardada" ? " · Guardada" : ""}</span>
        {r && I && <span className="bs-why"><I aria-hidden /> {r.label}</span>}
      </span>
    </Link>
  );
}

const partLabel = (i: BsIdea, k: number) => {
  const kind = creativeKind(i.format), n = i.slides.length;
  if (kind === "image") return "Texto e imagem";
  const name = kind === "video" ? "Plano" : frameName(i.format);
  return `${name} ${k + 1}${i.slides[k].time ? ` · ${i.slides[k].time}` : kind === "carousel" && k === 0 ? " · Capa" : kind === "carousel" && k === n - 1 ? " · Fecho" : ""}`;
};

function Detail({ brand, i, save }: { brand: Brand; i: BsIdea; save: ReturnType<typeof useBrainstorm>["save"] }) {
  const { db, upsert, toast } = useStore();
  const router = useRouter();
  const bank = useIdeaBank(brand);
  const draft = { title: i.title, page: "Brainstorm" as const, section: "Ideias", href: `/brainstorm?ideia=${i.id}`, why: noteOfIdea(i), pillar: i.pillar, format: i.format };
  const saved = !!bank.savedAs(draft);
  const post = i.post ? db.posts.find((p) => p.id === i.post) : undefined;
  const size = sizeOf(i.platform, i.format);
  const patch = (p: Partial<BsIdea>) => save((d) => ({ ...d, ideas: d.ideas.map((x) => (x.id === i.id ? { ...x, ...p } : x)) }));

  const keep = () => { if (saved) { bank.undo(draft); if (i.state === "guardada") patch({ state: undefined }); } else { bank.save(draft); if (i.state !== "usada") patch({ state: "guardada" }); } };
  const toCalendar = async () => {
    const p = postOfIdea(i, brand.id, uid("p_"), uid);
    await upsert("posts", p);
    const at = new Date().toISOString();
    const old = findIdea(db.ideas, brand.id, i.title);
    // Fica no banco como usada, ligada à publicação: apagar a publicação volta a deixá-la por usar.
    await upsert("ideas", usedBy(old ?? { id: uid("i_"), brand_id: brand.id, title: i.title, source: "Brainstorm", pillar: i.pillar, format: i.format, link: "", notes: draft.why, used: false, created_at: at, stage: "ideia", signal: "", score: { from: [{ page: "Brainstorm", section: draft.section, href: draft.href, why: draft.why, url: "", at }] } }, p.id));
    patch({ state: "usada", post: p.id });
    toast("A ideia passou a publicação. Falta escolher a data.");
    router.push(`/publicacao/${p.id}?editar=1`);
  };
  const dismiss = () => { patch({ state: "dispensada" }); toast("Ideia dispensada. Não volta a ser proposta."); router.replace("/brainstorm"); };
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); toast("Copiado."); } catch { toast("Não foi possível copiar."); } };
  /** A imagem trocada vai para o fim da lista: pode voltar depois de se verem as outras. */
  const swap = (k: number) => { const l = [...i.images], [out] = l.splice(k, 1), [next] = l.splice(SHOWN_IMAGES - 1, 1); if (next) { l.splice(k, 0, next); patch({ images: [...l, out] }); } };

  const origins = (Object.keys(TAG_LABEL) as TagOrigin[]).map((o) => ({ o, list: i.tags.filter((t) => t.from === o) })).filter((x) => x.list.length);
  return (
    <div className="bs">
      <Link href="/brainstorm" className="bs-back"><ChevronLeft aria-hidden /> Todas as ideias</Link>
      <header className="bs-dh">
        <div><span className="muted">{i.format}{i.pillar ? ` · ${i.pillar}` : ""}</span><h1>{i.title}</h1></div>
        <div className="bs-acts">
          {!post && i.state !== "dispensada" && <button className="btn ghost" onClick={dismiss}>Dispensar</button>}
          {post ? <Link className="btn primary" href={`/publicacao/${post.id}`}>Abrir publicação</Link> : <button className="btn primary" onClick={toCalendar}><CalendarPlus /> Adicionar ao calendário</button>}
          <button type="button" className="bs-save" aria-pressed={saved} onClick={keep} aria-label={saved ? "Retirar do banco de ideias" : "Guardar no banco de ideias"} title={saved ? "Retirar do banco de ideias" : "Guardar no banco de ideias"}><Bookmark fill={saved ? "currentColor" : "none"} /></button>
        </div>
      </header>
      <div className="bs-cols">
        <section className="card bs-pn" aria-labelledby="bs-brief">
          <h2 id="bs-brief">Briefing para o designer</h2>
          <p className="bs-lead">{i.brief}</p>
          <dl className="bs-facts">
            <div><dt>Formato</dt><dd>{i.format}</dd></div>
            {size && <div><dt>{i.platform}</dt><dd>{size.ratio}, {size.px}</dd></div>}
            {i.audio && <div><dt>Áudio</dt><dd>{i.audio}</dd></div>}
            {i.objective && <div className="w"><dt>Objetivo</dt><dd>{i.objective}</dd></div>}
          </dl>
          <ol className="bs-slides">
            {i.slides.map((s, k) => (
              <li key={k}>
                <span className="muted">{partLabel(i, k)}</span>
                {s.title && <b>{s.title}</b>}
                {s.text && <p>{s.text}</p>}
                {s.voice && <p>Voz off: {s.voice}</p>}
                {s.visual && <p className="muted">{s.visual}</p>}
              </li>
            ))}
          </ol>
          {i.confirm.length > 0 && <div className="bs-conf"><h2>A confirmar com a marca</h2><ul>{i.confirm.map((c) => <li key={c}>{c}</li>)}</ul></div>}
          {i.images.length > 0 && (
            <div className="bs-insp">
              <h2>Imagens de inspiração</h2>
              <div>
                {i.images.slice(0, SHOWN_IMAGES).map((m, k) => (
                  <figure key={m.url}>
                    <div className="bs-fig">
                      <Media url={m.url} seed={m.url} className="bs-insp-img" />
                      {i.images.length > SHOWN_IMAGES && <button type="button" onClick={() => swap(k)} aria-label={`Substituir a imagem de ${m.who}`} title="Substituir"><RefreshCw /></button>}
                    </div>
                    <figcaption>{m.link ? <a href={m.link} target="_blank" rel="noreferrer">{m.who}</a> : <b>{m.who}</b>}<span>{m.note}</span></figcaption>
                  </figure>
                ))}
              </div>
            </div>
          )}
        </section>
        <div className="bs-side">
          <section className="card bs-pn" aria-labelledby="bs-copy">
            <div className="bs-ph"><h2 id="bs-copy">Copy</h2><button type="button" className="bs-copy" onClick={() => copy([i.caption, i.tags.map((t) => t.tag).join(" ")].filter(Boolean).join("\n\n"))} aria-label="Copiar a legenda e as hashtags" title="Copiar"><Copy /></button></div>
            <p className="bs-cap">{i.caption}</p>
          </section>
          {origins.length > 0 && (
            <section className="card bs-pn" aria-labelledby="bs-tags">
              <h2 id="bs-tags">Hashtags</h2>
              {origins.map(({ o, list }) => { const I = TAG_ICON[o]; return <div key={o} className="bs-tag"><span className="muted"><I aria-hidden /> {TAG_LABEL[o]}</span><p>{list.map((t) => t.tag).join(" ")}</p></div>; })}
            </section>
          )}
          <section className="card bs-pn" aria-labelledby="bs-why">
            <h2 id="bs-why">Fundamentação</h2>
            <ul className="bs-ev">
              {i.points.map((p) => { const I = ICON[p.source]; return <li key={p.id}><I aria-hidden /><span>{p.href ? <Link href={p.href}>{p.title}</Link> : p.url ? <a href={p.url} target="_blank" rel="noreferrer">{p.title}</a> : p.title}<small>{p.note}</small></span></li>; })}
              {i.evidence.map((e) => { const I = EV_ICON[e.source] ?? BarChart3; return <li key={e.label}><I aria-hidden /><span>{e.href ? <Link href={e.href}>{e.label}</Link> : e.label}<small>{e.source}</small></span></li>; })}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
