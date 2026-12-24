"use client";
import { Globe } from "lucide-react";
import { PlatformIcon } from "./platform-icon";
import { COUNTRIES } from "@/lib/constants";
import type { Brand, BrandLinks } from "@/lib/types";

export const LINKS: { key: keyof BrandLinks; label: string; icon: string }[] = [
  { key: "site", label: "Site", icon: "" },
  { key: "instagram", label: "Instagram", icon: "Instagram" },
  { key: "facebook", label: "Facebook", icon: "Facebook" },
  { key: "tiktok", label: "TikTok", icon: "TikTok" },
  { key: "x", label: "X (Twitter)", icon: "X" },
  { key: "linkedin", label: "LinkedIn", icon: "LinkedIn" },
  { key: "youtube", label: "YouTube", icon: "YouTube" },
];

/** Links da marca e país do mercado: o ponto de partida da pesquisa e da recolha de dados públicos. */
export function BrandLinksCard({ brand, save, bare }: { brand: Brand; save: (b: Brand) => void; bare?: boolean }) {
  return (
    <div className={bare ? "col" : "card pad"} id="links">
            <div className="section-title"><h2>Links</h2><span className="muted small">ponto de partida da auditoria e da recolha de dados públicos</span></div>
            <div className="grid g3" style={{ gap: 12 }}>
              {LINKS.map((l) => (
                <label key={l.key} className="field">
                  <span className="row" style={{ gap: 6 }}>{l.icon ? <PlatformIcon name={l.icon} size={13} /> : <Globe size={13} />} {l.label}</span>
                  <input className="input" defaultValue={brand.links[l.key] ?? ""} key={brand.id + l.key} placeholder="https://"
                    onBlur={(e) => { const v = e.target.value.trim(); if (v !== (brand.links[l.key] ?? "")) save({ ...brand, links: { ...brand.links, [l.key]: v || undefined } }); }} />
                </label>
              ))}
              <label className="field">
                <span>País do mercado</span>
                <select className="input" value={brand.country || "PT"} onChange={(e) => save({ ...brand, country: e.target.value })}>
                  {COUNTRIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
                </select>
              </label>
            </div>
          </div>
  );
}
