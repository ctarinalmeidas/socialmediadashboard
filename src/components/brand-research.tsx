"use client";
import { useEffect, useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive, LIVE_HINT, postApi } from "@/lib/api-client";
import { BRAND_FIELDS } from "@/lib/constants";
import { fieldValue, setField } from "@/lib/brand";
import { uid } from "@/lib/format";
import { LINKS } from "./brand-links";
import type { Brand, BrandField, BrandIntel } from "@/lib/types";

/** O Claude lê os links da marca e propõe a ficha. A pessoa escolhe campo a campo o que entra. */
export function BrandResearch({ brand, auto }: { brand: Brand; auto?: boolean }) {
  const { db, upsert, toast } = useStore();
  const latest = db.brand_intel.filter((i) => i.brand_id === brand.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [dismissed, setDismissed] = useState("");
  const urls = LINKS.map((l) => brand.links[l.key]).filter(Boolean) as string[];

  useEffect(() => {
    if (!latest) return;
    const s: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(latest.proposal)) if (k !== "audience" && v && v.trim()) s[k] = !fieldValue(brand, k).trim();
    setSel(s);
  }, [latest?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    if (!isLive) { toast(LIVE_HINT); return; }
    if (!urls.length) { toast("Falta pelo menos um link da marca."); return; }
    setBusy(true);
    try {
      const d = await postApi<{ summary: string; proposal: BrandIntel["proposal"]; sources: string[] }>("/api/intel", { brand, urls });
      await upsert("brand_intel", { id: uid("i_"), brand_id: brand.id, sources: d.sources, summary: d.summary, proposal: d.proposal, created_at: new Date().toISOString() });
      toast("Ficha proposta. Os campos estão prontos para rever.");
    } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível pesquisar."); }
    finally { setBusy(false); }
  };

  useEffect(() => { if (auto && isLive && !latest && urls.length) run(); }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps

  const keys = latest ? BRAND_FIELDS.filter((f) => f.key !== "audience" && latest.proposal[f.key]?.trim()) : [];
  const apply = () => {
    let b = brand, n = 0;
    for (const [k, on] of Object.entries(sel)) { const v = latest?.proposal[k as BrandField]; if (on && v) { b = setField(b, k, v); n++; } }
    upsert("brands", b);
    setDismissed(latest?.id ?? "");
    toast(`${n} ${n === 1 ? "campo atualizado" : "campos atualizados"} na ficha.`);
  };

  return (
    <div className="research card pad col" id="proposta" style={{ gap: 12 }}>
      <div className="row wrap">
        <div className="col" style={{ gap: 2, flex: 1 }}>
          <h2 style={{ margin: 0, fontSize: 17 }}>Ficha proposta a partir do site e das redes</h2>
          <span className="small muted">{busy ? "A ler o site e as redes. Demora 1 a 3 minutos." : latest ? `Última leitura a ${new Date(latest.created_at).toLocaleDateString("pt-PT")}.` : "Setor, posicionamento, público, tom de voz, linha visual, paleta, o que fazer e o que evitar, propostos a partir dos links acima. Só entra na ficha o que for aceite."}</span>
        </div>
        <button className="btn sm" onClick={run} disabled={busy}><Sparkles className={busy ? "spin" : ""} /> {busy ? "A ler o site e as redes…" : latest ? "Voltar a ler o site e as redes" : "Ler o site e propor a ficha"}</button>
      </div>
      {latest && keys.length > 0 && dismissed !== latest.id && (
        <div className="col rise" style={{ gap: 8 }}>
          <p className="small muted">Os campos já preenchidos vêm desmarcados, para não apagar nada.</p>
          {keys.map((f) => (
            <label key={f.key} className="proposal">
              <input type="checkbox" checked={!!sel[f.key]} onChange={(e) => setSel((s) => ({ ...s, [f.key]: e.target.checked }))} />
              <div className="col" style={{ gap: 2 }}>
                <b className="small">{f.label.replace(/ \(.*\)$/, "")}</b>
                <span className="pre small">{latest.proposal[f.key]}</span>
                {fieldValue(brand, f.key) && <span className="tiny faint">Atual: {fieldValue(brand, f.key).slice(0, 120)}</span>}
              </div>
            </label>
          ))}
          <div className="row"><span className="spacer" /><button className="btn primary" onClick={apply}><Check /> Aplicar os campos selecionados</button></div>
        </div>
      )}
    </div>
  );
}
