"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ChevronLeft, Copy, CopyPlus, Download, MoreHorizontal, Send, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { AutoText, Properties } from "@/components/brief";
import { NetworkPreview, Phone, isDarkPreview, itemsFor } from "@/components/network-preview";
import { FormatPicker, allowedFor } from "@/components/composer";
import { CaptionGroup, ChannelStrip, WhenChips, GoalGroup, NetImage, SlideInspector, VisualRefs } from "@/components/studio";
import { exportPDF, exportPNG } from "@/lib/export-post";
import { useCopy } from "@/components/ui";
import { STATUSES, STATUS_TONE } from "@/lib/constants";
import { uid } from "@/lib/format";
import { baseNet, briefText, creativeKind, isTextPost, frameName, versionsOf } from "@/lib/posts";
import { useSendForApproval, useRemindClient } from "@/lib/send-approval";
import { ClientState, Chat, DesignSlots, designPool } from "@/components/approval-panel";
import { ShareButton } from "@/components/share-button";
import type { Post } from "@/lib/types";
import { INTENTS, INTENT_LABEL } from "@/lib/content-mix";
import { Repurpose } from "@/components/repurpose";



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
  const talk = comments.filter((c) => c.role !== "sistema").length;
  const me = userEmail && userEmail !== "modo demonstração" ? userEmail.split("@")[0] : "Equipa";

  const patch = (p: Partial<Post>) => upsert("posts", { ...post, ...p });
  const sys = (text: string) => upsert("comments", { id: uid("c_"), post_id: post.id, author: "Sistema", role: "sistema", text, created_at: new Date().toISOString() });

  const sendToClient = async () => { await send(post); setTab("aprovacao"); };

  /** Design por slide: um quadrado cheio é substituído (o anterior fica como versão anterior), um vazio acrescenta. */
  const uploadDesign = async (files: File[], slot: number, platform: string) => {
    const { slots, many } = designPool(post, versions, net);
    let top = versions.reduce((m, v) => Math.max(m, v.n), 0);
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const url = await upload(f, `versions/${post.id}`);
      const old = many ? slots[slot + i] : undefined;
      const n = old ? old.n : ++top;
      if (many && old) await upsert("versions", { ...old, final: false });
      if (!many) for (const x of slots) if (x.final) await upsert("versions", { ...x, final: false });
      await upsert("versions", {
        id: uid("v_"), post_id: post.id, url, name: f.name, n, note: "", final: true, platform, by: me,
        kind: f.type.startsWith("video") ? "video" : f.type.startsWith("image") ? "image" : "file",
        created_at: new Date().toISOString(),
      });
      if (!many) break;
    }
    const what = !many ? "Design carregado" : files.length === 1 ? `${frameName(post.format)} ${slot + 1} carregado` : `${files.length} ficheiros carregados`;
    sys(`${what} por ${me}${platform ? ` (para ${platform})` : ""}.`);
  };

  const duplicate = () => {
    const c: Post = { ...post, id: uid("p_"), title: post.title + " (cópia)", status: "Ideia", round: 0, sent_at: "", apr_copy: "", apr_visual: "", approved_at: "", created_at: new Date().toISOString() };
    upsert("posts", c);
    router.push(`/publicacao/${c.id}`);
  };

  const kind = creativeKind(post.format);
  const textOnly = isTextPost(post.format);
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
    <div className="ps-phone">
      <Phone platform={net} dark={isDarkPreview(post, net)}>
        <NetworkPreview post={post} brand={brand} platform={net} versions={versions} sel={sel} onSel={setSel} />
      </Phone>
    </div>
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
          </div>
          <AutoText value={post.title} editable placeholder="Título" className="title-input" onCommit={(title) => patch({ title })} />
          {post.origin_id && db.posts.some((x) => x.id === post.origin_id) && <Link className="tiny muted linklike" href={`/publicacao/${post.origin_id}`}>Reaproveitada de “{db.posts.find((x) => x.id === post.origin_id)!.title}”</Link>}
        </div>
        <div className="page-tabs" role="tablist" aria-label="Secção">
          <span className="pt-thumb" aria-hidden style={{ transform: `translateX(${tab === "briefing" ? 0 : 100}%)` }} />
          <button role="tab" data-tab="briefing" tabIndex={tab === "briefing" ? 0 : -1} aria-selected={tab === "briefing"} className={tab === "briefing" ? "on" : ""} onClick={() => setTab("briefing")} onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const t = tab === "briefing" ? "aprovacao" : "briefing"; setTab(t); (e.currentTarget.parentElement?.querySelector(`[data-tab="${t}"]`) as HTMLElement | null)?.focus(); } }}>Briefing</button>
          <button role="tab" data-tab="aprovacao" tabIndex={tab === "aprovacao" ? 0 : -1} aria-selected={tab === "aprovacao"} className={tab === "aprovacao" ? "on" : ""} onClick={() => setTab("aprovacao")} onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const t = tab === "briefing" ? "aprovacao" : "briefing"; setTab(t); (e.currentTarget.parentElement?.querySelector(`[data-tab="${t}"]`) as HTMLElement | null)?.focus(); } }}>Aprovação do cliente{talk ? ` (${talk})` : ""}</button>
        </div>
      </div>

      <div className="ps-tools">
        <WhenChips date={post.date} time={post.time} onChange={(p) => patch(p)} />
        <FormatPicker value={post.format} onChange={setFormat} />
        <ChannelStrip post={post} net={net} onNet={(n) => { setNet(n); }} onPatch={patch} />
      </div>

      <div className="tab-pane" key={tab}>
        {tab === "briefing" && (
          <div className="studio">
            <div className="ps-stage">{preview}</div>
            <div className="ps-insp">
              {!textOnly && <SlideInspector post={post} onPatch={patch} sel={sel} onSel={setSel} />}
              {!textOnly && <NetImage post={post} net={net} onPatch={patch} />}
              {!textOnly && <VisualRefs post={post} onPatch={patch} upload={(f) => upload(f, `refs/${post.id}`)} />}
              <GoalGroup post={post} onPatch={patch} />
              <CaptionGroup post={post} net={net} onPatch={patch} />
              <Properties post={post} brands={db.brands} projects={db.projects} onPatch={patch} />
            </div>
          </div>
        )}
        {tab === "aprovacao" && (
          <div className="studio">
            <div className="ps-stage">{preview}</div>
            <div className="ps-insp">
              {!textOnly && <DesignSlots post={post} versions={versions} net={net} sel={sel} onSel={setSel} onUpload={uploadDesign} onRemove={(v) => remove("versions", v.id)} />}
              <ClientState post={post} ready={!!versions.length || !!post.caption.trim()} onSend={sendToClient} onRemind={() => remind([post])} onPatch={patch} />
              <Chat comments={comments} me="equipa" allowInternal
                about={kind === "carousel" || kind === "story" || kind === "video" ? `${frameName(post.format)} ${sel + 1}` : ""}
                onSend={(text, internal) => upsert("comments", { id: uid("c_"), post_id: post.id, author: me, role: "equipa", text, ...(internal ? { internal: true } : {}), created_at: new Date().toISOString() })} />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
