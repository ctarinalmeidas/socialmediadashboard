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
import { DIMS, MAP_DIMS, TAGS_ID, dimLabel, fullTag, vsUsual, type ContentAnalysis, type DimKey, type Pattern, type TagGroup, type TagsData } from "@/lib/content-shared";
import type { Brand, Version } from "@/lib/types";
import { Media, Seg } from "./ui";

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
  const W = Math.max(300, w), H = W < 520 ? 340 : 400, L = 0, R = 0, T = 30, B = 30;
  const LIM = 1.25; // de 0,4× a 2,4× o habitual (escala log2)
  const maxShare = Math.max(0.1, ...groups.map((g) => g.share)) * 1.1;
  const maxN = Math.max(...groups.map((g) => g.n));
  const pad = W < 520 ? 40 : 60;
  const X = (s: number) => L + pad + (s / maxShare) * (W - L - R - pad * 2);
  const Y = (r: number) => T + 20 + (1 - (Math.max(-LIM, Math.min(LIM, Math.log2(Math.max(r, 0.01)))) + LIM) / (2 * LIM)) * (H - T - B - 40);
  const big = W < 520 ? 11 : 17;
  const rad = (n: number) => big + (maxN > minN ? ((n - minN) / (maxN - minN)) * big : big / 2);
  const midX = X(groups.reduce((t, g) => t + g.share, 0) / groups.length), midY = Y(1);
  const cur = groups.find((g) => g.name === hi);
  // posições sem sobreposição: afasta bolhas (e os nomes por baixo) que caem no mesmo sítio, dentro do gráfico
  const pos = useMemo(() => {
    const p = groups.map((g) => ({ x: X(g.share), y: Y(g.ratio), r: rad(g.n) }));
    for (let it = 0; it < 80; it++) {
      for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
        const dx = p[j].x - p[i].x, dy = p[j].y - p[i].y;
        const need = p[i].r + p[j].r + 38;
        const d = Math.hypot(dx, dy) || 0.01;
        if (d >= need) continue;
        const push = (need - d) / 2, ux = d > 0.01 ? dx / d : 1, uy = d > 0.01 ? dy / d : 0;
        const fx = Math.abs(ux) < 0.3 ? (ux >= 0 ? 0.8 : -0.8) : ux * 1.4, fy = uy * 0.5; // afasta sobretudo na horizontal: a altura é o rendimento
        p[i].x -= fx * push; p[i].y -= fy * push; p[j].x += fx * push; p[j].y += fy * push;
      }
      for (const q of p) { q.x = Math.max(L + q.r + pad, Math.min(W - R - q.r - pad, q.x)); q.y = Math.max(T + q.r + 26, Math.min(H - B - q.r - 26, q.y)); }
    }
    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, W]);
  return (
    <div className="cw-map" ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={groups.map((g) => `${g.name}: ${vsUsual(g.ratio)} face ao habitual, ${many(g.n)}`).join("; ")}>
        <defs>
          {groups.map((g, i) => <clipPath key={g.name} id={`cw-clip-${i}`}><circle cx={pos[i].x} cy={pos[i].y} r={pos[i].r - 3} /></clipPath>)}
          <linearGradient id="cw-q-up" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e2efe6" /><stop offset="1" stopColor="#e2efe6" stopOpacity=".15" /></linearGradient>
          <linearGradient id="cw-q-down" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#fde6d8" /><stop offset="1" stopColor="#fde6d8" stopOpacity=".15" /></linearGradient>
        </defs>
        <rect x={L} y={4} width={W - L - R} height={midY - 4} rx="18" fill="url(#cw-q-up)" />
        <rect x={L} y={midY} width={W - L - R} height={H - 4 - midY} rx="18" fill="url(#cw-q-down)" />
        <line x1={L} x2={W - R} y1={midY} y2={midY} stroke="#8e8e93" strokeDasharray="3 5" />
        <line x1={midX} x2={midX} y1={10} y2={H - 10} stroke="#c7c7cc" strokeDasharray="2 6" />
        <text x={L + 14} y={24} className="cw-q">Publicar mais</text>
        <text x={W - R - 14} y={24} textAnchor="end" className="cw-q">Manter como base</text>
        <text x={L + 14} y={H - 14} className="cw-q">Pouco peso</text>
        <text x={W - R - 14} y={H - 14} textAnchor="end" className="cw-q">Rever</text>
        {[...groups].sort((a, b) => b.n - a.n).map((g) => {
          const i = groups.indexOf(g);
          const { x, y, r } = pos[i];
          const url = g.posts[0] ? coverOf(g.posts[0].post, versions)?.url : undefined;
          const t = tone(g.ratio);
          const below = y + r + 30 < H - 22;
          return (
            <g key={g.name} className={`cw-b ${t}${hi === g.name || sel === g.name ? " on" : ""}${(hi ?? sel) && (hi ?? sel) !== g.name ? " dim" : ""}`} tabIndex={0}
              role="button" aria-pressed={sel === g.name} onClick={() => onPick(g.name)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(g.name); } }}
              aria-label={`${g.name}: ${vsUsual(g.ratio)} face ao habitual, ${many(g.n)}, ${Math.round(g.share * 100)}% do que se publica`}
              onMouseEnter={() => setHi(g.name)} onMouseLeave={() => setHi(null)} onFocus={() => setHi(g.name)} onBlur={() => setHi(null)}>
              <circle cx={x} cy={y} r={r} className="cw-ring" />
              {url ? <image href={url} x={x - r} y={y - r} width={r * 2} height={r * 2} preserveAspectRatio="xMidYMid slice" clipPath={`url(#cw-clip-${i})`} /> : <circle cx={x} cy={y} r={r - 3} className="cw-fill" />}
              <text x={x} y={below ? y + r + 15 : y - r - 19} textAnchor="middle" className="cw-bl">{g.name.length > (W < 520 ? 24 : 34) ? `${g.name.slice(0, W < 520 ? 23 : 33)}…` : g.name}</text>
              <text x={x} y={below ? y + r + 29 : y - r - 6} textAnchor="middle" className={`cw-bv ${t}`}>{vsUsual(g.ratio)}</text>
            </g>
          );
        })}
      </svg>
      <div className="ao-legend tiny muted" aria-live="polite">
        {cur ? <span><b className="ink">{cur.name}</b> · {vsUsual(cur.ratio)} interações face ao habitual · {many(cur.n)} · {Math.round(cur.share * 100)}% do que se publica</span>
          : <span>Linha tracejada: o habitual da conta. Mais acima: mais interações. Mais à direita: mais peso no que se publica. Tamanho: número de publicações.</span>}
      </div>
    </div>
  );
}

const times = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-PT", { day: "numeric", month: "short" });

/** Publicações reais do grupo escolhido (até 4), por baixo do mapa e do painel. */
function GroupPosts({ g, p, versions }: { g: TagGroup; p: Pattern; versions: Version[] }) {
  return (
      <section className="cw-in-sec cw-posts-sec">
        <h4>Publicações de «{g.name}»</h4>
        <div className="cw-posts">
          {p.examples.map((e) => {
            const c = coverOf(e.post, versions);
            return (
              <article key={e.post.id} className="cw-post">
                <Media url={c?.url} kind={c?.kind} seed={e.post.id} className="cw-post-img">
                  <span className={`cw-badge ${tone(e.rel)}`}>{times(e.rel)} o habitual</span>
                </Media>
                <div className="cw-post-txt">
                  {e.hook && <p className="small cw-hook">«{e.hook}»</p>}
                  {e.angle && <p className="tiny">{e.angle}</p>}
                  {e.visual && <p className="tiny muted">Na imagem: {e.visual}</p>}
                  <p className="tiny muted">{e.post.platforms[0]} · {day(e.post.date)}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>
  );
}

/** Painel de detalhe do grupo escolhido no mapa: números, porquê e publicações de exemplo. */
function Inspector({ g, p }: { g: TagGroup; p: Pattern }) {
  const up = g.ratio >= 1;
  const side = Math.round((up ? g.above : 1 - g.above) * g.n);
  return (
    <aside className="cw-in" aria-live="polite">
      <header className="cw-in-head">
        <span className="tiny muted">{dimLabel(g.dim)}</span>
        <h3>{g.name}</h3>
      </header>
      <dl className="cw-in-stats">
        <div><dt>Face ao habitual</dt><dd className={tone(g.ratio)}>{vsUsual(g.ratio)}</dd></div>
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

      {p.inside.length > 0 && (
        <section className="cw-in-sec">
          <h4>{up ? "O que distingue as de melhor resultado" : "O que distingue as de pior resultado"}</h4>
          <ul className="cw-facts">
            {p.inside.map((t) => (
              <li key={`${t.dim}${t.name}`}>
                <span className="tiny muted">{dimLabel(t.dim)}</span>
                <span className="small">{t.name}</span>
                <span className="cw-meter" aria-hidden><i style={{ width: pct(t.top / t.half) }} /></span>
                <span className="tiny cw-num">{t.top} de {t.half}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

    </aside>
  );
}

export function ContentWorks({ c, versions }: { c: ContentAnalysis; versions: Version[] }) {
  const options = MAP_DIMS.filter((k) => c.groups[k].length > 1);
  const [dim, setDim] = useState<DimKey>(options.includes("type") ? "type" : options[0] ?? "type");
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
          {groups.length > 1 ? <BubbleMap key={shown} groups={groups} versions={versions} minN={c.minN} sel={selName} onPick={setPick} /> : <span className="small muted">Ainda poucas publicações por grupo para comparar.</span>}
        </div>
        {g && p && <Inspector g={g} p={p} />}
      </div>
      {g && p && p.examples.length > 0 && <GroupPosts g={g} p={p} versions={versions} />}
      <span className="tiny muted">Cada publicação face às da mesma rede. Entram grupos com {c.minN} ou mais publicações. Traços em comum: presentes em mais de metade do grupo e mais frequentes do que no resto da conta.</span>
    </div>
  );
}
