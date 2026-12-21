"use client";
/**
 * Tendências do NICHO da marca (regra igual para todas as marcas, a partir das palavras-chave). Ordem da página (Cat, 21/12):
 * resumo, sinais do nicho com estado (Emergente, Em crescimento, Estável, Em declínio face à recolha com 3 ou mais dias),
 * oportunidades recomendadas (só temas não sensíveis), palavras-chave monitorizadas, sazonalidade da procura (Google Trends),
 * interesse de pesquisa, TikTok (vídeos e sons), Instagram, anúncios e imprensa. Nunca a própria marca nem temas gerais.
 * Linguagem formal ao estilo do Meta Business Suite e do Buffer.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Bookmark, CalendarPlus, FileText, Newspaper, Search } from "lucide-react";
import { useStore } from "@/lib/store";
import { addDays, today, uid } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { isLive } from "@/lib/api-client";
import { useRadar } from "@/lib/use-radar";
import { tagInteractions, type KwNet, type RadarIdea, type RadarData } from "@/lib/radar-shared";
import { ageLabel, isSensitive, MONTHS, MONTHS_SHORT, radarSignals, seasonOf, STAGE_LABEL, STAGE_ORDER, type Season, type Signal, type Stage } from "@/lib/trend-signals";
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
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^#/, "");
const pct = (v: number | null) => (v == null ? "" : `${v > 0 ? "+" : ""}${v.toLocaleString("pt-PT")}%`);

function useSaveIdea(brand: Brand) {
  const { upsert, toast } = useStore();
  return (title: string, notes: string, format = "", link = "") => {
    upsert("ideas", { id: uid("i_"), brand_id: brand.id, title, source: "Tendência", pillar: "", format, link, notes, used: false, created_at: new Date().toISOString() });
    toast("Ideia guardada no banco de ideias.");
  };
}

function StagePill({ stage }: { stage: Stage | null }) {
  if (!stage) return null;
  return <span className={`ts-stage ${stage}`}>{STAGE_LABEL[stage]}</span>;
}

function IdeaCard({ i, brand, stage }: { i: RadarIdea; brand: Brand; stage?: Stage | null }) {
  const save = useSaveIdea(brand);
  const { upsert } = useStore();
  const router = useRouter();
  const brief = async () => {
    const p = emptyPost(uid("p_"), brand.id, addDays(today(), 7));
    await upsert("posts", { ...p, title: i.idea, format: i.format || p.format, status: "Briefing", concept: `Tendência: ${i.trend} (${i.source})\nFundamento: ${i.why}` });
    router.push(`/publicacao/${p.id}?editar=1`);
  };
  return (
    <article className="rd-idea">
      <div className="rd-idea-src">{i.source === "Google" ? <Search size={13} aria-hidden /> : <PlatformIcon name={SOURCE_ICON[i.source]} size={13} />}<span>{i.source}</span><b>{i.trend}</b></div>
      <p className="rd-idea-text">{i.idea}</p>
      <p className="rd-idea-why">{i.why}</p>
      <div className="rd-idea-foot">
        {i.format && <span className="chip">{i.format}</span>}
        <StagePill stage={stage ?? null} />
        <span className="spacer" />
        <button className="btn sm icon-btn" aria-label="Guardar no banco de ideias" title="Guardar no banco de ideias" onClick={() => save(i.idea, `Tendência: ${i.trend} (${i.source}). ${i.why}`, i.format)}><Bookmark aria-hidden /></button>
        <button className="btn primary sm" onClick={brief}><FileText aria-hidden /> Criar briefing</button>
      </div>
    </article>
  );
}

const when = (d?: string) => { if (!d) return ""; const t = new Date(d); return Number.isNaN(t.getTime()) ? "" : t.toLocaleString("pt-PT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };

function Status({ busy, err, data, base }: { busy: boolean; err: string; data?: RadarData; base?: RadarData }) {
  return (
    <div className="tr-status" role="status">
      <span className={`tr-dot${busy ? " busy" : ""}`} aria-hidden />
      <span className="tiny muted">
        {busy ? "Atualização em curso." : err ? err : data ? `Última atualização: ${when(data.fetched_at)}. Atualização diária automática.${base ? ` Variações face a ${day(base.fetched_at)}.` : ""}` : isLive ? "Os dados ficam disponíveis após a primeira recolha." : "Disponível com o painel ligado."}
      </span>
      <span className="spacer" />
      <SourcesBars />
    </div>
  );
}

/** Um número grande com a rede e o que mede. Sem dado, fica a indicação. */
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

/* ---------- Resumo ---------- */
function Summary({ signals, seasons, news, hasBase }: { signals: Signal[]; seasons: Season[]; news: number; hasBase: boolean }) {
  const safe = signals.filter((s) => !s.sensitive);
  const n = (st: Stage) => safe.filter((s) => s.stage === st).length;
  const next = [...seasons].sort((a, b) => a.weeksToPeak - b.weeksToPeak)[0];
  const tiles = [
    { l: "Sinais emergentes", v: hasBase ? String(n("emergente")) : "", d: hasBase ? "Novos face à recolha anterior" : "Disponível após 3 dias de recolha" },
    { l: "Sinais em crescimento", v: hasBase ? String(n("crescimento")) : "", d: hasBase ? "Variação de +15% ou mais" : "Disponível após 3 dias de recolha" },
    { l: "Próximo pico de procura", v: next ? (next.weeksToPeak === 0 ? "Agora" : MONTHS[next.peak]) : "", d: next ? `${next.term}${next.weeksToPeak ? `, dentro de ${next.weeksToPeak} ${next.weeksToPeak === 1 ? "semana" : "semanas"}` : ", mês de maior procura"}` : "Sem dados do Google Trends" },
    { l: "Notícias do nicho", v: news ? String(news) : "", d: "Últimos 14 dias" },
  ];
  return (
    <div className="ts-summary" aria-label="Resumo">
      {tiles.map((t) => (
        <div key={t.l} className="ts-tile">
          <span className="ts-tile-l">{t.l}</span>
          <b className={`ts-tile-v${t.v ? "" : " none"}`}>{t.v || "—"}</b>
          <span className="ts-tile-d">{t.d}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------- Sinais do nicho ---------- */
const FILTERS: { k: "todos" | Stage; l: string }[] = [{ k: "todos", l: "Todos" }, { k: "emergente", l: "Emergentes" }, { k: "crescimento", l: "Em crescimento" }, { k: "declinio", l: "Em declínio" }];
function SignalsTable({ signals, hasBase, base }: { signals: Signal[]; hasBase: boolean; base?: RadarData }) {
  const [f, setF] = useState<"todos" | Stage>("todos");
  const [all, setAll] = useState(false);
  const rank = (s: Signal) => (s.stage ? STAGE_ORDER.indexOf(s.stage) : 9);
  // Primeiro o estado; dentro de cada estado, os sinais com números medidos e as maiores variações; temas sensíveis no fim.
  const list = signals.filter((s) => f === "todos" || s.stage === f).sort((a, b) => Number(a.sensitive) - Number(b.sensitive) || rank(a) - rank(b) || Number(b.change != null) - Number(a.change != null) || Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0) || (b.value ?? 0) - (a.value ?? 0));
  const shown = all ? list : list.slice(0, 10);
  return (
    <section className="ov-panel" aria-labelledby="ts-sig">
      <div className="ov-h"><h2 id="ts-sig">Sinais do nicho</h2><span className="ov-meta">{hasBase && base ? `Variação face a ${day(base.fetched_at)}` : "O estado de cada sinal fica disponível após 3 dias de recolha"}</span></div>
      {hasBase && <div className="tr-seg" role="tablist" aria-label="Estado">{FILTERS.map((x) => <button key={x.k} role="tab" aria-selected={f === x.k} className={f === x.k ? "on" : ""} onClick={() => { setF(x.k); setAll(false); }}>{x.l}</button>)}</div>}
      {shown.length ? (
        <div className="ts-table" role="table" aria-label="Sinais do nicho">
          <div className="ts-row head" role="row"><span role="columnheader">Sinal</span><span role="columnheader">Fonte</span><span role="columnheader" className="num">Volume</span><span role="columnheader" className="num">Variação</span><span role="columnheader">Estado</span></div>
          {shown.map((s) => (
            <div key={s.id} className="ts-row" role="row">
              <span role="cell" className="ts-name">
                {s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.label}</a> : <span>{s.label}</span>}
                <span className="tiny muted">{s.metric}{s.sensitive ? " · Tema sensível, apenas para acompanhamento" : ""}</span>
              </span>
              <span role="cell" className="ts-src">{s.source === "Google" ? <Search size={12} aria-hidden /> : s.source === "Imprensa" ? <Newspaper size={12} aria-hidden /> : <PlatformIcon name={s.source} size={12} />}{s.source}</span>
              <span role="cell" className="num">{fmt(s.value) || "—"}</span>
              <span role="cell" className={`num ${s.change != null ? (s.change > 0 ? "up" : s.change < 0 ? "down" : "") : ""}`}>{pct(s.change) || "—"}</span>
              <span role="cell"><StagePill stage={s.stage} /></span>
            </div>
          ))}
        </div>
      ) : <p className="tiny faint" style={{ margin: 0 }}>Sem sinais nesta categoria.</p>}
      {list.length > 10 && <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setAll((v) => !v)}>{all ? "Mostrar menos" : `Mostrar todos (${list.length})`}</button>}
    </section>
  );
}

/* ---------- Palavras-chave monitorizadas ---------- */
function NicheKeywords({ nets, brand, country }: { nets: KwNet[]; brand: Brand; country: string }) {
  const [sel, setSel] = useState(nets[0]?.k ?? "");
  const save = useSaveIdea(brand);
  const n = nets.find((x) => x.k === sel) ?? nets[0];
  if (!n) return null;
  const qs = n.google?.questions ?? [], ss = n.google?.searches ?? [];
  return (
    <section className="ov-panel tr-kw" aria-labelledby="tr-kw">
      <div className="ov-h"><h2 id="tr-kw">Palavras-chave monitorizadas</h2><span className="ov-meta">{country}</span><span className="spacer" /><Link href="/marca" className="ov-link">Gerir palavras-chave</Link></div>
      <div className="tr-seg" role="tablist" aria-label="Palavra-chave">
        {nets.map((x) => <button key={x.k} role="tab" aria-selected={x.k === n.k} className={x.k === n.k ? "on" : ""} onClick={() => setSel(x.k)}>{x.k}</button>)}
      </div>
      <div className="tr-stats">
        <Stat net="Instagram" value={n.instagram?.posts != null ? fmt(n.instagram.posts) : ""} label={`Publicações com #${n.tag}`} href={n.instagram?.url} />
        <Stat net="TikTok" value={n.tiktok?.topViews != null ? fmt(n.tiktok.topViews) : ""} label={`Visualizações do vídeo principal de #${n.tag}`} href={n.tiktok?.url} />
        <Stat net="Facebook" value={n.facebook ? (n.facebook.capped ? "10+" : String(n.facebook.ads)) : ""} label={`Anúncios ativos com "${n.k}"`} href={n.facebook?.url} />
        <Stat net="Google" value={qs.length + ss.length ? String(qs.length + ss.length) : ""} label="Pesquisas sugeridas com a palavra" />
      </div>
      {(qs.length > 0 || ss.length > 0) && (
        <div className="tr-search">
          {qs.length > 0 && <div className="col" style={{ gap: 6 }}><h3 className="rd-sub">Perguntas pesquisadas</h3><ul className="rd-chips">{qs.filter((q) => !isSensitive(q)).map((q) => <li key={q}><button className="rd-chip" onClick={() => save(`Responder: ${q}`, `Pergunta pesquisada no Google com "${n.k}" (${country}).`)} title="Guardar no banco de ideias"><span>{q}</span><Bookmark size={12} aria-hidden /></button></li>)}</ul></div>}
          {ss.length > 0 && <div className="col" style={{ gap: 6 }}><h3 className="rd-sub">Pesquisas relacionadas</h3><ul className="rd-chips">{ss.filter((q) => !isSensitive(q)).map((q) => <li key={q}><button className="rd-chip" onClick={() => save(`Conteúdo sobre: ${q}`, `Pesquisa no Google com "${n.k}" (${country}).`)} title="Guardar no banco de ideias"><span>{q}</span><Bookmark size={12} aria-hidden /></button></li>)}</ul></div>}
        </div>
      )}
      {n.pinterest.length > 0 && <p className="tiny muted" style={{ margin: 0 }}>Pesquisas no Pinterest: {n.pinterest.slice(0, 6).join(" · ")}</p>}
    </section>
  );
}

/* ---------- Sazonalidade da procura ---------- */
function Seasonality({ seasons, brand }: { seasons: Season[]; brand: Brand }) {
  const save = useSaveIdea(brand);
  const cm = new Date().getMonth();
  if (!seasons.length) return null;
  return (
    <section className="ov-panel" aria-labelledby="ts-season">
      <div className="ov-h"><h2 id="ts-season">Sazonalidade da procura</h2><span className="ov-meta">Google Trends, últimos 12 meses, média mensal</span></div>
      <div className="ts-season">
        <div className="ts-season-row head" aria-hidden><span /><div className="ts-months">{MONTHS_SHORT.map((m, i) => <span key={m} className={i === cm ? "now" : ""}>{m}</span>)}</div><span /></div>
        {seasons.map((s) => (
          <div key={s.term} className="ts-season-row">
            <b className="small">{s.term}</b>
            <div className="ts-months" role="img" aria-label={`${s.term}: maior procura em ${MONTHS[s.peak]}, menor em ${MONTHS[s.low]}`}>
              {s.months.map((v, i) => <span key={i} className={`ts-cell${i === s.peak ? " peak" : ""}${i === cm ? " now" : ""}`} title={`${MONTHS[i]}: ${v ?? "sem dados"}`}><i style={{ height: `${Math.max(6, v ?? 0)}%` }} /></span>)}
            </div>
            <div className="ts-season-note">
              <span className="small">{s.weeksToPeak === 0 ? "Mês de maior procura" : `Pico em ${MONTHS[s.peak]}, dentro de ${s.weeksToPeak} ${s.weeksToPeak === 1 ? "semana" : "semanas"}`}</span>
              <span className="tiny muted">{s.vsAvg != null ? `Últimas 4 semanas: ${pct(s.vsAvg)} face à média anual` : ""}{s.prepareBy ? `${s.vsAvg != null ? " · " : ""}Conteúdo pronto até ${day(s.prepareBy)}` : ""}</span>
              {s.weeksToPeak > 0 && s.weeksToPeak <= 12 && <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => save(`Conteúdo para o pico de procura de ${s.term} (${MONTHS[s.peak]})`, `Google Trends: ${s.term} tem a maior procura em ${MONTHS[s.peak]}.${s.prepareBy ? ` Conteúdo pronto até ${s.prepareBy}.` : ""}`)}><CalendarPlus aria-hidden /> Planear conteúdo</button>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function RadarPage({ brand }: { brand: Brand }) {
  const { upsert } = useStore();
  const { data, base, ads, trends, busy, err } = useRadar(brand);
  const [kwTag, setKwTag] = useState("");
  const [tagSel, setTagSel] = useState("");
  const country = COUNTRY[data?.country ?? (brand.country || "PT").toUpperCase()] ?? (brand.country || "PT");
  const tag = data?.instagram.tags.find((t) => t.tag === tagSel) ?? data?.instagram.tags[0];
  const rising = useMemo(() => (trends?.trends ?? []).flatMap((t) => t.rising.slice(0, 4).map((r) => ({ ...r, term: t.term }))).slice(0, 8), [trends]);
  const signals = useMemo(() => (data ? radarSignals(data, base, rising) : []), [data, base, rising]);
  const seasons = useMemo(() => (trends?.trends ?? []).map((t) => seasonOf(t.term, t.timeline)).filter((s): s is Season => !!s), [trends]);
  const IDEA_SRC: Record<RadarIdea["source"], string[]> = { TikTok: ["TikTok"], Instagram: ["Instagram"], Google: ["Google", "Imprensa"], "Anúncios": ["Facebook"] };
  const stageFor = (i: RadarIdea) => signals.find((s) => IDEA_SRC[i.source].includes(s.source) && fold(s.label) === fold(i.trend))?.stage ?? null;
  const tkKw = data?.tiktok.keyword ?? [];
  const tkCur = tkKw.find((x) => x.tag === kwTag) ?? tkKw[0];
  // Sons usados nos vídeos do nicho (sem os sons originais de quem publicou).
  const sounds = useMemo(() => {
    const m = new Map<string, { n: number; views: number }>();
    for (const x of tkKw) for (const v of x.videos) if (v.music) { const o = m.get(v.music) ?? { n: 0, views: 0 }; m.set(v.music, { n: o.n + 1, views: o.views + (v.views ?? 0) }); }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n || b[1].views - a[1].views).slice(0, 8);
  }, [tkKw]);
  // Anúncios: os novos dos concorrentes; sem nenhum, os anúncios ativos com as palavras do nicho.
  const kwAds = (data?.networks ?? []).flatMap((n) => (n.facebook?.samples ?? []).map((a) => ({ ...a, k: n.k })));
  const kwAdCounts = (data?.networks ?? []).filter((n) => n.facebook);
  const news = data?.news ?? [];
  const gNow = (data?.google.now ?? []).filter((g) => !isSensitive(g.title));

  return (
    <div className="rd">
      <Status busy={busy} err={err} data={data} base={base} />

      {data && <Summary signals={signals} seasons={seasons} news={news.length} hasBase={!!base} />}

      {data && signals.length > 0 && <SignalsTable signals={signals} hasBase={!!base} base={base} />}

      {data && (
        <section className="ov-panel" aria-labelledby="rd-brand">
          <div className="ov-h"><h2 id="rd-brand">Oportunidades recomendadas</h2><span className="ov-meta">Selecionadas por adequação à {brand.name}, segurança do tema e momento</span></div>
          {data.ideas.length ? (
            <div className="rd-ideas">{data.ideas.map((i) => <IdeaCard key={`${i.source}-${i.trend}`} i={i} brand={brand} stage={stageFor(i)} />)}</div>
          ) : <p className="tiny faint" style={{ margin: 0 }}>Nenhuma tendência desta recolha cumpre os critérios de adequação ao nicho.</p>}
        </section>
      )}

      {data?.networks?.length ? <NicheKeywords nets={data.networks} brand={brand} country={country} /> : null}

      <Seasonality seasons={seasons} brand={brand} />

      <Trends brand={brand} save={(b) => upsert("brands", b)} />

      {data && (
        <>
          <section className="ov-panel" aria-labelledby="rd-tt">
            <div className="ov-h"><h2 id="rd-tt"><PlatformIcon name="TikTok" size={14} /> TikTok</h2><span className="ov-meta">Vídeos com mais visualizações nas hashtags do nicho, em português, últimos 90 dias</span></div>
            {tkCur ? (
              <>
                <div className="tr-seg" role="tablist" aria-label="Hashtag">{tkKw.map((x) => <button key={x.tag} role="tab" aria-selected={x.tag === tkCur.tag} className={x.tag === tkCur.tag ? "on" : ""} onClick={() => setKwTag(x.tag)}>#{x.tag}</button>)}</div>
                <div className="tr-videos">{tkCur.videos.slice(0, 6).map((v) => (
                  <a key={v.url} href={v.url} target="_blank" rel="noreferrer" className="tr-video">
                    <Media url={v.cover || undefined} seed={v.url} className="tr-video-img" kind="video" />
                    {v.views != null && <span className="tr-badge">{fmt(v.views)}</span>}
                    <b className="tiny">@{v.author}</b>
                    <span className="tiny muted rd-cap">{v.caption.split("\n")[0].slice(0, 80)}</span>
                    {v.date && <span className="tiny faint">{ageLabel(v.date)}</span>}
                  </a>
                ))}</div>
              </>
            ) : <p className="tiny faint" style={{ margin: 0 }}>Sem vídeos do nicho em português nesta recolha.</p>}
            {sounds.length > 0 && (
              <div className="col" style={{ gap: 6 }}>
                <h3 className="rd-sub">Sons utilizados nos vídeos do nicho</h3>
                <ul className="rd-chips">{sounds.map(([name, x]) => <li key={name}><span className="rd-chip"><span>{name}</span><b>{x.n} {x.n === 1 ? "vídeo" : "vídeos"}</b></span></li>)}</ul>
              </div>
            )}
            {data.tiktok.hashtags.length > 0 && <ul className="rd-chips">{data.tiktok.hashtags.slice(0, 8).map((h) => <li key={h.name}><a className="rd-chip" href={h.url} target="_blank" rel="noreferrer"><span>{h.name}</span>{h.views != null && <b>{fmt(h.views)}</b>}</a></li>)}</ul>}
          </section>

          <section className="ov-panel" aria-labelledby="rd-ig">
            <div className="ov-h"><h2 id="rd-ig"><PlatformIcon name="Instagram" size={14} /> Instagram</h2><span className="ov-meta">Publicações principais nas hashtags do nicho, em português, últimos 90 dias</span></div>
            {data.instagram.tags.length > 1 && <div className="tr-seg" role="tablist" aria-label="Hashtag">{data.instagram.tags.map((t) => <button key={t.tag} role="tab" aria-selected={tag?.tag === t.tag} className={tag?.tag === t.tag ? "on" : ""} onClick={() => setTagSel(t.tag)}>#{t.tag}</button>)}</div>}
            {tag ? (
              <>
                <div className="rd-posts">{tag.posts.slice(0, 6).map((p) => (
                  <a key={p.url} href={p.url} target="_blank" rel="noreferrer" className="rd-post">
                    <Media url={p.image} seed={p.url} className="rd-post-img" />
                    <b className="small">@{p.owner}</b>
                    <span className="tiny muted rd-cap">{p.caption.split("\n")[0]}</span>
                    <span className="tiny">{fmt(tagInteractions(p))} interações · {p.type}{p.date ? ` · ${ageLabel(p.date).toLowerCase()}` : ""}</span>
                  </a>
                ))}</div>
                {(tag.median != null || tag.related.length > 0) && <p className="tiny muted" style={{ margin: 0 }}>{tag.median != null ? `Mediana das publicações principais: ${fmt(tag.median)} interações. ` : ""}{tag.related.length ? `Hashtags utilizadas em conjunto: ${tag.related.slice(0, 6).map((r) => `#${r.tag}`).join(" ")}` : ""}</p>}
              </>
            ) : <p className="tiny faint" style={{ margin: 0 }}>Sem publicações do nicho em português nesta recolha.</p>}
          </section>

          <section className="ov-panel" aria-labelledby="rd-ads">
            <div className="ov-h"><h2 id="rd-ads"><PlatformIcon name="Facebook" size={14} /> {ads.length ? "Anúncios recentes dos concorrentes" : "Anúncios ativos no nicho"}</h2><span className="ov-meta">{ads.length ? "Biblioteca de Anúncios da Meta, iniciados nos últimos 7 dias" : `Biblioteca de Anúncios da Meta, ${country}, por palavra-chave`}</span><span className="spacer" /><Link href="/concorrentes" className="ov-link">Paid Media</Link></div>
            {ads.length ? (
              <div className="rd-ads">{ads.slice(0, 6).map((a) => (
                <a key={a.id} href={a.libraryUrl} target="_blank" rel="noreferrer" className="rd-ad">
                  <Media url={a.image} seed={a.id} className="rd-ad-img" kind={a.video ? "video" : "image"} />
                  <span className="tr-adtext"><b className="small">{a.pageName}</b><span className="tiny muted">Ativo desde {day(a.started)}{a.versions > 1 ? ` · ${a.versions} versões` : ""}</span>
                  <span className="tiny rd-cap">{a.body.replace(/<[^>]+>/g, " ").slice(0, 140)}</span></span>
                </a>
              ))}</div>
            ) : kwAds.length ? (
              <div className="rd-ads">{kwAds.slice(0, 6).map((a, i) => (
                <a key={`${a.url}-${i}`} href={a.url || undefined} target="_blank" rel="noreferrer" className="rd-ad">
                  <Media url={a.image || undefined} seed={a.url || a.page} className="rd-ad-img" />
                  <span className="tr-adtext"><b className="small">{a.page}</b><span className="tiny muted">&quot;{a.k}&quot;{a.started ? ` · ativo desde ${day(a.started)}` : ""}</span>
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

          {(news.length > 0 || gNow.length > 0) && (
            <section className="ov-panel" aria-labelledby="rd-news">
              <div className="ov-h"><h2 id="rd-news"><Newspaper size={14} aria-hidden /> Imprensa e pesquisas em destaque</h2><span className="ov-meta">{country}, últimos 14 dias</span></div>
              {news.length > 0 && (
                <ul className="ts-news">{news.slice(0, 8).map((x) => (
                  <li key={x.url}>
                    <a href={x.url} target="_blank" rel="noreferrer" className="small">{x.title}</a>
                    <span className="tiny muted">{[x.source, ageLabel(x.date), `"${x.k}"`].filter(Boolean).join(" · ")}</span>
                    {x.sensitive && <span className="ts-flag">Tema sensível · Apenas para acompanhamento</span>}
                  </li>
                ))}</ul>
              )}
              {gNow.length > 0 && <div className="col" style={{ gap: 6 }}><h3 className="rd-sub">Em destaque no Google</h3><ul className="rd-chips">{gNow.slice(0, 8).map((g) => <li key={g.title}><span className="rd-chip"><span>{g.title}</span>{g.traffic && <b>{g.traffic}</b>}</span></li>)}</ul></div>}
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** Visão geral: só as oportunidades que tocam a marca, em curto. */
export function RadarBrief({ brand }: { brand: Brand }) {
  const { data, busy } = useRadar(brand);
  if (!data?.ideas.length && !busy) return null;
  return (
    <section className="ov-panel" aria-labelledby="ov-trends">
      <div className="ov-h"><h2 id="ov-trends">Tendências do nicho</h2><span className="ov-meta">{busy ? "Atualização em curso" : "Oportunidades recomendadas, com o dado que as fundamenta"}</span><span className="spacer" /><Link href="/tendencias" className="ov-link">Ver Tendências</Link></div>
      {data && <div className="rd-ideas compact">{data.ideas.slice(0, 3).map((i) => <IdeaCard key={`${i.source}-${i.trend}`} i={i} brand={brand} />)}</div>}
    </section>
  );
}
