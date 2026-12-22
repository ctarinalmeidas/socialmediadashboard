"use client";
/**
 * Analítica > "Conteúdo que funciona" (Cat, 21/12: mais visual, mais condensado).
 * Uma só vista: à esquerda o mapa de bolhas da dimensão escolhida (altura = interações face ao habitual,
 * para a direita = peso no que se publica, tamanho = publicações, capa da melhor dentro); à direita o retrato
 * do que rende mais e menos. Contas em `content-shared.ts`; etiquetas lidas pelo modelo em `content-tags.ts`.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { coverOf } from "@/lib/posts";
import { DEF, DIMS, MAP_DIMS, TAGS_ID, dimLabel, fullTag, vsUsual, type ContentAnalysis, type DimKey, type Pattern, type TagGroup, type TagsData } from "@/lib/content-shared";
import type { Brand, Version } from "@/lib/types";
import { Media, Seg } from "./ui";
import { IdeaActions } from "./to-brainstorm";

/** Etiquetas guardadas e leitura automática das publicações por ler (no máximo 3 pedidos por sessão). */
export function useContentTags(brand: Brand | null | undefined) {
  const { db } = useStore();
  const id = brand ? TAGS_ID(brand.id) : "";
  const data = useMemo(() => db.insights.find((i) => i.id === id)?.data as unknown as TagsData | undefined, [db.insights, id]);
  const todo = useMemo(() => {
    if (!brand) return 0;
    const since = new Date(Date.now() - 180 * 86400000).toISOString();
    return db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}` && p.posted_at >= since && !fullTag(data?.tags[p.id]) && (p.caption || p.media_url)).length;
  }, [db.competitor_posts, brand, data]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!brand || !isLive || !todo || busy) return;
    const k = `smd-tags-${brand.id}`;
    const runs = Number(sessionStorage.getItem(k) ?? 0);
    if (runs >= 3) return;
    sessionStorage.setItem(k, String(runs + 1));
    setBusy(true);
    postApi("/api/content-tags", { brand_id: brand.id }).catch(() => undefined).finally(() => setBusy(false));
  }, [brand, todo, busy]);
  return { data, busy: busy && todo > 0, todo };
}

const tone = (r: number) => (r >= 1.1 ? "up" : r <= 0.9 ? "down" : "flat");
const many = (n: number) => `${n} ${n === 1 ? "publicação" : "publicações"}`;

/** Mapa de bolhas de uma dimensão. */
function BubbleMap({ groups, versions, minN, sel, onPick }: { groups: TagGroup[]; versions: Version[]; minN: number; sel: string; onPick: (name: string) => void }) {
  const [hi, setHi] = useState<string | null>(null);
  // o desenho usa a largura real do contentor, para o texto ficar sempre legível (telemóvel incluído)
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width) || 640));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const W = Math.max(300, w), H = W < 520 ? 360 : 420, T = 34, B = 30;
  const LIM = 1.25; // de 0,4× a 2,4× o habitual (escala log2)
  const maxShare = Math.max(0.1, ...groups.map((g) => g.share)) * 1.1;
  const maxN = Math.max(...groups.map((g) => g.n));
  const pad = W < 520 ? 70 : 110;
  const X = (s: number) => pad + (s / maxShare) * (W - pad * 2);
  const Y = (r: number) => T + 20 + (1 - (Math.max(-LIM, Math.min(LIM, Math.log2(Math.max(r, 0.01)))) + LIM) / (2 * LIM)) * (H - T - B - 60);
  const big = W < 520 ? 11 : 17;
  const rad = (n: number) => big + (maxN > minN ? ((n - minN) / (maxN - minN)) * big : big / 2);
  const midX = X(groups.reduce((t, g) => t + g.share, 0) / groups.length), midY = Y(1);
  const cur = groups.find((g) => g.name === hi);
  // posições sem sobreposição: afasta bolhas (e os nomes por baixo) que caem no mesmo sítio, dentro do gráfico
  const maxCh = W < 520 ? 22 : 30;
  const short = (t: string) => (t.length > maxCh ? `${t.slice(0, maxCh - 1)}…` : t);
  // largura aproximada da etiqueta (nome e percentagem numa só pílula), para não se sobreporem
  // no telemóvel a etiqueta leva só a percentagem; os nomes ficam na lista por baixo do mapa
  const narrow = W < 520;
  const lw = (g: TagGroup) => (narrow ? 0 : short(g.name).length * 6.4 + 6) + vsUsual(g.ratio).length * 6.8 + 22;
  // posições sem sobreposição: afasta bolhas e etiquetas que caem no mesmo sítio, sobretudo na horizontal (a altura é o rendimento)
  const pos = useMemo(() => {
    const p = groups.map((g) => ({ x: X(g.share), y: Y(g.ratio), r: rad(g.n), w: lw(g) }));
    for (let it = 0; it < 120; it++) {
      for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
        const dx = p[j].x - p[i].x, dy = p[j].y - p[i].y;
        const d = Math.hypot(dx, dy) || 0.01;
        const need = p[i].r + p[j].r + 14;
        if (d < need) {
          const push = (need - d) / 2, ux = d > 0.01 ? dx / d : 1, uy = d > 0.01 ? dy / d : 0;
          p[i].x -= ux * push * 1.2; p[i].y -= uy * push * 0.5; p[j].x += ux * push * 1.2; p[j].y += uy * push * 0.5;
        }
        // etiquetas por baixo de cada bolha: se as caixas se tocam, afasta na horizontal
        const li = p[i].y + p[i].r + 16, lj = p[j].y + p[j].r + 16;
        const ox = (p[i].w + p[j].w) / 2 + 8 - Math.abs(dx);
        if (Math.abs(li - lj) < 26 && ox > 0) { const s = dx >= 0 ? 1 : -1; p[i].x -= s * ox / 2; p[j].x += s * ox / 2; }
        // etiqueta de uma por cima da bolha da outra
        for (const [a, c] of [[p[i], p[j]], [p[j], p[i]]] as const) {
          const ly = a.y + a.r + 16;
          const ox2 = a.w / 2 + c.r + 6 - Math.abs(c.x - a.x);
          if (ox2 > 0 && Math.abs(ly - c.y) < c.r + 13) { const s = c.x >= a.x ? 1 : -1; a.x -= s * ox2 / 2; c.x += s * ox2 / 2; }
        }
      }
      for (const q of p) {
        const half = Math.max(q.r, q.w / 2) + 10;
        q.x = Math.max(half, Math.min(W - half, q.x));
        q.y = Math.max(T + q.r + 8, Math.min(H - B - q.r - 30, q.y));
      }
    }
    // cada etiqueta fica por baixo ou por cima da sua bolha: o lado que tapa menos bolhas e etiquetas já postas
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const hit = (b: { x0: number; x1: number; y0: number; y1: number }, self: number) => {
      let n = 0;
      for (const o of boxes) if (b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) n += 2;
      p.forEach((c, k) => {
        if (k === self) return;
        const cx = Math.max(b.x0, Math.min(c.x, b.x1)), cy = Math.max(b.y0, Math.min(c.y, b.y1));
        if (Math.hypot(c.x - cx, c.y - cy) < c.r + 2) n += 1;
      });
      if (b.y0 < 4 || b.y1 > H - 4) n += 3;
      return n;
    };
    const ly: number[] = p.map(() => 0);
    [...p.keys()].sort((a, b) => groups[b].n - groups[a].n).forEach((i) => {
      const q = p[i];
      const opts = [q.y + q.r + 6, q.y - q.r - 28].map((y0) => ({ y0, b: { x0: q.x - q.w / 2, x1: q.x + q.w / 2, y0, y1: y0 + 22 } }));
      const best = opts.reduce((a, o) => (hit(o.b, i) < hit(a.b, i) ? o : a));
      ly[i] = best.y0;
      boxes.push(best.b);
    });
    return p.map((q, i) => ({ ...q, ly: ly[i] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, W]);
  const cls = (g: TagGroup) => {
    const on = hi === g.name || sel === g.name;
    return `cw-b ${tone(g.ratio)}${on ? " on" : ""}${(hi ?? sel) && !on ? " dim" : ""}`;
  };
  return (
    <div className="cw-map" ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={groups.map((g) => `${g.name}: ${vsUsual(g.ratio)} face ao habitual, ${many(g.n)}`).join("; ")}>
        <defs>
          {groups.map((g, i) => <clipPath key={g.name} id={`cw-clip-${i}`}><circle cx={pos[i].x} cy={pos[i].y} r={pos[i].r - 2.5} /></clipPath>)}
          <filter id="cw-sh" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="3" floodOpacity=".14" /></filter>
        </defs>
        <rect x={0} y={0} width={W} height={H} rx="20" className="cw-plot" />
        <line x1={0} x2={W} y1={midY} y2={midY} className="cw-mid" />
        <line x1={midX} x2={midX} y1={14} y2={H - 14} className="cw-avg" />
        <text x={16} y={26} className="cw-q">Publicar mais</text>
        <text x={W - 16} y={26} textAnchor="end" className="cw-q">Manter como base</text>
        <text x={16} y={H - 16} className="cw-q">Pouco peso</text>
        <text x={W - 16} y={H - 16} textAnchor="end" className="cw-q">Rever</text>
        {[...groups].sort((a, b) => b.n - a.n).map((g) => {
          const i = groups.indexOf(g);
          const { x, y, r } = pos[i];
          const url = g.posts[0] ? coverOf(g.posts[0].post, versions)?.url : undefined;
          return (
            <g key={g.name} className={cls(g)} tabIndex={0}
              role="button" aria-pressed={sel === g.name} onClick={() => onPick(g.name)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(g.name); } }}
              aria-label={`${g.name}: ${vsUsual(g.ratio)} face ao habitual, ${many(g.n)}, ${Math.round(g.share * 100)}% do que se publica`}
              onMouseEnter={() => setHi(g.name)} onMouseLeave={() => setHi(null)} onFocus={() => setHi(g.name)} onBlur={() => setHi(null)}>
              {sel === g.name && <circle cx={x} cy={y} r={r + 6} className="cw-halo" />}
              <circle cx={x} cy={y} r={r} className="cw-ring" filter="url(#cw-sh)" />
              {url ? <image href={url} x={x - r} y={y - r} width={r * 2} height={r * 2} preserveAspectRatio="xMidYMid slice" clipPath={`url(#cw-clip-${i})`} /> : <circle cx={x} cy={y} r={r - 2.5} className="cw-fill" />}
            </g>
          );
        })}
        {/* etiquetas por cima de todas as bolhas; a escolhida por último */}
        {[...groups].sort((a, b) => Number(a.name === sel || a.name === hi) - Number(b.name === sel || b.name === hi)).map((g) => {
          const i = groups.indexOf(g);
          const { x, w: pw, ly } = pos[i];
          return (
            <g key={`l-${g.name}`} className={cls(g)} aria-hidden onClick={() => onPick(g.name)} onMouseEnter={() => setHi(g.name)} onMouseLeave={() => setHi(null)}>
              <rect x={x - pw / 2} y={ly} width={pw} height={22} rx={11} className="cw-pill-bg" />
              <text x={x} y={ly + 15} textAnchor="middle" className="cw-bl">{!narrow && short(g.name)}<tspan dx={narrow ? 0 : 6} className={`cw-bv ${tone(g.ratio)}`}>{vsUsual(g.ratio)}</tspan></text>
            </g>
          );
        })}
      </svg>
      {narrow && (
        <div className="cw-chips">
          {[...groups].sort((a, b) => b.ratio - a.ratio).map((g) => (
            <button key={g.name} type="button" className="cw-chip" aria-pressed={sel === g.name} onClick={() => onPick(g.name)}>
              {g.name}<b>{vsUsual(g.ratio)}</b>
            </button>
          ))}
        </div>
      )}
      <div className="ao-legend tiny muted" aria-live="polite">
        {cur ? <span><b className="ink">{cur.name}</b> · {vsUsual(cur.ratio)} face ao habitual · {many(cur.n)} · {Math.round(cur.share * 100)}% do que se publica</span>
          : <span>Linha tracejada: o habitual da conta. Altura: interações face a esse habitual. Para a direita: mais peso no que se publica. Tamanho: número de publicações.</span>}
      </div>
    </div>
  );
}

const times = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-PT", { day: "numeric", month: "short" });

/** Publicações reais do grupo escolhido (até 4), por baixo do mapa e do painel. */
function GroupPosts({ g, p, versions, brand }: { g: TagGroup; p: Pattern; versions: Version[]; brand: Brand }) {
  return (
    <section className="cw-in-sec cw-posts-sec">
      <h4>Publicações de {g.name}</h4>
      <div className="cw-posts">
        {p.examples.map((e) => <PostMock key={e.post.id} e={e} versions={versions} brand={brand} />)}
      </div>
    </section>
  );
}

const I = {
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  talk: <path d="M20 12a8 8 0 1 1-3.2-6.4A8 8 0 0 1 20 12zm0 0l1 5-4.5-1.5" />,
  send: <path d="M21 4L3 11l7 2.5L13 21l8-17zM10 13.5L21 4" />,
  save: <path d="M6 3h12v18l-6-4.5L6 21z" />,
  like: <path d="M7 10v10H4V10h3zm0 0l4-7c1.5 0 2.5 1 2.5 2.5V9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7" />,
  share: <path d="M14 5l7 7-7 7v-4c-5 0-8 1.5-11 5 1-5 4-10 11-11V5z" />,
};
const Ico = ({ d }: { d: React.ReactNode }) => <svg viewBox="0 0 24 24" aria-hidden className="cw-ico">{d}</svg>;

/** Uma publicação real como aparece no feed (Instagram ou Facebook), só com a imagem e a legenda. */
function PostMock({ e, versions, brand }: { e: Pattern["examples"][number]; versions: Version[]; brand: Brand }) {
  const c = coverOf(e.post, versions);
  const fb = e.post.platforms[0] === "Facebook";
  const cap = (e.post.caption || "").replace(/\n\s*\n+/g, "\n").trim();
  const who = fb ? brand.name : (brand.handle || brand.name).replace(/^@/, "");
  const head = (
    <div className="cw-m-head">
      <Media url={brand.logo_url || undefined} seed={brand.id} className="cw-m-av" />
      <div className="cw-m-who"><b>{who}</b><span>{day(e.post.date)}</span></div>
    </div>
  );
  const img = <Media url={c?.url} kind={c?.kind} seed={e.post.id} className="cw-m-img" />;
  return (
    <figure className="cw-post">
      <div className={`cw-m ${fb ? "fb" : "ig"}`}>
        {head}
        {fb ? (
          <>
            {cap && <p className="cw-m-cap">{cap}</p>}
            {img}
            <div className="cw-m-act fb"><span><Ico d={I.like} />Gosto</span><span><Ico d={I.talk} />Comentar</span><span><Ico d={I.share} />Partilhar</span></div>
          </>
        ) : (
          <>
            {img}
            <div className="cw-m-act"><Ico d={I.heart} /><Ico d={I.talk} /><Ico d={I.send} /><span className="cw-m-sp" /><Ico d={I.save} /></div>
            {cap && <p className="cw-m-cap"><b>{who}</b> {cap}</p>}
          </>
        )}
      </div>
      <figcaption className="cw-m-note">
        <span>{times(e.rel)} o habitual da conta</span>
        <IdeaActions brand={brand} draft={{ title: `Nova versão: ${(cap.split("\n")[0] || e.post.title).slice(0, 90)}`, page: "Analítica", section: "Conteúdo que funciona", href: "/analitica", why: `Publicação da marca de ${day(e.post.date)}: ${times(e.rel)} o habitual da conta.${e.angle ? ` O que mostra: ${e.angle}` : ""}`, url: e.post.url, pillar: e.post.pillar, format: e.post.format }} />
      </figcaption>
    </figure>
  );
}

/** Painel de detalhe do grupo escolhido no mapa: números, porquê e publicações de exemplo. */
const IDEA_FOR: Partial<Record<DimKey, (n: string) => string>> = {
  goal: (n) => `Nova publicação com o objetivo “${n}”`,
  subject: (n) => `Nova publicação sobre ${n}`,
  hook: (n) => `Nova publicação com abertura do tipo “${n}”`,
  image: (n) => `Nova publicação com a imagem “${n}”`,
};
function Inspector({ g, p, brand }: { g: TagGroup; p: Pattern; brand: Brand }) {
  const up = g.ratio >= 1;
  const side = Math.round((up ? g.above : 1 - g.above) * g.n);
  return (
    <aside className="cw-in" aria-live="polite">
      <header className="cw-in-head">
        <span className="tiny muted">{dimLabel(g.dim)}</span>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h3>{g.name}</h3>
          {up && <IdeaActions brand={brand} draft={{ title: IDEA_FOR[g.dim]?.(g.name) ?? `Nova publicação: ${g.name}`, page: "Analítica", section: "Conteúdo que funciona", href: "/analitica", why: `${dimLabel(g.dim)} “${g.name}”: ${vsUsual(g.ratio)} face ao habitual da conta, em ${many(g.n)}.` }} />}
        </div>
        <p className="small muted cw-def">{g.dim === "subject" ? "Publicações que falam deste tema da marca." : DEF[g.name]}</p>
      </header>
      <dl className="cw-in-stats">
        <div><dt>Face ao habitual</dt><dd>{vsUsual(g.ratio)}</dd></div>
        <div><dt>Publicações</dt><dd>{g.n}</dd></div>
        <div><dt>Do que se publica</dt><dd>{pct(g.share)}</dd></div>
        <div><dt>{up ? "Acima do habitual" : "Abaixo do habitual"}</dt><dd>{side} de {g.n}</dd></div>
      </dl>

      <section className="cw-in-sec">
        <h4>Traços em comum</h4>
        {p.traits.length ? (
          <ul className="cw-facts">
            {p.traits.map((t) => (
              <li key={`${t.dim}${t.name}`}>
                <span className="tiny muted">{dimLabel(t.dim)}</span>
                <span className="small">{t.name}</span>
                <span className="cw-meter" aria-hidden><i style={{ width: pct(t.k / t.n) }} /></span>
                <span className="tiny cw-num">{t.k} de {t.n}</span>
              </li>
            ))}
          </ul>
        ) : <p className="small muted">Nenhum outro traço é partilhado por mais de metade destas publicações.</p>}
      </section>


    </aside>
  );
}

export function ContentWorks({ c, versions, brand }: { c: ContentAnalysis; versions: Version[]; brand: Brand }) {
  const options = MAP_DIMS.filter((k) => c.groups[k].length > 1);
  const [dim, setDim] = useState<DimKey>(options.includes("goal") ? "goal" : options[0] ?? "goal");
  const shown = options.includes(dim) ? dim : options[0];
  const groups = useMemo(() => (shown ? c.groups[shown] : []), [c, shown]);
  // abre no grupo com a maior diferença face ao habitual
  const lead = useMemo(() => [...groups].sort((a, b) => Math.abs(Math.log(b.ratio || 0.01)) - Math.abs(Math.log(a.ratio || 0.01)) || b.n - a.n)[0]?.name ?? "", [groups]);
  const [pick, setPick] = useState<string>("");
  const selName = groups.some((g) => g.name === pick) ? pick : lead;
  const g = groups.find((x) => x.name === selName);
  const p = g ? c.detail[`${g.dim}:${g.name}`] : undefined;
  return (
    <div className="cw-wrap">
      <div className="cw">
        <div className="cw-left">
          {options.length > 0 && <Seg value={shown} onChange={(v) => { setDim(v as DimKey); setPick(""); }} options={options.map((k) => ({ v: k, label: DIMS.find((d) => d.key === k)!.short }))} />}
          {shown && <p className="small muted cw-ask">{DIMS.find((d) => d.key === shown)!.ask}</p>}
          {groups.length > 1 ? <BubbleMap key={shown} groups={groups} versions={versions} minN={c.minN} sel={selName} onPick={setPick} /> : <span className="small muted">Ainda poucas publicações por grupo para comparar.</span>}
        </div>
        {g && p && <Inspector g={g} p={p} brand={brand} />}
      </div>
      {g && p && p.examples.length > 0 && <GroupPosts g={g} p={p} versions={versions} brand={brand} />}
      <span className="cw-note">Cada publicação face às da mesma rede. Entram grupos com {c.minN} ou mais publicações. Traços em comum: presentes em mais de metade do grupo e mais frequentes do que no resto da conta.</span>
    </div>
  );
}
