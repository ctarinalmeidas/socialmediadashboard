"use client";
/**
 * Marca > Publicações (Cat, 24/12): as publicações reais da marca recolhidas na auditoria, com a imagem, o texto escrito na peça e a legenda
 * completa, sem alterações. Cada texto de peça foi lido duas vezes; o que não coincidiu fica "Por confirmar" e corrige-se aqui.
 */
import { useMemo, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Copy, Pencil, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { cutCaption, voiceData, voicePosts, VOICE_ID, type VoiceData } from "@/lib/voice-shared";
import { FORMAT_PT } from "@/lib/competitive";
import type { Brand, CompetitorPost } from "@/lib/types";
import { NetLogo } from "./platform-icon";
import { PieceCopy } from "./piece-copy";
import { Media, Modal, useCopy } from "./ui";

const PAGE = 24;
const ALL = "Todas", DOUBT = "Por confirmar";
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-PT", { day: "numeric", month: "short", year: "numeric" });
const typeOf = (p: CompetitorPost) => (p.platform === "TikTok" ? "Vídeo" : FORMAT_PT[p.media_type] ?? p.media_type);

/** O estado do texto da peça, em palavras. */
function coverState(p: CompetitorPost, d: VoiceData | undefined): { text: string; note: string; doubt?: boolean } {
  const text = d?.covers[p.id] ?? "", check = d?.checks?.[p.id];
  if (check === "duvida") return { text, note: "Por confirmar: as leituras não coincidiram", doubt: true };
  if (check === "equipa") return { text, note: "Corrigido pela equipa" };
  if (check === "ok") return { text, note: text ? "Confirmado em leituras separadas" : "Peça sem texto" };
  if (text) return { text, note: "Lido uma vez; confirma-se na próxima auditoria" };
  return { text: "", note: !p.media_url || d?.closed?.[p.id] ? "A imagem não abriu" : "Lê-se na próxima auditoria" };
}

export function BrandPosts({ brand, busy }: { brand: Brand; /** Auditoria em curso: as correções esperam, para não se perderem. */ busy: boolean }) {
  const { db, upsert, toast } = useStore();
  const posts = useMemo(() => voicePosts(db.competitor_posts, brand.id), [db.competitor_posts, brand.id]);
  const row = db.insights.find((i) => i.id === VOICE_ID(brand.id)), data = voiceData(db.insights, brand.id);
  const [show, setShow] = useState(ALL);
  const [max, setMax] = useState(PAGE);
  const [open, setOpen] = useState("");
  const doubts = posts.filter((p) => data?.checks?.[p.id] === "duvida").length;
  const nets = [...new Set(posts.map((p) => p.platform))];
  const filters: [string, number][] = [[ALL, posts.length], ...(nets.length > 1 ? nets.map((n): [string, number] => [n, posts.filter((p) => p.platform === n).length]) : []), ...(doubts ? [[DOUBT, doubts] as [string, number]] : [])];
  const active = filters.some(([f]) => f === show) ? show : ALL;
  const list = posts.filter((p) => active === ALL || (active === DOUBT ? data?.checks?.[p.id] === "duvida" : p.platform === active));
  const at = posts.findIndex((p) => p.id === open);
  const inList = list.findIndex((p) => p.id === open);

  const fix = async (id: string, text: string) => {
    const next: VoiceData = { ...(data ?? { covers: {} }), covers: { ...data?.covers, [id]: text.trim() }, checks: { ...data?.checks, [id]: "equipa" } };
    await upsert("insights", { id: VOICE_ID(brand.id), brand_id: brand.id, kind: "voice", sources: row?.sources ?? [], created_at: row?.created_at ?? new Date().toISOString(), data: next as unknown as never });
    toast("Texto da peça guardado.");
  };

  if (!posts.length) return <div className="mk-none"><h2>Sem publicações recolhidas</h2><p>A auditoria recolhe as publicações públicas da marca a partir dos links das redes.</p></div>;
  const last = posts[posts.length - 1];
  return (
    <div className="mk-stack">
      <div className="mk-bar-h">
        <div>
          <h2>{posts.length} publicações</h2>
          <span>{day(last.posted_at)} a {day(posts[0].posted_at)}</span>
        </div>
        {filters.length > 1 && (
          <div className="mk-pills" role="group" aria-label="Filtrar publicações">
            {filters.map(([f, n]) => <button key={f} aria-pressed={active === f} onClick={() => { setShow(f); setMax(PAGE); }}>{f} <span>{n}</span></button>)}
          </div>
        )}
      </div>
      <div className="mk-posts">
        {list.slice(0, max).map((p) => {
          const c = coverState(p, data);
          return (
            <button key={p.id} className="mk-post" onClick={() => setOpen(p.id)} aria-label={`Abrir a publicação de ${day(p.posted_at)} no ${p.platform}`}>
              <Media url={p.media_url} seed={p.id} className="mk-post-im" />
              <span className="mk-post-m"><NetLogo name={p.platform} size={14} /> {day(p.posted_at)}{c.doubt && <i>Por confirmar</i>}</span>
              {c.text && <PieceCopy brand={brand} text={c.text} />}
              {p.caption.trim() && <span className="mk-post-c">{p.caption}</span>}
            </button>
          );
        })}
      </div>
      {list.length > max && <button className="btn mk-more-b" onClick={() => setMax(max + PAGE)}>Mostrar mais {Math.min(PAGE, list.length - max)}</button>}
      {at >= 0 && (
        <Modal onClose={() => setOpen("")}>
          <Detail key={open} p={posts[at]} d={data} busy={busy} onFix={fix} onClose={() => setOpen("")}
            prev={inList > 0 ? () => setOpen(list[inList - 1].id) : undefined} next={inList >= 0 && inList < list.length - 1 ? () => setOpen(list[inList + 1].id) : undefined} />
        </Modal>
      )}
    </div>
  );
}

function Detail({ p, d, busy, onFix, onClose, prev, next }: { p: CompetitorPost; d: VoiceData | undefined; busy: boolean; onFix: (id: string, text: string) => Promise<void>; onClose: () => void; prev?: () => void; next?: () => void }) {
  const copy = useCopy();
  const c = coverState(p, d);
  const [edit, setEdit] = useState<string | null>(null);
  const nums = ([["gostos", p.likes], ["comentários", p.comments], ["partilhas", p.shares], ["visualizações", p.views]] as [string, number | null][]).filter((x): x is [string, number] => x[1] != null);
  return (
    <div className="mk-det">
      <Media url={p.media_url} seed={p.id} className="mk-det-im" />
      <div className="mk-det-b">
        <header>
          <span><NetLogo name={p.platform} size={16} /> {typeOf(p)}, {day(p.posted_at)}</span>
          <button className="btn ghost icon-btn" onClick={prev} disabled={!prev} aria-label="Publicação anterior"><ChevronLeft /></button>
          <button className="btn ghost icon-btn" onClick={next} disabled={!next} aria-label="Publicação seguinte"><ChevronRight /></button>
          <button className="btn ghost icon-btn" onClick={onClose} aria-label="Fechar"><X /></button>
        </header>
        <section>
          <div className="mk-det-h"><h3>Texto da peça</h3>{edit === null && !busy && <button className="btn ghost sm" onClick={() => setEdit(c.text)}><Pencil /> Corrigir</button>}</div>
          {edit === null ? (
            <>
              {c.text && <p className="mk-cover">{c.text}</p>}
              <small className={c.doubt ? "doubt" : ""}>{c.note}</small>
            </>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void onFix(p.id, edit); setEdit(null); }}>
              <textarea className="input" autoFocus rows={4} value={edit} onChange={(e) => setEdit(e.target.value)} aria-label="Texto da peça" />
              <div className="row" style={{ gap: 8 }}><button className="btn primary sm">Guardar texto</button><button type="button" className="btn ghost sm" onClick={() => setEdit(null)}>Cancelar</button></div>
            </form>
          )}
        </section>
        <section>
          <div className="mk-det-h"><h3>Legenda</h3>{p.caption.trim() && <button className="btn ghost sm" onClick={() => void copy(p.caption)}><Copy /> Copiar</button>}</div>
          {p.caption.trim() ? <p className="mk-cap">{p.caption}</p> : <small>Sem legenda</small>}
          {cutCaption(p.caption) && <small className="doubt">A rede entregou a legenda cortada. Não serve de referência ao tom.</small>}
        </section>
        <footer>
          {nums.map(([l, n]) => <span key={l}><b>{n.toLocaleString("pt-PT")}</b> {l}</span>)}
          {p.url && <a href={p.url} target="_blank" rel="noreferrer">Ver no {p.platform} <ArrowUpRight /></a>}
        </footer>
      </div>
    </div>
  );
}
