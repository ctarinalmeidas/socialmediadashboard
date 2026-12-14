"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, ExternalLink, Lightbulb, Plus, RefreshCw } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, LIVE_HINT, postApi } from "@/lib/api-client";
import { Media } from "./ui";
import { PlatformIcon } from "./platform-icon";
import { fmt } from "@/lib/metrics";
import { relTime, today, uid } from "@/lib/format";
import { emptyPost } from "@/lib/seed";
import { summarise } from "@/lib/panorama-data";
import { outliers } from "@/lib/outliers";
import type { Brand, PanoramaItem } from "@/lib/types";

/**
 * Panorama da marca: números públicos (sem login nas contas) + leitura do Claude.
 * Sem dados recolhidos, mostra o que falta ligar. Nunca inventa números.
 */
export function Panorama({ brand }: { brand: Brand }) {
  const { db, upsert, toast } = useStore();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const accounts = db.competitors.filter((c) => c.brand_id === brand.id);
  const posts = db.competitor_posts.filter((p) => p.brand_id === brand.id);
  const latest = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "panorama").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const { rows } = useMemo(() => summarise(accounts, posts), [accounts, posts]);
  const top = useMemo(() => outliers(posts).slice(0, 4), [posts]);
  const own = rows.filter((r) => r.kind === "marca");
  const rivals = rows.filter((r) => r.kind !== "marca");
  const nameOf = (id: string) => accounts.find((c) => c.id === id)?.name ?? "";
  const hasLinks = Boolean(brand.links.instagram || brand.links.tiktok || brand.links.facebook || brand.handle);

  const refresh = async () => {
    if (!isLive) { toast(LIVE_HINT); return; }
    setBusy(true);
    try {
      const r = await postApi<{ notes: string[] }>("/api/panorama", { brand_id: brand.id });
      toast(r.notes?.length ? `Tendências de mercado atualizadas (aviso: ${r.notes[0]})` : "Tendências de mercado atualizadas.");
    } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível atualizar."); }
    finally { setBusy(false); }
  };

  // corre sozinho: na primeira vez e quando a leitura tem mais de 7 dias (uma vez por sessão)
  useEffect(() => {
    if (!isLive || !hasLinks || busy) return;
    if (latest && Date.now() - new Date(latest.created_at).getTime() < 7 * 86400000) return;
    const k = `pano-auto-${brand.id}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand.id, latest?.created_at, hasLinks]);

  const toPost = (it: PanoramaItem) => {
    const p = { ...emptyPost(uid("p_"), brand.id, ""), title: it.title, concept: it.detail, status: "Ideia" as const };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}`);
  };

  const postById = (id: string) => posts.find((p) => p.id === id);

  return (
    <section className="card pad col panorama" style={{ gap: 18 }}>
      <div className="row wrap">
        <div className="col" style={{ gap: 2, flex: 1 }}>
          <h2>Tendências de mercado</h2>
          <span className="small muted">
            {latest ? `Leitura de ${relTime(latest.created_at)} · dados públicos das redes, sem entrar nas contas` : "O que está a funcionar, o que sai do normal e as tendências do nicho"}
          </span>
        </div>
        {busy && <span className="tiny muted row" style={{ gap: 6 }}><RefreshCw size={13} className="spin" aria-hidden /> A recolher e a analisar</span>}
      </div>

      {!latest && rows.length === 0 && (
        <div className="pano-empty">
          <b>Ainda sem dados para esta marca.</b>
          <ol className="small muted">
            <li className={hasLinks ? "done" : ""}>Põe o Instagram, o TikTok ou o Facebook da marca na <a href="/marca?tab=ficha">ficha</a>.</li>
            <li className={rivals.length || accounts.some((c) => c.kind !== "marca") ? "done" : ""}>Os concorrentes chegam com a auditoria feita ao criar a marca.</li>
            <li>O painel recolhe as publicações públicas e escreve a leitura sozinho, e volta a fazê-lo todas as semanas.</li>
          </ol>
        </div>
      )}

      {rows.length > 0 && (
        <div className="pano-table" role="table" aria-label="Contas nos últimos 30 dias">
          <div className="pt-row head" role="row"><span>Conta · últimos 30 dias</span><span>Seguidores</span><span>Publicações</span><span>Interações por publicação</span><span>Por seguidor</span></div>
          {[...own, ...rivals.sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0))].slice(0, 8).map((r) => (
            <div key={r.id + r.platform} className={`pt-row ${r.kind === "marca" ? "mine" : ""}`} role="row">
              <span className="row" style={{ gap: 6, minWidth: 0 }}><PlatformIcon name={r.platform} size={13} /><b className="ellipsis">{r.name}</b>{r.kind === "marca" && <span className="tiny muted">a marca</span>}</span>
              <span>{r.followers == null ? "–" : fmt(r.followers)}</span>
              <span>{r.posts}</span>
              <span>{fmt(r.avgInteractions)}{r.avgViews != null && <span className="tiny muted"> · {fmt(r.avgViews)} vis.</span>}</span>
              <span>{r.rate == null ? "–" : `${r.rate.toFixed(2)}%`}</span>
            </div>
          ))}
        </div>
      )}

      {latest && (
        <>
          <p className="pano-summary">{latest.data.summary}</p>
          <div className="pano-cols">
            <Col title="A funcionar" tone="sage" items={latest.data.working} postById={postById} />
            <Col title="A melhorar" tone="rose" items={latest.data.not_working} postById={postById} />
            <Col title="Tendências do nicho" tone="sky" items={latest.data.trends} postById={postById} />
          </div>
        </>
      )}

      {(top.length > 0 || (latest?.data.outliers.length ?? 0) > 0) && (
        <div className="col" style={{ gap: 10 }}>
          <h3 className="sub">Fora do normal</h3>
          <div className="outliers">
            {top.map((o) => {
              const why = latest?.data.outliers.find((x) => x.post_ids?.includes(o.post.id));
              return (
                <a key={o.post.id} className="outlier" href={o.post.url || undefined} target="_blank" rel="noreferrer">
                  <Media url={o.post.media_url || undefined} kind="image" seed={o.post.id} className="ol-media" />
                  <div className="col" style={{ gap: 4, minWidth: 0 }}>
                    <span className="row tiny muted" style={{ gap: 5 }}><PlatformIcon name={o.post.platform} size={11} /><b style={{ color: "var(--ink)" }}>{nameOf(o.post.competitor_id)}</b> · {relTime(o.post.posted_at)}<ExternalLink size={11} /></span>
                    <span className="ol-ratio">{o.ratio.toFixed(1)}× <span className="tiny muted">o habitual da conta</span></span>
                    <span className="small ol-cap">{why?.detail || o.post.caption || "Sem legenda"}</span>
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      )}

      {latest && latest.data.ideas.length > 0 && (
        <div className="col" style={{ gap: 8 }}>
          <h3 className="sub">Ideias para as próximas semanas</h3>
          {latest.data.ideas.map((it, i) => (
            <div key={i} className="idea-row">
              <div className="col" style={{ gap: 2, flex: 1 }}><b className="small">{it.title}</b><span className="small muted">{it.detail}</span></div>
              {db.ideas.some((x) => x.brand_id === brand.id && x.title === it.title) ? (
                <span className="tiny muted">No banco de ideias</span>
              ) : (
                <button className="btn sm ghost" onClick={() => { upsert("ideas", { id: uid("i_"), brand_id: brand.id, title: it.title, source: "Claude", pillar: "", format: "", link: "", notes: it.detail, used: false, created_at: new Date().toISOString() }); toast("Guardada no banco de ideias do calendário."); }}><Lightbulb /> Guardar ideia</button>
              )}
              <button className="btn sm ghost" onClick={() => toPost(it)}><Plus /> Pôr no calendário</button>
            </div>
          ))}
        </div>
      )}
      {latest && latest.sources.length > 0 && (
        <details className="tiny muted"><summary>Fontes ({latest.sources.length})</summary>{latest.sources.map((s) => <div key={s}><a href={s} target="_blank" rel="noreferrer">{s}</a></div>)}</details>
      )}
      <span className="tiny faint">Período: {latest ? `${latest.data.period.from} a ${latest.data.period.to}` : `até ${today()}`}. Números públicos: gostos, comentários, partilhas e visualizações. Alcance e guardados só a própria conta os vê.</span>
    </section>
  );
}

function Col({ title, tone, items, postById }: { title: string; tone: string; items: PanoramaItem[]; postById: (id: string) => { url: string } | undefined }) {
  return (
    <div className={`pano-col ${tone}`}>
      <h3 className="sub">{title}</h3>
      {items.length === 0 && <p className="small muted">Sem nada a assinalar.</p>}
      {items.map((it, i) => {
        const url = it.source || it.post_ids?.map(postById).find(Boolean)?.url;
        return (
          <div key={i} className="pano-item">
            <b className="small">{it.title}</b>
            <span className="small muted">{it.detail}</span>
            {url && <a className="tiny" href={url} target="_blank" rel="noreferrer">Ver <ArrowUpRight size={11} /></a>}
          </div>
        );
      })}
    </div>
  );
}
