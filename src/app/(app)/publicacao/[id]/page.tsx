"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ChevronLeft, Copy, CopyPlus, Send, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { AutoText, Brief, Conversation, DateChip, Properties, Results, VersionsPanel } from "@/components/brief";
import { ConfirmButton, useCopy } from "@/components/ui";
import { STATUSES, STATUS_TONE } from "@/lib/constants";
import { addDays, dayMonth, today, uid } from "@/lib/format";
import { briefGaps, briefText, versionsOf } from "@/lib/posts";
import { notify } from "@/lib/notify";
import type { Approval, Post } from "@/lib/types";

function aprLabel(a: Approval) {
  return a === "ok" ? "Aprovado" : a === "chg" ? "Pediu alterações" : "Por responder";
}

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { db, upsert, remove, upload, brandOf, toast, userEmail } = useStore();
  const copy = useCopy();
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
  const me = userEmail && userEmail !== "modo demonstração" ? userEmail.split("@")[0] : "Equipa";

  const patch = (p: Partial<Post>) => upsert("posts", { ...post, ...p });
  const sys = (text: string) => upsert("comments", { id: uid("c_"), post_id: post.id, author: "Sistema", role: "sistema", text, created_at: new Date().toISOString() });

  const sendToClient = async () => {
    const round = (post.round || 0) + 1;
    patch({
      status: "Para aprovação", apr_visual: "", apr_copy: "", round, sent_at: new Date().toISOString(),
      approve_by: post.approve_by || addDays(today(), 2),
    });
    sys(`Enviado ao cliente para aprovação (ronda ${round}).`);
    const link = db.share_links.find((l) => l.brand_id === post.brand_id && l.role === "cliente" && !l.revoked);
    const url = link ? `${location.origin}/s/${link.id}` : "";
    const msg = `Olá! Já está disponível para aprovação a publicação “${post.title}” (${dayMonth(post.date)}).${url ? `\nPode ver e aprovar aqui: ${url}` : ""}\nObrigada!`;
    await copy(msg);
    toast(link ? "Enviado. A mensagem para o cliente foi copiada." : "Enviado. Cria um link de cliente em Links partilhados.");
    notify(`📤 ${brand?.name}: “${post.title}” enviado ao cliente para aprovação (ronda ${round}).`);
  };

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
    const copyPost: Post = { ...post, id: uid("p_"), title: post.title + " (cópia)", status: "Ideia", round: 0, sent_at: "", apr_copy: "", apr_visual: "", approved_at: "", created_at: new Date().toISOString() };
    upsert("posts", copyPost);
    router.push(`/publicacao/${copyPost.id}`);
  };

  return (
    <>
      <div className="row wrap">
        <Link href="/calendario" className="btn ghost sm"><ChevronLeft /> Calendário</Link>
        <span className="spacer" />
        <button className="btn sm" onClick={async () => { await copy(briefText(post, brand?.name ?? "")); toast("Brief copiado."); }}><Copy /> Copiar brief</button>
        <button className="btn sm" onClick={duplicate}><CopyPlus /> Duplicar</button>
        <ConfirmButton className="btn sm danger" confirmLabel="Apagar mesmo?" onConfirm={() => { remove("posts", post.id); router.push("/calendario"); }}><Trash2 /> Apagar</ConfirmButton>
      </div>

      <div className="row wrap" style={{ alignItems: "flex-start", gap: 18 }}>
        <div className="col" style={{ flex: "1 1 320px", gap: 8 }}>
          <div className="row wrap" style={{ gap: 8 }}>
            <select className={`chip t-${STATUS_TONE[post.status]}`} style={{ border: 0, cursor: "pointer", font: "inherit", fontSize: 12, fontWeight: 500 }} value={post.status} onChange={(e) => patch({ status: e.target.value as Post["status"] })} aria-label="Estado">
              {STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
            {brand && <span className="chip"><span className="dot" style={{ background: brand.color }} /> {brand.name}</span>}
            {post.round > 0 && <span className="chip">Ronda {post.round}</span>}
          </div>
          <AutoText
            value={post.title}
            editable
            placeholder="Título"
            className="title-input"
            onCommit={(title) => patch({ title })}
          />
        </div>
        <DateChip post={post} />
      </div>

      {gaps.length > 0 && (
        <div className="small" style={{ color: "var(--peach-ink)" }}>
          Falta ao brief: {gaps.join(", ")}.
        </div>
      )}

      <Brief post={post} brand={brand} editable onPatch={patch} upload={(f) => upload(f, `refs/${post.id}`)} />

      <Properties post={post} brands={db.brands} projects={db.projects} onPatch={patch} />
      <Results post={post} onPatch={patch} />

      <div className="grid g2">
        <VersionsPanel
          versions={versions}
          seed={post.id}
          canUpload
          onUpload={addVersion}
          onToggleFinal={(v) => {
            for (const x of versions) if (x.final && x.id !== v.id) upsert("versions", { ...x, final: false });
            upsert("versions", { ...v, final: !v.final });
          }}
          onRemove={(v) => remove("versions", v.id)}
        />
        <div className="col" style={{ gap: 16 }}>
          <div className="card pad col" style={{ gap: 12 }}>
            <div className="row">
              <h2>Aprovação do cliente</h2>
              <span className="spacer" />
              <button className="btn primary sm" onClick={sendToClient}><Send /> {post.round ? "Reenviar" : "Enviar"} para aprovação</button>
            </div>
            <div className="apr-row">
              <div className={`apr-box ${post.apr_visual}`}><span className="small muted">Visual</span><b>{aprLabel(post.apr_visual)}</b></div>
              <div className={`apr-box ${post.apr_copy}`}><span className="small muted">Texto</span><b>{aprLabel(post.apr_copy)}</b></div>
            </div>
            <p className="small muted">O cliente vê só a versão final (ou a mais recente), a legenda e as hashtags. Nunca vê o brief.</p>
          </div>
          <Conversation
            comments={comments}
            me="equipa"
            onSend={(text) => upsert("comments", { id: uid("c_"), post_id: post.id, author: me, role: "equipa", text, created_at: new Date().toISOString() })}
          />
        </div>
      </div>
    </>
  );
}
