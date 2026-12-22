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
import { Bookmark, CalendarPlus, FilePlus2, FileText, Newspaper, Search, Users } from "lucide-react";
import { useStore } from "@/lib/store";
import { addDays, today, uid } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { isLive } from "@/lib/api-client";
import { useRadar } from "@/lib/use-radar";
import { isNicheTag, nicheStems, tagInteractions, type IgTagPost, type KwNet, type RadarIdea, type RadarData } from "@/lib/radar-shared";
import { activeKw, countIn, monitoredKw, norm } from "@/lib/keywords-shared";
import { isRival } from "@/lib/handles";
import type { CompetitorPost } from "@/lib/types";
import { ageDays, ageLabel, isSensitive, MONTHS, MONTHS_SHORT, radarSignals, rivalTagSignals, seasonOf, spreadSignals, STAGE_LABEL, STAGE_ORDER, type Season, type Signal, type Stage } from "@/lib/trend-signals";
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

/** Cria a publicação em Briefing, daqui a uma semana, e abre-a. */
function useBrief(brand: Brand) {
  const { upsert } = useStore();
  const router = useRouter();
  return async (title: string, format: string, concept: string) => {
    const p = emptyPost(uid("p_"), brand.id, addDays(today(), 7));
    await upsert("posts", { ...p, title, format: format || p.format, status: "Briefing", concept });
    router.push(`/publicacao/${p.id}?editar=1`);
  };
}
const ideaTitle = (s: Signal) => (s.source === "Google" && /^(como|qual|quais|quando|quanto|quantos|quantas|onde|porque|porquê|o que|que) /i.test(s.label) ? `Responder: ${s.label}` : `Conteúdo sobre ${s.label}`);
const ideaNote = (s: Signal) => `Sinal do nicho: ${s.label} (${s.source}). ${s.metric}${s.value != null ? `: ${s.value.toLocaleString("pt-PT")}` : ""}${s.change != null ? `, ${pct(s.change)}` : ""}${s.stage ? `. ${STAGE_LABEL[s.stage]}` : ""}.`;

function StagePill({ stage }: { stage: Stage | null }) {
  if (!stage) return null;
  return <span className={`ts-stage ${stage}`}>{STAGE_LABEL[stage]}</span>;
}

function IdeaCard({ i, brand, stage }: { i: RadarIdea; brand: Brand; stage?: Stage | null }) {
  const save = useSaveIdea(brand);
  const make = useBrief(brand);
  const brief = () => make(i.idea, i.format, `Tendência: ${i.trend} (${i.source})\nFundamento: ${i.why}`);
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

function Status({ busy, err, data, base, pending }: { busy: boolean; err: string; data?: RadarData; base?: RadarData; pending: number }) {
  return (
    <div className="tr-status" role="status">
      <span className={`tr-dot${busy || pending ? " busy" : ""}`} aria-hidden />
      <span className="tiny muted">
        {busy ? "Atualização em curso." : pending && !err ? "Recolha do Instagram, TikTok e anúncios em curso. Os resultados aparecem à medida que chegam." : err ? err : data ? `Última atualização: ${when(data.fetched_at)}. Atualização diária automática.${base ? ` Variações face a ${day(base.fetched_at)}.` : ""}` : isLive ? "Os dados ficam disponíveis após a primeira recolha." : "Disponível com o painel ligado."}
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
function Summary({ signals, seasons, news }: { signals: Signal[]; seasons: Season[]; news: number }) {
  const safe = signals.filter((s) => !s.sensitive);
  const rated = safe.some((s) => s.stage);
  const n = (st: Stage) => safe.filter((s) => s.stage === st).length;
  const next = [...seasons].sort((a, b) => a.weeksToPeak - b.weeksToPeak)[0];
  const tiles = [
    { l: "Sinais emergentes", v: rated ? String(n("emergente")) : "", d: "Novos no período de comparação" },
    { l: "Sinais em crescimento", v: rated ? String(n("crescimento")) : "", d: "Variação de +15% ou mais" },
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
const FILTERS: { k: "todos" | Stage; l: string }[] = [{ k: "todos", l: "Todos" }, { k: "emergente", l: "Emergentes" }, { k: "crescimento", l: "Em crescimento" }, { k: "estavel", l: "Estáveis" }, { k: "declinio", l: "Em declínio" }];
function SignalsTable({ signals, brand }: { signals: Signal[]; brand: Brand }) {
  const save = useSaveIdea(brand);
  const brief = useBrief(brand);
  const [f, setF] = useState<"todos" | Stage>("todos");
  const [all, setAll] = useState(false);
  const rank = (s: Signal) => (s.stage ? STAGE_ORDER.indexOf(s.stage) : 9);
  // Primeiro o estado; dentro de cada estado, os sinais com números medidos e as maiores variações; temas sensíveis no fim.
  const of = (k: "todos" | Stage) => signals.filter((s) => k === "todos" || s.stage === k);
  const sorted = of(f).sort((a, b) => Number(a.sensitive) - Number(b.sensitive) || rank(a) - rank(b) || Number(b.change != null) - Number(a.change != null) || Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0) || (b.value ?? 0) - (a.value ?? 0));
  // Depois da ordem, alternam-se os produtos da marca, para nenhum ocupar a lista toda.
  const list = [...spreadSignals(sorted.filter((s) => !s.sensitive)), ...sorted.filter((s) => s.sensitive)];
  const unrated = signals.filter((s) => !s.stage).length;
  const shown = all ? list : list.slice(0, 10);
  return (
    <section className="ov-panel" aria-labelledby="ts-sig">
      <div className="ov-h"><h2 id="ts-sig">Sinais do nicho</h2><span className="ov-meta">{unrated ? `${unrated} de ${signals.length} sinais ainda sem período de comparação` : "Cada sinal face ao seu período anterior"}</span></div>
      <div className="tr-seg" role="tablist" aria-label="Estado">{FILTERS.map((x) => <button key={x.k} role="tab" aria-selected={f === x.k} className={f === x.k ? "on" : ""} onClick={() => { setF(x.k); setAll(false); }}>{x.l} <span className="ts-n">{of(x.k).length}</span></button>)}</div>
      {shown.length ? (
        <div className="ts-table" role="table" aria-label="Sinais do nicho">
          <div className="ts-row head" role="row"><span role="columnheader">Sinal</span><span role="columnheader">Fonte</span><span role="columnheader" className="num">Volume</span><span role="columnheader" className="num">Variação</span><span role="columnheader">Estado</span><span role="columnheader" aria-label="Ações" /></div>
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
              <span role="cell" className="ts-act">{!s.sensitive && <>
                <button className="ts-ib" aria-label={`Guardar no banco de ideias: ${s.label}`} title="Guardar no banco de ideias" onClick={() => save(ideaTitle(s), ideaNote(s), "", s.url ?? "")}><Bookmark aria-hidden /></button>
                <button className="ts-ib" aria-label={`Criar publicação: ${s.label}`} title="Criar publicação" onClick={() => brief(ideaTitle(s), "", ideaNote(s))}><FilePlus2 aria-hidden /></button>
              </>}</span>
            </div>
          ))}
        </div>
      ) : <p className="tiny faint" style={{ margin: 0 }}>{f === "todos" ? "Sem sinais nesta recolha." : `Nenhum sinal ${f === "estavel" ? "estável" : f === "emergente" ? "emergente" : f === "crescimento" ? "em crescimento" : "em declínio"} nesta recolha.${unrated ? ` ${unrated} sinais ainda não têm período de comparação: precisam de duas recolhas com pelo menos 3 dias de diferença.` : ""}`}</p>}
      {list.length > 10 && <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setAll((v) => !v)}>{all ? "Mostrar menos" : `Mostrar todos (${list.length})`}</button>}
    </section>
  );
}

/* ---------- Palavras-chave monitorizadas ---------- */
/** O que já foi recolhido com a palavra em cada rede (hashtags, vídeos e publicações dos concorrentes, 90 dias), para quando a rede não dá o total. */
function collected(n: KwNet, data: RadarData, rivalPosts: CompetitorPost[]) {
  const has = (text: string) => { const t = norm(text); return countIn(n.k, t) > 0 || t.replace(/[\s-]+/g, "").includes(n.tag); };
  const fromRivals = (net: string) => rivalPosts.filter((p) => p.platform === net && (ageDays(p.posted_at) ?? 999) <= 90 && has(p.caption));
  const ig = new Set([...data.instagram.tags.flatMap((t) => t.posts.filter((p) => t.tag === n.tag || has(p.caption))).map((p) => p.url), ...fromRivals("Instagram").map((p) => p.url)]);
  const tt = new Map<string, number>();
  for (const t of data.tiktok.keyword ?? []) for (const v of t.videos) if (t.tag === n.tag || has(v.caption)) tt.set(v.url, v.views ?? 0);
  for (const p of fromRivals("TikTok")) tt.set(p.url, p.views ?? 0);
  return { ig: ig.size, tt: tt.size, ttTop: Math.max(0, ...tt.values()), fb: fromRivals("Facebook").length };
}

function NicheKeywords({ nets, brand, country, data, rivalPosts }: { nets: KwNet[]; brand: Brand; country: string; data: RadarData; rivalPosts: CompetitorPost[] }) {
  const [sel, setSel] = useState(nets[0]?.k ?? "");
  const save = useSaveIdea(brand);
  const n = nets.find((x) => x.k === sel) ?? nets[0];
  const c = useMemo(() => (n ? collected(n, data, rivalPosts) : null), [n, data, rivalPosts]);
  if (!n || !c) return null;
  const igUrl = `https://www.instagram.com/explore/tags/${encodeURIComponent(n.tag)}/`, ttUrl = `https://www.tiktok.com/tag/${encodeURIComponent(n.tag)}`;
  const qs = n.google?.questions ?? [], ss = n.google?.searches ?? [];
  return (
    <section className="ov-panel tr-kw" aria-labelledby="tr-kw">
      <div className="ov-h"><h2 id="tr-kw">Palavras-chave monitorizadas</h2><span className="ov-meta">{country}</span><span className="spacer" /><Link href="/marca" className="ov-link">Gerir palavras-chave</Link></div>
      <div className="tr-seg" role="tablist" aria-label="Palavra-chave">
        {nets.map((x) => <button key={x.k} role="tab" aria-selected={x.k === n.k} className={x.k === n.k ? "on" : ""} onClick={() => setSel(x.k)}>{x.k}</button>)}
      </div>
      <div className="tr-stats">
        <Stat net="Instagram" value={n.instagram?.posts != null ? fmt(n.instagram.posts) : c.ig ? fmt(c.ig) : ""} label={n.instagram?.posts != null ? `Publicações com #${n.tag}` : c.ig ? `Publicações recolhidas com "${n.k}", 90 dias` : `Nenhuma publicação recolhida com "${n.k}"`} href={n.instagram?.url ?? igUrl} />
        <Stat net="TikTok" value={c.ttTop ? fmt(c.ttTop) : n.tiktok?.topViews != null ? fmt(n.tiktok.topViews) : c.tt ? fmt(c.tt) : ""} label={c.ttTop || n.tiktok?.topViews != null ? `Visualizações do vídeo principal com "${n.k}"` : c.tt ? `Vídeos recolhidos com "${n.k}", 90 dias` : `Nenhum vídeo recolhido com "${n.k}"`} href={n.tiktok?.url ?? ttUrl} />
        <Stat net="Facebook" value={n.facebook ? (n.facebook.capped ? "10+" : String(n.facebook.ads)) : c.fb ? fmt(c.fb) : ""} label={n.facebook ? `Anúncios ativos com "${n.k}"` : c.fb ? `Publicações dos concorrentes com "${n.k}", 90 dias` : `Nenhum anúncio ou publicação com "${n.k}"`} href={n.facebook?.url} />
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


/* ---------- Hashtags do nicho ---------- */
interface TagRow { tag: string; posts: number; accounts: number; sources: string[] }
/** Todas as hashtags do nicho encontradas nos dados já recolhidos (concorrentes, publicações das hashtags no Instagram, vídeos do TikTok, relacionadas). Sem custo. */
function nicheHashtags(brand: Brand, data: RadarData | undefined, posts: CompetitorPost[]): TagRow[] {
  const stems = nicheStems([...monitoredKw(brand), ...activeKw(brand, ["nucleo", "nicho"]), ...(data?.networks ?? []).map((n) => n.k)]);
  if (!stems.length) return [];
  const m = new Map<string, { posts: number; acc: Set<string>; src: Set<string> }>();
  const add = (raw: string, who: string, src: string) => {
    const t = raw.replace(/^#/, "").toLowerCase();
    if (t.length < 3 || !isNicheTag(t, stems, brand.name)) return;
    const o = m.get(t) ?? { posts: 0, acc: new Set<string>(), src: new Set<string>() };
    o.posts++; if (who) o.acc.add(who.toLowerCase()); o.src.add(src); m.set(t, o);
  };
  const tagsIn = (text: string) => [...new Set((text.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((x) => x.toLowerCase()))];
  for (const p of posts) for (const t of tagsIn(p.caption)) add(t, p.handle || p.competitor_id, "Concorrentes");
  for (const t of data?.instagram.tags ?? []) for (const p of t.posts) for (const h of new Set([...p.tags, ...tagsIn(p.caption).map((x) => x.slice(1))])) add(h, p.owner, "Instagram");
  for (const x of data?.tiktok.keyword ?? []) for (const v of x.videos) for (const h of tagsIn(v.caption)) add(h, v.author, "TikTok");
  for (const n of data?.networks ?? []) for (const r of n.instagram?.related ?? []) add(r, "", "Instagram");
  return [...m.entries()].map(([tag, o]) => ({ tag, posts: o.posts, accounts: o.acc.size, sources: [...o.src] }))
    .sort((a, b) => b.accounts - a.accounts || b.posts - a.posts).slice(0, 60);
}

function NicheHashtags({ rows }: { rows: TagRow[] }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, 24);
  const max = Math.max(...rows.map((r) => r.posts));
  return (
    <section className="ov-panel" aria-labelledby="ts-tags">
      <div className="ov-h"><h2 id="ts-tags">Hashtags do nicho</h2><span className="ov-meta">{rows.length} hashtags nas publicações dos concorrentes, do Instagram e do TikTok</span></div>
      <div className="ts-tags">
        {shown.map((r) => (
          <a key={r.tag} className="ts-tag" href={`https://www.instagram.com/explore/tags/${encodeURIComponent(r.tag)}/`} target="_blank" rel="noreferrer">
            <span className="ts-tag-n">#{r.tag}</span>
            <span className="tr-track"><i style={{ width: `${Math.max(6, (r.posts / max) * 100)}%` }} /></span>
            <span className="tiny muted">{r.posts} {r.posts === 1 ? "publicação" : "publicações"}{r.accounts ? ` · ${r.accounts} ${r.accounts === 1 ? "conta" : "contas"}` : ""}</span>
            <span className="ts-tag-src" aria-label={r.sources.join(", ")}>{r.sources.map((x) => <span key={x} title={x}>{x === "Concorrentes" ? <Users size={11} aria-hidden /> : <PlatformIcon name={x} size={11} />}</span>)}</span>
          </a>
        ))}
      </div>
      {rows.length > 24 && <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setAll((v) => !v)}>{all ? "Mostrar menos" : `Mostrar todas (${rows.length})`}</button>}
    </section>
  );
}

/* ---------- Publicações dos concorrentes ---------- */
const inter = (p: CompetitorPost) => (p.likes ?? 0) + (p.comments ?? 0) + (p.shares ?? 0);
function RivalPosts({ posts, names }: { posts: CompetitorPost[]; names: Map<string, string> }) {
  const [net, setNet] = useState("Todas");
  const [n, setN] = useState(12);
  const list = useMemo(() => {
    // Habitual = mediana das interações de cada conta em cada rede, em todas as publicações recolhidas.
    const med = new Map<string, number>();
    const by = new Map<string, number[]>();
    for (const p of posts) { const k = `${p.competitor_id}|${p.platform}`; by.set(k, [...(by.get(k) ?? []), inter(p)]); }
    for (const [k, v] of by) { const a = [...v].sort((x, y) => x - y); med.set(k, a.length % 2 ? a[a.length >> 1] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2); }
    return posts.filter((p) => (ageDays(p.posted_at) ?? 99) <= 30)
      .map((p) => { const md = med.get(`${p.competitor_id}|${p.platform}`) ?? 0; const cnt = by.get(`${p.competitor_id}|${p.platform}`)?.length ?? 0; return { p, x: md > 0 && cnt >= 6 ? inter(p) / md : null }; })
      .sort((a, b) => inter(b.p) - inter(a.p))
      // Variedade: cada conta entra no máximo 3 vezes por cada 12 publicações mostradas.
      .map((x, i, arr) => ({ ...x, r: arr.slice(0, i).filter((y) => y.p.competitor_id === x.p.competitor_id).length }))
      .sort((a, b) => Math.floor(a.r / 3) - Math.floor(b.r / 3) || inter(b.p) - inter(a.p));
  }, [posts]);
  const nets = ["Todas", ...new Set(list.map((x) => x.p.platform))];
  const shown = list.filter((x) => net === "Todas" || x.p.platform === net);
  if (!list.length) return null;
  return (
    <section className="ov-panel" aria-labelledby="ts-rivals">
      <div className="ov-h"><h2 id="ts-rivals">Publicações dos concorrentes</h2><span className="ov-meta">{shown.length} nos últimos 30 dias, por interações</span><span className="spacer" /><Link href="/concorrentes" className="ov-link">Concorrentes</Link></div>
      {nets.length > 2 && <div className="tr-seg" role="tablist" aria-label="Rede">{nets.map((x) => <button key={x} role="tab" aria-selected={net === x} className={net === x ? "on" : ""} onClick={() => { setNet(x); setN(12); }}>{x}</button>)}</div>}
      <div className="rd-posts ts-rposts">{shown.slice(0, n).map(({ p, x }) => (
        <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="rd-post">
          <Media url={p.media_url || undefined} seed={p.id} className="rd-post-img" />
          <b className="small">{names.get(p.competitor_id) ?? `@${p.handle}`}</b>
          <span className="tiny muted rd-cap">{p.caption.split("\n")[0]}</span>
          <span className="tiny">{fmt(inter(p))} interações{x != null ? ` · ${x.toLocaleString("pt-PT", { maximumFractionDigits: 1 })}× o habitual` : ""}</span>
          <span className="tiny faint">{p.platform} · {ageLabel(p.posted_at).toLowerCase()}</span>
        </a>
      ))}</div>
      {shown.length > n && <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setN((v) => v + 12)}>Mostrar mais ({shown.length - n})</button>}
    </section>
  );
}

export function RadarPage({ brand }: { brand: Brand }) {
  const { upsert, db } = useStore();
  const { data, base, pending, ads, trends, busy, err } = useRadar(brand);
  const rivals = useMemo(() => db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)), [db.competitors, brand.id]);
  const rivalPosts = useMemo(() => { const ids = new Set(rivals.map((c) => c.id)); return db.competitor_posts.filter((p) => p.brand_id === brand.id && ids.has(p.competitor_id)); }, [db.competitor_posts, rivals, brand.id]);
  const rivalNames = useMemo(() => new Map(rivals.map((c) => [c.id, c.name])), [rivals]);
  const tagRows = useMemo(() => nicheHashtags(brand, data, rivalPosts.filter((p) => (ageDays(p.posted_at) ?? 999) <= 90)), [brand, data, rivalPosts]);
  const [kwTag, setKwTag] = useState("");
  const [tagSel, setTagSel] = useState("");
  const country = COUNTRY[data?.country ?? (brand.country || "PT").toUpperCase()] ?? (brand.country || "PT");
  // "Todas": as publicações de todas as hashtags, sem repetidas, primeiro as que têm imagem.
  const igAll = useMemo(() => {
    const by = new Map<string, IgTagPost>();
    for (const t of data?.instagram.tags ?? []) for (const p of t.posts) if (!by.has(p.url)) by.set(p.url, p);
    return [...by.values()].sort((a, b) => tagInteractions(b) - tagInteractions(a));
  }, [data]);
  const [igN, setIgN] = useState(12);
  const tag = data?.instagram.tags.find((t) => t.tag === tagSel);
  const igPosts = [...(tag?.posts ?? igAll)].sort((a, b) => Number(!!b.image) - Number(!!a.image));
  const rising = useMemo(() => (trends?.trends ?? []).flatMap((t) => t.rising.slice(0, 4).map((r) => ({ ...r, term: t.term }))).slice(0, 8), [trends]);
  const signals = useMemo(() => (data ? radarSignals(data, base, { rising, trends: trends?.trends, tags: rivalTagSignals(rivalPosts, nicheStems(activeKw(brand, ["nucleo", "nicho"])), brand.name) }) : []), [data, base, rising, trends, rivalPosts, brand]);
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
  // Um anúncio de cada palavra de cada vez e sem repetidos, para mostrar vários produtos.
  const kwAds = useMemo(() => {
    const per = (data?.networks ?? []).map((n) => (n.facebook?.samples ?? []).map((a) => ({ ...a, k: n.k })));
    const out: (typeof per)[number] = [];
    for (let r = 0; per.some((l) => l[r]); r++) for (const l of per) if (l[r] && !out.some((x) => (x.url && x.url === l[r].url) || (x.page === l[r].page && x.body === l[r].body))) out.push(l[r]);
    return out;
  }, [data]);
  const kwAdCounts = (data?.networks ?? []).filter((n) => n.facebook);
  const news = data?.news ?? [];
  const gNow = (data?.google.now ?? []).filter((g) => !isSensitive(g.title));

  return (
    <div className="rd">
      <Status busy={busy} err={err} data={data} base={base} pending={pending} />

      {data && <Summary signals={signals} seasons={seasons} news={news.length} />}

      {data && signals.length > 0 && <SignalsTable signals={signals} brand={brand} />}

      {data && (
        <section className="ov-panel" aria-labelledby="rd-brand">
          <div className="ov-h"><h2 id="rd-brand">Oportunidades recomendadas</h2><span className="ov-meta">Selecionadas por adequação à {brand.name}, segurança do tema e momento</span></div>
          {data.ideas.length ? (
            <div className="rd-ideas">{data.ideas.map((i) => <IdeaCard key={`${i.source}-${i.trend}`} i={i} brand={brand} stage={stageFor(i)} />)}</div>
          ) : <p className="tiny faint" style={{ margin: 0 }}>Nenhuma tendência desta recolha cumpre os critérios de adequação ao nicho.</p>}
        </section>
      )}

      {data?.networks?.length ? <NicheKeywords nets={data.networks} brand={brand} country={country} data={data} rivalPosts={rivalPosts} /> : null}

      <NicheHashtags rows={tagRows} />

      <RivalPosts posts={rivalPosts} names={rivalNames} />

      <Seasonality seasons={seasons} brand={brand} />

      <Trends brand={brand} save={(b) => upsert("brands", b)} />

      {data && (
        <>
          <section className="ov-panel" aria-labelledby="rd-tt">
            <div className="ov-h"><h2 id="rd-tt"><PlatformIcon name="TikTok" size={14} /> TikTok</h2><span className="ov-meta">Vídeos com mais visualizações nas hashtags do nicho, em português, últimos 90 dias</span></div>
            {tkCur ? (
              <>
                <div className="tr-seg" role="tablist" aria-label="Hashtag">{tkKw.map((x) => <button key={x.tag} role="tab" aria-selected={x.tag === tkCur.tag} className={x.tag === tkCur.tag ? "on" : ""} onClick={() => setKwTag(x.tag)}>#{x.tag}</button>)}</div>
                <div className="tr-videos">{tkCur.videos.slice(0, 12).map((v) => (
                  <a key={v.url} href={v.url} target="_blank" rel="noreferrer" className="tr-video">
                    <Media url={v.cover || undefined} seed={v.url} className="tr-video-img" />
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
            {data.instagram.tags.length > 1 && <div className="tr-seg" role="tablist" aria-label="Hashtag">
              <button role="tab" aria-selected={!tag} className={tag ? "" : "on"} onClick={() => { setTagSel(""); setIgN(12); }}>Todas <span className="ts-n">{igAll.length}</span></button>
              {data.instagram.tags.map((t) => <button key={t.tag} role="tab" aria-selected={tag?.tag === t.tag} className={tag?.tag === t.tag ? "on" : ""} onClick={() => { setTagSel(t.tag); setIgN(12); }}>#{t.tag} <span className="ts-n">{t.posts.length}</span></button>)}
            </div>}
            {igPosts.length ? (
              <>
                <div className="rd-posts">{igPosts.slice(0, igN).map((p) => (
                  <a key={p.url} href={p.url} target="_blank" rel="noreferrer" className="rd-post">
                    <Media url={p.image || undefined} seed={p.url} className="rd-post-img" />
                    <b className="small">@{p.owner}</b>
                    <span className="tiny muted rd-cap">{p.caption.split("\n")[0]}</span>
                    <span className="tiny">{[`${fmt(tagInteractions(p))} interações`, p.type, p.date ? ageLabel(p.date).toLowerCase() : ""].filter(Boolean).join(" · ")}</span>
                  </a>
                ))}</div>
                {igPosts.length > igN && <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setIgN((v) => v + 12)}>Mostrar mais ({igPosts.length - igN})</button>}
                {tag && (tag.median != null || tag.related.length > 0) && <p className="tiny muted" style={{ margin: 0 }}>{tag.median != null ? `Mediana das publicações principais: ${fmt(tag.median)} interações. ` : ""}{tag.related.length ? `Hashtags utilizadas em conjunto: ${tag.related.slice(0, 6).map((r) => `#${r.tag}`).join(" ")}` : ""}</p>}
              </>
            ) : <p className="tiny faint" style={{ margin: 0 }}>Sem publicações do nicho em português nesta recolha.</p>}
          </section>

          <section className="ov-panel" aria-labelledby="rd-ads">
            <div className="ov-h"><h2 id="rd-ads"><PlatformIcon name="Facebook" size={14} /> {ads.length ? "Anúncios recentes dos concorrentes" : "Anúncios ativos no nicho"}</h2><span className="ov-meta">{ads.length ? "Biblioteca de Anúncios da Meta, iniciados nos últimos 7 dias" : `Biblioteca de Anúncios da Meta, ${country}, por palavra-chave`}</span><span className="spacer" /><Link href="/concorrentes" className="ov-link">Paid Media</Link></div>
            {ads.length ? (
              <div className="rd-ads">{ads.slice(0, 12).map((a) => (
                <a key={a.id} href={a.libraryUrl} target="_blank" rel="noreferrer" className="rd-ad">
                  <Media url={a.image} seed={a.id} className="rd-ad-img" kind={a.video ? "video" : "image"} />
                  <span className="tr-adtext"><b className="small">{a.pageName}</b><span className="tiny muted">Ativo desde {day(a.started)}{a.versions > 1 ? ` · ${a.versions} versões` : ""}</span>
                  <span className="tiny rd-cap">{a.body.replace(/<[^>]+>/g, " ").slice(0, 140)}</span></span>
                </a>
              ))}</div>
            ) : kwAds.length ? (
              <div className="rd-ads">{kwAds.slice(0, 12).map((a, i) => (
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
