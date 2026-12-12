"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { Modal } from "./ui";
import { emptyBrand } from "@/lib/seed";
import { uid } from "@/lib/format";
import { COUNTRIES } from "@/lib/constants";
import type { Brand, BrandLinks } from "@/lib/types";

const COLORS = ["#c2643b", "#3d6b5c", "#8a1c1c", "#2f5d8a", "#6b5b95", "#b08d57"];

/** Separa uma lista de links colados nos campos da ficha. */
export function parseLinks(text: string): BrandLinks {
  const out: BrandLinks = {};
  for (const raw of text.split(/[\s,]+/).filter(Boolean)) {
    const v = /^https?:\/\//i.test(raw) ? raw : raw.startsWith("@") ? `https://www.instagram.com/${raw.slice(1)}` : `https://${raw}`;
    const h = v.toLowerCase();
    if (h.includes("instagram.com")) out.instagram ??= v;
    else if (h.includes("tiktok.com")) out.tiktok ??= v;
    else if (h.includes("facebook.com") || h.includes("fb.com")) out.facebook ??= v;
    else if (h.includes("linkedin.com")) out.linkedin ??= v;
    else if (h.includes("youtube.com") || h.includes("youtu.be")) out.youtube ??= v;
    else if (!out.site) out.site = v;
  }
  return out;
}

export function NewBrand({ onClose, onCreated }: { onClose: () => void; onCreated?: (b: Brand) => void }) {
  const { db, upsert, setBrandId } = useStore();
  const [name, setName] = useState("");
  const [links, setLinks] = useState("");
  const [country, setCountry] = useState("PT");
  const parsed = parseLinks(links);
  const handle = (parsed.instagram ?? "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "");
  const create = () => {
    if (!name.trim()) return;
    const b: Brand = { ...emptyBrand(uid("b_"), name.trim(), COLORS[db.brands.length % COLORS.length]), handle, links: parsed, country };
    upsert("brands", b);
    setBrandId(b.id);
    onCreated?.(b);
    onClose();
  };
  return (
    <Modal onClose={onClose}>
      <form className="col" style={{ padding: 24, gap: 14 }} onSubmit={(e) => { e.preventDefault(); create(); }}>
        <h2>Nova marca</h2>
        <label className="field"><span>Nome</span><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Damatta" /></label>
        <label className="field">
          <span>Links da marca</span>
          <textarea className="input" rows={3} value={links} onChange={(e) => setLinks(e.target.value)} placeholder={"Site e redes sociais, um por linha\nhttps://www.instagram.com/…\nhttps://www.tiktok.com/@…"} />
        </label>
        {Object.keys(parsed).length > 0 && (
          <div className="row wrap tiny muted" style={{ gap: 6 }}>
            {Object.entries(parsed).map(([k]) => <span key={k} className="chip">{k === "site" ? "Site" : k[0].toUpperCase() + k.slice(1)} ✓</span>)}
          </div>
        )}
        <label className="field"><span>País do mercado</span>
          <select className="input" value={country} onChange={(e) => setCountry(e.target.value)}>
            {COUNTRIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
          </select>
        </label>
        <p className="small muted">Ao criar a marca, o painel recolhe as publicações públicas dos últimos 30 dias e faz a auditoria inicial a partir do site e das redes. Não é necessário aceder às contas.</p>
        <div className="row"><span className="spacer" /><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" type="submit" disabled={!name.trim()}>Criar marca</button></div>
      </form>
    </Modal>
  );
}
