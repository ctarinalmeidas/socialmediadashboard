"use client";
import Link from "next/link";
import { useState } from "react";
import { Eye } from "lucide-react";
import { useStore } from "@/lib/store";
import { ClientPostCard } from "@/components/client-card";
import { Seg } from "@/components/ui";
import { CLIENT_STATUSES } from "@/lib/constants";
import { finalVersion } from "@/lib/posts";
import { daysUntil } from "@/lib/format";

export default function ApprovalsPage() {
  const { visiblePosts, db, brandOf, brandId } = useStore();
  const [filter, setFilter] = useState<"pendentes" | "aprovadas" | "todas">("pendentes");
  const all = visiblePosts.filter((p) => CLIENT_STATUSES.includes(p.status));
  const list = all.filter((p) =>
    filter === "pendentes" ? p.status === "Para aprovação" || p.status === "Alterações pedidas"
    : filter === "aprovadas" ? ["Aprovado", "Agendado", "Publicado"].includes(p.status) : true);
  const waiting = all.filter((p) => p.status === "Para aprovação");
  const late = waiting.filter((p) => p.approve_by && daysUntil(p.approve_by) < 0);
  const link = db.share_links.find((l) => l.role === "cliente" && !l.revoked && (brandId === "all" || l.brand_id === brandId));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Aprovações</h1>
          <p>É isto que o cliente vê: só a versão final, a legenda e as hashtags. Ele aprova o visual e o texto em separado.</p>
        </div>
        <span className="spacer" />
        {link ? (
          <Link className="btn" href={`/s/${link.id}`} target="_blank"><Eye /> Abrir como cliente</Link>
        ) : (
          <Link className="btn" href="/partilhar">Criar link para o cliente</Link>
        )}
      </div>
      <div className="grid g4">
        <div className="kpi sky"><div className="k-label">À espera do cliente</div><div className="k-value">{waiting.length}</div><div className="k-sub">{late.length ? `${late.length} com o prazo passado` : "nenhuma em atraso"}</div></div>
        <div className="kpi rose"><div className="k-label">Alterações pedidas</div><div className="k-value">{all.filter((p) => p.status === "Alterações pedidas").length}</div><div className="k-sub">voltam à produção</div></div>
        <div className="kpi sage"><div className="k-label">Aprovadas</div><div className="k-value">{all.filter((p) => p.status === "Aprovado").length}</div><div className="k-sub">prontas a agendar</div></div>
        <div className="kpi sand"><div className="k-label">Publicadas</div><div className="k-value">{all.filter((p) => p.status === "Publicado").length}</div><div className="k-sub">no total</div></div>
      </div>
      <Seg value={filter} onChange={setFilter} options={[{ v: "pendentes", label: "Por aprovar" }, { v: "aprovadas", label: "Aprovadas" }, { v: "todas", label: "Todas" }]} />
      {list.length === 0 ? (
        <div className="card empty"><h3>Nada por aqui</h3><p>Quando enviares uma publicação para aprovação, aparece nesta lista.</p></div>
      ) : (
        <div className="grid g3">
          {list.map((p) => (
            <Link key={p.id} href={`/publicacao/${p.id}`}>
              <ClientPostCard post={p} brand={brandOf(p.brand_id)} version={finalVersion(p, db.versions)} comments={db.comments.filter((c) => c.post_id === p.id)} canAct={false} />
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
