"use client";
import { useState } from "react";
import { Check, ImageDown } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, postApi } from "@/lib/api-client";
import { uid } from "@/lib/format";
import type { Brand } from "@/lib/types";

export type AssetsData = { logo: string; icon: string; profile: string; images: { url: string; source: string }[]; themeColor: string; site: string; notes: string[]; fetched_at?: string };

/** Vai buscar o logótipo, o ícone e as imagens ao site e ao Instagram; guarda e, se a marca ainda não tem logótipo, usa o encontrado. */
export async function fetchBrandAssets(brand: Brand, upsert: ReturnType<typeof useStore>["upsert"]): Promise<AssetsData> {
  const r = await postApi<AssetsData>("/api/brand-assets", { brand_id: brand.id, site: brand.links.site ?? "", instagram: brand.links.instagram ?? "" });
  const data = { ...r, fetched_at: new Date().toISOString() };
  upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "assets", data: data as unknown as never, sources: [r.site].filter(Boolean), created_at: data.fetched_at });
  const logo = r.logo || r.profile || r.icon;
  if (!brand.logo_url && logo) upsert("brands", { ...brand, logo_url: logo });
  return data;
}

export function BrandAssets({ brand, save }: { brand: Brand; save: (b: Brand) => void }) {
  const { db, upsert, toast } = useStore();
  const saved = db.insights.filter((i) => i.brand_id === brand.id && i.kind === "assets").sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.data as unknown as AssetsData | undefined;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async () => {
    if (!isLive) { setErr("Recolha automática por configurar: precisa da versão ligada (Supabase)."); return; }
    if (!brand.links.site && !brand.links.instagram) { setErr("Faltam o site ou o Instagram da marca, nos links acima."); return; }
    setBusy(true); setErr("");
    try { await fetchBrandAssets(brand, upsert); toast("Imagens da marca atualizadas."); } catch (e) { setErr(e instanceof Error ? e.message : "Não foi possível ler as imagens da marca."); }
    setBusy(false);
  };
  const marks = saved ? ([["Logótipo do site", saved.logo], ["Ícone do site", saved.icon], ["Foto de perfil do Instagram", saved.profile]] as const).filter(([, u]) => u) : [];
  const useAsLogo = (u: string) => { save({ ...brand, logo_url: u }); toast("Logótipo atualizado."); };
  const addColor = () => { if (saved?.themeColor && !brand.palette.includes(saved.themeColor)) save({ ...brand, palette: [...brand.palette, saved.themeColor] }); };

  return (
    <div className="card pad col" id="imagens" style={{ gap: 14 }}>
      <div className="section-title">
        <h2>Logótipo e imagens</h2>
        <span className="tiny muted">{saved?.fetched_at ? `Lidos a ${new Date(saved.fetched_at).toLocaleDateString("pt-PT")} do site e do Instagram` : "Do site e do perfil público do Instagram"}</span>
        <span className="spacer" />
        <button className="btn sm" onClick={run} disabled={busy}><ImageDown /> {busy ? "A ler o site…" : saved ? "Atualizar imagens da marca" : "Ir buscar o logótipo e as imagens"}</button>
      </div>
      {err && <div className="notice small">{err}</div>}
      {saved?.notes.map((n) => <span key={n} className="tiny muted">{n}</span>)}
      {marks.length > 0 && (
        <div className="asset-marks">
          {marks.map(([label, u]) => (
            <figure key={label} className="asset-mark">
              <div className="asset-mark-img"><img src={u} alt={label} /></div>
              <figcaption className="tiny muted">{label}</figcaption>
              {brand.logo_url === u ? <span className="tiny row" style={{ gap: 4, color: "var(--sage-ink)" }}><Check size={12} /> Em uso</span> : <button className="btn sm ghost" onClick={() => useAsLogo(u)}>Usar como logótipo</button>}
            </figure>
          ))}
          {saved?.themeColor && (
            <figure className="asset-mark">
              <div className="asset-mark-img" style={{ background: saved.themeColor }} />
              <figcaption className="tiny muted">Cor do site {saved.themeColor}</figcaption>
              {brand.palette.includes(saved.themeColor) ? <span className="tiny muted">Na paleta</span> : <button className="btn sm ghost" onClick={addColor}>Juntar à paleta</button>}
            </figure>
          )}
        </div>
      )}
      {saved && saved.images.length > 0 && (
        <div className="asset-grid">
          {saved.images.map((im) => <a key={im.url} href={im.source || im.url} target="_blank" rel="noreferrer" className="asset-img"><img src={im.url} alt="Imagem do site da marca" loading="lazy" /></a>)}
        </div>
      )}
      {saved && !marks.length && !saved.images.length && <p className="small muted" style={{ margin: 0 }}>Não foram encontradas imagens públicas. O logótipo pode ser carregado no quadrado do topo da página.</p>}
    </div>
  );
}
