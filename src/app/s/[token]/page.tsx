"use client";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { shareApi } from "@/lib/share-client";
import type { SharePayload } from "@/lib/share";
import { ClientPostCard } from "@/components/client-card";
import { variantOf } from "@/lib/posts";
import { DesignerBrief } from "@/components/designer-brief";
import { Conversation, DateChip, FormatLine, VersionsPanel } from "@/components/brief";
import { BrandAvatar, ConfirmButton, Media, Seg, StatusChip } from "@/components/ui";
import { daysUntil, dayMonth, longDate, weekLabel, weekStart } from "@/lib/format";
import type { Post } from "@/lib/types";

function useName(role: string) {
  const key = `smd-name-${role}`;
  const [name, setName] = useState("");
  useEffect(() => { setName(localStorage.getItem(key) || ""); }, [key]);
  const save = (n: string) => { localStorage.setItem(key, n); setName(n); };
  return [name, save] as const;
}

function NameGate({ role, onSave }: { role: string; onSave: (n: string) => void }) {
  const [v, setV] = useState("");
  return (
    <div className="card pad col" style={{ maxWidth: 420, margin: "40px auto", gap: 14 }}>
      <h2>Olá! Como se chama?</h2>
      <p className="muted">O nome aparece junto das {role === "cliente" ? "aprovações e comentários" : "versões que carregar"}.</p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onSave(v.trim()); }}>
        <input className="input" autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder="Nome" />
        <button className="btn primary" type="submit">Continuar</button>
      </form>
    </div>
  );
}

export default function SharedPage() {
  const { token } = useParams<{ token: string }>();
  const [error, setError] = useState("");
  // Uma falha a guardar mostra-se sempre; o texto escrito fica no campo para tentar outra vez.
  const api = useMemo(() => {
    const raw = shareApi(token);
    const told = <A extends unknown[]>(fn: (...a: A) => Promise<void>) => async (...a: A) => {
      setError("");
      try { await fn(...a); } catch (e) { setError(e instanceof Error && e.message !== "Erro" ? e.message : "Não foi possível guardar. Tente outra vez."); throw e; }
    };
    return { load: raw.load, decide: told(raw.decide), comment: told(raw.comment), addVersion: told(raw.addVersion) };
  }, [token]);
  const [data, setData] = useState<SharePayload | null | undefined>(undefined);
  const refresh = useCallback(() => api.load().then(setData).catch(() => setData((d) => d ?? null)), [api]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 15000);
    const ch = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("smd") : null;
    ch?.addEventListener("message", refresh);
    return () => { clearInterval(t); ch?.close(); };
  }, [refresh]);

  if (data === undefined) return <div className="public"><div className="empty">A carregar…</div></div>;
  if (data === null)
    return (
      <div className="auth">
        <div className="card"><h2>Link indisponível</h2><p className="muted">Este link não existe, expirou ou foi desativado. Peça um novo link à agência.</p></div>
      </div>
    );
  return (
    <>
      {data.link.role === "cliente" ? <ClientView data={data} api={api} refresh={refresh} /> : <CreativeView data={data} api={api} refresh={refresh} />}
      {error && <div className="toasts" role="alert"><div className="toast">{error}</div></div>}
    </>
  );
}

type ViewProps = { data: SharePayload; api: ReturnType<typeof shareApi>; refresh: () => void };

function Header({ data, subtitle }: { data: SharePayload; subtitle: string }) {
  return (
    <header className="public-head glass">
      <BrandAvatar brand={data.brand} size="lg" />
      <div className="col" style={{ gap: 2 }}>
        <h1 style={{ fontSize: 22 }}>{data.brand?.name}</h1>
        <span className="muted">{subtitle}</span>
      </div>
      <span className="spacer" />
      <span className="row small muted"><span className="logo-mark" style={{ width: 18, height: 18, borderRadius: 6 }} /> Digital Connection</span>
    </header>
  );
}

function ClientView(props: ViewProps) {
  return <ClientCalendar {...props} />;
}

/** O cliente vê o calendário. Cada publicação abre no próprio sítio, com aprovar, pedir alterações e comentar. */
function ClientCalendar({ data, api, refresh }: ViewProps) {
  const [name, setName] = useName("cliente");
  const [open, setOpen] = useState<string | null>(null);
  const [only, setOnly] = useState(false);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("p");
    if (id) setOpen(id);
  }, []);
  const single = data.link.post_ids?.length === 1 ? data.posts[0] ?? null : null;
  const waiting = data.posts.filter((p) => p.status === "Para aprovação");
  const list = only ? data.posts.filter((p) => p.status === "Para aprovação" || p.status === "Alterações pedidas") : data.posts;
  const weeks = new Map<string, Post[]>();
  for (const p of [...list].sort((a, b) => (a.date || "9").localeCompare(b.date || "9"))) {
    const w = p.date ? weekStart(p.date) : "";
    weeks.set(w, [...(weeks.get(w) ?? []), p]);
  }
  const subtitle = single ? "Publicação para aprovar" : "Calendário de conteúdo";
  if (!name) return <div className="public"><Header data={data} subtitle={subtitle} /><NameGate role="cliente" onSave={setName} /></div>;

  const card = (p: Post) => (
    <ClientPostCard
      post={p}
      brand={data.brand ?? undefined}
      versions={data.versions.filter((v) => v.post_id === p.id)}
      comments={data.comments.filter((c) => c.post_id === p.id)}
      canAct
      onDecide={async (value, text) => { await api.decide(p.id, value, text, name); refresh(); }}
      onComment={async (text) => { await api.comment(p.id, text, name); refresh(); }}
    />
  );

  if (single)
    return (
      <div className="public">
        <Header data={data} subtitle={subtitle} />
        <div className="single-post page">{card(single)}</div>
      </div>
    );

  return (
    <div className="public">
      <Header data={data} subtitle={subtitle} />
      <div className="row wrap">
        <p className="muted" style={{ margin: 0 }}>
          {waiting.length ? <><b style={{ color: "var(--ink)" }}>{waiting.length} {waiting.length === 1 ? "publicação espera" : "publicações esperam"}</b> a sua aprovação.</> : "Está tudo aprovado."}
        </p>
        <span className="spacer" />
        <label className="row small muted" style={{ cursor: "pointer" }}>
          <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Só o que falta aprovar
        </label>
        {waiting.length > 1 && (
          <ConfirmButton className="btn sm" confirmLabel={`Aprovar as ${waiting.length}? Toque de novo`} onConfirm={async () => { try { for (const p of waiting) await api.decide(p.id, "ok", "", name); } catch { /* o erro já aparece */ } refresh(); }}>
            Aprovar todas ({waiting.length})
          </ConfirmButton>
        )}
      </div>
      <div className="card">
        {list.length === 0 && <div className="empty"><h3>Está tudo em dia</h3><p>Não há publicações à espera da sua aprovação.</p></div>}
        <div className="client-cal">
          {[...weeks.entries()].map(([w, posts]) => (
            <Fragment key={w}>
              <div className="week">{w ? weekLabel(w) : "Sem data"}</div>
              {posts.map((p) => {
                const v = data.versions.filter((x) => x.post_id === p.id).sort((a, b) => b.n - a.n)[0];
                const n = data.comments.filter((c) => c.post_id === p.id && c.role !== "sistema").length;
                const isOpen = open === p.id;
                return (
                  <div key={p.id} className={`cc-row ${isOpen ? "open" : ""}`}>
                    <button className="cc-head" onClick={() => setOpen(isOpen ? null : p.id)} aria-expanded={isOpen}>
                      <span className="cc-date"><b>{p.date ? dayMonth(p.date) : "—"}</b><span className="muted tiny">{p.time}</span></span>
                      <Media url={v?.url} kind={v?.kind} seed={p.id} className="cc-thumb" />
                      <span className="col" style={{ gap: 2, minWidth: 0, flex: 1, textAlign: "left" }}>
                        <b className="ellipsis">{p.title}</b>
                        <span className="muted small ellipsis">{p.caption ? p.caption.split("\n")[0] : p.format}</span>
                      </span>
                      {n > 0 && <span className="small muted">{n} coment.</span>}
                      <ApprovalBadge post={p} />
                    </button>
                    {isOpen && <div className="cc-body">{card(p)}</div>}
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

function ApprovalBadge({ post }: { post: Post }) {
  if (post.status === "Para aprovação") {
    const late = post.approve_by && daysUntil(post.approve_by) < 0;
    return <span className={`chip ${late ? "t-rose" : "t-peach"}`}>Aprovar{post.approve_by ? ` até ${dayMonth(post.approve_by)}` : ""}</span>;
  }
  if (post.status === "Alterações pedidas") return <span className="chip t-peach">Aprovado com alterações</span>;
  if (post.status === "Rejeitado") return <span className="chip t-rose">Rejeitado</span>;
  if (["Aprovado", "Agendado", "Publicado"].includes(post.status)) return <span className="chip t-sage">{post.status}</span>;
  return <span className="chip">Em preparação</span>;
}

function CreativeView({ data, api, refresh }: ViewProps) {
  const [name, setName] = useName("criativo");
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("p");
    if (id) setSel(id);
  }, []);
  const choose = (id: string | null) => {
    setSel(id);
    const u = new URL(location.href);
    if (id) u.searchParams.set("p", id); else u.searchParams.delete("p");
    history.replaceState(null, "", u);
    window.scrollTo({ top: 0 });
  };
  const [netPick, setNet] = useState("");
  const post = data.posts.find((p) => p.id === sel);
  if (!name) return <div className="public"><Header data={data} subtitle="Briefs para design e vídeo" /><NameGate role="criativo" onSave={setName} /></div>;

  if (post) {
    const versions = data.versions.filter((v) => v.post_id === post.id).sort((a, b) => b.n - a.n);
    return (
      <div className="public">
        <Header data={data} subtitle="Briefs para design e vídeo" />
        <div className="row"><button className="btn ghost sm" onClick={() => choose(null)}><ChevronLeft /> Calendário</button></div>
        <div className="col" style={{ gap: 8, alignItems: "flex-start" }}>
          <StatusChip status={post.status} />
          <h1 style={{ fontSize: 30 }}>{post.title}</h1>
        </div>
        {(() => {
          const nets = post.platforms.length ? post.platforms : ["Instagram"];
          const net = nets.includes(netPick) ? netPick : nets[0];
          return (
            <>
              <DesignerBrief post={post} brand={data.brand} versions={versions} />
              <div className="grid g2">
                <VersionsPanel versions={versions} seed={post.id} canUpload platform={net} multi={nets.length > 1} ratioOf={(pl) => variantOf(post, pl).ratio} onUpload={async (f, note, platform) => { await api.addVersion(post.id, f, note, name, platform); refresh(); }} />
                <Conversation comments={data.comments.filter((c) => c.post_id === post.id)} me="criativo" title="Conversa com a equipa" onSend={async (t) => { await api.comment(post.id, t, name); refresh(); }} />
              </div>
            </>
          );
        })()}
      </div>
    );
  }

  const weeks = new Map<string, Post[]>();
  for (const p of data.posts) weeks.set(p.date ? weekStart(p.date) : "", [...(weeks.get(p.date ? weekStart(p.date) : "") ?? []), p]);
  return (
    <div className="public">
      <Header data={data} subtitle="Briefs para design e vídeo" />
      <p className="muted">Escolha uma publicação para ver o brief completo e carregar as versões.</p>
      <div className="card">
        {data.posts.length === 0 && <div className="empty"><h3>Sem briefs de momento</h3></div>}
        <table className="cal-table">
          <tbody>
            {[...weeks.entries()].map(([w, posts]) => (
              <Fragment key={w}>
                <tr className="week"><td colSpan={3}>{w ? weekLabel(w) : "Sem data"}</td></tr>
                {posts.map((p) => {
                  const v = data.versions.filter((x) => x.post_id === p.id).sort((a, b) => b.n - a.n)[0];
                  return (
                    <tr key={p.id} className="post" role="link" tabIndex={0} aria-label={`Abrir “${p.title}”`} onClick={() => choose(p.id)} onKeyDown={(e) => e.key === "Enter" && choose(p.id)}>
                      <td style={{ width: 130 }}><b>{longDate(p.date)}</b><div className="muted small">{p.time}</div></td>
                      <td>
                        <div className="row" style={{ gap: 14 }}>
                          <Media url={v?.url} kind={v?.kind} seed={p.id} style={{ width: 54, height: 66, borderRadius: 10, flex: "none" }} />
                          <div className="col" style={{ gap: 4 }}>
                            <b className="post-title" style={{ fontSize: 15 }}>{p.title}</b>
                            <FormatLine post={p} />
                          </div>
                        </div>
                      </td>
                      <td style={{ width: 220 }}>
                        <div className="col" style={{ gap: 6, alignItems: "flex-start" }}>
                          <StatusChip status={p.status} />
                          {p.due && <span className="small" style={{ color: daysUntil(p.due) < 0 ? "var(--rose-ink)" : "var(--muted)" }}>Entrega {dayMonth(p.due)}</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
