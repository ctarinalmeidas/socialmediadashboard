"use client";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { shareApi } from "@/lib/share-client";
import type { SharePayload } from "@/lib/share";
import { ClientPostCard } from "@/components/client-card";
import { ReportView } from "@/components/report-view";
import { Brief, Conversation, DateChip, FormatLine, VersionsPanel } from "@/components/brief";
import { BrandAvatar, Media, Seg, StatusChip } from "@/components/ui";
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
  const api = useMemo(() => shareApi(token), [token]);
  const [data, setData] = useState<SharePayload | null | undefined>(undefined);
  const refresh = useCallback(() => api.load().then(setData).catch(() => setData(null)), [api]);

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
  return data.link.role === "cliente" ? <ClientView data={data} api={api} refresh={refresh} /> : <CreativeView data={data} api={api} refresh={refresh} />;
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
  const { data } = props;
  const [tab, setTab] = useState<"aprovacoes" | "relatorios">("aprovacoes");
  const [rid, setRid] = useState<string | null>(null);
  useEffect(() => {
    const r = new URLSearchParams(location.search).get("r");
    if (r) { setTab("relatorios"); setRid(r); }
  }, []);
  if (!data.reports?.length) return <ClientApprovals {...props} />;
  const report = data.reports.find((r) => r.id === rid) ?? data.reports[0];
  return (
    <div className="public">
      <Header data={data} subtitle={tab === "relatorios" ? "Relatórios" : "Aprovação de conteúdo"} />
      <div className="row"><Seg value={tab} onChange={setTab} options={[{ v: "aprovacoes", label: "Aprovações" }, { v: "relatorios", label: `Relatórios (${data.reports.length})` }]} /></div>
      {tab === "aprovacoes" ? <ClientApprovals {...props} embedded /> : (
        <>
          {data.reports.length > 1 && (
            <div className="row wrap" style={{ gap: 6 }}>
              {data.reports.map((r) => <button key={r.id} className={`btn sm ${r.id === report.id ? "primary" : ""}`} onClick={() => setRid(r.id)}>{dayMonth(r.period_from)} a {dayMonth(r.period_to)}</button>)}
            </div>
          )}
          <ReportView report={report} brand={data.brand} demo={Boolean(data.brand?.placeholder)} />
        </>
      )}
    </div>
  );
}

function ClientApprovals({ data, api, refresh, embedded }: ViewProps & { embedded?: boolean }) {
  const [name, setName] = useName("cliente");
  const [filter, setFilter] = useState<"pendentes" | "aprovadas" | "todas">("pendentes");
  const pending = data.posts.filter((p) => p.status === "Para aprovação" || p.status === "Alterações pedidas");
  const list = filter === "pendentes" ? pending : filter === "aprovadas" ? data.posts.filter((p) => !pending.includes(p)) : data.posts;
  const late = data.posts.filter((p) => p.status === "Para aprovação" && p.approve_by && daysUntil(p.approve_by) < 0).length;
  const next = data.posts.find((p) => p.date && daysUntil(p.date) >= 0);
  if (!name) return embedded ? <NameGate role="cliente" onSave={setName} /> : <div className="public"><Header data={data} subtitle="Aprovação de conteúdo" /><NameGate role="cliente" onSave={setName} /></div>;
  const Wrap = embedded ? Fragment : "div";
  return (
    <Wrap {...(embedded ? {} : { className: "public" })}>
      {!embedded && <Header data={data} subtitle="Aprovação de conteúdo" />}
      <div className="grid g4">
        <div className="kpi sky"><div className="k-label">À espera da sua aprovação</div><div className="k-value">{data.posts.filter((p) => p.status === "Para aprovação").length}</div><div className="k-sub">{late ? `${late} com o prazo passado` : "dentro do prazo"}</div></div>
        <div className="kpi rose"><div className="k-label">Alterações pedidas</div><div className="k-value">{data.posts.filter((p) => p.status === "Alterações pedidas").length}</div><div className="k-sub">a agência está a tratar</div></div>
        <div className="kpi sage"><div className="k-label">Aprovadas</div><div className="k-value">{data.posts.filter((p) => ["Aprovado", "Agendado", "Publicado"].includes(p.status)).length}</div><div className="k-sub">obrigado!</div></div>
        <div className="kpi sand"><div className="k-label">Próxima publicação</div><div className="k-value" style={{ fontSize: 20 }}>{next ? dayMonth(next.date) : "—"}</div><div className="k-sub">{next?.title ?? ""}</div></div>
      </div>
      <div className="row">
        <Seg value={filter} onChange={setFilter} options={[{ v: "pendentes", label: "Por aprovar" }, { v: "aprovadas", label: "Aprovadas" }, { v: "todas", label: "Todas" }]} />
        <span className="spacer" />
        <span className="small muted">Aprove a imagem e o texto em separado. Se algo não estiver bem, carregue em “Alterar” e diga-nos o quê.</span>
      </div>
      {list.length === 0 ? (
        <div className="card empty"><h3>Está tudo em dia</h3><p>Não há publicações à espera da sua aprovação.</p></div>
      ) : (
        <div className="grid g3">
          {list.map((p) => (
            <div key={p.id} className="col" style={{ gap: 6 }}>
              <span className="small muted">{longDate(p.date)}{p.approve_by && p.status === "Para aprovação" ? ` · aprovar até ${dayMonth(p.approve_by)}` : ""}</span>
              <ClientPostCard
                post={p}
                brand={data.brand ?? undefined}
                version={data.versions.find((v) => v.post_id === p.id)}
                comments={data.comments.filter((c) => c.post_id === p.id)}
                canAct
                onDecide={async (part, value) => { await api.decide(p.id, part, value, name); refresh(); }}
                onComment={async (text) => { await api.comment(p.id, text, name); refresh(); }}
              />
            </div>
          ))}
        </div>
      )}
    </Wrap>
  );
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
  const post = data.posts.find((p) => p.id === sel);
  if (!name) return <div className="public"><Header data={data} subtitle="Briefs para design e vídeo" /><NameGate role="criativo" onSave={setName} /></div>;

  if (post) {
    const versions = data.versions.filter((v) => v.post_id === post.id).sort((a, b) => b.n - a.n);
    return (
      <div className="public">
        <Header data={data} subtitle="Briefs para design e vídeo" />
        <div className="row"><button className="btn ghost sm" onClick={() => choose(null)}><ChevronLeft /> Calendário</button></div>
        <div className="row" style={{ alignItems: "flex-start" }}>
          <div className="col" style={{ flex: 1, gap: 8 }}>
            <div className="row wrap" style={{ gap: 6 }}><StatusChip status={post.status} />{post.due && <span className="chip t-peach">Entrega: {dayMonth(post.due)}</span>}<FormatLine post={post} /></div>
            <h1 style={{ fontSize: 30 }}>{post.title}</h1>
          </div>
          <DateChip post={post} />
        </div>
        <Brief post={post} brand={data.brand ?? undefined} editable={false} onPatch={() => {}} />
        <div className="grid g2">
          <VersionsPanel versions={versions} seed={post.id} canUpload onUpload={async (f, note) => { await api.addVersion(post.id, f, note, name); refresh(); }} />
          <Conversation comments={data.comments.filter((c) => c.post_id === post.id)} me="criativo" title="Conversa com a equipa" onSend={async (t) => { await api.comment(post.id, t, name); refresh(); }} />
        </div>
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
                    <tr key={p.id} className="post" onClick={() => choose(p.id)}>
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
