"use client";
import Link from "next/link";
import { Freshness } from "@/components/freshness";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { CompetitorsSection } from "@/components/brand-strategy";
import { CompetitiveBriefs } from "@/components/competitive-brief";
import { Placeholder } from "@/components/analytics";
import { PlatformIcon } from "@/components/platform-icon";
import { summarise } from "@/lib/panorama-data";
import { fmt } from "@/lib/metrics";
import { Seg } from "@/components/ui";
import { PaidMedia } from "@/components/paid-media";

const FORMAT_PT: Record<string, string> = { Video: "Vídeo", Image: "Imagem", Sidecar: "Carrossel", video: "Vídeo", image: "Imagem", carousel: "Carrossel" };

/** Análise de concorrentes: comparação lado a lado (dados públicos) e gestão das contas acompanhadas. */
export default function CompetitorsPage() {
  const { db, brand } = useStore();
  const accounts = useMemo(() => db.competitors.filter((c) => c.brand_id === brand?.id), [db.competitors, brand?.id]);
  const posts = useMemo(() => db.competitor_posts.filter((p) => p.brand_id === brand?.id), [db.competitor_posts, brand?.id]);
  const { rows } = useMemo(() => summarise(accounts, posts), [accounts, posts]);
  const [view, setView] = useState<"organico" | "pago">("organico");
  if (!brand) return <div className="empty"><h3>Escolhe uma marca</h3><Link className="btn" href="/">Voltar</Link></div>;
  const sorted = [...rows].sort((a, b) => (a.kind === "marca" ? -1 : b.kind === "marca" ? 1 : b.avgInteractions - a.avgInteractions));
  const best = Math.max(0, ...rows.map((r) => r.avgInteractions));

  return (
    <>
      <div className="page-head">
        <div><h1>Análise de concorrentes</h1></div>
      </div>
      <Freshness brand={brand} />

      <div className="tabs-scroll"><Seg value={view} onChange={setView} options={[{ v: "organico" as const, label: "Orgânico" }, { v: "pago" as const, label: "Paid Media" }]} /></div>

      {view === "pago" ? <PaidMedia brand={brand} /> : <>

      <div className="card pad">
        <div className="section-title"><h2>Comparação</h2><span className="tiny muted">últimos 30 dias, dados públicos</span></div>
        {sorted.length === 0 ? (
          <Placeholder kind="table" note="Aparece quando houver concorrentes acompanhados e dados recolhidos" />
        ) : (
          <div className="table-wrap">
            <table className="cmp-table">
              <thead>
                <tr><th>Conta</th><th>Rede</th><th className="num">Seguidores</th><th className="num">Publicações</th><th className="num">Interações por publicação</th><th className="num">Visualizações por publicação</th><th className="num">Taxa</th><th>Formato mais usado</th></tr>
              </thead>
              <tbody>
                {sorted.map((r) => {
                  const top = Object.entries(r.formats).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
                  return (
                    <tr key={r.id + r.platform} className={r.kind === "marca" ? "own" : ""}>
                      <td><b>{r.name}</b>{r.kind === "marca" && <span className="chip t-sage" style={{ marginLeft: 6 }}>a marca</span>}<div className="tiny muted">@{r.handle}</div></td>
                      <td><PlatformIcon name={r.platform} size={14} /> {r.platform}</td>
                      <td className="num">{r.followers ? fmt(r.followers) : "–"}</td>
                      <td className="num">{r.posts}</td>
                      <td className="num">
                        <div className="cmp-bar"><i style={{ width: `${best ? (r.avgInteractions / best) * 100 : 0}%` }} /></div>
                        {fmt(r.avgInteractions)}
                      </td>
                      <td className="num">{r.avgViews === null ? "–" : fmt(r.avgViews)}</td>
                      <td className="num">{r.rate === null ? "–" : `${r.rate.toLocaleString("pt-PT", { maximumFractionDigits: 2 })}%`}</td>
                      <td>{FORMAT_PT[top] ?? top}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <CompetitiveBriefs brand={brand} />

      <CompetitorsSection brand={brand} />
      </>}
    </>
  );
}
