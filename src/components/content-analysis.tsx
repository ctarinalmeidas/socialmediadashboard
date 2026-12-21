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
import { DIMS, MAP_DIMS, TAGS_ID, crossTab, firstLine, dimLabel, fullTag, traitText, vsUsual, type ContentAnalysis, type DimKey, type Pattern, type TagGroup, type TagsData } from "@/lib/content-shared";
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
function BubbleMap({ groups, versions, minN }: { groups: TagGroup[]; versions: Version[]; minN: number }) {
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
            <g key={g.name} className={`cw-b ${t}${hi === g.name ? " on" : ""}${hi && hi !== g.name ? " dim" : ""}`} tabIndex={0}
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

/** A explicação de um padrão, com as mesmas regras para qualquer marca. */
function why(p: Pattern, up: boolean) {
  const hit = Math.round((up ? p.above : 1 - p.above) * p.n);
  const out = [`${hit} de ${p.n} ${up ? "acima" : "abaixo"} do habitual.`];
  if (p.traits.length) out.push(`Em comum: ${p.traits.map((t) => `${t.k} de ${t.n} ${traitText(t)}`).join(", ")}.`);
  if (p.inside.length) out.push(`Dentro do grupo, as que rendem ${up ? "mais" : "menos"} ${p.inside.map((t) => `${traitText(t)} (${t.top} de ${t.half})`).join(" e ")}.`);
  return out.join(" ");
}

function PatternCard({ p, up, versions, examples = 2 }: { p: Pattern; up: boolean; versions: Version[]; examples?: number }) {
  return (
    <article className={`cw-pc ${up ? "up" : "down"}`}>
      <header>
        <span className="cw-pc-name">
          {p.parts.map((x, i) => <span key={x.dim}>{i > 0 && <span className="muted"> + </span>}<span className="tiny muted">{dimLabel(x.dim)} </span><b className="small">{x.name}</b></span>)}
        </span>
        <b className={`cw-pill ${up ? "up" : "down"}`}>{vsUsual(p.ratio)}</b>
      </header>
      <p className="small cw-why">{why(p, up)}</p>
      {p.examples.slice(0, examples).map((e) => {
        const c = coverOf(e.post, versions);
        return (
          <div key={e.post.id} className="cw-ex">
            <Media url={c?.url} kind={c?.kind} seed={e.post.id} className="cw-ex-img" />
            <div className="cw-ex-txt">
              {e.hook && <span className="small cw-hook">«{e.hook}»</span>}
              {e.angle && <span className="tiny">{e.angle}</span>}
              {e.visual && <span className="tiny muted">Na imagem: {e.visual}</span>}
            </div>
            <span className={`tiny cw-x ${up ? "up" : "down"}`}>{times(e.rel)}<br /><span className="muted">o habitual</span></span>
          </div>
        );
      })}
    </article>
  );
}

function Column({ title, up, list, versions, examples }: { title: string; up: boolean; list: Pattern[]; versions: Version[]; examples?: number }) {
  return (
    <div className="cw-col">
      <span className={`cw-col-h ${up ? "up" : "down"}`}>{title}</span>
      {list.length ? list.map((p) => <PatternCard key={p.key} p={p} up={up} versions={versions} examples={examples} />)
        : <span className="small muted">Ainda sem um padrão claro nesta amostra.</span>}
    </div>
  );
}

/** Matriz de duas dimensões: cada célula pinta as interações face ao habitual. */
const CROSS: { k: string; r: DimKey; c: DimKey }[] = [
  { k: "type-image", r: "type", c: "image" }, { k: "subject-type", r: "subject", c: "type" }, { k: "focus-hook", r: "focus", c: "hook" },
];
function Matrix({ c, versions }: { c: ContentAnalysis; versions: Version[] }) {
  const opts = CROSS.filter((x) => c.groups[x.r].length > 1 && c.groups[x.c].length > 1);
  const [k, setK] = useState(opts[0]?.k ?? "");
  const cur = opts.find((x) => x.k === k) ?? opts[0];
  const [hi, setHi] = useState<[number, number] | null>(null);
  if (!cur) return <span className="small muted">Ainda poucas publicações por grupo para cruzar.</span>;
  const t = crossTab(c, cur.r, cur.c);
  const bg = (r: number | null) => {
    if (r == null) return undefined;
    const a = Math.min(1, Math.abs(Math.log2(Math.max(r, 0.01))) / 1.25);
    return r >= 1 ? `rgba(79,138,100,${0.12 + a * 0.5})` : `rgba(201,119,74,${0.12 + a * 0.5})`;
  };
  const sel = hi ? t.cells[hi[0]][hi[1]] : null;
  const selPost = sel?.post;
  return (
    <div className="cw-mx">
      <Seg value={cur.k} onChange={setK} options={opts.map((x) => ({ v: x.k, label: `${DIMS.find((d) => d.key === x.r)!.short} × ${DIMS.find((d) => d.key === x.c)!.short}` }))} />
      <div className="cw-mx-scroll">
        <table className="cw-mx-t">
          <thead><tr><th />{t.cols.map((cn) => <th key={cn} scope="col" className="tiny">{cn}</th>)}</tr></thead>
          <tbody>
            {t.rows.map((rn, i) => (
              <tr key={rn}>
                <th scope="row" className="small">{rn}</th>
                {t.cells[i].map((cell, j) => (
                  <td key={j}>
                    {cell.n > 0 && (
                      <button type="button" className={`cw-mx-c${cell.ratio == null ? " few" : ""}${hi && hi[0] === i && hi[1] === j ? " on" : ""}`} style={{ background: bg(cell.ratio) }}
                        aria-label={`${rn} com ${t.cols[j]}: ${cell.ratio == null ? "uma publicação" : `${vsUsual(cell.ratio)} face ao habitual, ${many(cell.n)}`}`}
                        onMouseEnter={() => setHi([i, j])} onFocus={() => setHi([i, j])} onClick={() => setHi([i, j])}>
                        <b>{cell.ratio == null ? "·" : vsUsual(cell.ratio)}</b><span>{cell.n}</span>
                      </button>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="cw-mx-sel" aria-live="polite">
        {sel && hi && selPost ? (
          <>
            <Media url={coverOf(selPost, versions)?.url} kind={coverOf(selPost, versions)?.kind} seed={selPost.id} className="cw-ex-img" />
            <span className="small"><b>{t.rows[hi[0]]}</b> com <b>{t.cols[hi[1]].toLowerCase()}</b>: {sel.ratio == null ? "uma só publicação, ainda sem comparação" : `${vsUsual(sel.ratio)} face ao habitual em ${many(sel.n)}`}. A que mais rendeu: «{firstLine(selPost.caption) || selPost.title}»</span>
          </>
        ) : <span className="tiny muted">Cor: interações face ao habitual (verde acima, pêssego abaixo). Número: publicações. Células com uma só publicação ficam sem cor.</span>}
      </div>
    </div>
  );
}

export type ContentView = "mapa" | "padroes" | "matriz";
const VIEWS: { v: ContentView; label: string }[] = [{ v: "padroes", label: "Padrões" }, { v: "mapa", label: "Mapa" }, { v: "matriz", label: "Matriz" }];

export function ContentWorks({ c, versions, view: initial }: { c: ContentAnalysis; versions: Version[]; view?: ContentView }) {
  const options = MAP_DIMS.filter((k) => c.groups[k].length > 1);
  const [dim, setDim] = useState<DimKey>(options.includes("type") ? "type" : options[0] ?? "type");
  // escolha provisória da vista, até a Cat decidir qual fica
  const [view, setView] = useState<ContentView>(initial ?? "padroes");
  const shown = options.includes(dim) ? dim : options[0];
  const groups = shown ? c.groups[shown] : [];
  const up = [...c.best, ...c.combos.up].slice(0, 4), down = [...c.weak, ...c.combos.down].slice(0, 4);
  const rule = <span className="tiny muted">Cada publicação face às da mesma rede. Entram grupos com {c.minN} ou mais publicações; nos padrões, com 3 ou mais, 20% de diferença e a maioria do mesmo lado. Combinações só quando rendem 10% além de cada parte sozinha.</span>;
  return (
    <div className="cw-wrap">
      <div className="cw-views"><span className="tiny muted">Vista provisória</span><Seg value={view} onChange={(v) => setView(v as ContentView)} options={VIEWS} /></div>
      {view === "mapa" && (
        <div className="cw">
          <div className="cw-left">
            {options.length > 0 && <Seg value={shown} onChange={(v) => setDim(v as DimKey)} options={options.map((k) => ({ v: k, label: DIMS.find((d) => d.key === k)!.short }))} />}
            {groups.length > 1 ? <BubbleMap key={shown} groups={groups} versions={versions} minN={c.minN} /> : <span className="small muted">Ainda poucas publicações por grupo para comparar.</span>}
          </div>
          <div className="cw-right">
            <Column title="O que rende mais" up list={up.slice(0, 2)} versions={versions} examples={1} />
            <Column title="O que rende menos" up={false} list={down.slice(0, 2)} versions={versions} examples={1} />
          </div>
        </div>
      )}
      {view === "padroes" && (
        <div className="cw-two">
          <Column title="O que rende mais" up list={up} versions={versions} />
          <Column title="O que rende menos" up={false} list={down} versions={versions} />
        </div>
      )}
      {view === "matriz" && (
        <>
          <Matrix c={c} versions={versions} />
          {c.combos.up.length + c.combos.down.length > 0 && <div className="cw-two">
            <Column title="Combinações que rendem mais" up list={c.combos.up} versions={versions} examples={1} />
            <Column title="Combinações que rendem menos" up={false} list={c.combos.down} versions={versions} examples={1} />
          </div>}
        </>
      )}
      {rule}
    </div>
  );
}
