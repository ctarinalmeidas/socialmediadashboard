"use client";
/**
 * Palavras-chave da marca, por nível (núcleo, nicho, contexto) e grupo. Carregar numa palavra liga-a ou desliga-a;
 * a equipa pode acrescentar as suas. Mostrada na Marca (Ficha) e nas Tendências.
 */
import { Fragment, useMemo, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive } from "@/lib/api-client";
import { stratOf } from "@/lib/strategy";
import { useKeywords } from "@/lib/use-keywords";
import { norm, TIER_HELP, TIER_LABEL, type BrandKeyword, type KwTier } from "@/lib/keywords-shared";
import type { Brand } from "@/lib/types";

const WHERE: Record<string, string> = { site: "site", redes: "redes", pesquisa: "pesquisa Google" };
const TIERS: KwTier[] = ["nucleo", "nicho", "contexto"];

export function BrandKeywords({ brand, compact = false }: { brand: Brand; compact?: boolean }) {
  const { upsert } = useStore();
  const save = (b: Brand) => upsert("brands", b);
  const { busy, err, run } = useKeywords(brand, save);
  const kw = stratOf(brand).keywords;
  const list = useMemo(() => kw?.list ?? [], [kw]);
  const [add, setAdd] = useState("");
  const [tier, setTier] = useState<KwTier>("nucleo");
  const put = (next: BrandKeyword[]) => save({ ...brand, strat: { ...stratOf(brand), keywords: { ...(kw ?? { at: new Date().toISOString() }), list: next } } });
  const toggle = (k: string) => put(list.map((x) => (x.k === k ? { ...x, on: !x.on } : x)));
  const remove = (k: string) => put(list.filter((x) => x.k !== k));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const k = add.trim().toLowerCase();
    if (!k || list.some((x) => norm(x.k) === norm(k)) || norm(k) === norm(brand.name)) { setAdd(""); return; }
    put([...list, { k, tier, group: "Acrescentada", n: 0, where: [], on: true, own: true }]);
    setAdd("");
  };
  const active = list.filter((x) => x.on).length;

  return (
    <section className="card pad kw-card" aria-labelledby="kw-h">
      <div className="section-title">
        <h2 id="kw-h">Palavras-chave da marca</h2>
        <span className="tiny faint">{list.length ? `${active} ativas de ${list.length}, do site, das redes e da pesquisa Google` : ""}</span>
        <span className="spacer" />
        {isLive && <button className="btn ghost sm" onClick={() => void run()} disabled={busy}><RefreshCw aria-hidden /> {busy ? "A ler o site e as redes" : "Extrair outra vez"}</button>}
      </div>
      {busy && !list.length && <p className="tool-busy small" role="status"><span className="tool-dot" aria-hidden />A ler o site e as redes da marca e a escolher as palavras específicas do nicho. Demora cerca de um minuto.</p>}
      {err && <p className="small late-ink" role="alert">{err}</p>}
      {!busy && !list.length && !err && <p className="small muted">{isLive ? "As palavras-chave aparecem aqui depois da auditoria inicial." : "Disponível com o painel ligado."}</p>}
      {TIERS.map((t) => {
        const items = list.filter((x) => x.tier === t);
        if (!items.length) return null;
        const groups = [...new Set(items.map((x) => x.group))];
        return (
          <div key={t} className="kw-tier">
            <div className="kw-tier-h"><b>{TIER_LABEL[t]}</b><span className="tiny faint">{TIER_HELP[t]}</span></div>
            {groups.map((g) => (
              <div key={g} className="kw-group">
                {!compact && <span className="kw-group-name tiny">{g}</span>}
                <div className="kw-chips">
                  {items.filter((x) => x.group === g).map((x) => (
                    <span key={x.k} className={`kw-chip${x.on ? "" : " off"}`}>
                      <button aria-pressed={x.on} onClick={() => toggle(x.k)} title={`${x.on ? "Desligar" : "Ligar"} · ${x.own ? "acrescentada pela equipa" : `${x.n ? `${x.n}× no ` : "da "}${x.where.map((w) => WHERE[w]).join(" e ")}`}`}>
                        {x.k}{x.n > 0 && <small>{x.n}</small>}
                      </button>
                      {x.own && <button className="kw-x" aria-label={`Retirar ${x.k}`} onClick={() => remove(x.k)}>×</button>}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        );
      })}
      {list.length > 0 && (
        <form className="kw-add" onSubmit={submit}>
          <input className="input" placeholder="Acrescentar palavra-chave" value={add} onChange={(e) => setAdd(e.target.value)} aria-label="Nova palavra-chave" />
          <select className="input" value={tier} onChange={(e) => setTier(e.target.value as KwTier)} aria-label="Nível">
            {TIERS.map((t) => <option key={t} value={t}>{TIER_LABEL[t]}</option>)}
          </select>
          <button className="btn sm" type="submit" disabled={!add.trim()}><Plus aria-hidden /> Acrescentar</button>
        </form>
      )}
    </section>
  );
}

/** O que o site diz da marca, por área, com a página de origem (auditoria inicial). */
export function SiteKnowledgeCard({ brand }: { brand: Brand }) {
  const k = stratOf(brand).siteKnowledge;
  if (!k?.facts.length) return null;
  const areas = [...new Set(k.facts.map((f) => f.area))];
  const page = (u: string) => { try { const p = new URL(u).pathname.replace(/\/$/, ""); return p ? p.split("/").pop()!.replace(/[-_]/g, " ") : "página inicial"; } catch { return u; } };
  return (
    <section className="card pad kw-card" aria-labelledby="sk-h">
      <div className="section-title"><h2 id="sk-h">O que o site diz</h2><span className="tiny faint">{k.sources.length} páginas lidas · {new Date(k.at).toLocaleDateString("pt-PT", { day: "numeric", month: "short" })}</span></div>
      <div className="kv">
        {areas.map((a) => (
          <Fragment key={a}>
            <div className="k">{a}</div>
            <div className="v col" style={{ gap: 4 }}>
              {k.facts.filter((f) => f.area === a).map((f, i) => <span key={i} className="small">{f.text} <a className="tiny faint" href={f.url} target="_blank" rel="noreferrer">{page(f.url)}</a></span>)}
            </div>
          </Fragment>
        ))}
      </div>
    </section>
  );
}
