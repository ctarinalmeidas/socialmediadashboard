"use client";
/**
 * Tendências do NICHO da marca (regra igual para todas as marcas, a partir das palavras-chave): palavras-chave numa só secção
 * (Instagram, TikTok, anúncios e pesquisas do Google), Google Trends, tendências para a marca, TikTok e Instagram do nicho
 * em português e anúncios (dos concorrentes ou, sem eles, por palavra-chave). Nunca a própria marca nem temas gerais.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { Bookmark, Search } from "lucide-react";
import { useStore } from "@/lib/store";
import { uid } from "@/lib/format";
import { isLive } from "@/lib/api-client";
import { useRadar } from "@/lib/use-radar";
import { tagInteractions, type KwNet, type RadarIdea, type RadarData } from "@/lib/radar-shared";
import type { Brand } from "@/lib/types";
import { PlatformIcon } from "./platform-icon";
import { Media } from "./ui";
import { Trends } from "./estrategia/trends";
import { SourcesBars } from "./sources-status";

const fmt = (v: number | null | undefined) => {
  if (v == null) return "";
  if (v >= 1e6) return `${(v / 1e6).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} M`;
  if (v >= 1e4) return `${Math.round(v / 1e3).toLocaleString("pt-PT")} mil`;
  return Math.round(v).toLocaleString("pt-PT");
};
const COUNTRY: Record<string, string> = { PT: "Portugal", ES: "Espanha", BR: "Brasil", FR: "França", GB: "Reino Unido", US: "Estados Unidos" };
const SOURCE_ICON: Record<RadarIdea["source"], string> = { TikTok: "TikTok", Instagram: "Instagram", Google: "Site", "Anúncios": "Facebook" };
const day = (d: string) => { const t = new Date(d); return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("pt-PT", { day: "numeric", month: "short" }); };

function useSaveIdea(brand: Brand) {
  const { upsert, toast } = useStore();
  return (title: string, notes: string, format = "", link = "") => {
    upsert("ideas", { id: uid("i_"), brand_id: brand.id, title, source: "Tendência", pillar: "", format, link, notes, used: false, created_at: new Date().toISOString() });
    toast("Guardada no banco de ideias do calendário.");
  };
}

function IdeaCard({ i, brand }: { i: RadarIdea; brand: Brand }) {
  const save = useSaveIdea(brand);
  return (
    <article className="rd-idea">
      <div className="rd-idea-src">{i.source === "Google" ? <Search size={13} aria-hidden /> : <PlatformIcon name={SOURCE_ICON[i.source]} size={13} />}<span>{i.source}</span><b>{i.trend}</b></div>
      <p className="rd-idea-text">{i.idea}</p>
      <p className="rd-idea-why">{i.why}</p>
      <div className="rd-idea-foot">
        {i.format && <span className="chip">{i.format}</span>}
        <span className="spacer" />
        <button className="btn primary sm" onClick={() => save(i.idea, `Tendência: ${i.trend} (${i.source}). ${i.why}`, i.format)}><Bookmark aria-hidden /> Guardar ideia</button>
      </div>
    </article>
  );
}

const when = (d?: string) => { if (!d) return ""; const t = new Date(d); return Number.isNaN(t.getTime()) ? "" : t.toLocaleString("pt-PT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };

function Status({ busy, err, data }: { busy: boolean; err: string; data?: RadarData }) {
  return (
    <div className="tr-status" role="status">
      <span className={`tr-dot${busy ? " busy" : ""}`} aria-hidden />
      <span className="tiny muted">{busy ? "A atualizar as tendências de hoje." : err ? err : data ? `Atualizado a ${when(data.fetched_at)}. Atualização automática todos os dias.` : isLive ? "As tendências aparecem depois da primeira recolha." : "Disponível com o painel ligado."}</span>
      <span className="spacer" />
      <SourcesBars />
    </div>
  );
}

/** Um número grande com a rede e o que mede. Sem dado, fica o traço. */
function Stat({ net, value, label, href }: { net: string; value: string; label: string; href?: string }) {
  const body = (
    <>
      <span className="tr-stat-net">{net === "Google" ? <Search size={13} aria-hidden /> : <PlatformIcon name={net} size={13} />} {net}</span>
      <b className={`tr-stat-v${value ? "" : " none"}`}>{value || "Sem dados"}</b>
      <span className="tr-stat-l">{label}</span>
    </>
  );
  return href ? <a className="tr-stat" href={href} target="_blank" rel="noreferrer">{body}</a> : <div className="tr-stat">{body}</div>;
}

/** Palavras-chave do nicho numa só secção: escolhe-se a palavra e vê-se o que existe em cada rede e o que se pesquisa no Google. */
function NicheKeywords({ nets, brand, country, rising }: { nets: KwNet[]; brand: Brand; country: string; rising: { query: string; value: string; term: string }[] }) {
  const [sel, setSel] = useState(nets[0]?.k ?? "");
  const save = useSaveIdea(brand);
  const n = nets.find((x) => x.k === sel) ?? nets[0];
  if (!n) return null;
  const qs = n.google?.questions ?? [], ss = n.google?.searches ?? [];
  return (
    <section className="ov-panel tr-kw" aria-labelledby="tr-kw">
      <div className="ov-h"><h2 id="tr-kw">Palavras-chave do nicho</h2><span className="ov-meta">{country}</span><span className="spacer" /><Link href="/marca" className="ov-link">Editar palavras-chave</Link></div>
      <div className="tr-seg" role="tablist" aria-label="Palavra-chave">
        {nets.map((x) => <button key={x.k} role="tab" aria-selected={x.k === n.k} className={x.k === n.k ? "on" : ""} onClick={() => setSel(x.k)}>{x.k}</button>)}
      </div>
      <div className="tr-stats">
        <Stat net="Instagram" value={n.instagram?.posts != null ? fmt(n.instagram.posts) : ""} label={`publicações com #${n.tag}`} href={n.instagram?.url} />
        <Stat net="TikTok" value={n.tiktok?.topViews != null ? fmt(n.tiktok.topViews) : ""} label={`visualizações no vídeo de topo de #${n.tag}`} href={n.tiktok?.url} />
        <Stat net="Facebook" value={n.facebook ? (n.facebook.capped ? "10+" : String(n.facebook.ads)) : ""} label={`anúncios ativos com "${n.k}"`} href={n.facebook?.url} />
        <Stat net="Google" value={qs.length + ss.length ? String(qs.length + ss.length) : ""} label="pesquisas no Google com a palavra" />
      </div>
      {(qs.length > 0 || ss.length > 0) && (
        <div className="tr-search">
          {qs.length > 0 && <div className="col" style={{ gap: 6 }}><h3 className="rd-sub">Perguntas no Google</h3><ul className="rd-chips">{qs.map((q) => <li key={q}><button className="rd-chip" onClick={() => save(`Responder: ${q}`, `Pergunta pesquisada no Google com "${n.k}" (${country}).`)} title="Guardar como ideia"><span>{q}</span><Bookmark size={12} aria-hidden /></button></li>)}</ul></div>}
          {ss.length > 0 && <div className="col" style={{ gap: 6 }}><h3 className="rd-sub">O que se pesquisa</h3><ul className="rd-chips">{ss.map((q) => <li key={q}><button className="rd-chip" onClick={() => save(`Conteúdo sobre: ${q}`, `Pesquisa no Google com "${n.k}" (${country}).`)} title="Guardar como ideia"><span>{q}</span><Bookmark size={12} aria-hidden /></button></li>)}</ul></div>}
        </div>
      )}
      {rising.length > 0 && (
        <div className="col" style={{ gap: 6 }}>
          <h3 className="rd-sub">Pesquisas do nicho a subir <span className="tiny muted">Google Trends, 12 meses</span></h3>
          <ul className="rd-chips">{rising.map((r) => <li key={`${r.term}-${r.query}`}><button className="rd-chip" onClick={() => save(`Responder à pesquisa: ${r.query}`, `Pesquisa a subir no Google Trends (${r.term}, ${/^\d+$/.test(r.value) ? `+${r.value}%` : r.value}).`)} title="Guardar como ideia"><span>{r.query}</span><b>{/^\d+$/.test(r.value) ? `+${r.value}%` : r.value}</b><Bookmark size={12} aria-hidden /></button></li>)}</ul>
        </div>
      )}
      {n.pinterest.length > 0 && <p className="tiny muted" style={{ margin: 0 }}>Pinterest: {n.pinterest.slice(0, 6).join(" · ")}</p>}
    </section>
  );
}

export function RadarPage({ brand }: { brand: Brand }) {
  const { upsert } = useStore();
  const { data, ads, trends, busy, err } = useRadar(brand);
  const [kwTag, setKwTag] = useState("");
  const [tagSel, setTagSel] = useState("");
  const country = COUNTRY[data?.country ?? (brand.country || "PT").toUpperCase()] ?? (brand.country || "PT");
  const tag = data?.instagram.tags.find((t) => t.tag === tagSel) ?? data?.instagram.tags[0];
  const rising = useMemo(() => (trends?.trends ?? []).flatMap((t) => t.rising.slice(0, 4).map((r) => ({ ...r, term: t.term }))).slice(0, 8), [trends]);
  const tkKw = data?.tiktok.keyword ?? [];
  const tkCur = tkKw.find((x) => x.tag === kwTag) ?? tkKw[0];
  // Anúncios: os novos dos concorrentes; sem nenhum, os anúncios ativos com as palavras do nicho.
  const kwAds = (data?.networks ?? []).flatMap((n) => (n.facebook?.samples ?? []).map((a) => ({ ...a, k: n.k })));
  const kwAdCounts = (data?.networks ?? []).filter((n) => n.facebook);

  return (
    <div className="rd">
      <Status busy={busy} err={err} data={data} />

      {data?.networks?.length ? <NicheKeywords nets={data.networks} brand={brand} country={country} rising={rising} /> : null}

      <Trends brand={brand} save={(b) => upsert("brands", b)} />

      {data && (
        <>
          <section className="ov-panel" aria-labelledby="rd-brand">
            <div className="ov-h"><h2 id="rd-brand">Tendências para a {brand.name}</h2><span className="ov-meta">do nicho, com o dado que as sustenta</span></div>
            {data.ideas.length ? (
              <div className="rd-ideas">{data.ideas.map((i) => <IdeaCard key={`${i.source}-${i.trend}`} i={i} brand={brand} />)}</div>
            ) : <p className="tiny faint" style={{ margin: 0 }}>Nenhuma tendência de hoje é do nicho da marca.</p>}
          </section>

          <section className="ov-panel" aria-labelledby="rd-tt">
            <div className="ov-h"><h2 id="rd-tt"><PlatformIcon name="TikTok" size={14} /> TikTok no nicho</h2><span className="ov-meta">vídeos de topo nas hashtags das palavras-chave, em português</span></div>
            {tkCur ? (
              <>
                <div className="tr-seg" role="tablist" aria-label="Hashtag">{tkKw.map((x) => <button key={x.tag} role="tab" aria-selected={x.tag === tkCur.tag} className={x.tag === tkCur.tag ? "on" : ""} onClick={() => setKwTag(x.tag)}>#{x.tag}</button>)}</div>
                <div className="tr-videos">{tkCur.videos.slice(0, 6).map((v) => (
                  <a key={v.url} href={v.url} target="_blank" rel="noreferrer" className="tr-video">
                    <Media url={v.cover || undefined} seed={v.url} className="tr-video-img" kind="video" />
                    {v.views != null && <span className="tr-badge">{fmt(v.views)}</span>}
                    <b className="tiny">@{v.author}</b>
                    <span className="tiny muted rd-cap">{v.caption.split("\n")[0].slice(0, 80)}</span>
                  </a>
                ))}</div>
              </>
            ) : <p className="tiny faint" style={{ margin: 0 }}>Sem vídeos do nicho em português nesta recolha.</p>}
            {data.tiktok.hashtags.length > 0 && <ul className="rd-chips">{data.tiktok.hashtags.slice(0, 8).map((h) => <li key={h.name}><a className="rd-chip" href={h.url} target="_blank" rel="noreferrer"><span>{h.name}</span>{h.views != null && <b>{fmt(h.views)}</b>}</a></li>)}</ul>}
          </section>

          <section className="ov-panel" aria-labelledby="rd-ig">
            <div className="ov-h"><h2 id="rd-ig"><PlatformIcon name="Instagram" size={14} /> Instagram no nicho</h2><span className="ov-meta">publicações de topo nas hashtags do nicho, em português</span></div>
            {data.instagram.tags.length > 1 && <div className="tr-seg" role="tablist" aria-label="Hashtag">{data.instagram.tags.map((t) => <button key={t.tag} role="tab" aria-selected={tag?.tag === t.tag} className={tag?.tag === t.tag ? "on" : ""} onClick={() => setTagSel(t.tag)}>#{t.tag}</button>)}</div>}
            {tag ? (
              <>
                <div className="rd-posts">{tag.posts.slice(0, 6).map((p) => (
                  <a key={p.url} href={p.url} target="_blank" rel="noreferrer" className="rd-post">
                    <Media url={p.image} seed={p.url} className="rd-post-img" />
                    <b className="small">@{p.owner}</b>
                    <span className="tiny muted rd-cap">{p.caption.split("\n")[0]}</span>
                    <span className="tiny">{fmt(tagInteractions(p))} interações · {p.type}</span>
                  </a>
                ))}</div>
                {(tag.median != null || tag.related.length > 0) && <p className="tiny muted" style={{ margin: 0 }}>{tag.median != null ? `Mediana nas de topo: ${fmt(tag.median)} interações. ` : ""}{tag.related.length ? `Usadas em conjunto: ${tag.related.slice(0, 6).map((r) => `#${r.tag}`).join(" ")}` : ""}</p>}
              </>
            ) : <p className="tiny faint" style={{ margin: 0 }}>Sem publicações do nicho em português nesta recolha.</p>}
          </section>

          <section className="ov-panel" aria-labelledby="rd-ads">
            <div className="ov-h"><h2 id="rd-ads"><PlatformIcon name="Facebook" size={14} /> {ads.length ? "Anúncios novos dos concorrentes" : "Anúncios ativos no nicho"}</h2><span className="ov-meta">{ads.length ? "Meta Ad Library, começaram nos últimos 7 dias" : `Meta Ad Library, ${country}, com as palavras-chave`}</span><span className="spacer" /><Link href="/concorrentes" className="ov-link">Paid Media</Link></div>
            {ads.length ? (
              <div className="rd-ads">{ads.slice(0, 6).map((a) => (
                <a key={a.id} href={a.libraryUrl} target="_blank" rel="noreferrer" className="rd-ad">
                  <Media url={a.image} seed={a.id} className="rd-ad-img" kind={a.video ? "video" : "image"} />
                  <span className="tr-adtext"><b className="small">{a.pageName}</b><span className="tiny muted">Desde {day(a.started)}{a.versions > 1 ? ` · ${a.versions} versões` : ""}</span>
                  <span className="tiny rd-cap">{a.body.replace(/<[^>]+>/g, " ").slice(0, 140)}</span></span>
                </a>
              ))}</div>
            ) : kwAds.length ? (
              <div className="rd-ads">{kwAds.slice(0, 6).map((a, i) => (
                <a key={`${a.url}-${i}`} href={a.url || undefined} target="_blank" rel="noreferrer" className="rd-ad">
                  <Media url={a.image || undefined} seed={a.url || a.page} className="rd-ad-img" />
                  <span className="tr-adtext"><b className="small">{a.page}</b><span className="tiny muted">"{a.k}"{a.started ? ` · desde ${day(a.started)}` : ""}</span>
                  <span className="tiny rd-cap">{a.body}</span></span>
                </a>
              ))}</div>
            ) : kwAdCounts.length ? (
              <div className="tr-adbars">{kwAdCounts.map((n) => (
                <a key={n.k} className="tr-barrow" href={n.facebook!.url} target="_blank" rel="noreferrer">
                  <span className="small">{n.k}</span>
                  <span className="tr-track"><i style={{ width: `${Math.min(100, (n.facebook!.ads / 10) * 100)}%` }} /></span>
                  <span className="tiny muted">{n.facebook!.capped ? "10 ou mais" : n.facebook!.ads} {n.facebook!.pages.length ? `· ${n.facebook!.pages.slice(0, 2).join(", ")}` : ""}</span>
                </a>
              ))}</div>
            ) : <p className="tiny faint" style={{ margin: 0 }}>Sem anúncios do nicho nesta recolha.</p>}
          </section>

          {data.google.now.length > 0 && (
            <section className="ov-panel" aria-labelledby="rd-g">
              <div className="ov-h"><h2 id="rd-g"><Search size={14} aria-hidden /> Em alta no Google sobre o nicho</h2><span className="ov-meta">{country}, agora</span></div>
              <ul className="rd-chips">{data.google.now.slice(0, 8).map((g) => <li key={g.title}><span className="rd-chip"><span>{g.title}</span>{g.traffic && <b>{g.traffic}</b>}</span></li>)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** Visão geral: só as tendências que tocam a marca, em curto. */
export function RadarBrief({ brand }: { brand: Brand }) {
  const { data, busy } = useRadar(brand);
  if (!data?.ideas.length && !busy) return null;
  return (
    <section className="ov-panel" aria-labelledby="ov-trends">
      <div className="ov-h"><h2 id="ov-trends">Tendências do nicho</h2><span className="ov-meta">{busy ? "a recolher" : "com o dado que as sustenta e a publicação recomendada"}</span><span className="spacer" /><Link href="/tendencias" className="ov-link">Tendências</Link></div>
      {data && <div className="rd-ideas compact">{data.ideas.slice(0, 3).map((i) => <IdeaCard key={`${i.source}-${i.trend}`} i={i} brand={brand} />)}</div>}
    </section>
  );
}
