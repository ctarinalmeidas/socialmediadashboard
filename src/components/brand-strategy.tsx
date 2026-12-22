"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, Eye, Heart, MessageCircle, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { ConfirmButton, Media } from "./ui";
import { PlatformIcon } from "./platform-icon";
import { fmt } from "@/lib/metrics";
import { relTime, uid } from "@/lib/format";
import { isLive, LIVE_HINT, postApi } from "@/lib/api-client";
import { fbUrl, igHandle, isRival, MANUAL, ttHandle } from "@/lib/handles";
import { scorePosts } from "@/lib/outliers";
import { stratOf } from "@/lib/strategy";
import { discoverRivals, whyWithEvidence } from "@/lib/rivals-client";
import type { Brand, Competitor } from "@/lib/types";

/* ---------------- Brand voice ---------------- */
/* ---------------- Pilares ---------------- */
/* ---------------- Público-alvo ---------------- */
/* ---------------- Customer journey ---------------- */
/* ---------------- Concorrentes ---------------- */
type Proposed = { name: string; instagram: string; tiktok: string; facebook: string; website: string; why: string; source: string; followers?: number | null; picture?: string; evidence?: string[] };

/** `feed = false` (página Concorrentes): sem "Últimas publicações", que já estão no separador Publicações. */
export function CompetitorsSection({ brand, feed = true }: { brand: Brand; feed?: boolean }) {
  const { db, upsert, remove, toast } = useStore();
  const list = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c));
  const pending = db.competitors.filter((c) => c.brand_id === brand.id && c.kind !== "marca" && !isRival(c) && c.kind !== "excluido");
  // Retirados pela regra de mercado e conteúdo (ou de país): a equipa pode repô-los, e aí ficam como escolha da equipa.
  const dropped = db.competitors.filter((c) => c.brand_id === brand.id && c.kind === "excluido" && (c.sync_error ?? "").startsWith("Retirado automaticamente"));
  const [filter, setFilter] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [finding, setFinding] = useState(false);
  const [found, setFound] = useState<Proposed[] | null>(null);
  const [pick, setPick] = useState<Set<number>>(new Set());
  const [f, setF] = useState({ name: "", instagram: "", tiktok: "", facebook: "" });
  const ids = new Set(list.map((c) => c.id));
  const all = db.competitor_posts.filter((p) => ids.has(p.competitor_id));
  const scored = useMemo(() => new Map(scorePosts(all).map((x) => [x.post.id, x])), [all]);
  const posts = all.filter((p) => !filter || p.competitor_id === filter).sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, 24);
  const lastSync = list.map((c) => c.synced_at).filter(Boolean).sort().at(-1) ?? "";

  const sync = useCallback(async (quiet = false) => {
    if (!isLive) { if (!quiet) toast(LIVE_HINT); return; }
    setBusy(true);
    try {
      const j = await postApi<{ posts: number; errors: string[] }>("/api/competitors/sync", { brand_id: brand.id });
      if (!quiet) toast(j.errors.length ? `Atualizado com avisos: ${j.errors[0]}` : `Atualizado: ${j.posts} publicações.`);
    } catch (e) { if (!quiet) toast(e instanceof Error ? e.message : "Não foi possível atualizar."); }
    finally { setBusy(false); }
  }, [brand.id, toast]);

  useEffect(() => {
    if (!isLive || !list.length) return;
    if (!lastSync || Date.now() - new Date(lastSync).getTime() > 60 * 60 * 1000) sync(true);
  }, [brand.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (x: { name: string; instagram: string; tiktok: string; facebook: string; website?: string; why?: string }) => {
    const c: Competitor = {
      id: uid("c_"), brand_id: brand.id, kind: "concorrente", name: x.name.trim() || igHandle(x.instagram) || ttHandle(x.tiktok),
      instagram: igHandle(x.instagram), tiktok: ttHandle(x.tiktok), facebook: x.facebook ? fbUrl(x.facebook) : "", website: x.website ?? "",
      notes: "evidence" in x ? "" : MANUAL, why: "evidence" in x ? whyWithEvidence(x as Proposed) : x.why ?? "", followers: null, tiktok_followers: null, media_count: null, synced_at: "", sync_error: "", created_at: new Date().toISOString(),
    };
    upsert("competitors", c);
  };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.name.trim() && !f.instagram.trim() && !f.tiktok.trim()) return;
    save(f);
    setF({ name: "", instagram: "", tiktok: "", facebook: "" });
    setTimeout(() => sync(true), 300);
  };
  const discover = async () => {
    if (!isLive) { toast(LIVE_HINT); return; }
    setFinding(true);
    try {
      const all = db.competitors.filter((c) => c.brand_id === brand.id && c.kind !== "marca");
      const rivals = await discoverRivals(brand, [...all.map((c) => c.name.toLowerCase()), ...all.map((c) => c.instagram).filter(Boolean)]) as Proposed[];
      setFound(rivals);
      setPick(new Set(rivals.map((_, i) => i)));
    } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível pesquisar."); }
    finally { setFinding(false); }
  };

  return (
    <>
      <div className="row wrap">
        <span className="small muted">{lastSync ? `Atualizado ${relTime(lastSync)}` : "Ainda não atualizado"} · dados públicos, sem entrar nas contas. Atualiza ao abrir (se tiver mais de 1 hora) e todas as manhãs.</span>
        <span className="spacer" />
        <button className="btn sm" onClick={discover} disabled={finding}><Sparkles className={finding ? "spin" : ""} /> {finding ? "A procurar…" : "Encontrar concorrentes"}</button>
        <button className="btn sm" onClick={() => sync()} disabled={busy}><RefreshCw className={busy ? "spin" : ""} /> Atualizar agora</button>
      </div>

      {found && (
        <div className="card pad col rise" style={{ gap: 10 }}>
          <div className="section-title"><h2>{found.length} concorrentes propostos em {brand.country || "PT"}</h2><span className="spacer" /><button className="btn ghost sm" onClick={() => setFound(null)}>Fechar</button></div>
          {found.length === 0 && <p className="small muted">A pesquisa não encontrou marcas do mesmo setor com contas públicas. Pode acrescentá-las à mão.</p>}
          {found.map((x, i) => (
            <label key={i} className="proposal">
              <input type="checkbox" checked={pick.has(i)} onChange={() => { const n = new Set(pick); if (n.has(i)) n.delete(i); else n.add(i); setPick(n); }} />
              {x.picture ? <img src={x.picture} alt="" className="persona-av" style={{ objectFit: "cover" }} referrerPolicy="no-referrer" /> : <span className="persona-av">{x.name.slice(0, 1).toUpperCase()}</span>}
              <div className="col" style={{ gap: 2, flex: 1 }}>
                <b>{x.name}{typeof x.followers === "number" && <span className="small muted" style={{ fontWeight: 400 }}> · {fmt(x.followers)} seguidores</span>}</b>
                <span className="small muted">{x.why}</span>
                {x.evidence?.length ? <span className="tiny muted">{x.evidence.join(" · ")}</span> : null}
                <span className="tiny muted row wrap" style={{ gap: 10 }}>
                  {x.instagram && <span className="row" style={{ gap: 3 }}><PlatformIcon name="Instagram" size={11} />@{x.instagram}</span>}
                  {x.tiktok && <span className="row" style={{ gap: 3 }}><PlatformIcon name="TikTok" size={11} />@{x.tiktok}</span>}
                  {x.facebook && <span className="row" style={{ gap: 3 }}><PlatformIcon name="Facebook" size={11} />Facebook</span>}
                  {x.source && <a href={x.source} target="_blank" rel="noreferrer">fonte</a>}
                </span>
              </div>
            </label>
          ))}
          {found.length > 0 && (
            <div className="row"><span className="spacer" />
              <button className="btn primary" onClick={() => { found.forEach((x, i) => pick.has(i) && save(x)); setFound(null); toast(`${pick.size} concorrentes acrescentados.`); setTimeout(() => sync(true), 300); }}>Acompanhar {pick.size}</button>
            </div>
          )}
        </div>
      )}

      {pending.length > 0 && <p className="tiny muted" style={{ margin: 0 }}>{pending.length === 1 ? `${pending[0].name} não aparece` : `${pending.length} concorrentes não aparecem`} enquanto não houver redes confirmadas no país da marca. A procura repete-se sozinha.</p>}
      <div className={`grid comp-grid ${feed ? "" : "solo"}`}>
        <div className={feed ? "col" : "comp-solo"} style={{ gap: 12 }}>
          {list.map((c) => (
            <div key={c.id} role="button" tabIndex={0} aria-pressed={filter === c.id} className={`card comp ${filter === c.id ? "on" : ""}`} onClick={() => setFilter(filter === c.id ? "" : c.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFilter(filter === c.id ? "" : c.id); } }}>
              <div className="row" style={{ gap: 10 }}>
                <span className="persona-av">{c.name.slice(0, 1).toUpperCase()}</span>
                <div className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
                  <b className="ellipsis">{c.name}</b>
                  <span className="tiny muted row wrap" style={{ gap: 8 }}>
                    {c.instagram && <span className="row" style={{ gap: 3 }}><PlatformIcon name="Instagram" size={11} />{c.followers === null ? `@${c.instagram}` : fmt(c.followers)}</span>}
                    {c.tiktok && <span className="row" style={{ gap: 3 }}><PlatformIcon name="TikTok" size={11} />{c.tiktok_followers === null ? `@${c.tiktok}` : fmt(c.tiktok_followers)}</span>}
                    {c.facebook && <PlatformIcon name="Facebook" size={11} />}
                  </span>
                </div>
              </div>
              {c.why && (() => {
                const [text, proofs] = c.why.split(" Provas: ");
                return (
                  <>
                    <span className="tiny muted">{text}</span>
                    {proofs && <ul className="rv-proofs" aria-label="Porque foi escolhido">{proofs.replace(/\.$/, "").split("; ").map((p) => <li key={p}>{p}</li>)}</ul>}
                  </>
                );
              })()}
              {c.sync_error && <span className="tiny" style={{ color: "var(--rose-ink)" }}>{c.sync_error}</span>}
              <div className="row" style={{ justifyContent: "space-between" }}>
                <span className="tiny muted">{db.competitor_posts.filter((p) => p.competitor_id === c.id).length} publicações</span>
                <span onClick={(e) => e.stopPropagation()}><ConfirmButton className="btn ghost sm icon-btn" label="Remover" confirmLabel="Remover?" onConfirm={() => { db.competitor_posts.filter((p) => p.competitor_id === c.id).forEach((p) => remove("competitor_posts", p.id)); remove("competitors", c.id); const st = stratOf(brand); upsert("brands", { ...brand, strat: { ...st, rivalsRemoved: [...(st.rivalsRemoved ?? []), c.name, c.instagram].filter(Boolean) } }); }}><Trash2 /></ConfirmButton></span>
              </div>
            </div>
          ))}
          {dropped.length > 0 && (
            <div className="card pad col" style={{ gap: 8 }}>
              <b className="small">Retirados automaticamente</b>
              {dropped.map((c) => (
                <div key={c.id} className="col" style={{ gap: 4 }}>
                  <span className="small">{c.name}</span>
                  <span className="tiny muted">{c.sync_error.replace(/^Retirado automaticamente:\s*/, "")}</span>
                  <button className="btn sm" style={{ alignSelf: "flex-start" }} aria-label={`Repor ${c.name} como concorrente`} onClick={() => upsert("competitors", { ...c, kind: "concorrente", sync_error: "", notes: `${MANUAL} ${c.notes ?? ""}`.trim() })}>Repor</button>
                </div>
              ))}
            </div>
          )}
          <form className="card pad col" style={{ gap: 8 }} onSubmit={add}>
            <b className="small">Acompanhar concorrente</b>
            <input className="input" placeholder="Nome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <input className="input" placeholder="@instagram ou link" value={f.instagram} onChange={(e) => setF({ ...f, instagram: e.target.value })} />
            <input className="input" placeholder="@tiktok ou link" value={f.tiktok} onChange={(e) => setF({ ...f, tiktok: e.target.value })} />
            <input className="input" placeholder="Página de Facebook (link)" value={f.facebook} onChange={(e) => setF({ ...f, facebook: e.target.value })} />
            <button className="btn sm" type="submit"><Plus /> Acrescentar</button>
          </form>
        </div>
        {feed && <div className="card pad">
          <div className="section-title"><h2>Últimas publicações</h2>{filter && <button className="btn ghost sm" onClick={() => setFilter("")}>Ver todas</button>}</div>
          {posts.length === 0 ? <p className="small muted">{list.length ? "Ainda sem publicações. Carrega em “Atualizar agora”." : "Acrescenta concorrentes, ou carrega em “Encontrar concorrentes”, para ver aqui o que publicam."}</p> : (
            <div className="cfeed">
              {posts.map((p) => {
                const c = list.find((x) => x.id === p.competitor_id);
                const sc = scored.get(p.id);
                return (
                  <div key={p.id} className="cpost">
                    <Media url={p.media_url || undefined} kind="image" seed={p.id} className="cp-media" />
                    <div className="cp-body">
                      <div className="row tiny muted" style={{ gap: 6 }}><PlatformIcon name={p.platform} size={11} /><b style={{ color: "var(--ink)" }}>{c?.name}</b><span>· {relTime(p.posted_at)}</span><span className="spacer" />{p.url && <a href={p.url} target="_blank" rel="noreferrer" aria-label="Abrir publicação"><ExternalLink size={13} /></a>}</div>
                      {sc && sc.ratio >= 2.5 && <span className="chip t-peach tiny" style={{ alignSelf: "flex-start" }}>Fora do normal · {sc.ratio.toFixed(1)}× o habitual</span>}
                      <p className="small cp-cap">{p.caption || "Sem legenda"}</p>
                      <div className="row tiny muted" style={{ gap: 12 }}>
                        <span className="row" style={{ gap: 4 }}><Heart size={12} />{p.likes === null ? "–" : fmt(p.likes)}</span>
                        <span className="row" style={{ gap: 4 }}><MessageCircle size={12} />{p.comments === null ? "–" : fmt(p.comments)}</span>
                        {p.views !== null && <span className="row" style={{ gap: 4 }}><Eye size={12} />{fmt(p.views)}</span>}
                        <span>{p.media_type}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>}
      </div>
    </>
  );
}
