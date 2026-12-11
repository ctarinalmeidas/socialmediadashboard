"use client";
import { useState } from "react";
import { Check, Copy, Share, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { Modal, useCopy } from "./ui";
import { addDays, dayMonth, today, token } from "@/lib/format";
import type { ShareLink } from "@/lib/types";

const ROLES: { v: ShareLink["role"]; title: string; text: string }[] = [
  { v: "cliente", title: "Cliente", text: "Vê só a versão final, a legenda e as hashtags, e aprova." },
  { v: "criativo", title: "Design e vídeo", text: "Vê o brief completo e carrega as versões." },
];

/** Partilha a página onde se está: uma publicação, ou o calendário da marca. */
export function ShareButton({ postId, label }: { postId?: string; label: string }) {
  const { db, brand, upsert, toast } = useStore();
  const copy = useCopy();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<ShareLink["role"]>("cliente");
  const [days, setDays] = useState("");
  if (!brand) return null;
  const sameScope = (l: ShareLink) => l.brand_id === brand.id && !l.revoked && (postId ? l.post_ids?.length === 1 && l.post_ids[0] === postId : !l.post_ids?.length);
  const links = db.share_links.filter(sameScope).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const urlOf = (l: ShareLink) => `${location.origin}/s/${l.id}${postId && l.role === "criativo" ? `?p=${postId}` : ""}`;
  const create = async () => {
    const l: ShareLink = { id: token(), label: `${brand.name} · ${label}`, role, brand_id: brand.id, post_ids: postId ? [postId] : null, revoked: false, expires_at: days ? addDays(today(), Number(days)) : "", created_at: new Date().toISOString() };
    await upsert("share_links", l);
    await copy(urlOf(l));
    toast("Link criado e copiado.");
  };
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}><Share /> <span className="hide-sm">Partilhar</span></button>
      {open && (
        <Modal onClose={() => setOpen(false)}>
          <div className="col" style={{ padding: 24, gap: 16 }}>
            <div className="row"><h2>Partilhar {label}</h2><span className="spacer" /><button className="btn ghost icon-btn" aria-label="Fechar" onClick={() => setOpen(false)}><X /></button></div>
            <div className="col" style={{ gap: 8 }}>
              {ROLES.map((r) => (
                <button key={r.v} className={`role-opt ${role === r.v ? "on" : ""}`} onClick={() => setRole(r.v)} aria-pressed={role === r.v}>
                  <span className="role-check">{role === r.v && <Check size={13} />}</span>
                  <span className="col" style={{ gap: 2, textAlign: "left" }}><b>{r.title}</b><span className="small muted">{r.text}</span></span>
                </button>
              ))}
            </div>
            <div className="row">
              <select className="select" value={days} onChange={(e) => setDays(e.target.value)} style={{ width: "auto" }} aria-label="Validade">
                <option value="">Sem prazo</option><option value="7">Válido 7 dias</option><option value="30">Válido 30 dias</option>
              </select>
              <span className="spacer" />
              <button className="btn primary" onClick={create}><Copy /> Criar e copiar link</button>
            </div>
            {links.length > 0 && (
              <div className="col" style={{ gap: 0 }}>
                <span className="tiny muted" style={{ marginBottom: 4 }}>Links ativos para esta página</span>
                {links.map((l) => (
                  <div key={l.id} className="lrow">
                    <span className="small"><b>{l.role === "cliente" ? "Cliente" : "Design e vídeo"}</b> <span className="muted">· {l.expires_at ? `até ${dayMonth(l.expires_at)}` : "sem prazo"}</span></span>
                    <span className="spacer" />
                    <button className="btn ghost sm" onClick={async () => { await copy(urlOf(l)); toast("Link copiado."); }}><Copy /> Copiar</button>
                    <button className="btn ghost sm" onClick={() => upsert("share_links", { ...l, revoked: true })}>Desativar</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
