"use client";
import { useMemo, useState } from "react";
import { ExternalLink, Layers, RefreshCw, Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { postApi, isLive } from "@/lib/api-client";
import { uid } from "@/lib/format";
import type { Brand } from "@/lib/types";
import { ToolStatus } from "./tool-ui";
import { PlatformIcon } from "./platform-icon";
import { Media } from "./ui";

/** Anúncio tal como vem da Meta Ad Library (ver metaAds em src/lib/apify.ts). */
export type MetaAd = {
  id: string; account: string; pageName: string; avatar: string; active: boolean; started: string; ended: string;
  platforms: string[]; versions: number; body: string; image: string; video: boolean; linkUrl: string; caption: string;
  title: string; cta: string; format: string; libraryUrl: string;
};
type AdsData = { ads: MetaAd[]; errors: { account: string; message: string }[]; fetched_at: string };
type Analysis = { patterns: { title: string; detail: string }[]; gaps: { title: string; detail: string }[] };

const domain = (u: string) => { try { return new URL(u.startsWith("http") ? u : `https://${u}`).hostname.replace(/^www\./, ""); } catch { return ""; } };
export const adLibraryUrl = (name: string, country: string) => `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${country || "PT"}&q=${encodeURIComponent(name)}&search_type=keyword_unordered`;
export const googleAdsUrl = (site: string, country: string) => `https://adstransparency.google.com/?region=${country || "PT"}${domain(site) ? `&domain=${domain(site)}` : ""}`;
const day = (d: string) => { const t = new Date(d); return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("pt-PT", { day: "numeric", month: "short", year: "numeric" }); };
const plain = (t: string) => t.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+\n/g, "\n").trim();

/** Paid Media: anúncios ativos da marca e dos concorrentes escolhidos, em cartões como os da Meta Ad Library. */
export function PaidMedia({ brand }: { brand: Brand }) {
  const { db, upsert } = useStore();
  const t = useTool<Analysis>("anuncios");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [only, setOnly] = useState("todos");
  const country = brand.country || "PT";

  const accounts = useMemo(() => {
    const list = db.competitors.filter((c) => c.brand_id === brand.id).sort((a, b) => (a.kind === "marca" ? -1 : b.kind === "marca" ? 1 : 0));
    if (!list.some((c) => c.kind === "marca")) list.unshift({ id: `self-${brand.id}`, brand_id: brand.id, kind: "marca", name: brand.name, instagram: "", tiktok: "", facebook: brand.links.facebook ?? "", website: brand.links.site ?? "" } as (typeof list)[number]);
    return list;
  }, [db.competitors, brand]);
  const rivals = accounts.filter((a) => a.kind !== "marca");

  const latest = (kind: "ads" | "anuncios") => db.insights.filter((i) => i.brand_id === brand.id && i.kind === kind).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const saved = latest("ads")?.data as unknown as AdsData | undefined;
  const savedAnalysis = latest("anuncios")?.data as unknown as Partial<Analysis> | undefined;
  const analysis = t.data ?? (savedAnalysis?.patterns ? (savedAnalysis as Analysis) : undefined);
  const ads = saved?.ads ?? [];
  const shown = only === "todos" ? ads : ads.filter((a) => a.account === only);

  const collect = async () => {
    if (!isLive) { setErr("setup"); return; }
    setBusy(true); setErr("");
    try {
      const r = await postApi<AdsData>("/api/ads", { accounts: accounts.map((a) => ({ name: a.name, facebook: a.facebook || undefined, library: adLibraryUrl(a.name, country) })) });
      upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "ads", data: r as unknown as never, sources: r.ads.map((a) => a.libraryUrl), created_at: new Date().toISOString() });
      setOnly("todos");
    } catch (e) { setErr(e instanceof Error ? e.message : "Não foi possível recolher os anúncios."); }
    setBusy(false);
  };

  const analyse = async () => {
    const text = ads.map((a) => `[${a.account === brand.name ? "MARCA" : "Concorrente"}: ${a.account}] desde ${a.started}; ${a.versions} versões; ${a.platforms.join(", ")}; formato ${a.format || (a.video ? "vídeo" : "imagem")}\n  Texto: ${plain(a.body).slice(0, 600)}\n  Título: ${a.title}; CTA: ${a.cta}; destino: ${domain(a.linkUrl) || a.caption}`).join("\n");
    const r = await t.run({ brand, ads: text });
    if (r) upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "anuncios", data: r as unknown as never, sources: [], created_at: new Date().toISOString() });
  };

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="card pad col" style={{ gap: 14 }}>
        <div className="section-title">
          <h2>Anúncios ativos na Meta</h2>
          <span className="tiny muted">{saved ? `Recolhidos a ${new Date(saved.fetched_at).toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short" })} na Meta Ad Library` : "Meta Ad Library, Facebook e Instagram"}</span>
          <span className="spacer" />
          <button className="btn primary sm" onClick={collect} disabled={busy}><RefreshCw /> {saved ? "Atualizar anúncios ativos" : "Recolher anúncios ativos"}</button>
        </div>
        {busy && <p className="small muted" style={{ margin: 0 }}>A ler a Meta Ad Library de {accounts.length} contas. Pode demorar até três minutos.</p>}
        {err === "setup" && <div className="notice small">Recolha automática por configurar: precisa da versão ligada com a chave gratuita do Apify (APIFY_TOKEN).</div>}
        {err && err !== "setup" && <div className="notice small">{err}</div>}
        {saved?.errors.map((e) => <div key={e.account} className="notice small"><b>{e.account}:</b> {e.message}</div>)}

        {!rivals.length && <p className="small muted" style={{ margin: 0 }}>Ainda não há concorrentes escolhidos. Escolha-os na vista Orgânico, em Encontrar concorrentes, para os anúncios deles aparecerem aqui.</p>}

        <div className="row wrap" style={{ gap: 6 }} role="tablist" aria-label="Filtrar por conta">
          <button role="tab" aria-selected={only === "todos"} className={`pill-filter ${only === "todos" ? "on" : ""}`} onClick={() => setOnly("todos")}>Todas as contas <span>{ads.length}</span></button>
          {accounts.map((a) => {
            const c = ads.filter((x) => x.account === a.name).length;
            return (
              <button key={a.id} role="tab" aria-selected={only === a.name} className={`pill-filter ${only === a.name ? "on" : ""}`} onClick={() => setOnly(a.name)}>
                {a.name}{a.kind === "marca" && " (a marca)"} <span>{c}</span>
              </button>
            );
          })}
        </div>

        {saved && !shown.length && <p className="small muted" style={{ margin: 0 }}>{only === "todos" ? "Nenhuma das contas tem anúncios ativos na Meta Ad Library neste momento." : `${only} não tem anúncios ativos na Meta Ad Library neste momento.`}</p>}
        {shown.length > 0 && <div className="adlib-grid">{shown.map((a) => <AdCard key={a.id} ad={a} />)}</div>}
      </div>

      {ads.length > 0 && (
        <div className="card pad col" style={{ gap: 12 }}>
          <div className="section-title">
            <h2>O que os anúncios mostram</h2>
            <span className="spacer" />
            <button className="btn sm" onClick={analyse} disabled={t.busy}><Sparkles /> {analysis ? "Voltar a analisar os anúncios" : "Analisar padrões nos anúncios"}</button>
          </div>
          <ToolStatus t={t} busyText="A comparar mensagens, ofertas e formatos dos anúncios recolhidos." />
          {analysis && (
            <div className="grid g2">
              <div className="col" style={{ gap: 10 }}>
                <h3 style={{ margin: 0, fontSize: 15 }}>Padrões nos anúncios dos concorrentes</h3>
                {analysis.patterns.map((p) => <div key={p.title} className="sum-row"><b className="small">{p.title}</b><span className="small muted">{p.detail}</span></div>)}
                {!analysis.patterns.length && <p className="small muted" style={{ margin: 0 }}>Sem padrões identificados.</p>}
              </div>
              <div className="col" style={{ gap: 10 }}>
                <h3 style={{ margin: 0, fontSize: 15 }}>Espaço livre para a marca</h3>
                {analysis.gaps.map((p) => <div key={p.title} className="sum-row"><b className="small">{p.title}</b><span className="small muted">{p.detail}</span></div>)}
                {!analysis.gaps.length && <p className="small muted" style={{ margin: 0 }}>Sem lacunas identificadas.</p>}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="card pad col" style={{ gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>Bibliotecas públicas de anúncios</h2>
        <div className="ad-accounts">
          {accounts.map((a) => (
            <article key={a.id} className={`ad-acc ${a.kind}`}>
              <div className="row" style={{ gap: 6 }}><b>{a.name}</b>{a.kind === "marca" && <span className="chip t-sage">a marca</span>}</div>
              <div className="row wrap" style={{ gap: 6 }}>
                <a className="btn sm" href={adLibraryUrl(a.name, country)} target="_blank" rel="noreferrer">Meta Ad Library <ExternalLink /></a>
                <a className="btn sm ghost" href={googleAdsUrl(a.website, country)} target="_blank" rel="noreferrer">Anúncios Google <ExternalLink /></a>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Cartão no formato da Meta Ad Library: estado, ID, data, plataformas, versões e o anúncio como aparece no feed. */
function AdCard({ ad }: { ad: MetaAd }) {
  const [broken, setBroken] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const body = plain(ad.body);
  const dest = ad.caption || domain(ad.linkUrl);
  return (
    <article className="adlib-card">
      <div className="adlib-meta">
        <span className={`adlib-status ${ad.active ? "on" : ""}`}><i aria-hidden /> {ad.active ? "Ativo" : "Inativo"}</span>
        <span className="tiny muted">ID da biblioteca: {ad.id}</span>
        <span className="tiny muted">{ad.started ? `Em circulação desde ${day(ad.started)}` : "Data de início não indicada"}</span>
        {ad.platforms.length > 0 && (
          <span className="tiny muted row" style={{ gap: 6 }}>Plataformas
            {ad.platforms.map((p) => (p === "Facebook" || p === "Instagram" ? <span key={p} title={p}><PlatformIcon name={p} size={14} /></span> : <span key={p} className="adlib-plat">{p}</span>))}
          </span>
        )}
        {ad.versions > 1 && <span className="tiny row" style={{ gap: 5 }}><Layers size={13} /> Este anúncio tem {ad.versions} versões</span>}
        <a className="btn sm adlib-open" href={ad.libraryUrl} target="_blank" rel="noreferrer">Ver detalhes do anúncio <ExternalLink /></a>
      </div>
      <div className="adlib-post">
        <div className="row" style={{ gap: 9 }}>
          {ad.avatar && !avatarBroken
            ? <img className="adlib-avatar" src={ad.avatar} alt="" onError={() => setAvatarBroken(true)} />
            : <span className="adlib-avatar initial" aria-hidden>{ad.pageName.slice(0, 1)}</span>}
          <div className="col" style={{ gap: 0 }}><b className="small">{ad.pageName}</b><span className="tiny muted">Patrocinado</span></div>
        </div>
        {body && <p className="small adlib-body">{body}</p>}
        {ad.image && !broken
          ? <div className="adlib-creative"><img src={ad.image} alt={`Criativo do anúncio de ${ad.pageName}`} onError={() => setBroken(true)} />{ad.video && <span className="adlib-video">Vídeo</span>}</div>
          : <Media seed={ad.id} className="adlib-creative"><span className="adlib-video">{ad.image ? "Imagem expirada na biblioteca" : ad.video ? "Vídeo" : "Sem imagem"}</span></Media>}
        {(dest || ad.title || ad.cta) && (
          <div className="adlib-foot">
            <div className="col" style={{ gap: 1, minWidth: 0 }}>
              {dest && <span className="tiny muted adlib-dom">{dest.toUpperCase()}</span>}
              {ad.title && <b className="small adlib-title">{ad.title}</b>}
            </div>
            {ad.cta && (ad.linkUrl ? <a className="adlib-cta" href={ad.linkUrl} target="_blank" rel="noreferrer">{ad.cta}</a> : <span className="adlib-cta">{ad.cta}</span>)}
          </div>
        )}
      </div>
    </article>
  );
}
