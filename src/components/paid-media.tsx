"use client";
import { useMemo } from "react";
import { ExternalLink, Search } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { uid } from "@/lib/format";
import type { Brand, Competitor } from "@/lib/types";
import { ToolStatus } from "./tool-ui";

type Out = {
  accounts: { name: string; status: "lido" | "sem_acesso" | "sem_dados"; note: string }[];
  ads: { account: string; message: string; format: string; offer: string; cta: string; started: string; url: string }[];
  patterns: { title: string; detail: string }[];
  gaps: { title: string; detail: string }[];
};
const STATUS = { lido: "Anúncios analisados", sem_acesso: "Biblioteca sem acesso", sem_dados: "Sem anúncios ativos encontrados" } as const;
const domain = (u: string) => { try { return new URL(u.startsWith("http") ? u : `https://${u}`).hostname.replace(/^www\./, ""); } catch { return ""; } };
export const adLibraryUrl = (name: string, country: string) => `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${country || "PT"}&q=${encodeURIComponent(name)}&search_type=keyword_unordered`;
export const googleAdsUrl = (site: string, country: string) => `https://adstransparency.google.com/?region=${country || "PT"}${domain(site) ? `&domain=${domain(site)}` : ""}`;

/** Paid Media: anúncios ativos da marca e dos concorrentes, a partir das bibliotecas públicas de anúncios. */
export function PaidMedia({ brand }: { brand: Brand }) {
  const { db, upsert } = useStore();
  const t = useTool<Out>("anuncios");
  const accounts = useMemo(() => db.competitors.filter((c) => c.brand_id === brand.id).sort((a, b) => (a.kind === "marca" ? -1 : b.kind === "marca" ? 1 : 0)), [db.competitors, brand.id]);
  const saved = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "anuncios").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const out = t.data ?? (saved?.data as unknown as Out | undefined);
  const country = brand.country || "PT";
  const list: Pick<Competitor, "id" | "name" | "website" | "kind" | "facebook">[] = accounts.length ? accounts : [{ id: "self", name: brand.name, website: brand.links.site ?? "", kind: "marca", facebook: brand.links.facebook ?? "" }];

  const run = async () => {
    const r = await t.run({ brand, accounts: list.map((a) => `${a.kind === "marca" ? "MARCA" : "Concorrente"}: ${a.name}${a.website ? `, site ${a.website}` : ""}\n  Meta Ad Library: ${adLibraryUrl(a.name, country)}\n  Google: ${googleAdsUrl(a.website, country)}`).join("\n") });
    if (r) upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "anuncios", data: r as unknown as never, sources: r.ads.map((a) => a.url).filter(Boolean), created_at: new Date().toISOString() });
  };

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="card pad col" style={{ gap: 14 }}>
        <div className="section-title">
          <h2>Anúncios ativos</h2>
          <span className="tiny muted">{saved ? `Última análise a ${new Date(saved.created_at).toLocaleDateString("pt-PT")}` : "Bibliotecas públicas de anúncios"}</span>
          <span className="spacer" />
          <button className="btn primary sm" onClick={run} disabled={t.busy}><Search /> {out ? "Atualizar análise de anúncios" : "Analisar anúncios ativos"}</button>
        </div>
        <ToolStatus t={t} busyText="A consultar a Meta Ad Library e o Centro de Transparência de Anúncios da Google." />
        <div className="ad-accounts">
          {list.map((a) => {
            const st = out?.accounts.find((x) => x.name.toLowerCase() === a.name.toLowerCase());
            const n = out?.ads.filter((x) => x.account.toLowerCase() === a.name.toLowerCase()).length ?? 0;
            return (
              <article key={a.id} className={`ad-acc ${a.kind}`}>
                <div className="row" style={{ gap: 6 }}><b>{a.name}</b>{a.kind === "marca" && <span className="chip t-sage">a marca</span>}</div>
                <span className="tiny muted">{st ? `${STATUS[st.status]}${n ? `: ${n}` : ""}` : "Por analisar"}</span>
                <div className="row wrap" style={{ gap: 6 }}>
                  <a className="btn sm" href={adLibraryUrl(a.name, country)} target="_blank" rel="noreferrer">Meta Ad Library <ExternalLink /></a>
                  <a className="btn sm ghost" href={googleAdsUrl(a.website, country)} target="_blank" rel="noreferrer">Anúncios Google <ExternalLink /></a>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {out && (out.patterns.length > 0 || out.gaps.length > 0) && (
        <div className="grid g2">
          <div className="card pad col" style={{ gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 17 }}>Padrões nos anúncios dos concorrentes</h2>
            {out.patterns.map((p) => <div key={p.title} className="sum-row"><b className="small">{p.title}</b><span className="small muted">{p.detail}</span></div>)}
            {!out.patterns.length && <p className="small muted" style={{ margin: 0 }}>Sem padrões identificados.</p>}
          </div>
          <div className="card pad col" style={{ gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 17 }}>Espaço livre para a marca</h2>
            {out.gaps.map((p) => <div key={p.title} className="sum-row"><b className="small">{p.title}</b><span className="small muted">{p.detail}</span></div>)}
            {!out.gaps.length && <p className="small muted" style={{ margin: 0 }}>Sem lacunas identificadas.</p>}
          </div>
        </div>
      )}

      {out && out.ads.length > 0 && (
        <div className="card pad col" style={{ gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 17 }}>Anúncios encontrados</h2>
          <div className="opp-grid">
            {out.ads.map((ad, i) => (
              <article key={i} className="opp-card">
                <div className="row" style={{ gap: 6 }}><b className="small">{ad.account}</b><span className="spacer" />{ad.format && <span className="chip">{ad.format}</span>}</div>
                <p className="small opp-ev">&ldquo;{ad.message}&rdquo;</p>
                {ad.offer && <span className="small"><b>Oferta:</b> {ad.offer}</span>}
                {ad.cta && <span className="small"><b>Chamada à ação:</b> {ad.cta}</span>}
                <span className="tiny muted row" style={{ gap: 6 }}>{ad.started ? `Ativo desde ${ad.started}` : "Data de início não indicada"}{ad.url && <a href={ad.url} target="_blank" rel="noreferrer" aria-label="Abrir o anúncio"><ExternalLink size={12} /></a>}</span>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
