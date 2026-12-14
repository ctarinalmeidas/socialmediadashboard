"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BellRing, CalendarDays, ChevronLeft, Copy, CopyPlus, Download, MoreHorizontal, Send, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { AutoText, Conversation, Properties, VersionsPanel } from "@/components/brief";
import { NetworkPreview, Phone, itemsFor } from "@/components/network-preview";
import { FormatPicker, WhenField, allowedFor } from "@/components/composer";
import { CaptionGroup, ChannelStrip, GoalGroup, NetImage, SlideInspector, VisualRefs } from "@/components/studio";
import { exportPDF, exportPNG } from "@/lib/export-post";
import { useCopy } from "@/components/ui";
import { PlatformIcon } from "@/components/platform-icon";
import { STATUSES, STATUS_TONE } from "@/lib/constants";
import { dayMonth, daysUntil, uid, weekday } from "@/lib/format";
import { baseNet, briefGaps, briefText, creativeKind, frameName, variantOf, versionsOf } from "@/lib/posts";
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

/** Exportar a publicação: PNG (um por slide) ou PDF (todos os slides e a legenda). */
function ExportMenu({ run }: { run: (kind: "png" | "pdf") => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fn = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", fn);
    return () => document.removeEventListener("mousedown", fn);
  }, []);
  const go = async (k: "png" | "pdf") => { setOpen(false); setBusy(true); try { await run(k); } finally { setBusy(false); } };
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button className="btn" aria-expanded={open} onClick={() => setOpen((o) => !o)} disabled={busy}><Download /> <span>{busy ? "A exportar…" : "Exportar"}</span></button>
      {open && (
        <div className="brand-menu menu-right">
          <button onClick={() => go("pdf")}>PDF com todos os slides e a legenda</button>
          <button onClick={() => go("png")}>PNG de cada slide</button>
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
  const [sel, setSel] = useState(0);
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
  const net = nets.includes(netPick) ? netPick : nets.includes(baseNet(post)) ? baseNet(post) : nets[0];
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

  /** Num carrossel ou em stories pode haver vários ficheiros finais (um por slide); nos outros formatos, um por rede. */
  const toggleFinal = (v: (typeof versions)[number]) => {
    const many = ["carousel", "story"].includes(creativeKind(post.format));
    if (!many) for (const x of versions) if (x.final && x.id !== v.id && (x.platform || "") === (v.platform || "")) upsert("versions", { ...x, final: false });
    upsert("versions", { ...v, final: !v.final });
  };

  const kind = creativeKind(post.format);
  const runExport = async (k: "png" | "pdf") => {
    const items = itemsFor(post, versions, net);
    try {
      if (k === "pdf") await exportPDF(post, items, net, brand?.name ?? "");
      else await exportPNG(post, items, net);
      toast(k === "pdf" ? "PDF exportado." : items.length > 1 ? `${items.length} imagens exportadas.` : "Imagem exportada.");
    } catch { toast("Não foi possível exportar. Tente outra vez."); }
  };
  const setFormat = (format: string) => {
    const allowed = allowedFor(format);
    const platforms = allowed ? post.platforms.filter((p) => allowed.includes(p)) : post.platforms;
    patch({ format, platforms: platforms.length ? platforms : allowed ? [allowed[0]] : post.platforms });
    setSel(0);
  };
  const preview = (
    <Phone platform={net}>
      <NetworkPreview post={post} brand={brand} platform={net} versions={versions} sel={sel} onSel={setSel} />
    </Phone>
  );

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
        <ExportMenu run={runExport} />
        <ShareButton postId={post.id} label="esta publicação" />
        <button className="btn primary" onClick={sendToClient}><Send /> <span>{post.round ? "Reenviar" : "Enviar"}<span className="hide-s"> ao cliente</span></span></button>
      </div>

      <div className="ps-head">
        <div className="post-head">
          <div className="row wrap" style={{ gap: 10 }}>
            <select className={`chip t-${STATUS_TONE[post.status]} status-select`} value={post.status} onChange={(e) => patch({ status: e.target.value as Post["status"] })} aria-label="Estado">
              {STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
            <label className="pill-field quiet" title="Pilar">
              <span>{post.pillar || "Pilar"}</span>
              <select value={post.pillar} onChange={(e) => patch({ pillar: e.target.value })} aria-label="Pilar">
                <option value="">Sem pilar</option>
                {(brand?.pillars ?? []).map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
            <label className="pill-field quiet" title="Intenção">
              <span>{post.intent ? INTENT_LABEL[post.intent] : "Intenção"}</span>
              <select value={post.intent ?? ""} onChange={(e) => patch({ intent: e.target.value })} aria-label="Intenção">
                <option value="">Sem intenção</option>
                {INTENTS.map((i) => <option key={i} value={i}>{INTENT_LABEL[i]}</option>)}
              </select>
            </label>
            <button className={`pill-field quiet ${post.reactive ? "on" : ""}`} aria-pressed={!!post.reactive} onClick={() => patch({ reactive: !post.reactive })} title="Lugar guardado para tendências e momentos">{post.reactive ? "Reativo" : "Planeado"}</button>
          </div>
          <AutoText value={post.title} editable placeholder="Título" className="title-input" onCommit={(title) => patch({ title })} />
          {post.origin_id && db.posts.some((x) => x.id === post.origin_id) && <Link className="tiny muted linklike" href={`/publicacao/${post.origin_id}`}>Reaproveitada de “{db.posts.find((x) => x.id === post.origin_id)!.title}”</Link>}
        </div>
        <div className="page-tabs" role="tablist" aria-label="Secção">
          <span className="pt-thumb" aria-hidden style={{ transform: `translateX(${tab === "briefing" ? 0 : 100}%)` }} />
          <button role="tab" aria-selected={tab === "briefing"} className={tab === "briefing" ? "on" : ""} onClick={() => setTab("briefing")}>Briefing</button>
          <button role="tab" aria-selected={tab === "aprovacao"} className={tab === "aprovacao" ? "on" : ""} onClick={() => setTab("aprovacao")}>Aprovação do cliente{talk ? ` (${talk})` : ""}</button>
        </div>
      </div>

      <div className="ps-tools">
        <WhenField date={post.date} time={post.time} onChange={(p) => patch(p)} />
        <FormatPicker value={post.format} onChange={setFormat} />
        <ChannelStrip post={post} net={net} onNet={(n) => { setNet(n); }} onPatch={patch} />
        {tab === "briefing" && gaps.length > 0 && <span className="small muted ps-gaps">Falta: {gaps.join(", ")}</span>}
      </div>

      <div className="tab-pane" key={tab}>
        {tab === "briefing" && (
          <div className="studio">
            <div className="ps-stage">{preview}</div>
            <div className="ps-insp">
              <SlideInspector post={post} onPatch={patch} sel={sel} onSel={setSel} />
              <NetImage post={post} net={net} onPatch={patch} />
              <VisualRefs post={post} onPatch={patch} upload={(f) => upload(f, `refs/${post.id}`)} />
              <GoalGroup post={post} onPatch={patch} />
              <CaptionGroup post={post} net={net} onPatch={patch} assist={(c, a) => <CopyAssistant post={post} net={net} current={c} onApply={a} />} />
              <Properties post={post} brands={db.brands} projects={db.projects} onPatch={patch} />
            </div>
          </div>
        )}
        {tab === "aprovacao" && (
          <div className="studio">
            <div className="ps-stage">{preview}</div>
            <div className="ps-insp">
              <VersionsPanel
                  versions={versions} seed={post.id} canUpload onUpload={addVersion}
                  platform={net} multi={nets.length > 1} ratioOf={(pl) => variantOf(post, pl).ratio}
                  onToggleFinal={toggleFinal}
                  onSetPlatform={(v, platform) => upsert("versions", { ...v, platform, final: false })}
                  onRemove={(v) => remove("versions", v.id)}
                />
              <div className="cmp-card col" style={{ gap: 14 }}>
                <div className="row">
                  <h2>Resposta do cliente</h2>
                  <span className="spacer" />
                  {post.round > 0 && <span className="tiny muted">Ronda {post.round}</span>}
                </div>
                <div className="approve-when">
                  <span><CalendarDays size={14} /> {post.date ? `${weekday(post.date)}, ${dayMonth(post.date)}` : "Sem dia"}{post.time ? ` às ${post.time}` : ""}</span>
                  <span className="row" style={{ gap: 6 }}>{nets.map((n) => <PlatformIcon key={n} name={n} size={14} />)} {post.format}</span>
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
                    <p className="small muted" style={{ margin: 0 }}>Ainda não foi enviada. O cliente vê esta pré-visualização com o design carregado, a legenda e as hashtags do Briefing, e responde: aprovar, aprovar com alterações ou rejeitar.</p>
                    <button className="btn primary sm" style={{ alignSelf: "flex-start" }} onClick={sendToClient} disabled={!versions.length && !post.caption}><Send /> Enviar ao cliente</button>
                    {!versions.length && !post.caption && <span className="tiny muted">Carregue o design ou escreva a legenda antes de enviar.</span>}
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
                about={kind === "carousel" || kind === "story" || kind === "video" ? `${frameName(post.format)} ${sel + 1}` : ""}
                onSend={(text, internal) => upsert("comments", { id: uid("c_"), post_id: post.id, author: me, role: "equipa", text, ...(internal ? { internal: true } : {}), created_at: new Date().toISOString() })}
              />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
