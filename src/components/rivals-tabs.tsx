"use client";
/**
 * Peças dos separadores de Concorrentes (Cat, 21/12 13:12), inspiradas no Sprout Social (Visão geral: crescimento,
 * comportamento de publicação, interações por tipo), Hootsuite (publicações e hashtags de topo), Minter.io (melhor
 * altura, hashtags mais eficazes) e Social Blade (perfil com tabela diária). Só dados públicos recolhidos; sem dados,
 * lugares reservados. Contas em `src/lib/competitive.ts`.
 */
import { useMemo, useState } from "react";
import { fmt } from "@/lib/metrics";
import { HOUR_BLOCKS, WEEKDAYS, bestTime, dailyRows, followerSeries, formatMix, hashtagStats, interactionTypes, type FollowerDays, type SetRow } from "@/lib/competitive";
import { interactions, type Scored } from "@/lib/outliers";
import type { Brand, Competitor, CompetitorPost } from "@/lib/types";
import { Media, Seg } from "./ui";
import { Help, Placeholder } from "./analytics";
import { PlatformIcon } from "./platform-icon";

const DAY = 86400000;
const pc = (x: number) => `${Math.round(x * 100)}%`;
const n1 = (n: number) => n.toLocaleString("pt-PT", { maximumFractionDigits: 1 });
const rate = (x: number | null) => (x == null ? "–" : `${x.toLocaleString("pt-PT", { maximumFractionDigits: x < 10 ? 2 : 1 })}%`);
const times = (r: number) => `×${r.toLocaleString("pt-PT", { maximumFractionDigits: 1 })}`;
const signed = (n: number | null) => (n == null ? "–" : `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n))}`);
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-PT", { day: "numeric", month: "short" });

/** Cor de cada conta nos gráficos: a marca a preto, os concorrentes em tons suaves mas legíveis. */
const PALETTE = ["#b9825f", "#6f8f68", "#b97884", "#7f78a8", "#b9954a", "#5f9096", "#9a7b63", "#8a8f99"];
export const colorFor = (ids: string[], selfId?: string) => (id: string) => (id === selfId ? "#1d1d1f" : PALETTE[Math.max(0, ids.filter((x) => x !== selfId).indexOf(id)) % PALETTE.length]);

const FMT_COLORS: Record<string, string> = { Imagem: "#d9c2b0", Carrossel: "#b9c9b1", Vídeo: "#8e8e93", Outro: "#e5e5ea" };

function Title({ title, note, help }: { title: string; note?: string; help?: string }) {
  return <div className="section-title"><h2>{title}{help && <Help label={title} text={help} />}</h2>{note && <span className="tiny muted">{note}</span>}</div>;
}

function Legend({ items }: { items: { id: string; name: string; color: string }[] }) {
  return <div className="row wrap tiny" style={{ gap: 12 }}>{items.map((i) => <span key={i.id} className="row" style={{ gap: 5 }}><i className="ct-key" style={{ background: i.color }} aria-hidden />{i.name}</span>)}</div>;
}

/* ---------------- Visão geral ---------------- */

/** Crescimento de seguidores: variação em percentagem desde o primeiro dia do período (contas com tamanhos diferentes comparam-se assim) e tabela com os números. */
export function FollowerGrowth({ days, accounts, since, until, color, nameOf }: { days?: FollowerDays; accounts: Competitor[]; since: number; until: number; color: (id: string) => string; nameOf: (id: string) => string }) {
  const series = useMemo(() => followerSeries(days, accounts.map((c) => c.id), since, until), [days, accounts, since, until]);
  const drawn = series.filter((s) => s.points.length >= 2);
  const W = 760, H = 170, P = 28;
  const from = new Date(since).toISOString().slice(0, 10), to = new Date(Math.min(until, Date.now())).toISOString().slice(0, 10);
  const span = Math.max(1, (Date.parse(to) - Date.parse(from)) / DAY);
  const pct = drawn.map((s) => ({ id: s.id, pts: s.points.map((p) => ({ x: (Date.parse(p.day) - Date.parse(from)) / DAY, y: s.points[0].n ? (p.n - s.points[0].n) / s.points[0].n : 0 })) }));
  const ys = pct.flatMap((s) => s.pts.map((p) => p.y));
  const lo = Math.min(0, ...ys), hi = Math.max(0.001, ...ys);
  const X = (x: number) => P + (x / span) * (W - P * 2), Y = (y: number) => H - P - ((y - lo) / (hi - lo || 1)) * (H - P * 2);
  const fallback = accounts.map((c) => ({ c, n: c.followers ?? c.tiktok_followers ?? null }));
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <Title title="Crescimento de seguidores" note="todas as redes somadas" help="Seguidores públicos registados uma vez por dia na atualização diária. O histórico começa no dia em que a conta passa a ser acompanhada; o gráfico mostra a variação face ao primeiro dia do período." />
      {drawn.length ? (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="ct-chart" role="img" aria-label="Variação de seguidores no período, por conta">
            <line x1={P} x2={W - P} y1={Y(0)} y2={Y(0)} className="ct-zero" />
            <text x={4} y={Y(hi) + 4} className="ct-ax">{`+${(hi * 100).toLocaleString("pt-PT", { maximumFractionDigits: 1 })}%`}</text>
            <text x={4} y={Y(0) + 4} className="ct-ax">0%</text>
            {pct.map((s) => <polyline key={s.id} fill="none" stroke={color(s.id)} strokeWidth={2} points={s.pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(" ")}><title>{nameOf(s.id)}</title></polyline>)}
            <text x={P} y={H - 6} className="ct-ax">{dayLabel(from)}</text>
            <text x={W - P} y={H - 6} className="ct-ax" textAnchor="end">{dayLabel(to)}</text>
          </svg>
          <Legend items={drawn.map((s) => ({ id: s.id, name: nameOf(s.id), color: color(s.id) }))} />
        </>
      ) : <Placeholder kind="line" note="O gráfico aparece a partir do segundo dia de registo de seguidores" />}
      <div className="pa-table-wrap">
        <table className="pa-table ct-table">
          <thead><tr><th>Conta</th><th>Seguidores</th><th>7 dias</th><th>30 dias</th></tr></thead>
          <tbody>
            {series.map((s) => {
              const fb = fallback.find((f) => f.c.id === s.id)?.n ?? null;
              return (
                <tr key={s.id}>
                  <th><span className="row" style={{ gap: 6 }}><i className="ct-key" style={{ background: color(s.id) }} aria-hidden />{nameOf(s.id)}</span></th>
                  <td>{s.now != null ? fmt(s.now) : fb != null ? fmt(fb) : "–"}</td>
                  <td className={s.d7 != null && s.d7 < 0 ? "ct-neg" : ""}>{signed(s.d7)}</td>
                  <td className={s.d30 != null && s.d30 < 0 ? "ct-neg" : ""}>{signed(s.d30)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Comportamento de publicação: publicações por semana e mistura de formatos de cada conta. */
export function PublishingBehavior({ rows, posts, brand, since, until }: { rows: SetRow[]; posts: CompetitorPost[]; brand: Brand; since: number; until: number }) {
  const shown = rows.filter((r) => r.n > 0);
  const max = Math.max(0.1, ...shown.map((r) => r.perWeek));
  const inRange = (p: CompetitorPost) => { const t = Date.parse(p.posted_at); return t >= since && t <= until; };
  const fmts = [...new Set(shown.flatMap((r) => formatMix(posts.filter((p) => p.competitor_id === r.c.id && inRange(p))).map((f) => f.name)))];
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <Title title="Comportamento de publicação" note="publicações por semana e formatos usados no período" />
      {!shown.length ? <Placeholder kind="hbars" note="Aparece quando houver publicações recolhidas no período" /> : (
        <>
          <div className="ct-rows">
            {shown.map((r) => {
              const mix = formatMix(posts.filter((p) => p.competitor_id === r.c.id && inRange(p)));
              return (
                <div key={r.c.id} className="ct-row">
                  <span className={`small ct-nm ${r.self ? "strong" : ""}`}>{r.self ? brand.name : r.c.name}</span>
                  <span className="ct-bar"><i style={{ width: `${(r.perWeek / max) * 100}%` }} className={r.self ? "me" : ""} /></span>
                  <b className="small ct-val">{n1(r.perWeek)}</b>
                  <span className="ct-stack" role="img" aria-label={`${r.c.name}: ${mix.map((m) => `${m.name} ${pc(m.pct)}`).join(", ")}`}>
                    {mix.map((m) => <i key={m.name} style={{ width: `${m.pct * 100}%`, background: FMT_COLORS[m.name] ?? FMT_COLORS.Outro }} title={`${m.name}: ${m.n} (${pc(m.pct)})`} />)}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="row wrap tiny muted" style={{ gap: 12 }}>
            <span>Barra: publicações por semana</span>
            {fmts.map((f) => <span key={f} className="row" style={{ gap: 5 }}><i className="ct-key" style={{ background: FMT_COLORS[f] ?? FMT_COLORS.Outro }} aria-hidden />{f}</span>)}
          </div>
        </>
      )}
    </div>
  );
}

/** Interações por tipo: média de gostos, comentários e partilhas por publicação. */
export function InteractionTypes({ rows, posts, brand, since, until }: { rows: SetRow[]; posts: CompetitorPost[]; brand: Brand; since: number; until: number }) {
  const inRange = (p: CompetitorPost) => { const t = Date.parse(p.posted_at); return t >= since && t <= until; };
  const data = rows.filter((r) => r.n > 0).map((r) => ({ r, t: interactionTypes(posts.filter((p) => p.competitor_id === r.c.id && inRange(p))) }));
  const max = Math.max(1, ...data.map((d) => d.t.total));
  const hasShares = data.some((d) => d.t.shares > 0);
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <Title title="Interações por tipo" note="média por publicação no período" help="Gostos, comentários e partilhas públicos de cada publicação. Guardados, alcance e cliques só se veem com acesso à conta, por isso não entram." />
      {!data.length ? <Placeholder kind="hbars" note="Aparece quando houver publicações recolhidas no período" /> : (
        <>
          <div className="ct-rows">
            {data.map(({ r, t }) => (
              <div key={r.c.id} className="ct-row two">
                <span className={`small ct-nm ${r.self ? "strong" : ""}`}>{r.self ? brand.name : r.c.name}</span>
                <span className="ct-stack wide" style={{ width: `${(t.total / max) * 100}%` }} role="img" aria-label={`${r.c.name}: ${fmt(Math.round(t.likes))} gostos, ${fmt(Math.round(t.comments))} comentários, ${fmt(Math.round(t.shares))} partilhas por publicação`}>
                  <i style={{ width: `${(t.likes / (t.total || 1)) * 100}%`, background: "#3a3a3c" }} />
                  <i style={{ width: `${(t.comments / (t.total || 1)) * 100}%`, background: "#8e8e93" }} />
                  <i style={{ width: `${(t.shares / (t.total || 1)) * 100}%`, background: "#c7c7cc" }} />
                </span>
                <span className="tiny muted ct-val wide">{fmt(Math.round(t.likes))} · {fmt(Math.round(t.comments))}{hasShares ? ` · ${fmt(Math.round(t.shares))}` : ""}</span>
              </div>
            ))}
          </div>
          <div className="row wrap tiny muted" style={{ gap: 12 }}>
            <span className="row" style={{ gap: 5 }}><i className="ct-key" style={{ background: "#3a3a3c" }} aria-hidden />Gostos</span>
            <span className="row" style={{ gap: 5 }}><i className="ct-key" style={{ background: "#8e8e93" }} aria-hidden />Comentários</span>
            {hasShares && <span className="row" style={{ gap: 5 }}><i className="ct-key" style={{ background: "#c7c7cc" }} aria-hidden />Partilhas</span>}
          </div>
        </>
      )}
    </div>
  );
}

type SortKey = "share" | "perWeek" | "rate" | "perPost" | "followers";
/** Contas lado a lado, ordenáveis; a marca fica sempre no topo como referência. */
export function AccountsTable({ rows, brand, followers, onOpen, onPost }: { rows: SetRow[]; brand: Brand; followers: (id: string) => number | null; onOpen: (id: string) => void; onPost: (id: string) => void }) {
  const [sort, setSort] = useState<SortKey>("share");
  const val = (r: SetRow) => (sort === "followers" ? followers(r.c.id) ?? -1 : sort === "rate" ? r.rate ?? -1 : r[sort]);
  const shown = rows.filter((r) => r.n > 0 || !r.self);
  const list = [...shown.filter((r) => r.self), ...shown.filter((r) => !r.self).sort((a, b) => val(b) - val(a))];
  const maxShare = Math.max(0.01, ...shown.map((r) => r.share));
  const H = ({ k, children }: { k: SortKey; children: React.ReactNode }) => (
    <th aria-sort={sort === k ? "descending" : "none"}><button className={`ct-sort ${sort === k ? "on" : ""}`} onClick={() => setSort(k)}>{children}{sort === k ? " ↓" : ""}</button></th>
  );
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <Title title="Contas lado a lado" note="mesmo período; a marca fica em cima como referência" />
      <div className="pa-table-wrap">
        <table className="pa-table ct-table">
          <thead>
            <tr><th>Conta</th><H k="followers">Seguidores</H><H k="perWeek">Publicações por semana</H><H k="rate">Taxa de interação</H><H k="perPost">Interações por publicação</H><H k="share">Quota de interações</H><th>Formato principal</th><th>Melhor publicação</th></tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.c.id} className={r.self ? "me" : ""}>
                <th>
                  {r.self ? <b>{brand.name}</b> : <button className="ct-name" onClick={() => onOpen(r.c.id)} aria-label={`Abrir o perfil de ${r.c.name}`}>{r.c.name}</button>}
                  <span className="ct-nets" aria-label={`Redes: ${r.nets.join(", ")}`}>{r.nets.map((n) => <PlatformIcon key={n} name={n} size={11} />)}</span>
                </th>
                <td>{followers(r.c.id) != null ? fmt(followers(r.c.id)!) : "–"}</td>
                <td>{r.n ? n1(r.perWeek) : "–"}</td>
                <td>{rate(r.rate)}</td>
                <td>{r.n ? fmt(Math.round(r.perPost)) : "–"}</td>
                <td><span className="ct-share"><span className="pa-track"><i style={{ width: `${(r.share / maxShare) * 100}%` }} /></span>{pc(r.share)}</span></td>
                <td>{r.format ? `${r.format.name} (${pc(r.format.pct)})` : "–"}</td>
                <td>{r.best ? <button className="pa-best" onClick={() => onPost(r.best!.id)} aria-label={`Ver a melhor publicação de ${r.self ? brand.name : r.c.name}`}><Media url={r.best.media_url} seed={r.best.id} className="pa-thumb sm" /><span className="tiny">{fmt(interactions(r.best))}</span></button> : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------- Publicações ---------------- */

type PostSort = "interacoes" | "habitual" | "taxa" | "recentes";
const FORMAT_PT: Record<string, string> = { Video: "Vídeo", Reel: "Vídeo", Image: "Imagem", Sidecar: "Carrossel", Carousel: "Carrossel" };
const fmtOf = (p: CompetitorPost) => (p.platform === "TikTok" ? "Vídeo" : FORMAT_PT[p.media_type] ?? (p.media_type || "Outro"));
const firstLine = (t: string) => { const l = (t.split("\n").find((x) => x.trim()) ?? "").trim(); return l.length > 110 ? `${l.slice(0, 109).trimEnd()}…` : l; };

/** Publicações de topo dos concorrentes: ordenar por interações, face ao habitual, taxa ou data; filtrar por conta, formato e rede. */
export function PostsBoard({ list, accounts, nameOf, followersOf, onPost, initialWho }: { list: Scored[]; accounts: Competitor[]; nameOf: (id: string) => string; followersOf: (p: CompetitorPost) => number | null; onPost: (id: string) => void; initialWho?: string }) {
  const [sort, setSort] = useState<PostSort>("interacoes");
  const [who, setWho] = useState(initialWho ?? "");
  const [fmtF, setFmt] = useState("");
  const [net, setNet] = useState("");
  const [above, setAbove] = useState(false);
  const [shown, setShown] = useState(24);
  const rateOf = (x: Scored) => { const f = followersOf(x.post); return f ? (x.total / f) * 100 : null; };
  const formats = [...new Set(list.map((x) => fmtOf(x.post)))];
  const nets = [...new Set(list.map((x) => x.post.platform))];
  const items = list
    .filter((x) => (!who || x.post.competitor_id === who) && (!fmtF || fmtOf(x.post) === fmtF) && (!net || x.post.platform === net) && (!above || x.ratio >= 1.5))
    .sort((a, b) => sort === "interacoes" ? b.total - a.total : sort === "habitual" ? b.ratio - a.ratio : sort === "taxa" ? (rateOf(b) ?? -1) - (rateOf(a) ?? -1) : b.post.posted_at.localeCompare(a.post.posted_at));
  return (
    <div className="card pad col" style={{ gap: 14 }}>
      <Title title="Publicações dos concorrentes" note={`${items.length} no período`} help="Vezes o habitual: interações da publicação a dividir pela mediana da própria conta (só com 6 ou mais publicações recolhidas da conta). Taxa: interações a dividir pelos seguidores da rede." />
      <div className="row wrap ct-filters" style={{ gap: 8 }}>
        <select className="input sm" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Conta">
          <option value="">Todas as contas</option>
          {accounts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {formats.length > 1 && <select className="input sm" value={fmtF} onChange={(e) => setFmt(e.target.value)} aria-label="Formato"><option value="">Todos os formatos</option>{formats.map((f) => <option key={f}>{f}</option>)}</select>}
        {nets.length > 1 && <select className="input sm" value={net} onChange={(e) => setNet(e.target.value)} aria-label="Rede"><option value="">Todas as redes</option>{nets.map((f) => <option key={f}>{f}</option>)}</select>}
        <button className={`ct-toggle ${above ? "on" : ""}`} aria-pressed={above} onClick={() => setAbove((v) => !v)}>Acima do habitual</button>
        <span className="spacer" />
        <Seg value={sort} onChange={setSort} options={[{ v: "interacoes" as const, label: "Interações" }, { v: "habitual", label: "Face ao habitual" }, { v: "taxa", label: "Taxa" }, { v: "recentes", label: "Recentes" }]} />
      </div>
      {!items.length ? <p className="small muted" style={{ margin: 0 }}>Sem publicações recolhidas com estes filtros.</p> : (
        <div className="rv-feed">
          {items.slice(0, shown).map((x) => {
            const r = rateOf(x);
            return (
              <button key={x.post.id} className="rv-feed-i" onClick={() => onPost(x.post.id)} aria-label={`Ver a publicação de ${nameOf(x.post.competitor_id)} em detalhe`}>
                <Media url={x.post.media_url} seed={x.post.id} className="rv-thumb">{x.ratio >= 1.5 && <span className="rv-x">{times(x.ratio)}</span>}<span className="rv-type">{fmtOf(x.post)}</span></Media>
                <span className="tiny row" style={{ gap: 5 }}><PlatformIcon name={x.post.platform} size={11} /><b>{nameOf(x.post.competitor_id)}</b> · {new Date(x.post.posted_at).toLocaleDateString("pt-PT", { day: "numeric", month: "short" })}</span>
                <span className="tiny muted rv-cap">{firstLine(x.post.caption) || "Sem legenda"}</span>
                <span className="tiny">{fmt(x.total)} interações{r != null ? <span className="muted"> · taxa {rate(r)}</span> : null}</span>
              </button>
            );
          })}
        </div>
      )}
      {items.length > shown && <button className="btn sm" style={{ alignSelf: "center" }} onClick={() => setShown((n) => n + 24)}>Ver mais publicações ({items.length - shown})</button>}
    </div>
  );
}

/* ---------------- Conteúdo ---------------- */

/** Hashtags dos concorrentes: as mais usadas e as mais eficazes (face ao habitual de cada conta), com a marca ao lado. */
export function Hashtags({ rivals, brandPosts, brand, title = "Hashtags dos concorrentes" }: { rivals: Scored[]; brandPosts: CompetitorPost[]; brand: Brand; title?: string }) {
  const [view, setView] = useState<"usadas" | "eficazes">("usadas");
  const rows = useMemo(() => hashtagStats(rivals, brandPosts), [rivals, brandPosts]);
  const list = view === "usadas" ? [...rows].sort((a, b) => b.n - a.n || b.accounts - a.accounts) : rows.filter((r) => r.n >= 3).sort((a, b) => b.ratio - a.ratio);
  const max = Math.max(1, ...list.map((r) => (view === "usadas" ? r.n : r.ratio)));
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <div className="row wrap" style={{ gap: 8 }}>
        <Title title={title} help="Mais usadas: em quantas publicações aparecem. Mais eficazes: mediana das vezes o habitual das publicações com a hashtag (3 ou mais publicações)." />
        <span className="spacer" />
        <Seg value={view} onChange={setView} options={[{ v: "usadas" as const, label: "Mais usadas" }, { v: "eficazes", label: "Mais eficazes" }]} />
      </div>
      {!list.length ? <Placeholder kind="hbars" note={view === "usadas" ? "Os concorrentes não usaram hashtags no período" : "Nenhuma hashtag tem 3 ou mais publicações no período"} /> : (
        <div className="ct-rows">
          {list.slice(0, 12).map((r) => (
            <div key={r.tag} className="ct-row tg">
              <span className="small ct-nm">{r.tag}</span>
              <span className="ct-bar"><i style={{ width: `${((view === "usadas" ? r.n : r.ratio) / max) * 100}%` }} /></span>
              <b className="small ct-val">{view === "usadas" ? r.n : times(r.ratio)}</b>
              <span className="tiny muted ct-meta">{view === "usadas" ? `${r.accounts} ${r.accounts === 1 ? "conta" : "contas"} · ${times(r.ratio)}` : `${r.n} publicações · ${r.accounts} ${r.accounts === 1 ? "conta" : "contas"}`}{r.brandUses ? ` · ${brand.name} usa` : ""}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Melhor altura no setor: dia × bloco de 3 horas, interações face ao habitual de cada conta. */
export function BestTime({ rivals, selfBest, title = "Melhor altura no setor", who = "dos concorrentes" }: { rivals: Scored[]; selfBest?: Scored[]; title?: string; who?: string }) {
  const t = useMemo(() => bestTime(rivals), [rivals]);
  const mine = useMemo(() => (selfBest?.length ? bestTime(selfBest).best : null), [selfBest]);
  const vals = t.cells.flat().filter((c): c is { n: number; ratio: number } => !!c && !Number.isNaN(c.ratio)).map((c) => c.ratio);
  const max = Math.max(1, ...vals);
  const block = (b: number) => `${HOUR_BLOCKS[b][0]}h–${HOUR_BLOCKS[b][1]}h`;
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <Title title={title} note="interações face ao habitual de cada conta, por dia e hora de publicação" help="Cada publicação conta pelas vezes a mediana da própria conta, para contas grandes não pesarem mais. Células com menos de 2 publicações ficam em branco." />
      {!vals.length ? <Placeholder kind="heat" note="Aparece com mais publicações recolhidas no período" /> : (
        <>
          <div className="ct-heat" role="table" aria-label="Interações face ao habitual por dia e hora">
            <span />
            {HOUR_BLOCKS.map((_, b) => <span key={b} className="tiny muted ct-hh">{block(b)}</span>)}
            {WEEKDAYS.map((d, di) => (
              <div key={d} className="ct-heat-row" role="row">
                <span className="tiny muted">{d}</span>
                {t.cells[di].map((c, b) => {
                  const ok = c && !Number.isNaN(c.ratio);
                  const a = ok ? 0.08 + 0.82 * Math.min(1, c!.ratio / max) : 0;
                  return <span key={b} role="cell" className={`ct-cell ${ok && c!.ratio / max > 0.55 ? "dark" : ""}`} style={{ background: ok ? `rgba(29,29,31,${a})` : undefined }} title={c ? `${d} ${block(b)}: ${c.n} publicações${ok ? `, ${times(c.ratio)} o habitual` : ""}` : `${d} ${block(b)}: sem publicações`}>{ok ? times(c!.ratio) : ""}</span>;
                })}
              </div>
            ))}
          </div>
          <span className="small">
            {t.best ? <>Melhor bloco {who}: <b>{WEEKDAYS[t.best.day]}, {block(t.best.block)}</b> ({times(t.best.ratio)} o habitual, {t.best.n} publicações).</> : "Nenhum bloco tem 3 ou mais publicações."}
            {mine ? <> Na marca: {WEEKDAYS[mine.day]}, {block(mine.block)} ({times(mine.ratio)}, {mine.n} publicações).</> : null}
          </span>
          {t.outside > 0 && <span className="tiny muted">{t.outside} publicações entre a meia-noite e as 6h ficam de fora.</span>}
        </>
      )}
    </div>
  );
}

/* ---------------- Por concorrente ---------------- */

/** Tabela diária da conta (estilo Social Blade): seguidores registados, variação, publicações e interações. */
export function DailyTable({ days, id, posts, since, until }: { days?: FollowerDays; id: string; posts: CompetitorPost[]; since: number; until: number }) {
  const rows = useMemo(() => dailyRows(days, id, posts, since, until), [days, id, posts, since, until]);
  return (
    <div className="col" style={{ gap: 8 }}>
      <b className="small">Dia a dia</b>
      {!rows.length ? <p className="small muted" style={{ margin: 0 }}>Sem registos neste período.</p> : (
        <div className="pa-table-wrap ct-daily">
          <table className="pa-table ct-table">
            <thead><tr><th>Dia</th><th>Seguidores</th><th>Variação</th><th>Publicações</th><th>Interações</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.day}>
                  <th>{new Date(`${r.day}T12:00:00`).toLocaleDateString("pt-PT", { weekday: "short", day: "numeric", month: "short" })}</th>
                  <td>{r.followers != null ? fmt(r.followers) : "–"}</td>
                  <td className={r.change != null && r.change < 0 ? "ct-neg" : r.change ? "ct-pos" : ""}>{signed(r.change)}</td>
                  <td>{r.posts || "–"}</td>
                  <td>{r.posts ? fmt(r.inter) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Seguidores de uma conta no período (linha simples). */
export function ProfileGrowth({ days, id, since, until }: { days?: FollowerDays; id: string; since: number; until: number }) {
  const s = useMemo(() => followerSeries(days, [id], since, until)[0], [days, id, since, until]);
  if (!s || s.points.length < 2) return null;
  const W = 520, H = 120, P = 8;
  const ns = s.points.map((p) => p.n), lo = Math.min(...ns), hi = Math.max(...ns);
  const t0 = Date.parse(s.points[0].day), t1 = Date.parse(s.points[s.points.length - 1].day) || t0 + 1;
  const pts = s.points.map((p) => `${P + ((Date.parse(p.day) - t0) / (t1 - t0 || 1)) * (W - P * 2)},${H - P - ((p.n - lo) / (hi - lo || 1)) * (H - P * 2)}`).join(" ");
  return (
    <div className="col" style={{ gap: 6 }}>
      <b className="small">Seguidores</b>
      <svg viewBox={`0 0 ${W} ${H}`} className="ct-chart sm" role="img" aria-label={`Seguidores de ${dayLabel(s.points[0].day)} a ${dayLabel(s.points[s.points.length - 1].day)}: de ${fmt(s.points[0].n)} a ${fmt(s.points[s.points.length - 1].n)}`}>
        <polyline fill="none" stroke="#1d1d1f" strokeWidth={2} points={pts} />
      </svg>
      <span className="tiny muted">{dayLabel(s.points[0].day)}: {fmt(s.points[0].n)} · {dayLabel(s.points[s.points.length - 1].day)}: {fmt(s.points[s.points.length - 1].n)}</span>
    </div>
  );
}
