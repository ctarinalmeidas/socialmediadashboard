"use client";
/**
 * Tendências: o que está a crescer no mercado esta semana, por fonte (TikTok, Google, Instagram, Meta Ad Library),
 * e as tendências que tocam a marca, cada uma com "Guardar ideia" para o banco de ideias do calendário.
 * Só mercado: nunca a própria marca. Dados em insights (kind = 'radar'), refeitos todas as semanas.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { Bookmark, ExternalLink, Music2, Search } from "lucide-react";
import { useStore } from "@/lib/store";
import { uid } from "@/lib/format";
import { isLive } from "@/lib/api-client";
import { useRadar } from "@/lib/use-radar";
import { tagInteractions, type KwNet, type RadarIdea, type RadarData, type YtVideo } from "@/lib/radar-shared";
import type { Brand } from "@/lib/types";
import { PlatformIcon } from "./platform-icon";
import { Media, Seg } from "./ui";
import { Trends } from "./estrategia/trends";
import { BrandKeywords } from "./brand-keywords";
import { SourcesStatus } from "./sources-status";

const fmt = (v: number | null | undefined) => {
  if (v == null) return "";
  if (v >= 1e6) return `${(v / 1e6).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} M`;
  if (v >= 1e4) return `${Math.round(v / 1e3).toLocaleString("pt-PT")} mil`;
  return Math.round(v).toLocaleString("pt-PT");
};
const STAGE: Record<string, { label: string; tone: string }> = {
  rising: { label: "A subir", tone: "up" }, peaking: { label: "No pico", tone: "peak" }, steady: { label: "Estável", tone: "" }, declining: { label: "A descer", tone: "down" },
};
const COUNTRY: Record<string, string> = { PT: "Portugal", ES: "Espanha", BR: "Brasil", FR: "França", GB: "Reino Unido", US: "Estados Unidos" };
const SOURCE_ICON: Record<RadarIdea["source"], string> = { TikTok: "TikTok", Instagram: "Instagram", Google: "Site", "Anúncios": "Facebook" };
const day = (d: string) => { const t = new Date(d); return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("pt-PT", { day: "numeric", month: "short" }); };

function Spark({ v }: { v: number[] }) {
  if (v.length < 3) return null;
  const max = Math.max(...v, 1);
  const pts = v.map((y, i) => `${(i / (v.length - 1)) * 60},${18 - (y / max) * 16}`).join(" ");
  return <svg className="rd-spark" viewBox="0 0 60 20" aria-hidden><polyline points={pts} /></svg>;
}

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
  const src = <SourcesStatus />;
  if (busy) return <><p className="tool-busy small" role="status"><span className="tool-dot" aria-hidden />A atualizar as tendências de hoje. Demora 1 a 3 minutos.</p>{src}</>;
  if (err) return <><p className="small late-ink" role="alert" style={{ margin: 0 }}>{err}</p>{src}</>;
  if (!data) return <p className="tiny faint" style={{ margin: 0 }}>{isLive ? "As tendências aparecem aqui depois da primeira recolha." : "Disponível com o painel ligado ao Supabase e ao Apify."}</p>;
  const paid = data.paid_at && data.paid_at.slice(0, 10) !== data.fetched_at.slice(0, 10) ? ` TikTok e Instagram de ${when(data.paid_at)}.` : "";
  return (
    <div className="rd-fresh" role="status">
      <p className="tiny faint" style={{ margin: 0 }}>Atualizado a {when(data.fetched_at)}. Atualização automática todos os dias.{paid}{data.sources?.length ? ` Fontes: ${data.sources.join(", ")}.` : ""}</p>
      {src}
    </div>
  );
}

/** Página Tendências. */
/** Cada palavra-chave do núcleo em cada rede: uma linha por rede, só com o que foi recolhido. */
function KeywordNets({ nets, country }: { nets: KwNet[]; country: string }) {
  const [sel, setSel] = useState(nets[0]?.k ?? "");
  const n = nets.find((x) => x.k === sel) ?? nets[0];
  const out = (href: string, label: string) => <a className="ov-link" href={href} target="_blank" rel="noreferrer">{label} <ExternalLink size={11} aria-hidden /></a>;
  const none = <span className="tiny faint">Sem dados nesta recolha.</span>;
  const rows: { net: string; body: React.ReactNode; link?: React.ReactNode }[] = [
    { net: "Instagram", link: n.instagram && out(n.instagram.url, `#${n.tag}`), body: n.instagram ? (
      <>{n.instagram.posts != null ? <b>{fmt(n.instagram.posts)} publicações com #{n.tag}</b> : <span className="tiny faint">Total de publicações não disponível.</span>}
        {n.instagram.related.length ? <div className="kn-chips">{n.instagram.related.map((r) => <span key={r} className="chip">#{r}</span>)}</div> : null}</>
    ) : none },
    { net: "TikTok", link: n.tiktok && out(n.tiktok.url, `#${n.tag}`), body: n.tiktok ? (
      <b>{n.tiktok.videos} vídeos de topo com #{n.tag}{n.tiktok.topViews != null ? `, o primeiro com ${fmt(n.tiktok.topViews)} visualizações` : ""}</b>
    ) : none },
    { net: "Facebook", link: n.facebook && out(n.facebook.url, "Biblioteca de Anúncios"), body: n.facebook ? (
      n.facebook.ads ? <><b>{n.facebook.capped ? "10 ou mais" : n.facebook.ads} anúncios ativos em {country} com “{n.k}”</b>
        {n.facebook.pages.length ? <div className="kn-chips">{n.facebook.pages.map((p) => <span key={p} className="chip">{p}</span>)}</div> : null}</>
        : <b>Nenhum anúncio ativo em {country} com “{n.k}”</b>
    ) : none },
    { net: "Pinterest", body: n.pinterest.length ? <div className="kn-chips">{n.pinterest.map((q) => <span key={q} className="chip">{q}</span>)}</div> : none },
    { net: "YouTube", body: n.youtube.length || n.ytVideos?.length ? (
      <>{n.ytVideos?.length ? <ol className="kn-list">{n.ytVideos.slice(0, 3).map((v) => <li key={v.url}><a href={v.url} target="_blank" rel="noreferrer">{v.title}</a> <span className="tiny muted">{v.channel}{v.views != null ? ` · ${fmt(v.views)} visualizações` : ""}</span></li>)}</ol> : null}
        {n.youtube.length ? <div className="kn-chips">{n.youtube.map((q) => <span key={q} className="chip">{q}</span>)}</div> : null}</>
    ) : none },
    { net: "Reddit", body: n.reddit?.length ? <ol className="kn-list">{n.reddit.map((r) => <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a></li>)}</ol> : none },
  ];
  return (
    <section className="ov-panel" aria-labelledby="rd-kn">
      <div className="ov-h"><h2 id="rd-kn">Palavras-chave nas redes</h2><span className="ov-meta">o que existe em cada rede para as palavras do núcleo</span></div>
      <div className="kn-chips" role="group" aria-label="Palavra-chave">
        {nets.map((x) => <button key={x.k} className={`chip${x.k === n.k ? " t-peach" : ""}`} aria-pressed={x.k === n.k} onClick={() => setSel(x.k)}>{x.k}</button>)}
      </div>
      <div className="kn-rows">
        {rows.map((r) => (
          <div key={r.net} className="kn-row">
            <div className="kn-net"><PlatformIcon name={r.net} size={14} /> {r.net}</div>
            <div className="kn-body">{r.body}</div>
            <div className="kn-link">{r.link}</div>
          </div>
        ))}
      </div>
      <p className="tiny faint" style={{ margin: 0 }}>Pinterest e YouTube mostram as pesquisas sugeridas por cada rede; o YouTube mostra também os vídeos mais vistos dos últimos 30 dias no país; o Reddit mostra conversas com a palavra.</p>
    </section>
  );
}

/** Vídeos em alta no YouTube no país (YouTube Data API, grátis). */
function YoutubeNow({ list, country }: { list: YtVideo[]; country: string }) {
  return (
    <section className="ov-panel" aria-labelledby="rd-yt">
      <div className="ov-h"><h2 id="rd-yt"><PlatformIcon name="YouTube" size={14} /> YouTube</h2><span className="ov-meta">em alta em {country} hoje</span></div>
      <ol className="rd-list">{list.slice(0, 8).map((v, k) => (
        <li key={v.url}>
          <span className="rd-rank">{k + 1}</span>
          <Media url={v.thumb || undefined} seed={v.url} className="rd-cover" />
          <span className="rd-two"><a href={v.url} target="_blank" rel="noreferrer" className="rd-name">{v.title}</a><span className="tiny muted">{v.channel}</span></span>
          <span className="spacer" />
          <span className="rd-num">{v.views != null ? `${fmt(v.views)} visualizações` : ""}</span>
        </li>
      ))}</ol>
    </section>
  );
}

export function RadarPage({ brand }: { brand: Brand }) {
  const { upsert } = useStore();
  const { data, ads, trends, busy, err } = useRadar(brand);
  const [tk, setTk] = useState<"palavras" | "hashtag" | "som" | "criador">("hashtag");
  const [kwTag, setKwTag] = useState("");
  const [tagSel, setTagSel] = useState("");
  const save = useSaveIdea(brand);
  const country = COUNTRY[data?.country ?? (brand.country || "PT").toUpperCase()] ?? (brand.country || "PT");
  const formal = data?.tiktok.hashtags.some((h) => h.formal);
  // Sem hashtags do país (por exemplo sem crédito do Apify), abre nas palavras-chave.
  const noApify = data?.errors.some((e) => /crédito|APIFY_TOKEN/i.test(e)) || data?.sources?.some((x) => /sem crédito/i.test(x)) ? " Só o Apify dá esta lista e está sem crédito; não há fonte gratuita para ela." : "";
  const tkTab = tk === "hashtag" && !data?.tiktok.hashtags.length && data?.tiktok.keyword?.length ? "palavras" : tk;
  const tag = data?.instagram.tags.find((t) => t.tag === tagSel) ?? data?.instagram.tags[0];
  const rising = useMemo(() => (trends?.trends ?? []).flatMap((t) => t.rising.slice(0, 4).map((r) => ({ ...r, term: t.term }))).slice(0, 8), [trends]);

  return (
    <div className="rd">
      {/* Google Trends: interesse ao longo de 12 meses da marca e dos termos do setor em Portugal, regiões, mais pesquisadas e a subir;
          sugestões do Google e do YouTube. Fica no topo porque não depende da recolha semanal das redes. */}
      <BrandKeywords brand={brand} compact />
      <Trends brand={brand} save={(b) => upsert("brands", b)} />
      <Status busy={busy} err={err} data={data} />

      {data && (
        <>
          <section className="ov-panel" aria-labelledby="rd-brand">
            <div className="ov-h"><h2 id="rd-brand">Tendências para a {brand.name}</h2><span className="ov-meta">as que tocam o setor e o público da marca, hoje</span></div>
            {data.ideas.length ? (
              <div className="rd-ideas">{data.ideas.map((i) => <IdeaCard key={`${i.source}-${i.trend}`} i={i} brand={brand} />)}</div>
            ) : <p className="tiny faint" style={{ margin: 0 }}>Nenhuma tendência de hoje tem ligação clara à marca.</p>}
          </section>

          {data.networks?.length ? <KeywordNets nets={data.networks} country={country} /> : null}

          {data.youtube?.trending.length ? <YoutubeNow list={data.youtube.trending} country={country} /> : null}

          <div className="rd-grid">
            <section className="ov-panel" aria-labelledby="rd-tt">
              <div className="ov-h"><h2 id="rd-tt"><PlatformIcon name="TikTok" size={14} /> TikTok</h2><span className="ov-meta">{country}, últimos 7 dias</span><span className="spacer" />
                <Seg value={tkTab} onChange={setTk} options={[...(data.tiktok.keyword?.length ? [{ v: "palavras" as const, label: "Palavras-chave" }] : []), { v: "hashtag" as const, label: "Hashtags" }, { v: "som" as const, label: "Sons" }, { v: "criador" as const, label: "Criadores" }]} />
              </div>
              {tkTab === "palavras" && data.tiktok.keyword?.length ? (() => {
                const cur = data.tiktok.keyword.find((x) => x.tag === kwTag) ?? data.tiktok.keyword[0];
                return (
                  <>
                    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                      {data.tiktok.keyword.map((x) => <button key={x.tag} className={`chip${x.tag === cur.tag ? " t-peach" : ""}`} aria-pressed={x.tag === cur.tag} onClick={() => setKwTag(x.tag)}>#{x.tag}</button>)}
                    </div>
                    <ol className="rd-list">{cur.videos.map((v, k) => (
                      <li key={v.url}>
                        <span className="rd-rank">{k + 1}</span>
                        <Media url={v.cover || undefined} seed={v.url} className="rd-cover" />
                        <span className="rd-two"><a href={v.url} target="_blank" rel="noreferrer" className="rd-name">{v.caption.split("\n")[0].slice(0, 80) || `@${v.author}`}</a><span className="tiny muted">@{v.author}{v.date ? ` · ${day(v.date)}` : ""}</span></span>
                        <span className="spacer" />
                        <span className="rd-num">{v.views != null ? `${fmt(v.views)} visualizações` : ""}</span>
                      </li>
                    ))}</ol>
                    <p className="tiny muted" style={{ margin: 0 }}>Vídeos com mais visualizações nas hashtags das palavras-chave da marca, de qualquer país.</p>
                  </>
                );
              })() : null}
              {tkTab === "hashtag" && (
                data.tiktok.hashtags.length ? (
                  <>
                    <ol className="rd-list">{data.tiktok.hashtags.slice(0, 12).map((h, k) => (
                      <li key={h.name}>
                        <span className="rd-rank">{k + 1}</span>
                        <a href={h.url} target="_blank" rel="noreferrer" className="rd-name">{h.name}</a>
                        {h.stage && STAGE[h.stage] && <span className={`rd-stage ${STAGE[h.stage].tone}`}>{STAGE[h.stage].label}</span>}
                        <span className="spacer" />
                        <Spark v={h.curve} />
                        <span className="rd-num">{h.views != null ? `${fmt(h.views)} visualizações` : h.videos != null ? `${fmt(h.videos)} vídeos` : ""}</span>
                      </li>
                    ))}</ol>
                    {!formal && <p className="tiny muted" style={{ margin: 0 }}>O TikTok Creative Center não tem lista para {country}: estas hashtags vêm do TikTok Explore visto a partir de {country}.</p>}
                  </>
                ) : <p className="tiny faint">Sem dados de hashtags nesta recolha.{noApify}</p>
              )}
              {tkTab === "som" && (
                data.tiktok.sounds.length ? (
                  <ol className="rd-list">{data.tiktok.sounds.slice(0, 12).map((x, k) => (
                    <li key={`${x.name}-${k}`}>
                      <span className="rd-rank">{k + 1}</span>
                      {x.cover ? <Media url={x.cover} seed={x.name} className="rd-cover" /> : <span className="rd-cover rd-icon"><Music2 size={13} aria-hidden /></span>}
                      <span className="rd-two"><a href={x.url} target="_blank" rel="noreferrer" className="rd-name">{x.name}</a><span className="tiny muted">{x.author}</span></span>
                      <span className="spacer" />
                      {x.commercial && <span className="rd-stage up">Uso comercial</span>}
                    </li>
                  ))}</ol>
                ) : <p className="tiny faint">Sem dados de sons nesta recolha.{noApify}</p>
              )}
              {tkTab === "criador" && (
                data.tiktok.creators.length ? (
                  <ol className="rd-list">{data.tiktok.creators.slice(0, 12).map((c, k) => (
                    <li key={c.handle}>
                      <span className="rd-rank">{k + 1}</span>
                      <Media url={c.avatar} seed={c.handle} className="rd-cover round" />
                      <span className="rd-two"><a href={c.url} target="_blank" rel="noreferrer" className="rd-name">{c.handle}</a><span className="tiny muted">{c.category || c.bio}</span></span>
                      <span className="spacer" />
                      <span className="rd-num">{c.followers != null ? `${fmt(c.followers)} seguidores` : ""}</span>
                    </li>
                  ))}</ol>
                ) : <p className="tiny faint">Sem dados de criadores nesta recolha.{noApify}</p>
              )}
            </section>

            <section className="ov-panel" aria-labelledby="rd-g">
              <div className="ov-h"><h2 id="rd-g"><Search size={14} aria-hidden /> Google</h2><span className="ov-meta">em alta agora em {country}</span></div>
              {data.google.now.length ? (
                <ol className="rd-list">{data.google.now.slice(0, 10).map((g, k) => (
                  <li key={g.title}>
                    <span className="rd-rank">{k + 1}</span>
                    <span className="rd-two"><span className="rd-name">{g.title}</span>{g.news[0] && <a className="tiny muted" href={g.news[0].url} target="_blank" rel="noreferrer">{g.news[0].source}: {g.news[0].title}</a>}</span>
                    <span className="spacer" />
                    <span className="rd-num">{g.traffic ? `${g.traffic} pesquisas` : ""}</span>
                  </li>
                ))}</ol>
              ) : <p className="tiny faint">O Google não devolveu pesquisas em alta.</p>}
              {rising.length > 0 && (
                <>
                  <div className="ov-h" style={{ marginTop: 6 }}><h3 className="rd-sub">Pesquisas do setor a subir</h3><span className="ov-meta">Google Trends, 12 meses</span></div>
                  <ul className="rd-chips">{rising.map((r) => (
                    <li key={`${r.term}-${r.query}`}><button className="rd-chip" onClick={() => save(`Responder à pesquisa: ${r.query}`, `Pesquisa a subir no Google Trends (${r.term}, ${/^\d+$/.test(r.value) ? `+${r.value}%` : r.value}).`)} title="Guardar como ideia"><span>{r.query}</span><b>{/^\d+$/.test(r.value) ? `+${r.value}%` : r.value}</b><Bookmark size={12} aria-hidden /></button></li>
                  ))}</ul>
                </>
              )}
            </section>
          </div>

          <section className="ov-panel" aria-labelledby="rd-ig">
            <div className="ov-h"><h2 id="rd-ig"><PlatformIcon name="Instagram" size={14} /> Instagram</h2><span className="ov-meta">publicações de topo nas hashtags que o setor usa</span><span className="spacer" />
              {data.instagram.tags.length > 1 && <div className="rd-tabs" role="tablist">{data.instagram.tags.map((t) => <button key={t.tag} role="tab" aria-selected={tag?.tag === t.tag} className={tag?.tag === t.tag ? "on" : ""} onClick={() => setTagSel(t.tag)}>#{t.tag}</button>)}</div>}
            </div>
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
                <div className="rd-foot">
                  {tag.median != null && <span className="tiny muted">Mediana nas de topo: {fmt(tag.median)} interações</span>}
                  {tag.related.length > 0 && <span className="tiny muted">Usadas em conjunto: {tag.related.slice(0, 6).map((r) => `#${r.tag}`).join(" ")}</span>}
                </div>
              </>
            ) : <p className="tiny faint" style={{ margin: 0 }}>Ainda sem hashtags do setor: aparecem quando houver publicações da marca e dos concorrentes recolhidas.</p>}
          </section>

          <section className="ov-panel" aria-labelledby="rd-ads">
            <div className="ov-h"><h2 id="rd-ads"><PlatformIcon name="Facebook" size={14} /> Anúncios novos dos concorrentes</h2><span className="ov-meta">Meta Ad Library, começaram nos últimos 7 dias</span><span className="spacer" /><Link href="/concorrentes" className="ov-link">Paid Media</Link></div>
            {ads.length ? (
              <div className="rd-ads">{ads.slice(0, 6).map((a) => (
                <a key={a.id} href={a.libraryUrl} target="_blank" rel="noreferrer" className="rd-ad">
                  <Media url={a.image} seed={a.id} className="rd-ad-img" kind={a.video ? "video" : "image"} />
                  <span className="rd-two"><b className="small">{a.pageName}</b><span className="tiny muted">Desde {day(a.started)}{a.versions > 1 ? ` · ${a.versions} versões` : ""}</span></span>
                  <span className="tiny rd-cap">{a.body.replace(/<[^>]+>/g, " ").slice(0, 140)}</span>
                  <span className="tiny muted rd-ext"><ExternalLink size={11} aria-hidden /> Ver na biblioteca</span>
                </a>
              ))}</div>
            ) : <p className="tiny faint" style={{ margin: 0 }}>Nenhum concorrente começou anúncios nos últimos 7 dias (os anúncios atualizam às segundas).</p>}
          </section>

          <p className="tiny muted" style={{ margin: 0 }}>Recolhido a {new Date(data.fetched_at).toLocaleDateString("pt-PT", { day: "numeric", month: "long" })}, refeito todas as semanas. Dados públicos, sem entrar nas contas.{data.errors.length ? ` Avisos: ${data.errors.join(" · ")}` : ""}</p>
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
      <div className="ov-h"><h2 id="ov-trends">Tendências do dia</h2><span className="ov-meta">{busy ? "a recolher" : "as que tocam a marca"}</span><span className="spacer" /><Link href="/tendencias" className="ov-link">Tendências</Link></div>
      {data && <div className="rd-ideas compact">{data.ideas.slice(0, 3).map((i) => <IdeaCard key={`${i.source}-${i.trend}`} i={i} brand={brand} />)}</div>}
    </section>
  );
}
