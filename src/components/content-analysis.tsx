"use client";
/**
 * Analítica > "Conteúdo que funciona": assunto, tipo de publicação, foco da mensagem e o que a imagem mostra,
 * cada um face ao habitual da conta. Contas em `content-shared.ts`; etiquetas lidas pelo modelo em `content-tags.ts`.
 */
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { coverOf } from "@/lib/posts";
import { TAGS_ID, vsUsual, type ContentAnalysis, type DimResult, type TagGroup, type TagsData } from "@/lib/content-shared";
import type { Brand, Version } from "@/lib/types";
import { Media } from "./ui";

/** Etiquetas guardadas e leitura automática das publicações por ler (no máximo 3 pedidos por sessão). */
export function useContentTags(brand: Brand | null | undefined) {
  const { db } = useStore();
  const id = brand ? TAGS_ID(brand.id) : "";
  const data = useMemo(() => db.insights.find((i) => i.id === id)?.data as unknown as TagsData | undefined, [db.insights, id]);
  const since = new Date(Date.now() - 180 * 86400000).toISOString();
  const todo = useMemo(() => brand ? db.competitor_posts.filter((p) => p.competitor_id === `self-${brand.id}` && p.posted_at >= since && !data?.tags[p.id] && (p.caption || p.media_url)).length : 0,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db.competitor_posts, brand?.id, data]);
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

const LIM = 1.25; // escala: de 0,4 a 2,4 vezes o habitual (log2)
const width = (r: number) => `${(Math.min(LIM, Math.abs(Math.log2(Math.max(r, 0.01)))) / LIM) * 50}%`;
const tone = (r: number) => (r >= 1.1 ? "up" : r <= 0.9 ? "down" : "flat");
const many = (n: number) => `${n} ${n === 1 ? "publicação" : "publicações"}`;

function Covers({ g, versions, size }: { g: TagGroup; versions: Version[]; size: "sm" | "md" }) {
  return (
    <span className={`cc-covers ${size}`} aria-hidden>
      {g.posts.slice(0, 3).map(({ post }) => { const c = coverOf(post, versions); return <Media key={post.id} url={c?.url} kind={c?.kind} seed={post.id} className="cc-cover" />; })}
    </span>
  );
}

function Highlight({ g, versions }: { g: TagGroup & { dim: string }; versions: Version[] }) {
  return (
    <div className={`cc-hl ${tone(g.ratio)}`}>
      <div className="cc-hl-text">
        <span className="tiny muted">{g.dim}</span>
        <b className="cc-hl-name">{g.name}</b>
        <span className="cc-hl-num">{vsUsual(g.ratio)}<small>interações face ao habitual</small></span>
        <span className="tiny muted">{many(g.n)} · {Math.round(g.share * 100)}% do que se publica</span>
      </div>
      <Covers g={g} versions={versions} size="md" />
    </div>
  );
}

function Dim({ d, versions, children }: { d: DimResult; versions: Version[]; children?: React.ReactNode }) {
  if (!d.groups.length && !children) return null;
  return (
    <div className="cc-dim">
      <span className="cc-h">{d.label}</span>
      <div className="cc-rows" role="list">
        {d.groups.map((g) => (
          <div key={g.name} className="cc-row" role="listitem" aria-label={`${g.name}: ${vsUsual(g.ratio)} face ao habitual, ${many(g.n)}`}>
            <span className="cc-name small" title={g.name}>{g.name}</span>
            <span className="cc-bar" aria-hidden><i className={tone(g.ratio)} style={{ width: width(g.ratio), [g.ratio >= 1 ? "left" : "right"]: "50%" }} /></span>
            <b className={`cc-val small ${tone(g.ratio)}`}>{vsUsual(g.ratio)}</b>
            <span className="cc-n tiny muted">{g.n} · {Math.round(g.share * 100)}%</span>
            <Covers g={g} versions={versions} size="sm" />
          </div>
        ))}
      </div>
      {d.single > 0 && <span className="tiny muted">Mais {many(d.single)} em grupos de uma só, que não entram na comparação.</span>}
      {children}
    </div>
  );
}

export function ContentWorks({ c, versions }: { c: ContentAnalysis; versions: Version[] }) {
  const image = c.dims.find((d) => d.key === "image");
  return (
    <div className="cc">
      {(c.best.length > 0 || c.weak.length > 0) && (
        <div className="cc-hls">
          <div className="cc-hcol">
            <span className="cc-h">Rende acima do habitual</span>
            {c.best.length ? c.best.map((g) => <Highlight key={g.dim} g={g} versions={versions} />) : <span className="small muted">Nenhum grupo com 3 ou mais publicações fica 20% acima do habitual.</span>}
          </div>
          <div className="cc-hcol">
            <span className="cc-h">Fica abaixo do habitual</span>
            {c.weak.length ? c.weak.map((g) => <Highlight key={g.dim} g={g} versions={versions} />) : <span className="small muted">Nenhum grupo com 3 ou mais publicações fica 20% abaixo do habitual.</span>}
          </div>
        </div>
      )}
      <div className="cc-dims">
        {c.dims.filter((d) => d.key !== "image").map((d) => <Dim key={d.key} d={d} versions={versions} />)}
        {image && (
          <Dim d={image} versions={versions}>
            {c.flags.length > 0 && c.flags.map((f) => (
              <div key={f.label} className="cc-flag">
                <span className="small">{f.label}</span>
                {[f.yes!, f.no!].map((g) => (
                  <span key={g.name} className={`cc-chip ${tone(g.ratio)}`}>{g.name} <b>{vsUsual(g.ratio)}</b> <span className="tiny">({g.n})</span></span>
                ))}
              </div>
            ))}
          </Dim>
        )}
      </div>
      <div className="ao-legend tiny muted">
        <span><i className="cc-sw up" /> Acima do habitual</span><span><i className="cc-sw down" /> Abaixo do habitual</span>
        <span>Interações medianas de cada grupo face às de todas as publicações da mesma rede. Ao lado, publicações e peso no total.</span>
      </div>
    </div>
  );
}
