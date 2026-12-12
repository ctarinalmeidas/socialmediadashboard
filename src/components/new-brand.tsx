"use client";
import { useState } from "react";
import { Globe } from "lucide-react";
import { useStore } from "@/lib/store";
import { Modal } from "./ui";
import { PlatformIcon } from "./platform-icon";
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
    else if (/(^|\/\/)(www\.)?(x|twitter)\.com/.test(h)) out.x ??= v;
    else if (!out.site) out.site = v;
  }
  return out;
}

type Key = keyof BrandLinks;
const FIELDS: { key: Key; label: string; icon: string; base: string; hint: string }[] = [
  { key: "site", label: "Site", icon: "", base: "", hint: "www.marca.pt" },
  { key: "instagram", label: "Instagram", icon: "Instagram", base: "https://www.instagram.com/", hint: "@marca ou link do perfil" },
  { key: "facebook", label: "Facebook", icon: "Facebook", base: "https://www.facebook.com/", hint: "nome da página ou link" },
  { key: "x", label: "X (Twitter)", icon: "X", base: "https://x.com/", hint: "@marca ou link do perfil" },
  { key: "linkedin", label: "LinkedIn", icon: "LinkedIn", base: "https://www.linkedin.com/company/", hint: "nome da empresa ou link" },
  { key: "tiktok", label: "TikTok", icon: "TikTok", base: "https://www.tiktok.com/@", hint: "@marca ou link do perfil" },
];

/** Aceita @nome, nome ou link e devolve sempre o link completo do perfil. */
function toUrl(f: (typeof FIELDS)[number], v: string): string {
  const t = v.trim();
  if (!t) return "";
  if (/^https?:\/\//i.test(t)) return t;
  if (!f.base) return `https://${t}`;
  if (/\.(com|pt)\//i.test(t)) return `https://${t.replace(/^\/+/, "")}`;
  return f.base + t.replace(/^@/, "");
}

export function NewBrand({ onClose, onCreated }: { onClose: () => void; onCreated?: (b: Brand) => void }) {
  const { db, upsert, setBrandId } = useStore();
  const [name, setName] = useState("");
  const [vals, setVals] = useState<Partial<Record<Key, string>>>({});
  const [country, setCountry] = useState("PT");
  const links: BrandLinks = {};
  for (const f of FIELDS) { const u = toUrl(f, vals[f.key] ?? ""); if (u) links[f.key] = u; }
  const handle = (links.instagram ?? "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "");
  const n = Object.keys(links).length;
  const create = () => {
    if (!name.trim()) return;
    const b: Brand = { ...emptyBrand(uid("b_"), name.trim(), COLORS[db.brands.length % COLORS.length]), handle, links, country };
    upsert("brands", b);
    setBrandId(b.id);
    onCreated?.(b);
    onClose();
  };
  return (
    <Modal onClose={onClose}>
      <form className="col new-brand" style={{ padding: 24, gap: 16 }} onSubmit={(e) => { e.preventDefault(); create(); }}>
        <div className="col" style={{ gap: 4 }}>
          <h2 style={{ margin: 0 }}>Nova marca</h2>
          <p className="small muted" style={{ margin: 0 }}>Com o nome e os perfis públicos, o painel faz a auditoria inicial completa sem acesso às contas.</p>
        </div>
        <label className="field"><span>Nome da marca</span><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Damatta" /></label>
        <div className="nb-links">
          {FIELDS.map((f) => (
            <label key={f.key} className={`nb-link ${vals[f.key]?.trim() ? "on" : ""}`}>
              <span className="nb-ico" aria-hidden>{f.icon ? <PlatformIcon name={f.icon} size={18} /> : <Globe size={18} />}</span>
              <span className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                <span className="tiny muted">{f.label}</span>
                <input className="nb-input" value={vals[f.key] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} placeholder={f.hint} aria-label={f.label}
                  onPaste={(e) => {
                    const txt = e.clipboardData.getData("text");
                    if (!/\s/.test(txt.trim())) return;
                    e.preventDefault();
                    const p = parseLinks(txt);
                    setVals((v) => ({ ...v, ...Object.fromEntries(Object.entries(p).filter(([, x]) => x)) }));
                  }} />
              </span>
            </label>
          ))}
        </div>
        <label className="field"><span>País do mercado</span>
          <select className="input" value={country} onChange={(e) => setCountry(e.target.value)}>
            {COUNTRIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
          </select>
        </label>
        <div className="nb-what">
          <b className="small">A auditoria inicial faz, por esta ordem:</b>
          <ol className="small muted">
            <li>Recolhe as publicações públicas dos últimos 30 dias e os comentários.</li>
            <li>Vai buscar o logótipo, o ícone e as imagens do site.</li>
            <li>Lê o site e os perfis e propõe a ficha da marca: tom de voz, público, linha visual, o que fazer e o que evitar.</li>
            <li>Dá nota a cada área e diz o que mudar.</li>
          </ol>
        </div>
        <div className="row"><span className="tiny muted">{n ? `${n} ${n === 1 ? "link" : "links"} para auditar` : "Sem links, a auditoria fica limitada ao nome."}</span><span className="spacer" /><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" type="submit" disabled={!name.trim()}>Criar marca e auditar</button></div>
      </form>
    </Modal>
  );
}
