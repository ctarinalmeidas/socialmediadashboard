"use client";
/**
 * Concorrentes > Encontrar concorrentes (Cat, 21/12 14:33): método de procura estruturado, sempre com os mesmos passos
 * em todas as marcas (palavras-chave do núcleo, pesquisas, redes nos sites, confirmação, aprovação), e uma reserva de
 * cerca de 20 alternativas. A página mostra 6; ao retirar uma (×), a seguinte ocupa o lugar. A procura corre sozinha
 * quando não há reserva, quando tem mais de 30 dias ou quando restam menos de 5 alternativas.
 */
import { useEffect, useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { stratOf } from "@/lib/strategy";
import { fmt } from "@/lib/metrics";
import { uid } from "@/lib/format";
import { MANUAL, igHandle, ttHandle, fbUrl } from "@/lib/handles";
import { POOL_EVERY, POOL_VISIBLE, buildRivalPool, whyWithEvidence, type FoundRival, type RivalPool, type Step } from "@/lib/rivals-client";
import type { Suggestion } from "@/lib/competitive";
import type { Brand, Competitor, PanoramaData } from "@/lib/types";
import { PlatformIcon } from "./platform-icon";

const DAY = 86400000;
type Item = FoundRival & { key: string; origin: "procura" | "nicho" };

const STEPS = [
  { t: "Palavras-chave do núcleo", d: "os produtos e a categoria da marca" },
  { t: "Pesquisas no Google e no nicho", d: "sites nas pesquisas de compra, anúncios, lojas e hashtags do nicho" },
  { t: "Redes encontradas", d: "sites e contas com Instagram, Facebook ou TikTok" },
  { t: "Contas confirmadas", d: "do mesmo país, ativas e a publicar sobre o produto" },
  { t: "Concorrentes aprovados", d: "vendem o mesmo, ao mesmo público" },
];
const stepOf = (s: Step | null) => (s === "plano" ? 0 : s === "pesquisa" ? 1 : s === "confirmar" ? 3 : s === "avaliar" ? 4 : -1);
const keyOf = (x: { instagram?: string; facebook?: string; tiktok?: string; name: string }) => (igHandle(x.instagram ?? "") || ttHandle(x.tiktok ?? "") || x.facebook || x.name).toLowerCase();

export function RivalFinder({ brand, niche }: { brand: Brand; niche: Suggestion[] }) {
  const { db, upsert, toast, mode } = useStore();
  const [step, setStep] = useState<Step | null>(null);
  const [failed, setFailed] = useState("");
  const st = stratOf(brand);
  const poolRow = db.insights.find((i) => i.id === `rivalpool-${brand.id}`);
  const pool = poolRow?.data as unknown as RivalPool | undefined;

  const mine = db.competitors.filter((c) => c.brand_id === brand.id);
  const taken = useMemo(() => new Set([
    ...mine.flatMap((c) => [igHandle(c.instagram), ttHandle(c.tiktok), (c.facebook ?? "").toLowerCase(), c.name.toLowerCase()]).filter(Boolean),
    ...(st.rivalsRemoved ?? []).map((r) => r.toLowerCase()),
  ]), [mine, st.rivalsRemoved]);
  const free = (x: { instagram?: string; facebook?: string; tiktok?: string; name: string }) =>
    ![igHandle(x.instagram ?? ""), ttHandle(x.tiktok ?? ""), (x.facebook ?? "").toLowerCase(), x.name.toLowerCase()].filter(Boolean).some((k) => taken.has(k));

  // Primeiro os aprovados pela procura; depois as contas vistas no nicho (Tendências), ainda por confirmar.
  const items: Item[] = useMemo(() => {
    const out: Item[] = (pool?.items ?? []).filter(free).map((x) => ({ ...x, key: keyOf(x), origin: "procura" as const }));
    for (const s of niche) {
      const x = { name: s.name, instagram: s.net === "Instagram" ? s.handle : "", tiktok: s.net === "TikTok" ? s.handle : "", facebook: "", website: "", why: "", evidence: s.proofs };
      if (!free(x) || out.some((o) => o.key === keyOf(x))) continue;
      out.push({ ...x, key: keyOf(x), origin: "nicho" });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, niche, taken]);
  const shown = items.slice(0, POOL_VISIBLE);
  const reserve = items.length - shown.length;

  // A procura corre sozinha (uma vez por sessão) quando falta a reserva, está velha ou quase vazia.
  const stale = !pool || Date.now() - Date.parse(pool.at) > POOL_EVERY * DAY || (pool.items ?? []).filter(free).length < 5;
  useEffect(() => {
    if (mode !== "live" || !stale || step) return;
    const k = `rivalpool-${brand.id}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    setFailed("");
    buildRivalPool(brand, [...taken], (s) => setStep(s))
      .then((p) => upsert("insights", { id: k, brand_id: brand.id, kind: "rivalpool", data: p as unknown as PanoramaData, sources: [], created_at: p.at }))
      .catch((e) => setFailed(e instanceof Error ? e.message : "A procura não terminou."))
      .finally(() => setStep(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, stale, brand.id]);

  const track = (x: Item) => {
    upsert("competitors", {
      id: uid("c_"), brand_id: brand.id, kind: x.instagram || x.tiktok || x.facebook ? "concorrente" : "pendente",
      name: x.name, instagram: igHandle(x.instagram), tiktok: ttHandle(x.tiktok), facebook: x.facebook ? fbUrl(x.facebook) : "", website: x.website ?? "",
      notes: `${MANUAL} Escolhido em Encontrar concorrentes.`, why: x.origin === "procura" ? whyWithEvidence(x) : `Provas: ${(x.evidence ?? []).join("; ")}.`,
      followers: x.followers ?? null, tiktok_followers: null, media_count: null, synced_at: "", sync_error: "", created_at: new Date().toISOString(),
    } as Competitor);
    toast(`${x.name} passa a ser acompanhado. As publicações chegam na próxima atualização.`);
  };
  const drop = (x: Item) => upsert("brands", { ...brand, strat: { ...st, rivalsRemoved: [...(st.rivalsRemoved ?? []), x.key] } });

  const t = pool?.tally;
  const vals = t ? [t.keywords.length, t.searched, t.withSocials, t.confirmed, t.approved] : null;
  const live = stepOf(step);

  return (
    <>
      <div className="card pad col" style={{ gap: 14 }}>
        <div className="section-title"><h2>Método de procura</h2><span className="tiny muted">os mesmos cinco passos em todas as marcas</span></div>
        <ol className="rf-steps">
          {STEPS.map((s, i) => (
            <li key={s.t} className={`rf-step ${live === i ? "on" : live > i ? "done" : ""}`}>
              <span className="rf-num" aria-hidden>{i + 1}</span>
              <b className="small">{s.t}</b>
              <strong className="rf-val">{vals ? fmt(vals[i]) : "–"}</strong>
              <span className="tiny muted">{i === 0 && t?.keywords.length ? t.keywords.slice(0, 4).join(", ") : s.d}</span>
            </li>
          ))}
        </ol>
        <span className="tiny muted">
          {step ? "A procurar concorrentes…" : pool ? `Última procura a ${new Date(pool.at).toLocaleDateString("pt-PT", { day: "numeric", month: "long" })}. Repete-se sozinha de 30 em 30 dias ou quando restam menos de 5 alternativas.` : "A primeira procura corre sozinha na versão ligada."}
          {failed && !step ? ` A última tentativa não terminou: ${failed}` : ""}
        </span>
      </div>

      <div className="card pad col" style={{ gap: 14 }}>
        <div className="section-title"><h2>Concorrentes propostos</h2><span className="tiny muted">{items.length ? `${shown.length} de ${items.length}; ao retirar um, o seguinte ocupa o lugar` : "aparecem depois da procura"}</span></div>
        {!shown.length ? <p className="small muted" style={{ margin: 0 }}>{step ? "A procura está a decorrer." : "Sem alternativas por mostrar neste momento."}</p> : (
          <div className="rf-grid">
            {shown.map((x) => (
              <article key={x.key} className="rf-card">
                <div className="row" style={{ gap: 10 }}>
                  <span className="rv-avatar" aria-hidden>{x.name.slice(0, 1)}</span>
                  <div className="col" style={{ gap: 2, minWidth: 0 }}>
                    <b className="small rf-name">{x.name}</b>
                    <span className="tiny muted row" style={{ gap: 6 }}>
                      {x.instagram && <a href={`https://www.instagram.com/${igHandle(x.instagram)}/`} target="_blank" rel="noreferrer" className="row" style={{ gap: 3 }}><PlatformIcon name="Instagram" size={11} />@{igHandle(x.instagram)}</a>}
                      {x.tiktok && <a href={`https://www.tiktok.com/@${ttHandle(x.tiktok)}`} target="_blank" rel="noreferrer" className="row" style={{ gap: 3 }}><PlatformIcon name="TikTok" size={11} />@{ttHandle(x.tiktok)}</a>}
                      {x.facebook && <a href={fbUrl(x.facebook)} target="_blank" rel="noreferrer" className="row" style={{ gap: 3 }}><PlatformIcon name="Facebook" size={11} />Facebook</a>}
                    </span>
                  </div>
                </div>
                <span className="tiny muted">{x.followers ? `${fmt(x.followers)} seguidores · ` : ""}{x.origin === "procura" ? (x.country === "provável" ? "País provável" : "Aprovado nos 5 passos") : "Visto no nicho, por confirmar"}</span>
                {(x.evidence?.length ?? 0) > 0 && <ul className="rv-proofs" aria-label="Provas">{x.evidence!.slice(0, 3).map((p) => <li key={p}>{p}</li>)}</ul>}
                <span className="rf-act">
                  {x.website && <a className="tiny" href={/^https?:/.test(x.website) ? x.website : `https://${x.website}`} target="_blank" rel="noreferrer">Site</a>}
                  <span className="spacer" />
                  <button className="btn sm ghost icon-btn" onClick={() => drop(x)} aria-label={`Retirar ${x.name} e mostrar a alternativa seguinte`}><X /></button>
                  <button className="btn sm" onClick={() => track(x)}><Plus /> Acompanhar</button>
                </span>
              </article>
            ))}
          </div>
        )}
        {reserve > 0 && <span className="tiny muted">{reserve} {reserve === 1 ? "alternativa" : "alternativas"} em reserva.</span>}
      </div>
    </>
  );
}
