"use client";
/**
 * Concorrentes > Orgânico: tudo a partir das publicações públicas recolhidas (marca e concorrentes).
 * Período 7, 14 ou 30 dias; contas lado a lado; o que funcionou excecionalmente bem (vezes a mediana da própria conta);
 * análise das publicações (o que rende face ao habitual de cada conta, `rivals-posts.tsx`); temas e tom num bloco fechado. Só concorrentes com publicações; a própria marca não aparece.
 * Os temas e o tom refazem-se sozinhos quando entram publicações novas que ainda não foram lidas.
 */
import { useEffect, useMemo, useState } from "react";
import { isShown } from "@/lib/handles";
import { ExternalLink } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { stratOf } from "@/lib/strategy";
import { saveStrat } from "./estrategia/shared";
import { AXES } from "./estrategia/voz";
import { interactions, scorePosts, type Scored } from "@/lib/outliers";
import { fmt } from "@/lib/metrics";
import type { Brand, Competitor, CompetitorPost, StratTheme } from "@/lib/types";
import { Media, Modal, Seg } from "./ui";
import { IdeaActions } from "./to-brainstorm";
import type { IdeaDraft } from "@/lib/idea-bank";
import { Placeholder } from "./analytics";
import { PlatformIcon } from "./platform-icon";
import { useLastRefresh } from "./freshness";
import { RivalsPostAnalysis } from "./rivals-posts";
import { CompetitiveSummary, ContentRecommendations, TagRecommendations } from "./competitive";
import { useVoice } from "@/lib/use-voice";
import { useContentTags } from "./content-analysis";
import { isLive, postApi } from "@/lib/api-client";
import { fullTag, type PostTags, type TagsData } from "@/lib/content-shared";
import { RIVAL_IDEAS_ID, ideasKey, type IdeaAsk, type IdeaSource, type RivalIdea, type RivalIdeasData } from "@/lib/rival-ideas-shared";
import { TAG_DIM_LABEL, contentPlan, followerSeries, hashtagStats, opportunities, setRows, tagPlan, type FollowerDays, type TagPlan } from "@/lib/competitive";
import { AccountsTable, BestTime, DailyTable, FollowerGrowth, Hashtags, InteractionTypes, PostsBoard, ProfileGrowth, PublishingBehavior, colorFor } from "./rivals-tabs";
import { analysePosts } from "@/lib/post-analysis";
import { activeKw } from "@/lib/keywords-shared";
import { nicheStems } from "@/lib/radar-shared";

const DAY = 86400000;
const THEME_COLORS = ["#e7c7b3", "#c7d6bf", "#e5c6cb", "#d6d0e6", "#f0dfb8", "#bfd6d9", "#e3d3c4", "#cfd8c8", "#ead1d6", "#dcdce1"];
const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const firstLine = (t: string) => clip((t.split("\n").find((l) => l.trim()) ?? "").trim(), 110);
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); if (!s.length) return 0; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const ago = (iso: string) => { const d = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / DAY)); return d === 0 ? "hoje" : d === 1 ? "ontem" : `há ${d} dias`; };
const times = (r: number) => `×${r.toLocaleString("pt-PT", { maximumFractionDigits: 1 })}`;
const FORMAT_PT: Record<string, string> = { Video: "Vídeo", Image: "Imagem", Sidecar: "Carrossel" };

type Range = "7" | "14" | "30" | "datas";
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Mantém os temas e o tom de voz atualizados quando entram publicações novas (corre escondido, uma vez por sessão). */
function useKeepReadings(brand: Brand, accounts: Competitor[], posts: CompetitorPost[]) {
  const { upsert } = useStore();
  const save = (b: Brand) => upsert("brands", b);
  const st = stratOf(brand);
  const last = useLastRefresh(brand.id);
  const classified = useMemo(() => new Set((st.themes ?? []).flatMap((t) => t.posts)), [st.themes]);
  const recent = posts.filter((p) => Date.parse(p.posted_at) > Date.now() - 30 * DAY);
  const unread = recent.filter((p) => !classified.has(p.id)).length;
  const themesStale = recent.length >= 6 && unread / recent.length > 0.3;
  const name = new Map(accounts.map((c) => [c.id, `${c.kind === "marca" ? "MARCA" : "concorrente"} ${c.name}`]));
  const themes = useTool<{ themes: StratTheme[] }>("temas", {
    brandId: brand.id,
    after: themesStale ? last || undefined : undefined,
    auto: () => (posts.length ? { brand, posts: posts.slice().sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, 220).map((p) => `${p.id} · ${name.get(p.competitor_id) ?? "?"} · ${p.platform} ${p.media_type} · ${clip(p.caption.replace(/\s+/g, " "), 220)}`).join("\n"), signals: "" } : null),
  });
  useEffect(() => {
    if (!themes.data || (st.themesAt && themes.at && themes.at <= st.themesAt)) return;
    const ids = new Set(posts.map((p) => p.id));
    const clean = themes.data.themes.map((x) => ({ name: x.name, description: x.description, posts: x.posts.filter((i) => ids.has(i)), signals: x.signals ?? [] })).filter((x) => x.posts.length);
    if (clean.length) saveStrat(brand, save, { themes: clean, themesAt: new Date().toISOString() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themes.data, themes.at]);

  const measured = new Set((st.voice?.measured ?? []).map((m) => m.id));
  const withText = accounts.filter((c) => posts.some((p) => p.competitor_id === c.id && p.caption.trim().length > 30));
  const voiceStale = withText.some((c) => !measured.has(c.id));
  const voice = useTool<{ accounts: { id: string; axes: number[] }[] }>("voz", {
    brandId: brand.id,
    after: voiceStale ? last || undefined : undefined,
    auto: () => (withText.length ? { brand, accounts: withText.map((c) => `${c.id} · ${c.name}${c.kind === "marca" ? " (MARCA)" : ""}\n` + posts.filter((p) => p.competitor_id === c.id && p.caption.trim().length > 30).sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, c.kind === "marca" ? 16 : 8).map((p) => `- ${clip(p.caption, 320)}`).join("\n")).join("\n\n") } : null),
  });
  useEffect(() => {
    if (!voice.data || (st.voiceAt && voice.at && voice.at <= st.voiceAt)) return;
    const ids = new Map(accounts.map((c) => [c.id, c]));
    const fresh = voice.data.accounts.filter((a) => ids.has(a.id) && a.axes.length === 4).map((a) => ({ id: a.id, name: ids.get(a.id)!.name, kind: (ids.get(a.id)!.kind === "marca" ? "marca" : "concorrente") as "marca" | "concorrente", axes: a.axes.map((x) => Math.max(0, Math.min(100, Math.round(x)))) }));
    if (!fresh.length) return;
    const keep = (st.voice?.measured ?? []).filter((m) => !fresh.some((f) => f.id === m.id));
    saveStrat(brand, save, { voice: { target: st.voice?.target ?? [], ...st.voice, measured: [...keep, ...fresh] }, voiceAt: new Date().toISOString() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.data, voice.at]);
  return { themesBusy: themes.busy, voiceBusy: voice.busy };
}

/**
 * Conteúdo das publicações dos concorrentes (objetivo, tema, abertura, imagem), lido pelo modelo como as da marca
 * (`tags-rivals-<marca>`). Lê as que faltam ao abrir a página, no máximo 3 pedidos por sessão; o cron das 7h00 também lê.
 */
function useRivalTags(brand: Brand, posts: CompetitorPost[]) {
  const { db } = useStore();
  const id = `tags-rivals-${brand.id}`;
  const data = useMemo(() => db.insights.find((i) => i.id === id)?.data as unknown as TagsData | undefined, [db.insights, id]);
  const since = new Date(Date.now() - 60 * DAY).toISOString();
  const todo = posts.filter((p) => p.posted_at >= since && !fullTag(data?.tags[p.id]) && (p.caption || p.media_url)).length;
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!isLive || !todo || busy) return;
    const k = `smd-rtags-${brand.id}`;
    const runs = Number(sessionStorage.getItem(k) ?? 0);
    if (runs >= 3) return;
    sessionStorage.setItem(k, String(runs + 1));
    setBusy(true);
    postApi("/api/content-tags", { brand_id: brand.id, rivals: true }).catch(() => undefined).finally(() => setBusy(false));
  }, [brand.id, todo, busy]);
  return { data, busy: busy && todo > 0 };
}

/**
 * Publicações concretas para cada recomendação (Cat, 21/12 16:22): pede-as ao abrir o separador quando as recomendações
 * mudaram ou têm mais de 7 dias (`rivalideas-<marca>`), no máximo 2 pedidos por sessão.
 */
function useRivalIdeas(brand: Brand, plan: TagPlan | null, rivalTag: (id: string) => PostTags | undefined, selfTag: (id: string) => PostTags | undefined, nameOf: (id: string) => string, active: boolean) {
  const { db } = useStore();
  const voice = useVoice(brand);
  const data = useMemo(() => db.insights.find((i) => i.id === RIVAL_IDEAS_ID(brand.id))?.data as unknown as RivalIdeasData | undefined, [db.insights, brand.id]);
  const asks = useMemo<IdeaAsk[]>(() => (plan?.recs ?? []).map((r, i) => ({ r, i })).filter(({ r }) => r.kind !== "reduzir").map(({ r, i }) => {
    const src = (x: Scored, own: boolean): IdeaSource => { const t = (own ? selfTag : rivalTag)(x.post.id); return { id: x.post.id, account: own ? brand.name : nameOf(x.post.competitor_id), caption: x.post.caption ?? "", angle: t?.angle ?? "", visual: t?.visual ?? "", ratio: Math.round(x.ratio * 10) / 10, format: x.post.media_type ?? "" }; };
    return { key: String(i + 1), id: `${r.kind}:${r.dim}:${r.value}`, kind: r.kind as "mais" | "manter", question: TAG_DIM_LABEL[r.dim], value: r.value, action: r.action, why: r.why, sources: [...r.examples.map((x) => src(x, false)), ...r.mine.map((x) => src(x, true))] };
  }), [plan, rivalTag, selfTag, nameOf, brand.name]);
  const key = ideasKey(asks);
  const fresh = !!data && data.key === key && Date.now() - Date.parse(data.at) < 7 * DAY && (!voice.ready || !!data.voice);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!isLive || !active || !asks.length || fresh || busy || voice.waiting) return;
    const k = `smd-rideas-${brand.id}`;
    const runs = Number(sessionStorage.getItem(k) ?? 0);
    if (runs >= 2) return;
    sessionStorage.setItem(k, String(runs + 1));
    setBusy(true);
    postApi("/api/rival-ideas", { brand_id: brand.id, asks }).catch(() => undefined).finally(() => setBusy(false));
  }, [brand.id, active, asks, fresh, busy, voice.waiting]);
  // Ideias guardadas valem para a recomendação com o mesmo id, mesmo que a ordem tenha mudado.
  const byRec = useMemo(() => {
    const out: Record<string, RivalIdea> = {};
    if (!data) return out;
    const old = data.key.split("|");
    for (const a of asks) { const j = old.indexOf(a.id); const x = j >= 0 ? data.ideas[String(j + 1)] : undefined; if (x) out[a.id] = x; }
    return out;
  }, [data, asks]);
  return { ideas: byRec, busy };
}

interface AccStat { c: Competitor; posts: CompetitorPost[]; scored: Scored[]; med: number; best: number; followers: number | null }

export type OrgTab = "visao" | "publicacoes" | "conteudo" | "oportunidades" | "conta" | "encontrar";
const TABS: { v: OrgTab; label: string }[] = [
  { v: "visao", label: "Visão geral" }, { v: "publicacoes", label: "Publicações" }, { v: "conteudo", label: "Conteúdo" },
  { v: "oportunidades", label: "Recomendações" }, { v: "conta", label: "Por concorrente" }, { v: "encontrar", label: "Encontrar concorrentes" },
];

/**
 * Seis separadores (Cat, 21/12 13:12): Visão geral (Sprout Social), Publicações (Hootsuite), Conteúdo (o que funciona,
 * hashtags e melhor altura como no Minter.io, temas e tom), Oportunidades, Por concorrente (perfil estilo Social Blade)
 * e Encontrar concorrentes (`find`, montado pela página). O período vale para todos.
 */
export function RivalsOrganic({ brand, find }: { brand: Brand; find: React.ReactNode }) {
  const { db } = useStore();
  const [tab, setTab] = useState<OrgTab>("visao");
  const [range, setRange] = useState<Range>("30");
  const [from, setFrom] = useState(isoDay(Date.now() - 30 * DAY));
  const [to, setTo] = useState(isoDay(Date.now()));
  const [open, setOpen] = useState<string>("");
  const [detail, setDetail] = useState<string>("");
  // Ligações da Visão geral: ?conta=<id> abre o perfil da conta e ?publicacao=<id> abre a publicação em detalhe; ?separador= escolhe o separador.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("conta")) { setOpen(q.get("conta")!); setTab("conta"); }
    if (q.get("publicacao")) setDetail(q.get("publicacao")!);
    const t = q.get("separador") as OrgTab | null;
    if (t && TABS.some((x) => x.v === t)) setTab(t);
  }, []);
  const go = (t: OrgTab) => { setTab(t); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const openAccount = (id: string) => { setOpen(id); go("conta"); };
  const accounts = useMemo(() => db.competitors.filter((c) => c.brand_id === brand.id && isShown(c)).sort((a, b) => (a.kind === "marca" ? -1 : b.kind === "marca" ? 1 : a.name.localeCompare(b.name))), [db.competitors, brand.id]);
  const all = useMemo(() => db.competitor_posts.filter((p) => p.brand_id === brand.id), [db.competitor_posts, brand.id]);
  const busy = useKeepReadings(brand, accounts, all);
  const st = stratOf(brand);
  const since = range === "datas" ? Date.parse(`${from}T00:00:00`) : Date.now() - Number(range) * DAY;
  const until = range === "datas" ? Date.parse(`${to}T23:59:59`) : Date.now() + DAY;
  // A mediana de cada conta usa todo o histórico recolhido (mais estável); o período filtra o que se mostra.
  const scoredAll = useMemo(() => scorePosts(all), [all]);
  const inRange = (p: CompetitorPost) => { const t = Date.parse(p.posted_at); return t >= since && t <= until; };
  const days = Math.max(1, Math.round((Math.min(until, Date.now()) - since) / DAY));

  const stats: AccStat[] = accounts.map((c) => {
    const mine = scoredAll.filter((s) => s.post.competitor_id === c.id);
    const cur = mine.filter((s) => inRange(s.post));
    return { c, posts: cur.map((s) => s.post), scored: cur, med: median(cur.map((s) => s.total)), best: Math.max(0, ...cur.map((s) => s.ratio)), followers: c.followers ?? c.tiktok_followers ?? null };
  });
  // Só concorrentes com publicações recolhidas: a própria marca e contas sem publicações não aparecem.
  const hasPosts = new Set(all.map((p) => p.competitor_id));
  const rivals = stats.filter((s) => s.c.kind !== "marca" && hasPosts.has(s.c.id));
  const self = stats.find((s) => s.c.kind === "marca");
  const rivalIds = new Set(rivals.map((r) => r.c.id));


  // Temas: id da publicação -> tema.
  const themes = st.themes ?? [];
  const themeOf = useMemo(() => { const m = new Map<string, string>(); themes.forEach((t) => t.posts.forEach((id) => m.set(id, t.name))); return m; }, [themes]);
  const color2 = (name: string) => THEME_COLORS[Math.max(0, themes.findIndex((t) => t.name === name)) % THEME_COLORS.length];
  const shareOf = (s: AccStat) => {
    const counts = new Map<string, number>();
    for (const p of s.posts) { const t = themeOf.get(p.id); if (t) counts.set(t, (counts.get(t) ?? 0) + 1); }
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    return { total, parts: themes.map((t) => ({ name: t.name, n: counts.get(t.name) ?? 0 })).filter((x) => x.n).map((x) => ({ ...x, pct: total ? x.n / total : 0 })) };
  };

  const ideaOf = (s: Scored): IdeaDraft => {
    const who = accounts.find((c) => c.id === s.post.competitor_id)?.name ?? "concorrente";
    const theme = themeOf.get(s.post.id) ?? "", use = st.why?.[s.post.id]?.replicate;
    return {
      title: `Versão da marca: ${firstLine(s.post.caption) || `publicação de ${who}`}`, page: "Concorrentes", section: `Publicação de ${who}`, href: `/concorrentes?conta=${encodeURIComponent(s.post.competitor_id)}&publicacao=${encodeURIComponent(s.post.id)}`,
      why: `${who}: ${s.ratio > 0 ? `${times(s.ratio)} a interação habitual da conta, ` : ""}${fmt(s.total)} interações.${theme ? ` Tema: ${theme}.` : ""}${use ? ` Como usar: ${use}` : ""}`,
      url: s.post.url, pillar: theme, format: FORMAT_PT[s.post.media_type] ?? s.post.media_type,
    };
  };

  const voice = st.voice?.measured ?? [];
  const detailPost = scoredAll.find((x) => x.post.id === detail);
  const nameOf = (id: string) => accounts.find((c) => c.id === id)?.name ?? "";

  // Resumo (a marca face à mediana dos concorrentes) e Oportunidades, acrescentados a 21/12 a pedido da Cat.
  const words = useMemo(() => activeKw(brand, ["nucleo", "nicho"], 40), [brand]);
  const stems = useMemo(() => nicheStems(words), [words]);
  const rivalKey = [...rivalIds].join();
  const rows = useMemo(() => setRows(accounts.filter((c) => c.kind === "marca" || rivalIds.has(c.id)), all.filter((p) => rivalIds.has(p.competitor_id) || p.competitor_id === self?.c.id), brand.id, since, until, stems),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, brand.id, since, until, stems, rivalKey, self?.c.id]);
  const rateOf = new Map(rows.map((r) => [r.c.id, r]));
  const inPeriod = (x: Scored) => { const t = Date.parse(x.post.posted_at); return t >= since && t <= until; };
  const analysis = useMemo(() => analysePosts(all.filter((p) => rivalIds.has(p.competitor_id)), all.filter((p) => p.competitor_id === self?.c.id), words, (p) => { const t = Date.parse(p.posted_at); return t >= since && t <= until; }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, words, since, until, self?.c.id, rivalKey]);
  const opps = opportunities({
    brandName: brand.name, works: analysis.works, rows, themes,
    rivalScored: scoredAll.filter((x) => rivalIds.has(x.post.competitor_id) && inPeriod(x)),
    selfScored: scoredAll.filter((x) => x.post.competitor_id === self?.c.id && inPeriod(x)), days,
  });


  // Seguidores por dia (gravados pela atualização diária) e cores de cada conta nos gráficos.
  const fdays = (db.insights.find((i) => i.id === `followers-${brand.id}`)?.data as { days?: FollowerDays } | undefined)?.days;
  const setAccounts = useMemo(() => [...(self ? [self.c] : []), ...rivals.map((r) => r.c)],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rivalKey, self?.c.id]);
  const color = useMemo(() => colorFor(setAccounts.map((c) => c.id), self?.c.id), [setAccounts, self?.c.id]);
  const lastFollowers = useMemo(() => new Map(followerSeries(fdays, setAccounts.map((c) => c.id), 0, Date.now()).map((s) => [s.id, s])), [fdays, setAccounts]);
  const followersOfId = (id: string) => { const c = accounts.find((x) => x.id === id); return lastFollowers.get(id)?.now ?? (c ? (c.followers ?? c.tiktok_followers ?? null) : null); };
  const netFollowers = (p: CompetitorPost) => { const c = accounts.find((x) => x.id === p.competitor_id); if (!c) return null; return p.platform === "TikTok" ? c.tiktok_followers ?? null : p.platform === "Facebook" ? null : c.followers ?? null; };
  const rivalScoredPeriod = useMemo(() => rivals.flatMap((s) => s.scored),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rivalKey, since, until, scoredAll]);
  const selfScoredPeriod = self?.scored ?? [];
  const selfPostsAll = all.filter((p) => p.competitor_id === self?.c.id);
  const current = rivals.find((r) => r.c.id === open) ?? rivals[0];
  // Conteúdo (objetivo, tema, abertura, imagem) das publicações da marca e dos concorrentes.
  const brandTags = useContentTags(brand);
  const rivalTags = useRivalTags(brand, all.filter((p) => rivalIds.has(p.competitor_id)));
  const rivalTag = useMemo(() => { const t = rivalTags.data?.tags ?? {}; return (id: string) => t[id]; }, [rivalTags.data]);
  const selfTag = useMemo(() => { const t = brandTags.data?.tags ?? {}; return (id: string) => t[id]; }, [brandTags.data]);
  const tplan = useMemo(() => {
    // O período escolhido, se tiver 12 publicações dos concorrentes lidas; senão os últimos 90 dias.
    const inP = (x: Scored) => { const t = Date.parse(x.post.posted_at); return t >= since && t <= until; };
    const r = scoredAll.filter((x) => rivalIds.has(x.post.competitor_id)), m = scoredAll.filter((x) => x.post.competitor_id === self?.c.id);
    const enough = r.filter(inP).filter((x) => rivalTag(x.post.id)).length >= 12;
    const win = (x: Scored) => (enough ? inP(x) : Date.parse(x.post.posted_at) >= Date.now() - 90 * DAY);
    return tagPlan({ brandName: brand.name, days: enough ? days : 90, rivals: r.filter(win), self: m.filter(win), rivalTag, selfTag });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoredAll, rivalKey, self?.c.id, since, until, rivalTag, selfTag, brand.name, days]);
  const rivalIdeas = useRivalIdeas(brand, tplan, rivalTag, selfTag, nameOf, tab === "oportunidades");
  const plan = useMemo(() => contentPlan({ brandName: brand.name, days, rows, works: analysis.works, opps, rivalScored: rivalScoredPeriod, tags: hashtagStats(rivalScoredPeriod, selfPostsAll.filter((p) => { const t = Date.parse(p.posted_at); return t >= since && t <= until; })) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [brand.name, days, rows, analysis, rivalScoredPeriod, since, until]);

  const period = (
    <div className="row wrap" style={{ gap: 10 }}>
      <span className="small muted">Período</span>
      <Seg value={range} onChange={setRange} options={[{ v: "7" as const, label: "7 dias" }, { v: "14", label: "14 dias" }, { v: "30", label: "30 dias" }, { v: "datas", label: "Datas" }]} />
      {range === "datas" && (
        <span className="row rv-dates">
          <label className="tiny muted">De <input type="date" className="input" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
          <label className="tiny muted">a <input type="date" className="input" value={to} min={from} max={isoDay(Date.now())} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
        </span>
      )}
      {(busy.themesBusy || busy.voiceBusy) && <span className="tiny muted">A ler as publicações novas…</span>}
    </div>
  );
  const empty = <div className="card pad"><Placeholder kind="tiles" note="Os concorrentes aparecem aqui quando as publicações deles forem recolhidas" /></div>;

  return (
    <div className="col" style={{ gap: 16 }}>
      <nav className="ct-tabs" role="tablist" aria-label="Análise de concorrentes" onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const i = TABS.findIndex((t) => t.v === tab), n = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
        setTab(n.v); (e.currentTarget.querySelector(`[data-tab="${n.v}"]`) as HTMLElement | null)?.focus();
      }}>
        {TABS.map((t) => <button key={t.v} data-tab={t.v} role="tab" aria-selected={tab === t.v} tabIndex={tab === t.v ? 0 : -1} className={tab === t.v ? "on" : ""} onClick={() => setTab(t.v)}>{t.label}{t.v === "oportunidades" && (tplan ?? plan).recs.length ? <span className="ct-count">{tplan ? Math.min(4, tplan.recs.length) : plan.recs.length}</span> : null}</button>)}
      </nav>

      {tab !== "encontrar" && period}

      {tab === "visao" && (!rivals.length ? empty : (
        <>
          <CompetitiveSummary rows={rows} brand={brand} />
          <FollowerGrowth days={fdays} accounts={setAccounts} since={since} until={until} color={color} nameOf={(id) => (id === self?.c.id ? brand.name : nameOf(id))} />
          <div className="grid g2">
            <PublishingBehavior rows={rows} posts={all} brand={brand} since={since} until={until} />
            <InteractionTypes rows={rows} posts={all} brand={brand} since={since} until={until} />
          </div>
          <AccountsTable rows={rows} brand={brand} followers={followersOfId} onOpen={openAccount} onPost={setDetail} />
        </>
      ))}

      {tab === "publicacoes" && (!rivals.length ? empty : (
        <PostsBoard list={rivalScoredPeriod} accounts={rivals.map((r) => r.c)} nameOf={nameOf} followersOf={netFollowers} onPost={setDetail} />
      ))}

      {tab === "conteudo" && (!rivals.length ? empty : (
        <>
          <RivalsPostAnalysis brand={brand} rivals={all.filter((p) => rivalIds.has(p.competitor_id))} self={selfPostsAll} accounts={rivals.map((r) => r.c)} since={since} until={until} onPost={setDetail} />
          <div className="grid g2">
            <Hashtags rivals={rivalScoredPeriod} brandPosts={selfPostsAll.filter((p) => { const t = Date.parse(p.posted_at); return t >= since && t <= until; })} brand={brand} />
            <BestTime rivals={rivalScoredPeriod} selfBest={selfScoredPeriod} />
          </div>
          <ThemesAndTone rivals={rivals} stats={stats} themes={themes} themeOf={themeOf} color={color2} shareOf={shareOf} voice={voice} hasPosts={hasPosts} busy={busy} />
        </>
      ))}

      {tab === "oportunidades" && (!rivals.length ? empty : tplan ? <TagRecommendations plan={tplan} brand={brand} onPost={setDetail} nameOf={nameOf} rivalTag={rivalTag} selfTag={selfTag} ideas={rivalIdeas.ideas} busy={rivalIdeas.busy} /> : (
        <>
          {rivalTags.busy && <span className="tiny muted">A ler o conteúdo das publicações dos concorrentes…</span>}
          <ContentRecommendations plan={plan} brand={brand} onPost={setDetail} nameOf={nameOf} />
        </>
      ))}

      {tab === "conta" && (!current ? empty : (
        <>
          <div className="rv-who" role="tablist" aria-label="Concorrente">
            {rivals.map(({ c }) => <button key={c.id} role="tab" aria-selected={current.c.id === c.id} className={current.c.id === c.id ? "on" : ""} onClick={() => setOpen(c.id)}>{c.name}</button>)}
          </div>
          <RivalProfile key={current.c.id} s={current} me={self} days={days} brand={brand} onPost={setDetail} themeOf={themeOf} color={color2} voice={voice.find((m) => m.id === current.c.id)?.axes} myVoice={voice.find((m) => m.kind === "marca")?.axes} shareOf={shareOf}
            kpis={(() => {
              const r = rateOf.get(current.c.id), f = lastFollowers.get(current.c.id);
              return [
                { label: "Seguidores", value: followersOfId(current.c.id) != null ? fmt(followersOfId(current.c.id)!) : "–" },
                { label: "Variação em 30 dias", value: f?.d30 != null ? `${f.d30 > 0 ? "+" : f.d30 < 0 ? "−" : ""}${fmt(Math.abs(f.d30))}` : "–" },
                { label: "Publicações por semana", value: r?.n ? r.perWeek.toLocaleString("pt-PT", { maximumFractionDigits: 1 }) : "–" },
                { label: "Taxa de interação", value: r?.rate != null ? `${r.rate.toLocaleString("pt-PT", { maximumFractionDigits: 2 })}%` : "–" },
                { label: "Interações (mediana)", value: fmt(Math.round(current.med)) },
                { label: "Melhor publicação", value: current.best ? times(current.best) : "–" },
              ];
            })()}
            extra={(
              <div className="grid g2 ct-prof-grid">
                <div className="col" style={{ gap: 16 }}>
                  <ProfileGrowth days={fdays} id={current.c.id} since={since} until={until} />
                  <DailyTable days={fdays} id={current.c.id} posts={current.posts} since={since} until={until} />
                </div>
                <div className="col" style={{ gap: 16 }}>
                  <Hashtags rivals={current.scored} brandPosts={selfPostsAll} brand={brand} title="Hashtags" />
                  <BestTime rivals={current.scored} title="Melhor altura" who="da conta" />
                </div>
              </div>
            )} />
        </>
      ))}

      {tab === "encontrar" && find}

      {detailPost && <PostDetail x={detailPost} name={nameOf(detailPost.post.competitor_id) || brand.name} theme={themeOf.get(detailPost.post.id)} why={st.why?.[detailPost.post.id]?.pattern} idea={<IdeaActions brand={brand} draft={ideaOf(detailPost)} />} onClose={() => setDetail("")} />}
    </div>
  );
}

/** Temas e tom de cada concorrente: peso de cada tema e réguas do tom de voz, medidos nas publicações. */
function ThemesAndTone({ rivals, stats, themes, themeOf, color, shareOf, voice, hasPosts, busy }: { rivals: AccStat[]; stats: AccStat[]; themes: StratTheme[]; themeOf: Map<string, string>; color: (n: string) => string; shareOf: (s: AccStat) => { total: number; parts: { name: string; n: number; pct: number }[] }; voice: { id: string; name: string; kind: string; axes: number[] }[]; hasPosts: Set<string>; busy: { themesBusy: boolean; voiceBusy: boolean } }) {
  return (
    <div className="card pad">
      <div className="grid g2">
        <div className="col" style={{ gap: 12 }}>
          <div className="section-title"><h2>Pilares de cada marca</h2><span className="tiny muted">peso de cada tema nas publicações do período</span></div>
          {!themes.length ? <Placeholder kind="hbars" note={busy.themesBusy ? "A agrupar as publicações em temas" : "Aparece depois de as publicações serem lidas"} /> : (
            <>
              <div className="col" style={{ gap: 10 }}>
                {rivals.map((s) => {
                  const sh = shareOf(s);
                  return (
                    <div key={s.c.id} className="rv-pillar-row">
                      <span className={`small ${s.c.kind === "marca" ? "strong" : ""}`}>{s.c.name}</span>
                      {sh.total ? (
                        <span className="rv-stack" role="img" aria-label={`${s.c.name}: ${sh.parts.map((p) => `${p.name} ${Math.round(p.pct * 100)}%`).join(", ")}`}>
                          {sh.parts.map((p) => <i key={p.name} style={{ width: `${p.pct * 100}%`, background: color(p.name) }} title={`${p.name}: ${p.n} (${Math.round(p.pct * 100)}%)`} />)}
                        </span>
                      ) : <span className="tiny muted">sem publicações lidas neste período</span>}
                    </div>
                  );
                })}
              </div>
              <div className="row wrap" style={{ gap: 12 }}>
                {themes.filter((t) => stats.some((s) => s.posts.some((p) => themeOf.get(p.id) === t.name))).map((t) => <span key={t.name} className="tiny row" style={{ gap: 5 }}><i className="rv-key" style={{ background: color(t.name) }} aria-hidden />{t.name}</span>)}
              </div>
            </>
          )}
        </div>

        <div className="col" style={{ gap: 12 }}>
          <div className="section-title"><h2>Como comunicam</h2><span className="tiny muted">as réguas do Tom de voz, medidas nas legendas</span></div>
          {!voice.length ? <Placeholder kind="hbars" note={busy.voiceBusy ? "A medir o tom das legendas" : "Aparece depois de as legendas serem lidas"} /> : (
            <div className="col" style={{ gap: 16 }}>
              {AXES.map(([a, b], i) => (
                <div key={a} className="col" style={{ gap: 6 }}>
                  <div className="row tiny muted"><span>{a}</span><span className="spacer" /><span>{b}</span></div>
                  <div className="rv-axis">
                    {voice.filter((m) => m.kind !== "marca" && hasPosts.has(m.id)).map((m) => <i key={m.id} className={m.kind === "marca" ? "me" : ""} style={{ left: `${m.axes[i]}%` }} title={`${m.name}: ${m.axes[i]}`} aria-label={`${m.name}: ${m.axes[i]} em 100`} />)}
                  </div>
                </div>
              ))}
              <div className="row wrap tiny muted" style={{ gap: 12 }}><span className="row" style={{ gap: 5 }}><i className="rv-dot" aria-hidden />cada ponto é um concorrente (passe o rato para ver o nome)</span></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Perfil do concorrente (separador "Por concorrente", estilo Social Blade): números do período, seguidores dia a dia, pilares, tom, comparação com a marca e todas as publicações. */
function RivalProfile({ s, me, days, brand, onPost, themeOf, color, voice, myVoice, shareOf, extra, kpis }: { s: AccStat; me?: AccStat; days: number; brand: Brand; extra: React.ReactNode; kpis: { label: string; value: string }[]; onPost: (id: string) => void; themeOf: Map<string, string>; color: (n: string) => string; voice?: number[]; myVoice?: number[]; shareOf: (s: AccStat) => { total: number; parts: { name: string; n: number; pct: number }[] } }) {
  const [order, setOrder] = useState<"melhores" | "recentes">("melhores");
  const list = [...s.scored].sort((a, b) => (order === "melhores" ? b.total - a.total : b.post.posted_at.localeCompare(a.post.posted_at)));
  const sh = shareOf(s);
  const formats = Object.entries(s.posts.reduce<Record<string, number>>((a, p) => { a[FORMAT_PT[p.media_type] ?? p.media_type] = (a[FORMAT_PT[p.media_type] ?? p.media_type] ?? 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]);
  return (
    <div className="card pad col rv-sheet ct-profile">
        <div className="row" style={{ gap: 10 }}>
          <span className="rv-avatar lg" aria-hidden>{s.c.name.slice(0, 1)}</span>
          <div className="col" style={{ gap: 2 }}>
            <h2 style={{ margin: 0 }}>{s.c.name}</h2>
            <span className="tiny muted row" style={{ gap: 8 }}>
              {s.c.instagram && <a href={`https://www.instagram.com/${s.c.instagram}/`} target="_blank" rel="noreferrer" className="row" style={{ gap: 4 }}><PlatformIcon name="Instagram" size={13} /> @{s.c.instagram}</a>}
              {s.c.facebook && <a href={s.c.facebook} target="_blank" rel="noreferrer" className="row" style={{ gap: 4 }}><PlatformIcon name="Facebook" size={13} /> Facebook</a>}
              {s.c.website && <a href={/^https?:/.test(s.c.website) ? s.c.website : `https://${s.c.website}`} target="_blank" rel="noreferrer">Site</a>}
            </span>
          </div>
        </div>
        {s.c.why && <p className="small muted" style={{ margin: 0 }}>{s.c.why}</p>}
        <div className="rv-kpis ct-kpis">
          {kpis.map((k) => <div key={k.label}><span className="tiny muted">{k.label}</span><b>{k.value}</b></div>)}
        </div>
        {extra}
        {sh.total > 0 && (
          <div className="col" style={{ gap: 6 }}>
            <b className="small">Pilares</b>
            <span className="rv-stack">{sh.parts.map((p) => <i key={p.name} style={{ width: `${p.pct * 100}%`, background: color(p.name) }} />)}</span>
            <span className="row wrap tiny muted" style={{ gap: 10 }}>{sh.parts.map((p) => <span key={p.name}>{p.name} {Math.round(p.pct * 100)}%</span>)}</span>
          </div>
        )}
        {voice && (
          <div className="col" style={{ gap: 6 }}>
            <b className="small">Tom</b>
            <span className="row wrap tiny muted" style={{ gap: 12 }}>{AXES.map(([a, b], i) => <span key={a}>{voice[i] < 45 ? a : voice[i] > 55 ? b : `entre ${a.toLowerCase()} e ${b.toLowerCase()}`}</span>)}</span>
          </div>
        )}
        {formats.length > 0 && <span className="tiny muted">Formatos: {formats.map(([f, n]) => `${f} ${n}`).join(" · ")}</span>}
        {me && <Compare a={s} b={me} brand={brand} days={days} themeOf={themeOf} shareOf={shareOf} voice={voice} myVoice={myVoice} />}
        <div className="row"><b className="small">Publicações do período</b><span className="spacer" /><Seg value={order} onChange={setOrder} options={[{ v: "melhores" as const, label: "Melhores" }, { v: "recentes", label: "Recentes" }]} /></div>
        {!list.length ? <p className="small muted" style={{ margin: 0 }}>Sem publicações recolhidas neste período.</p> : (
          <div className="rv-grid small-tiles">
            {list.map((x) => (
              <button key={x.post.id} className="rv-post rv-open" onClick={() => onPost(x.post.id)} aria-label="Ver a publicação em detalhe">
                <Media url={x.post.media_url} seed={x.post.id} className="rv-thumb">{x.ratio >= 1.5 && <span className="rv-x">{times(x.ratio)}</span>}</Media>
                <span className="tiny muted">{ago(x.post.posted_at)} · {fmt(interactions(x.post))} interações</span>
                <span className="tiny rv-cap">{firstLine(x.post.caption)}</span>
                {themeOf.get(x.post.id) && <span className="tiny muted">{themeOf.get(x.post.id)}</span>}
              </button>
            ))}
          </div>
        )}
        <span className="tiny muted">Dados públicos de {s.c.name}; a mediana usa todas as publicações recolhidas desta conta.</span>
    </div>
  );
}


const pct = (n: number, t: number) => (t ? `${Math.round((n / t) * 100)}%` : "–");
const perWeek = (n: number, days: number) => (n / days) * 7;

/** O concorrente face à marca, no mesmo período: ritmo, formatos, pilares, interação e tom. Só dados recolhidos. */
function Compare({ a, b, brand, days, themeOf, shareOf, voice, myVoice }: { a: AccStat; b: AccStat; brand: Brand; days: number; themeOf: Map<string, string>; shareOf: (s: AccStat) => { total: number; parts: { name: string; n: number; pct: number }[] }; voice?: number[]; myVoice?: number[] }) {
  const fmtMix = (s: AccStat) => s.posts.reduce<Record<string, number>>((m, p) => { const f = FORMAT_PT[p.media_type] ?? p.media_type; m[f] = (m[f] ?? 0) + 1; return m; }, {});
  const fa = fmtMix(a), fb = fmtMix(b);
  const formats = [...new Set([...Object.keys(fa), ...Object.keys(fb)])].sort((x, y) => (fa[y] ?? 0) + (fb[y] ?? 0) - (fa[x] ?? 0) - (fb[x] ?? 0));
  const sa = shareOf(a), sb = shareOf(b);
  const pillars = [...new Set([...sa.parts.map((p) => p.name), ...sb.parts.map((p) => p.name)])];
  const pa = (n: string) => sa.parts.find((p) => p.name === n);
  const pb = (n: string) => sb.parts.find((p) => p.name === n);
  const onlyThem = sa.parts.filter((p) => !pb(p.name)).map((p) => p.name);
  const onlyUs = sb.parts.filter((p) => !pa(p.name)).map((p) => p.name);
  const wa = perWeek(a.posts.length, days), wb = perWeek(b.posts.length, days);
  const bestThem = [...a.scored].sort((x, y) => y.ratio - x.ratio)[0];
  const bestFormat = (s: AccStat) => {
    const g = new Map<string, number[]>();
    for (const x of s.scored) { if (x.ratio <= 0) continue; const f = FORMAT_PT[x.post.media_type] ?? x.post.media_type; g.set(f, [...(g.get(f) ?? []), x.ratio]); }
    return [...g.entries()].filter(([, v]) => v.length >= 2).map(([f, v]) => ({ f, r: median(v), n: v.length })).sort((x, y) => y.r - x.r)[0];
  };
  const bfa = bestFormat(a), bfb = bestFormat(b);
  return (
    <div className="rv-cmp">
      <b className="small">{a.c.name} face à {brand.name}</b>
      <span className="tiny muted">mesmo período ({days} dias), só publicações recolhidas</span>
      <table className="rv-cmp-t">
        <thead><tr><th /><th>{a.c.name}</th><th>{brand.name}</th></tr></thead>
        <tbody>
          <tr><th>Publicações por semana</th><td>{wa.toLocaleString("pt-PT", { maximumFractionDigits: 1 })}</td><td>{wb.toLocaleString("pt-PT", { maximumFractionDigits: 1 })}</td></tr>
          <tr><th>Interações (mediana)</th><td>{fmt(Math.round(a.med))}</td><td>{fmt(Math.round(b.med))}</td></tr>
          <tr><th>Interações por seguidor</th><td>{a.followers ? `${((a.med / a.followers) * 100).toLocaleString("pt-PT", { maximumFractionDigits: 2 })}%` : "–"}</td><td>{b.followers ? `${((b.med / b.followers) * 100).toLocaleString("pt-PT", { maximumFractionDigits: 2 })}%` : "–"}</td></tr>
          <tr><th>Formato que melhor resulta</th><td>{bfa ? `${bfa.f} ${times(bfa.r)} (${bfa.n})` : "–"}</td><td>{bfb ? `${bfb.f} ${times(bfb.r)} (${bfb.n})` : "–"}</td></tr>
          {formats.map((f) => <tr key={f}><th>{f}</th><td>{pct(fa[f] ?? 0, a.posts.length)}</td><td>{pct(fb[f] ?? 0, b.posts.length)}</td></tr>)}
          {pillars.map((n) => <tr key={n} className="pil"><th>{n}</th><td>{pa(n) ? `${Math.round(pa(n)!.pct * 100)}%` : "–"}</td><td>{pb(n) ? `${Math.round(pb(n)!.pct * 100)}%` : "–"}</td></tr>)}
          {voice && myVoice && AXES.map(([l, r], i) => <tr key={l}><th>{l} ou {r.toLowerCase()}</th><td>{voice[i] < 45 ? l : voice[i] > 55 ? r : "Equilibrado"}</td><td>{myVoice[i] < 45 ? l : myVoice[i] > 55 ? r : "Equilibrado"}</td></tr>)}
        </tbody>
      </table>
      {(onlyThem.length > 0 || onlyUs.length > 0) && (
        <div className="rv-cmp-gap">
          {onlyThem.length > 0 && <span className="small"><b>Só {a.c.name} publica sobre:</b> {onlyThem.join(", ")}</span>}
          {onlyUs.length > 0 && <span className="small"><b>Só a {brand.name} publica sobre:</b> {onlyUs.join(", ")}</span>}
        </div>
      )}
      {bestThem && bestThem.ratio >= 1.5 && <span className="tiny muted">Melhor publicação de {a.c.name} no período: {times(bestThem.ratio)} o habitual, {FORMAT_PT[bestThem.post.media_type] ?? bestThem.post.media_type}{themeOf.get(bestThem.post.id) ? `, ${themeOf.get(bestThem.post.id)}` : ""}.</span>}
    </div>
  );
}

/** Uma publicação em detalhe: imagem, legenda completa, números e a comparação com o habitual da própria conta. */
function PostDetail({ x, name, theme, why, idea, onClose }: { x: Scored; name: string; theme?: string; why?: string; idea: React.ReactNode; onClose: () => void }) {
  const p = x.post;
  const nums: [string, number | null][] = [["Gostos", p.likes], ["Comentários", p.comments], ["Visualizações", p.views], ["Partilhas", p.shares]];
  return (
    <Modal onClose={onClose}>
      <div className="rv-detail">
        <Media url={p.media_url} seed={p.id} className="rv-detail-img" kind={p.media_type === "Video" || p.media_type === "Reel" ? "video" : "image"} />
        <div className="col" style={{ gap: 10, minWidth: 0 }}>
          <div className="col" style={{ gap: 2 }}>
            <h2 style={{ margin: 0 }}>{name}</h2>
            <span className="tiny muted row" style={{ gap: 6 }}><PlatformIcon name={p.platform} size={12} /> {FORMAT_PT[p.media_type] ?? p.media_type} · {new Date(p.posted_at).toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
          </div>
          <div className="rv-kpis">
            {nums.filter(([, v]) => v != null).map(([l, v]) => <div key={l}><span className="tiny muted">{l}</span><b>{fmt(v!)}</b></div>)}
            <div><span className="tiny muted">Face ao habitual da conta</span><b>{x.ratio > 0 ? times(x.ratio) : "–"}</b></div>
          </div>
          {theme && <span className="tiny muted">Tema: {theme}</span>}
          {why && <p className="small" style={{ margin: 0 }}><b>Porque funcionou:</b> {why}</p>}
          <div className="rv-detail-cap">{p.caption || "Sem legenda."}</div>
          <div className="row wrap" style={{ gap: 6 }}>
            {p.url && <a className="btn sm" href={p.url} target="_blank" rel="noreferrer"><ExternalLink /> Abrir no {p.platform}</a>}
            {idea}
            <span className="spacer" />
            <button className="btn sm ghost" onClick={onClose}>Fechar</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
