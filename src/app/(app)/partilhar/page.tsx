"use client";
import { useMemo, useState } from "react";
import { Copy, ExternalLink, Link2, Palette, ThumbsUp } from "lucide-react";
import { useStore } from "@/lib/store";
import { ConfirmButton, Seg, useCopy } from "@/components/ui";
import { scopePosts } from "@/lib/share";
import { dayMonth, token } from "@/lib/format";
import type { Role, ShareLink } from "@/lib/types";

export default function SharePage() {
  const { db, brandId, upsert, brandOf, toast } = useStore();
  const copy = useCopy();
  const [role, setRole] = useState<Role>("cliente");
  const [brand, setBrand] = useState(brandId !== "all" ? brandId : db.brands[0]?.id ?? "");
  const [scope, setScope] = useState<"todas" | "escolher">("todas");
  const [picked, setPicked] = useState<string[]>([]);
  const [expires, setExpires] = useState("");
  const [label, setLabel] = useState("");

  const draft: ShareLink = { id: "", label, role, brand_id: brand, post_ids: scope === "todas" ? null : picked, revoked: false, expires_at: expires, created_at: "" };
  const candidates = useMemo(() => scopePosts({ ...draft, post_ids: null }, db.posts), [role, brand, db.posts]); // eslint-disable-line react-hooks/exhaustive-deps
  const links = db.share_links.filter((l) => brandId === "all" || l.brand_id === brandId).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const urlOf = (l: ShareLink) => `${typeof location !== "undefined" ? location.origin : ""}/s/${l.id}`;

  const create = async () => {
    if (!brand) return;
    const b = brandOf(brand);
    const l: ShareLink = { ...draft, id: token(), label: label || `${b?.name} · ${role === "cliente" ? "cliente" : "design e vídeo"}`, created_at: new Date().toISOString() };
    await upsert("share_links", l);
    await copy(urlOf(l));
    toast("Link criado e copiado.");
    setLabel(""); setPicked([]); setScope("todas");
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Links partilhados</h1>
          <p>Cada link mostra só uma marca e só o que escolheres. Quem o abre não precisa de conta.</p>
        </div>
      </div>

      <div className="grid g2" style={{ alignItems: "start" }}>
        <div className="card pad col" style={{ gap: 16 }}>
          <h2>Novo link</h2>
          <Seg value={role} onChange={setRole} options={[{ v: "cliente", label: <><ThumbsUp /> Cliente</> }, { v: "criativo", label: <><Palette /> Design e vídeo</> }]} />
          <p className="small muted">
            {role === "cliente"
              ? "O cliente vê as publicações já prontas (versão final, legenda e hashtags) e aprova o visual e o texto. Não vê briefs, referências nem prazos internos."
              : "Os criativos veem o calendário dos briefs em curso: conceito, moodboard, referências, texto de cada imagem e legenda. Podem carregar versões e falar com a equipa."}
          </p>
          <div className="grid g2" style={{ gap: 12 }}>
            <label className="field"><span>Marca</span>
              <select className="select" value={brand} onChange={(e) => { setBrand(e.target.value); setPicked([]); }}>
                {db.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label className="field"><span>Válido até (opcional)</span><input className="input" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></label>
          </div>
          <label className="field"><span>Nome do link (só tu vês)</span><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex.: Damatta · direção de marketing" /></label>
          <div className="field">
            <span>Publicações</span>
            <Seg value={scope} onChange={setScope} options={[{ v: "todas", label: "Todas as que estiverem nessa fase" }, { v: "escolher", label: "Escolher" }]} />
            {scope === "escolher" && (
              <div className="col" style={{ gap: 4, marginTop: 6 }}>
                {candidates.length === 0 && <span className="small muted">Não há publicações nesta fase para esta marca.</span>}
                {candidates.map((p) => (
                  <label key={p.id} className="row small" style={{ cursor: "pointer" }}>
                    <input type="checkbox" checked={picked.includes(p.id)} onChange={(e) => setPicked((x) => (e.target.checked ? [...x, p.id] : x.filter((i) => i !== p.id)))} />
                    {p.title} <span className="muted">· {dayMonth(p.date)}</span>
                  </label>
                ))}
              </div>
            )}
            {scope === "todas" && <span className="small muted">{candidates.length} agora. As novas que chegarem a esta fase aparecem automaticamente.</span>}
          </div>
          <button className="btn primary" onClick={create} disabled={!brand || (scope === "escolher" && picked.length === 0)}><Link2 /> Criar e copiar link</button>
        </div>

        <div className="card pad col" style={{ gap: 6 }}>
          <h2 style={{ marginBottom: 6 }}>Links ativos</h2>
          {links.length === 0 && <p className="muted">Ainda não criaste links.</p>}
          {links.map((l) => {
            const b = brandOf(l.brand_id);
            const n = scopePosts(l, db.posts).length;
            return (
              <div key={l.id} className="list-row" style={{ opacity: l.revoked ? 0.5 : 1 }}>
                <span className="dot" style={{ background: b?.color }} />
                <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                  <b>{l.label}</b>
                  <span className="small muted">
                    {l.role === "cliente" ? "Cliente" : "Design e vídeo"} · {n} {n === 1 ? "publicação" : "publicações"}
                    {l.post_ids?.length ? " escolhidas" : ""}{l.expires_at ? ` · até ${dayMonth(l.expires_at)}` : ""}{l.revoked ? " · desativado" : ""}
                  </span>
                </div>
                {!l.revoked && (
                  <>
                    <button className="btn sm icon-btn" aria-label="Copiar link" title="Copiar link" onClick={async () => { await copy(urlOf(l)); toast("Link copiado."); }}><Copy /></button>
                    <a className="btn sm icon-btn" aria-label="Abrir" title="Abrir" href={`/s/${l.id}`} target="_blank" rel="noreferrer"><ExternalLink /></a>
                    <ConfirmButton className="btn sm danger" confirmLabel="Desativar?" onConfirm={() => upsert("share_links", { ...l, revoked: true })}>Desativar</ConfirmButton>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
