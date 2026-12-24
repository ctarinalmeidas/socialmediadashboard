"use client";
import { Globe, MapPin } from "lucide-react";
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
/** A auditoria encontra-os sozinha. Só servem para as avaliações: não é uma página para a auditoria ler. */
const FIELDS: typeof LINKS = [...LINKS, { key: "google", label: "Google Maps", icon: "" }, { key: "googleReviews", label: "Avaliações do Google", icon: "" }];

/** Links da marca e país do mercado: o ponto de partida da pesquisa e da recolha de dados públicos. */
export function BrandLinksCard({ brand, save, bare }: { brand: Brand; save: (b: Brand) => void; bare?: boolean }) {
  return (
    <div className={bare ? "col" : "card pad"} id="links">
            <div className="section-title"><h2>Site e redes</h2></div>
            <div className="grid g3" style={{ gap: 12 }}>
              {FIELDS.map((l) => (
                <label key={l.key} className="field">
                  <span className="row" style={{ gap: 6 }}>{l.icon ? <PlatformIcon name={l.icon} size={13} /> : l.key.startsWith("google") ? <MapPin size={13} /> : <Globe size={13} />} {l.label}</span>
                  <input className="input" defaultValue={brand.links[l.key] ?? ""} key={brand.id + l.key + (brand.links[l.key] ?? "")} placeholder="https://"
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
