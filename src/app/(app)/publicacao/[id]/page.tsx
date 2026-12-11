"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Check, ChevronLeft, Copy, CopyPlus, MoreHorizontal, Send, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { AutoText, Brief, Conversation, Properties, VersionsPanel } from "@/components/brief";
import { Seg, useCopy } from "@/components/ui";
import { PlatformIcon } from "@/components/platform-icon";
import { FORMATS, PLATFORMS, STATUSES, STATUS_TONE } from "@/lib/constants";
import { addDays, dayMonth, today, uid, weekday } from "@/lib/format";
import { briefGaps, briefText, versionsOf } from "@/lib/posts";
import { useSendForApproval } from "@/lib/send-approval";
import { ShareButton } from "@/components/share-button";
import type { Approval, Post } from "@/lib/types";

function aprLabel(a: Approval) {
  return a === "ok" ? "Aprovado" : a === "chg" ? "Pediu alterações" : "Por responder";
}

/** Menu "…" com as ações menos usadas. */
function MoreMenu({ items }: { items: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fn = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) { setOpen(false); setConfirm(false); } };
    document.addEventListener("mousedown", fn);
    return () => document.removeEventListener("mousedown", fn);
  }, []);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button className="btn ghost icon-btn" aria-label="Mais ações" aria-expanded={open} onClick={() => setOpen((o) => !o)}><MoreHorizontal /></button>
      {open && (
        <div className="brand-menu menu-right">
          {items.map((i) => (
            <button key={i.label} style={i.danger ? { color: "var(--rose-ink)" } : {}}
              onClick={() => { if (i.danger && !confirm) { setConfirm(true); return; } setOpen(false); setConfirm(false); i.onClick(); }}>
              {i.icon} {i.danger && confirm ? "Carrega outra vez para apagar" : i.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type Tab = "brief" | "versoes" | "aprovacao";

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { db, upsert, remove, upload, brandOf, toast, userEmail } = useStore();
  const copy = useCopy();
  const send = useSendForApproval();
  const [tab, setTab] = useState<Tab>("brief");
  useEffect(() => {
    const t = new URLSearchParams(location.search).get("tab");
    if (t === "aprovacao" || t === "versoes") setTab(t);
  }, []);
  const post = db.posts.find((p) => p.id === id);
  if (!post) {
    return (
      <div className="empty">
        <h3>Publicação não encontrada</h3>
        <Link className="btn" href="/calendario">Voltar ao calendário</Link>
      </div>
    );
  }
  const brand = brandOf(post.brand_id);
  const versions = versionsOf(post, db.versions);
  const comments = db.comments.filter((c) => c.post_id === post.id);
  const gaps = briefGaps(post);
  const talk = comments.filter((c) => c.role !== "sistema").length;
  const me = userEmail && userEmail !== "modo demonstração" ? userEmail.split("@")[0] : "Equipa";

  const patch = (p: Partial<Post>) => upsert("posts", { ...post, ...p });
  const sys = (text: string) => upsert("comments", { id: uid("c_"), post_id: post.id, author: "Sistema", role: "sistema", text, created_at: new Date().toISOString() });

  const sendToClient = async () => { await send(post); setTab("aprovacao"); };

  const addVersion = async (file: File, note: string) => {
    const url = await upload(file, `versions/${post.id}`);
    const n = (versions[0]?.n ?? 0) + 1;
    await upsert("versions", {
      id: uid("v_"), post_id: post.id, url, name: file.name, n, note, final: false, by: me,
      kind: file.type.startsWith("video") ? "video" : file.type.startsWith("image") ? "image" : "file",
      created_at: new Date().toISOString(),
    });
    sys(`V${n} carregada por ${me}.`);
  };

  const duplicate = () => {
    const c: Post = { ...post, id: uid("p_"), title: post.title + " (cópia)", status: "Ideia", round: 0, sent_at: "", apr_copy: "", apr_visual: "", approved_at: "", created_at: new Date().toISOString() };
    upsert("posts", c);
    router.push(`/publicacao/${c.id}`);
  };

  const togglePlatform = (pl: string) => patch({ platforms: post.platforms.includes(pl) ? post.platforms.filter((x) => x !== pl) : [...post.platforms, pl] });

  return (
    <>
      <div className="row">
        <Link href="/calendario" className="btn ghost sm"><ChevronLeft /> Calendário</Link>
        <span className="spacer" />
        <MoreMenu items={[
          { icon: <Copy size={15} />, label: "Copiar brief", onClick: async () => { await copy(briefText(post, brand?.name ?? "")); toast("Brief copiado."); } },
          { icon: <CopyPlus size={15} />, label: "Duplicar", onClick: duplicate },
          { icon: <Trash2 size={15} />, label: "Apagar", danger: true, onClick: () => { remove("posts", post.id); router.push("/calendario"); } },
        ]} />
        <ShareButton postId={post.id} label="esta publicação" />
        <button className="btn primary" onClick={sendToClient}><Send /> {post.round ? "Reenviar ao cliente" : "Enviar ao cliente"}</button>
      </div>

      <div className="post-head">
        <select className={`chip t-${STATUS_TONE[post.status]} status-select`} value={post.status} onChange={(e) => patch({ status: e.target.value as Post["status"] })} aria-label="Estado">
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <AutoText value={post.title} editable placeholder="Título" className="title-input" onCommit={(title) => patch({ title })} />
        <div className="meta-row">
          <label className="pill-field" title="Data">
            <span>{post.date ? `${weekday(post.date)}, ${dayMonth(post.date)}` : "Sem data"}</span>
            <input type="date" value={post.date} onChange={(e) => patch({ date: e.target.value })} aria-label="Data" />
          </label>
          <label className="pill-field" title="Hora">
            <span>{post.time || "Hora"}</span>
            <input type="time" value={post.time} onChange={(e) => patch({ time: e.target.value })} aria-label="Hora" />
          </label>
          <label className="pill-field" title="Formato">
            <span>{post.format}</span>
            <select value={post.format} onChange={(e) => patch({ format: e.target.value })} aria-label="Formato">{FORMATS.map((f) => <option key={f}>{f}</option>)}</select>
          </label>
          <label className="pill-field" title="Pilar">
            <span>{post.pillar || "Pilar"}</span>
            <select value={post.pillar} onChange={(e) => patch({ pillar: e.target.value })} aria-label="Pilar">
              <option value="">Sem pilar</option>
              {(brand?.pillars ?? []).map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
          <span className="pill-group">
            {PLATFORMS.slice(0, 4).map((pl) => (
              <button key={pl} className={`pill-icon ${post.platforms.includes(pl) ? "on" : ""}`} aria-pressed={post.platforms.includes(pl)} title={pl} onClick={() => togglePlatform(pl)}>
                <PlatformIcon name={pl} size={14} />
              </button>
            ))}
          </span>
        </div>
      </div>

      <div className="row wrap">
        <Seg value={tab} onChange={setTab} options={[
          { v: "brief", label: "Brief" },
          { v: "versoes", label: `Versões${versions.length ? ` · ${versions.length}` : ""}` },
          { v: "aprovacao", label: `Aprovação e comentários${talk ? ` · ${talk}` : ""}` },
        ]} />
        {tab === "brief" && gaps.length > 0 && <span className="small muted">Falta: {gaps.join(", ")}</span>}
      </div>

      <div className="tab-pane" key={tab}>
        {tab === "brief" && (
          <>
            <Brief post={post} brand={brand} editable onPatch={patch} upload={(f) => upload(f, `refs/${post.id}`)} />
            <Properties post={post} brands={db.brands} projects={db.projects} onPatch={patch} />
          </>
        )}
        {tab === "versoes" && (
          <VersionsPanel
            versions={versions} seed={post.id} canUpload onUpload={addVersion}
            onToggleFinal={(v) => {
              for (const x of versions) if (x.final && x.id !== v.id) upsert("versions", { ...x, final: false });
              upsert("versions", { ...v, final: !v.final });
            }}
            onRemove={(v) => remove("versions", v.id)}
          />
        )}
        {tab === "aprovacao" && (
          <div className="grid g2" style={{ alignItems: "start" }}>
            <div className="card pad col" style={{ gap: 14 }}>
              <h2>Aprovação</h2>
              <div className="apr-row">
                {(["visual", "copy"] as const).map((part) => {
                  const v = part === "visual" ? post.apr_visual : post.apr_copy;
                  return (
                    <div key={part} className={`apr-box ${v}`}>
                      <span className="small muted">{part === "visual" ? "Imagem / vídeo" : "Texto"}</span>
                      <b className="row" style={{ gap: 6 }}>{v === "ok" && <Check size={15} />}{aprLabel(v)}</b>
                    </div>
                  );
                })}
              </div>
              <p className="small muted">{post.round ? `Ronda ${post.round}${post.approve_by ? ` · aprovar até ${dayMonth(post.approve_by)}` : ""}. ` : "Ainda não foi enviado ao cliente. "}O cliente vê só a versão final, a legenda e as hashtags, e pode aprovar, pedir alterações ou comentar.</p>
              {post.status !== "Aprovado" && post.status !== "Publicado" && post.status !== "Agendado" && (
                <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => { patch({ status: "Aprovado", apr_visual: "ok", apr_copy: "ok", approved_at: new Date().toISOString() }); sys(`${me} marcou como aprovado.`); }}>
                  <Check /> Marcar como aprovado
                </button>
              )}
            </div>
            <Conversation
              title="Comentários"
              comments={comments}
              me="equipa"
              onSend={(text) => upsert("comments", { id: uid("c_"), post_id: post.id, author: me, role: "equipa", text, created_at: new Date().toISOString() })}
            />
          </div>
        )}
      </div>
    </>
  );
}
