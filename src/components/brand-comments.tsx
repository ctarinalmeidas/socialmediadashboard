"use client";
/**
 * Marca > Público (Cat, 24/12): o que as pessoas escreveram, tal e qual, nas publicações da marca e nas avaliações do Google. Recolhe-se na
 * auditoria e todos os dias; uma marca que ainda não tenha nada recolhido lê-se sozinha uma vez, ao abrir o separador.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Star } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { judgedComments } from "@/lib/feedback-fit-shared";
import { feedbackRows, type FeedbackReply } from "@/lib/feedback-rows";
import { emptyNote, FEEDBACK_KEY, FEEDBACK_RULE, FEEDBACK_SOURCES, type FeedbackSource, type PublicComment, reviewsUrl } from "@/lib/feedback-shared";
import type { Brand } from "@/lib/types";
import { useComments } from "./audience-signals";
import { NetLogo } from "./platform-icon";

const PAGE = 12;
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-PT", { day: "numeric", month: "short", year: "numeric" });
const Stars = ({ n }: { n: number }) => <span className="mk-stars" role="img" aria-label={`${n} de 5 estrelas`}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={i <= n ? "on" : ""} aria-hidden />)}</span>;

function Quote({ c, many }: { c: PublicComment; /** Várias fichas: diz de qual é. */ many: boolean }) {
  const [open, setOpen] = useState(false);
  const long = c.text.length > 260;
  return (
    <li className="mk-say">
      <div className="mk-say-h">
        {c.platform === "Google" ? <b>Google</b> : <><NetLogo name={c.platform} size={14} /> <b>{c.platform}</b></>}
        {c.stars ? <Stars n={c.stars} /> : null}
        <span>{c.date && day(c.date)}</span>
      </div>
      <p>{long && !open ? `${c.text.slice(0, 240).replace(/\s+\S*$/, "")}…` : c.text}</p>
      <div className="mk-say-f">
        {long && <button className="linklike" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Mostrar menos" : "Ler tudo"}</button>}
        {c.post_url && <a href={c.post_url} target="_blank" rel="noreferrer">{c.platform === "Google" ? (many && c.place) || "Ver no Google" : "Ver publicação"} <ArrowUpRight aria-hidden /></a>}
      </div>
    </li>
  );
}

export function BrandComments({ brand, onReading }: { brand: Brand; /** Diz se a primeira recolha ainda está a decorrer. */ onReading?: (on: boolean) => void }) {
  const { db, ready, upsert } = useStore();
  const data = useComments(brand.id);
  const [src, setSrc] = useState<FeedbackSource | "">("");
  const [max, setMax] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const hasPosts = db.competitor_posts.some((p) => p.competitor_id === `self-${brand.id}`);
  // Só depois da auditoria do site e das redes: sem conhecer a marca não se sabe que avaliações lhe dizem respeito.
  const known = !!brand.strat?.auditAt || !!brand.strat?.auditSkip || db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}`).length >= 6;
  const due = isLive && ready && known && (hasPosts || !!brand.links.site) && data?.rule !== FEEDBACK_RULE, waiting = data?.pending?.length ?? 0;
  const keep = (r: FeedbackReply) => { for (const x of feedbackRows(brand.id, r)) void upsert("insights", x); };
  useEffect(() => {
    const k = FEEDBACK_KEY(brand.id);
    if (!ready) return;
    if (!due || sessionStorage.getItem(k)) { if (!busy) onReading?.(false); return; }
    sessionStorage.setItem(k, "1");
    setBusy(true);
    postApi<FeedbackReply>("/api/comments", { brand_id: brand.id })
      .then(keep)
      .catch(() => undefined).finally(() => { setBusy(false); onReading?.(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, due, brand.id]);

  // O que ficou a recolher em segundo plano vai-se buscar de minuto a minuto, com o separador aberto.
  const polls = useRef(0);
  useEffect(() => {
    if (!isLive || !waiting || busy || polls.current >= 20) return;
    const t = setTimeout(() => {
      polls.current++;
      postApi<FeedbackReply>("/api/comments", { brand_id: brand.id, only: true })
        .then(keep).catch(() => undefined);
    }, 45000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, busy, brand.id, data?.fetched_at]);

  // O que não é de clientes da marca fica à parte: não conta nem serve a descrição do público.
  const read = useMemo(() => judgedComments(db.insights, brand), [db.insights, brand]);
  const out = read.filter((c) => c.fit === "fora"), all = read.filter((c) => c.fit !== "fora"), places = data?.places ?? [];
  const counts = FEEDBACK_SOURCES.map((s) => [s, all.filter((c) => c.platform === s).length] as const);
  const active = src;
  const others = active ? out.filter((c) => c.platform === active) : out;
  const list = active ? all.filter((c) => c.platform === active) : all;
  const posts = (s: FeedbackSource) => db.competitor_posts.some((p) => p.competitor_id === `self-${brand.id}` && p.platform === s);
  const note = (s: FeedbackSource) => emptyNote(s, data, { busy, links: brand.links, posts: posts(s) });
  return (
    <section className="mk-card" id="comentarios" aria-busy={busy}>
      <div className="mk-bar-h">
        <div><h2>Comentários e avaliações</h2>{all.length > 0 && <span>{all.length}</span>}</div>
          <div className="mk-pills" role="group" aria-label="Filtrar por origem">
            <button aria-pressed={!active} onClick={() => { setSrc(""); setMax(PAGE); }}>Todos</button>
            {counts.map(([s, n]) => <button key={s} aria-pressed={active === s} onClick={() => { setSrc(s); setMax(PAGE); }}>{s} <span>{n}</span></button>)}
          </div>
      </div>
      {places.length > 0 && (!active || active === "Google") && (
        <ul className="mk-places">
          {places.map((p) => (
            <li key={p.id || p.url}>
              {p.rating != null && <b>{p.rating.toLocaleString("pt-PT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b>}
              <span><a href={p.url} target="_blank" rel="noreferrer">{p.name}</a><small>{[p.count != null && `${p.count.toLocaleString("pt-PT")} avaliações no Google`, p.address].filter(Boolean).join(" · ")}{reviewsUrl(p.id) && <> · <a href={reviewsUrl(p.id)} target="_blank" rel="noreferrer">Ver avaliações</a></>}</small></span>
            </li>
          ))}
        </ul>
      )}
      {list.length > 0 && <ul className="mk-says">{list.slice(0, max).map((c, i) => <Quote key={`${c.platform}${c.date}${i}${c.text.slice(0, 20)}`} c={c} many={places.length > 1} />)}</ul>}
      {active && !list.length && <p className="mk-quiet" role="status">{note(active)}</p>}
      {!active && !all.length && <ul className="mk-notes" role="status">{FEEDBACK_SOURCES.map((s) => <li key={s}><b>{s}</b><span>{note(s)}</span></li>)}</ul>}
      {list.length > max && <button className="btn mk-more-b" onClick={() => setMax(max + PAGE)}>Mostrar mais {Math.min(PAGE, list.length - max)}</button>}
      {others.length > 0 && (
        <details className="mk-out">
          <summary>Sem relação com os clientes da marca <span>{others.length}</span></summary>
          <p className="mk-quiet mk-small">Não contam para a descrição do público.</p>
          <ul className="mk-says">{others.map((c, i) => <Quote key={`${c.platform}${c.date}${i}`} c={c} many={places.length > 1} />)}</ul>
        </details>
      )}
    </section>
  );
}
