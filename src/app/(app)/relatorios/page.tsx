"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, Copy, Eye, EyeOff, Link2, Mail, Plus, Sparkles, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { ConfirmButton, Seg, useCopy } from "@/components/ui";
import { ReportView } from "@/components/report-view";
import { addDays, dayMonth, today, token } from "@/lib/format";
import { PRESETS, newReport, reportNumbers, reportText } from "@/lib/report";
import { isDemoId } from "@/lib/demo-data";
import { authHeader } from "@/lib/supabase";
import { pct } from "@/lib/metrics";
import type { Report, ShareLink } from "@/lib/types";

type Field = "going_well" | "going_badly" | "next_steps";
const FIELDS: { k: Field; label: string }[] = [
  { k: "going_well", label: "O que está a correr bem" },
  { k: "going_badly", label: "O que está a correr menos bem" },
  { k: "next_steps", label: "Próximos passos" },
];

function Editor({ r, onBack }: { r: Report; onBack: () => void }) {
  const { db, brandOf, upsert, remove, toast } = useStore();
  const copy = useCopy();
  const brand = brandOf(r.brand_id);
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<Partial<Record<Field, string>> | null>(null);
  const save = (p: Partial<Report>) => upsert("reports", { ...r, ...p, updated_at: new Date().toISOString() });
  const clientLink = db.share_links.find((l) => l.brand_id === r.brand_id && l.role === "cliente" && !l.revoked);
  const url = clientLink ? `${location.origin}/s/${clientLink.id}?r=${r.id}` : "";
  const demo = db.posts.some((p) => p.brand_id === r.brand_id && isDemoId(p.id));

  const ensureLink = async () => {
    if (clientLink) return url;
    const l: ShareLink = { id: token(), label: `${brand?.name} · cliente`, role: "cliente", brand_id: r.brand_id, post_ids: null, revoked: false, expires_at: "", created_at: new Date().toISOString() };
    await upsert("share_links", l);
    return `${location.origin}/s/${l.id}?r=${r.id}`;
  };

  const askClaude = async () => {
    setBusy(true);
    try {
      const n = reportNumbers(r.brand_id, db.posts, db.stats, r.period_from, r.period_to);
      const numbers = [
        ...r.kpis.map((k) => `${k.label}: ${k.value}${k.delta ? ` (${k.delta} vs período anterior)` : ""}`),
        "Por formato: " + n.byFormat.map((f) => `${f.name} ${f.n} publ., interação ${f.eng === null ? "–" : pct(f.eng)}`).join("; "),
        "Por pilar: " + n.byPillar.map((f) => `${f.name} ${f.n} publ., interação ${f.eng === null ? "–" : pct(f.eng)}`).join("; "),
        "Destaques: " + r.top.map((t) => `${t.title} (${t.format}, interação ${t.engagement === null ? "–" : pct(t.engagement)})`).join("; "),
      ].join("\n");
      const res = await fetch("/api/report", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ brand, period: `${dayMonth(r.period_from)} a ${dayMonth(r.period_to)}`, numbers }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setProposal(data);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Não foi possível falar com o Claude.");
    } finally { setBusy(false); }
  };

  return (
    <>
      <div className="row wrap">
        <button className="btn ghost sm" onClick={onBack}><ChevronLeft /> Relatórios</button>
        <span className="spacer" />
        <ConfirmButton className="btn sm danger" confirmLabel="Apagar relatório?" onConfirm={() => { remove("reports", r.id); onBack(); }}><Trash2 /> Apagar</ConfirmButton>
      </div>
      <div className="row wrap" style={{ alignItems: "flex-start" }}>
        <div className="col" style={{ flex: 1, gap: 4 }}>
          <h1>{r.title}</h1>
          <p className="muted">{brand?.name} · {r.published ? "visível para o cliente" : "rascunho: o cliente ainda não o vê"}</p>
        </div>
        <div className="row wrap">
          <button className="btn" onClick={() => save({ published: !r.published })}>{r.published ? <><EyeOff /> Esconder do cliente</> : <><Eye /> Publicar para o cliente</>}</button>
          <button className="btn" onClick={async () => { const u = await ensureLink(); await copy(u); toast(r.published ? "Link do relatório copiado." : "Link copiado. Publica o relatório para o cliente o ver."); }}><Link2 /> Copiar link</button>
          <button className="btn" onClick={async () => { await copy(reportText(r, brand, url || undefined)); toast("Resumo copiado (para email ou Slack)."); }}><Copy /> Copiar resumo</button>
          <a className="btn primary" href={`mailto:?subject=${encodeURIComponent(`${brand?.name ?? ""}: ${r.title}`)}&body=${encodeURIComponent(reportText(r, brand, url || undefined))}`}><Mail /> Enviar por email</a>
        </div>
      </div>

      <div className="grid report-editor">
        <div className="card pad col" style={{ gap: 14 }}>
          <div className="row"><h2>Leitura do período</h2><span className="spacer" /><button className="btn sm" disabled={busy} onClick={askClaude}><Sparkles /> {busy ? "A escrever…" : "Pedir ao Claude"}</button></div>
          <p className="small muted">A primeira versão é feita só com os números registados. Edita à vontade: um ponto por linha.</p>
          {FIELDS.map((f) => (
            <label key={f.k} className="field">
              <span>{f.label}</span>
              <textarea className="textarea" rows={5} defaultValue={r[f.k]} key={r.id + f.k + r[f.k].length} onBlur={(e) => e.target.value !== r[f.k] && save({ [f.k]: e.target.value })} />
              {proposal?.[f.k] && (
                <div className="proposal">
                  <span className="tiny muted">Proposta do Claude</span>
                  <p className="pre small">{proposal[f.k]}</p>
                  <div className="row"><button type="button" className="btn sm primary" onClick={() => { save({ [f.k]: proposal[f.k] }); setProposal((p) => ({ ...p, [f.k]: undefined })); }}>Usar esta</button><button type="button" className="btn sm ghost" onClick={() => setProposal((p) => ({ ...p, [f.k]: undefined }))}>Ignorar</button></div>
                </div>
              )}
            </label>
          ))}
        </div>
        <div className="col" style={{ gap: 8 }}>
          <span className="small muted">Pré-visualização: o que o cliente vê</span>
          <ReportView report={r} brand={brand} demo={demo} />
        </div>
      </div>
    </>
  );
}

export default function ReportsPage() {
  const { db, brandId, brandOf, brand, upsert, toast } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [preset, setPreset] = useState<string>("semana");
  const [from, setFrom] = useState(addDays(today(), -7));
  const [to, setTo] = useState(addDays(today(), -1));
  useEffect(() => {
    const p = PRESETS.find((x) => x.v === preset);
    if (p) { setFrom(addDays(today(), -p.days)); setTo(addDays(today(), -1)); }
  }, [preset]);
  const list = useMemo(() => db.reports.filter((r) => brandId === "all" || r.brand_id === brandId).sort((a, b) => b.created_at.localeCompare(a.created_at)), [db.reports, brandId]);
  const current = db.reports.find((r) => r.id === open);
  if (current) return <Editor r={current} onBack={() => setOpen(null)} />;

  const create = async () => {
    if (!brand) return toast("Escolhe uma marca no topo da barra lateral.");
    if (from > to) return toast("A data de início tem de ser antes da de fim.");
    const r = newReport(brand, brand.id, db.posts, db.stats, from, to);
    await upsert("reports", r);
    setOpen(r.id);
  };

  return (
    <>
      <div className="page-head">
        <div><h1>Relatórios</h1><p>Um resumo por semana ou mês, com o que corre bem e mal face à estratégia, para enviar ao cliente.</p></div>
      </div>
      <div className="card pad col" style={{ gap: 12 }}>
        <h2>Novo relatório{brand ? ` · ${brand.name}` : ""}</h2>
        <div className="row wrap">
          <Seg value={preset} onChange={setPreset} options={[...PRESETS.map((p) => ({ v: p.v as string, label: p.label })), { v: "outro", label: "Outras datas" }]} />
          <label className="row small">De <input className="input" type="date" value={from} onChange={(e) => { setPreset("outro"); setFrom(e.target.value); }} style={{ width: 160 }} /></label>
          <label className="row small">a <input className="input" type="date" value={to} onChange={(e) => { setPreset("outro"); setTo(e.target.value); }} style={{ width: 160 }} /></label>
          <span className="spacer" />
          <button className="btn primary" onClick={create} disabled={!brand}><Plus /> Gerar relatório</button>
        </div>
        {!brand && <p className="small muted">Escolhe uma marca (não “Todas as marcas”) para gerar um relatório.</p>}
      </div>
      {list.length === 0 ? (
        <div className="card empty"><h3>Ainda sem relatórios</h3><p>Gera o primeiro: os números entram sozinhos e tu revês o texto antes de o cliente o ver.</p></div>
      ) : (
        <div className="card">
          {list.map((r) => (
            <button key={r.id} className="list-row" style={{ width: "100%", background: "none", border: 0, borderBottom: "1px solid var(--line)", textAlign: "left", cursor: "pointer", padding: "12px 16px" }} onClick={() => setOpen(r.id)}>
              <div className="col" style={{ gap: 2, flex: 1 }}><b>{r.title}</b><span className="tiny muted">{brandOf(r.brand_id)?.name}</span></div>
              <span className={`chip ${r.published ? "t-sage" : "t-neutral"}`}>{r.published ? "Visível para o cliente" : "Rascunho"}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
