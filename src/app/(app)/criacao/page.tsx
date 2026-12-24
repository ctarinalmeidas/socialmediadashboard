"use client";
import { ShareButton } from "@/components/share-button";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, MessageCircle } from "lucide-react";
import { useStore } from "@/lib/store";
import { Media, Seg } from "@/components/ui";
import { NetLogo } from "@/components/platform-icon";
import { coverOf, isVideo } from "@/lib/posts";
import { daysUntil } from "@/lib/format";
import type { Post, PostStatus } from "@/lib/types";

/** Criação: em que fase está cada publicação. Só o essencial em cada cartão (Cat, 24/12): capa, título, redes, entrega e o passo seguinte. */
const LANES: { key: string; title: string; match: (p: Post) => boolean; next?: PostStatus; nextLabel?: string }[] = [
  { key: "brief", title: "Briefing", match: (p) => p.status === "Ideia" || p.status === "Briefing", next: "Em produção", nextLabel: "Entregar aos criativos" },
  { key: "design", title: "Design", match: (p) => p.status === "Em produção" && !isVideo(p), next: "Revisão interna", nextLabel: "Pronto para revisão" },
  { key: "video", title: "Vídeo", match: (p) => p.status === "Em produção" && isVideo(p), next: "Revisão interna", nextLabel: "Pronto para revisão" },
  { key: "review", title: "Revisão interna", match: (p) => p.status === "Revisão interna", next: "Para aprovação", nextLabel: "Enviar ao cliente" },
  { key: "client", title: "Cliente", match: (p) => p.status === "Para aprovação" || p.status === "Alterações pedidas" || p.status === "Rejeitado" },
];
const shortDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-PT", { day: "numeric", month: "short" }).replace(/ de /g, " ").replace(".", "");
type Due = "todas" | "atraso" | "semana";
const isLate = (p: Post) => !!p.due && daysUntil(p.due) < 0 && ["Ideia", "Briefing", "Em produção"].includes(p.status);
const isSoon = (p: Post) => !!p.due && daysUntil(p.due) >= 0 && daysUntil(p.due) <= 7;

export default function ProductionPage() {
  const { visiblePosts, db, brandOf, brandId, upsert, toast } = useStore();
  const router = useRouter();
  const [owner, setOwner] = useState("");
  const [due, setDue] = useState<Due>("todas");
  const owners = [...new Set(visiblePosts.map((p) => p.owner.trim()).filter(Boolean))].sort();
  const all = visiblePosts.filter((p) => LANES.some((l) => l.match(p)) && (!owner || p.owner.trim() === owner));
  const active = all.filter((p) => due === "todas" || (due === "atraso" ? isLate(p) : isSoon(p)));
  const count = (n: number, text: string) => <>{text} <span className="cb-n">{n}</span></>;

  const advance = (p: Post, next: PostStatus) => {
    if (next === "Para aprovação") return router.push(`/publicacao/${p.id}`);
    upsert("posts", { ...p, status: next });
    toast(`“${p.title}” passou para ${next}.`);
  };

  return (
    <>
      <div className="page-head">
        <h1>Criação</h1>
        <span className="spacer" />
        {owners.length > 0 && (
          <select className="input sm" style={{ width: "auto" }} value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Responsável">
            <option value="">Todos os responsáveis</option>
            {owners.map((o) => <option key={o}>{o}</option>)}
          </select>
        )}
        <ShareButton label="a produção" />
      </div>
      <div className="tabs-scroll"><Seg value={due} onChange={setDue} options={[{ v: "todas", label: count(all.length, "Todas") }, { v: "semana", label: count(all.filter(isSoon).length, "Entrega em 7 dias") }, { v: "atraso", label: count(all.filter(isLate).length, "Em atraso") }]} /></div>
      <div className="cb">
        {LANES.map((lane) => {
          const posts = active.filter(lane.match).sort((a, b) => (a.due || a.date || "9").localeCompare(b.due || b.date || "9"));
          return (
            <section key={lane.key} className="cb-lane" aria-label={lane.title}>
              <h2>{lane.title} <span className="cb-n">{posts.length}</span></h2>
              {posts.map((p) => {
                const b = brandOf(p.brand_id), cover = coverOf(p, db.versions);
                const nC = db.comments.filter((c) => c.post_id === p.id && c.role !== "sistema").length;
                const note = [p.format, brandId === "all" && b?.name, p.owner.trim()].filter(Boolean).join(" · ");
                return (
                  <article key={p.id} className="cb-card">
                    <button className="cb-open" onClick={() => router.push(`/publicacao/${p.id}`)}>
                      {cover && <Media url={cover.url} kind={cover.kind} seed={p.id} className="cb-im" />}
                      <b>{p.title || "Sem título"}</b>
                      <span className="cb-note">{note}</span>
                      <span className="cb-meta">
                        {p.platforms.map((n) => <NetLogo key={n} name={n} size={14} />)}
                        <span className="spacer" />
                        {nC > 0 && <span aria-label={`${nC} ${nC === 1 ? "comentário" : "comentários"}`}><MessageCircle /> {nC}</span>}
                        {p.due && <span className={isLate(p) ? "late" : ""}>{isLate(p) && "Em atraso, "}{shortDay(p.due)}</span>}
                      </span>
                    </button>
                    {lane.key === "client" && p.status !== "Para aprovação" && <span className="cb-state">{p.status}</span>}
                    {lane.next && <button className="cb-next" onClick={() => advance(p, lane.next!)}>{lane.nextLabel} <ArrowRight /></button>}
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
    </>
  );
}
