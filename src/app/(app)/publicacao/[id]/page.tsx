"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BellRing, ChevronLeft, Copy, CopyPlus, MoreHorizontal, Send, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { brandCheck } from "@/lib/caption-check";
import { AutoText, Brief, CaptionEditor, Conversation, Properties, VersionsPanel } from "@/components/brief";
import { NetSwitch, NetworkPreview } from "@/components/network-preview";
import { Seg, useCopy } from "@/components/ui";
import { PlatformIcon } from "@/components/platform-icon";
import { FORMATS, PLATFORMS, STATUSES, STATUS_TONE } from "@/lib/constants";
import { addDays, dayMonth, daysUntil, today, uid, weekday } from "@/lib/format";
import { briefGaps, briefText, variantOf, versionsOf } from "@/lib/posts";
import { useSendForApproval, useRemindClient, useTeamDecide } from "@/lib/send-approval";
import { DecisionBox } from "@/components/decision";
import { ShareButton } from "@/components/share-button";
import type { Post } from "@/lib/types";
import { INTENTS, INTENT_LABEL } from "@/lib/content-mix";
import { Repurpose } from "@/components/repurpose";
import { CopyAssistant } from "@/components/copy-assistant";

const NOT_SENT = ["Ideia", "Briefing", "Em produção", "Revisão interna"];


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

type Tab = "briefing" | "aprovacao";

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { db, upsert, remove, upload, brandOf, toast, userEmail } = useStore();
  const copy = useCopy();
  const send = useSendForApproval();
  const remind = useRemindClient();
  const decide = useTeamDecide();
  const [tab, setTab] = useState<Tab>("briefing");
  const [netPick, setNet] = useState("");
  useEffect(() => {
    const t = new URLSearchParams(location.search).get("tab");
    if (t === "final" || t === "aprovacao" || t === "versoes") setTab("aprovacao");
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
  const nets = post.platforms.length ? post.platforms : ["Instagram"];
  const net = nets.includes(netPick) ? netPick : nets[0];
  const versions = versionsOf(post, db.versions);
  const comments = db.comments.filter((c) => c.post_id === post.id);
  const gaps = briefGaps(post);
  const talk = comments.filter((c) => c.role !== "sistema").length;
  const me = userEmail && userEmail !== "modo demonstração" ? userEmail.split("@")[0] : "Equipa";

  const patch = (p: Partial<Post>) => upsert("posts", { ...post, ...p });
  const sys = (text: string) => upsert("comments", { id: uid("c_"), post_id: post.id, author: "Sistema", role: "sistema", text, created_at: new Date().toISOString() });

  const sendToClient = async () => { await send(post); setTab("aprovacao"); };

  const addVersion = async (file: File, note: string, platform: string) => {
    const url = await upload(file, `versions/${post.id}`);
    const n = (versions[0]?.n ?? 0) + 1;
    await upsert("versions", {
      id: uid("v_"), post_id: post.id, url, name: file.name, n, note, final: false, platform, by: me,
      kind: file.type.startsWith("video") ? "video" : file.type.startsWith("image") ? "image" : "file",
      created_at: new Date().toISOString(),
    });
    sys(`V${n} carregada por ${me}${platform ? ` (para ${platform})` : ""}.`);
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
        <Repurpose post={post} />
        <ShareButton postId={post.id} label="esta publicação" />
        <button className="btn primary" onClick={sendToClient}><Send /> <span>{post.round ? "Reenviar" : "Enviar"}<span className="hide-s"> ao cliente</span></span></button>
      </div>

      <div className="post-head">
        <select className={`chip t-${STATUS_TONE[post.status]} status-select`} value={post.status} onChange={(e) => patch({ status: e.target.value as Post["status"] })} aria-label="Estado">
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <AutoText value={post.title} editable placeholder="Título" className="title-input" onCommit={(title) => patch({ title })} />
        {post.origin_id && db.posts.some((x) => x.id === post.origin_id) && <Link className="tiny muted linklike" href={`/publicacao/${post.origin_id}`}>Reaproveitada de “{db.posts.find((x) => x.id === post.origin_id)!.title}”</Link>}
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
          <label className="pill-field" title="Intenção">
            <span>{post.intent ? INTENT_LABEL[post.intent] : "Intenção"}</span>
            <select value={post.intent ?? ""} onChange={(e) => patch({ intent: e.target.value })} aria-label="Intenção">
              <option value="">Sem intenção</option>
              {INTENTS.map((i) => <option key={i} value={i}>{INTENT_LABEL[i]}</option>)}
            </select>
          </label>
          <button className={`pill-field ${post.reactive ? "on" : ""}`} aria-pressed={!!post.reactive} onClick={() => patch({ reactive: !post.reactive })} title="Lugar guardado para tendências e momentos">{post.reactive ? "Reativo" : "Planeado"}</button>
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
          { v: "briefing", label: "Briefing" },
          { v: "aprovacao", label: `Aprovação${talk ? ` · ${talk} coment.` : ""}` },
        ]} />
        {tab === "briefing" && gaps.length > 0 && <span className="small muted">Falta: {gaps.join(", ")}</span>}
        <span className="spacer" />
        <NetSwitch platforms={nets} value={net} onChange={setNet} />
      </div>

      <div className="tab-pane" key={tab}>
        {tab === "briefing" && (
          <>
            <Brief post={post} brand={brand} editable onPatch={patch} upload={(f) => upload(f, `refs/${post.id}`)} net={net} assist={(n, c, a) => <CopyAssistant post={post} net={n} current={c} onApply={a} />} />
            <Properties post={post} brands={db.brands} projects={db.projects} onPatch={patch} />
          </>
        )}
        {tab === "aprovacao" && (
          <div className="final-grid">
            <div className="col" style={{ gap: 16 }}>
              <div className="preview-stage">
                <NetworkPreview post={post} brand={brand} platform={net} versions={versions} />
              </div>
              <CaptionEditor post={post} net={net} editable onPatch={patch} rules={brandCheck(brandOf(post.brand_id))} assist={(c, a) => <CopyAssistant post={post} net={net} current={c} onApply={a} />} />
            <VersionsPanel
              versions={versions} seed={post.id} canUpload onUpload={addVersion}
              platform={net} multi={nets.length > 1} ratioOf={(pl) => variantOf(post, pl).ratio}
              onToggleFinal={(v) => {
                for (const x of versions) if (x.final && x.id !== v.id && (x.platform || "") === (v.platform || "")) upsert("versions", { ...x, final: false });
                upsert("versions", { ...v, final: !v.final });
              }}
              onSetPlatform={(v, platform) => upsert("versions", { ...v, platform, final: false })}
              onRemove={(v) => remove("versions", v.id)}
            />
            </div>
            <div className="col final-side" style={{ gap: 16 }}>
              <div className="card pad col" style={{ gap: 12 }}>
                <div className="row">
                  <h2>Aprovação do cliente</h2>
                  <span className="spacer" />
                  {post.round > 0 && <span className="tiny muted">Ronda {post.round}</span>}
                </div>
                {post.status !== "Aprovado" && post.status !== "Publicado" && (
                  <label className="row small" style={{ gap: 8 }}>
                    <span className="muted">Responder até</span>
                    <input type="date" className="input sm" style={{ width: "auto" }} value={post.approve_by} onChange={(e) => patch({ approve_by: e.target.value })} />
                    {post.status === "Para aprovação" && post.approve_by && daysUntil(post.approve_by) < 0 && <span className="chip t-rose">Prazo passou</span>}
                  </label>
                )}
                {NOT_SENT.includes(post.status) ? (
                  <>
                    <p className="small muted" style={{ margin: 0 }}>Ainda não foi enviada. O cliente vê a versão final, a legenda e as hashtags, e responde com uma de três opções: aprovar, aprovar com alterações ou rejeitar.</p>
                    <button className="btn primary sm" style={{ alignSelf: "flex-start" }} onClick={sendToClient} disabled={!versions.length && !post.caption}><Send /> Enviar ao cliente</button>
                    {!versions.length && !post.caption && <span className="tiny muted">Carrega a versão final ou escreve a legenda antes de enviar.</span>}
                  </>
                ) : (
                  <>
                    {post.status === "Para aprovação" && (
                      <div className="row wrap" style={{ gap: 8 }}>
                        <p className="small muted" style={{ margin: 0, flex: "1 1 200px" }}>À espera da resposta do cliente. Se a resposta chegou por email ou numa reunião, regista-a aqui.</p>
                        <button className="btn sm" onClick={() => remind([post])}><BellRing /> Lembrar cliente</button>
                      </div>
                    )}
                    <DecisionBox post={post} who="equipa" onDecide={(v, t) => decide(post, v, t)} />
                    {(post.status === "Alterações pedidas" || post.status === "Rejeitado") && (
                      <div className="next-step">
                        <span className="small">Próximo passo: carrega a nova versão ou corrige a legenda e volta a enviar.</span>
                        <button className="btn sm" onClick={sendToClient}><Send /> Reenviar ao cliente</button>
                      </div>
                    )}
                  </>
                )}
              </div>
              <Conversation
                title="Comentários"
                comments={comments}
                me="equipa"
                allowInternal
                onSend={(text, internal) => upsert("comments", { id: uid("c_"), post_id: post.id, author: me, role: "equipa", text, ...(internal ? { internal: true } : {}), created_at: new Date().toISOString() })}
              />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
