"use client";
/**
 * Marca > Público (Cat, 24/12): o que as pessoas escreveram, tal e qual, nas publicações da marca e nas avaliações do Google. Recolhe-se na
 * auditoria e todos os dias; uma marca que ainda não tenha nada recolhido lê-se sozinha uma vez, ao abrir o separador.
 */
import { useEffect, useState } from "react";
import { ArrowUpRight, Star } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { COMMENTS_ID, FEEDBACK_SOURCES, type CommentsData, type FeedbackSource, type PublicComment, reviewsUrl } from "@/lib/feedback-shared";
import type { Brand, BrandLinks } from "@/lib/types";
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
  const due = isLive && ready && (hasPosts || !!brand.links.site) && (!data?.fullAt || !data.linkAt);
  useEffect(() => {
    const k = `smd-comentarios-${brand.id}`;
    if (!ready) return;
    if (!due || sessionStorage.getItem(k)) { if (!busy) onReading?.(false); return; }
    sessionStorage.setItem(k, "1");
    setBusy(true);
    postApi<CommentsData & { links?: BrandLinks }>("/api/comments", { brand_id: brand.id })
      .then(({ links: _links, ...r }) => upsert("insights", { id: COMMENTS_ID(brand.id), brand_id: brand.id, kind: "comments", data: r as unknown as never, sources: [], created_at: r.fetched_at }))
      .catch(() => undefined).finally(() => { setBusy(false); onReading?.(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, due, brand.id]);

  const all = data?.comments ?? [], places = data?.places ?? [];
  const counts = FEEDBACK_SOURCES.map((s) => [s, all.filter((c) => c.platform === s).length] as const).filter(([, n]) => n);
  const active = counts.some(([s]) => s === src) ? src : "";
  const list = active ? all.filter((c) => c.platform === active) : all;
  const missing = !busy && !!data?.googleAt && !places.length;
  return (
    <section className="mk-card" id="comentarios" aria-busy={busy}>
      <div className="mk-bar-h">
        <div><h2>Comentários e avaliações</h2>{all.length > 0 && <span>{all.length}</span>}</div>
        {counts.length > 1 && (
          <div className="mk-pills" role="group" aria-label="Filtrar por origem">
            <button aria-pressed={!active} onClick={() => { setSrc(""); setMax(PAGE); }}>Todos</button>
            {counts.map(([s, n]) => <button key={s} aria-pressed={active === s} onClick={() => { setSrc(s); setMax(PAGE); }}>{s} <span>{n}</span></button>)}
          </div>
        )}
      </div>
      {places.length > 0 && (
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
      {!all.length && <p className="mk-quiet" role="status">{busy ? "A recolher os comentários das redes e as avaliações do Google." : data ? "Não foram encontrados comentários com texto nas publicações recolhidas." : "Os comentários recolhem-se na auditoria."}</p>}
      {missing && <p className="mk-quiet">Não foi encontrada uma ficha confirmada da marca no Google Maps.</p>}
      {list.length > max && <button className="btn mk-more-b" onClick={() => setMax(max + PAGE)}>Mostrar mais {Math.min(PAGE, list.length - max)}</button>}
    </section>
  );
}
