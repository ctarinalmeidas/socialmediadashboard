"use client";
/**
 * Peças da página Concorrentes (Cat, 21/12): Resumo, Comparação, Oportunidades e Sugestões de concorrentes.
 * Contas em `src/lib/competitive.ts`. Só dados recolhidos; sem dados, lugares reservados.
 */
import { useState } from "react";
import { Lightbulb, Plus, X } from "lucide-react";
import { fmt } from "@/lib/metrics";
import { uid } from "@/lib/format";
import { MANUAL } from "@/lib/handles";
import { stratOf } from "@/lib/strategy";
import { useStore } from "@/lib/store";
import { OPP_LABEL, setMedians, type Opportunity, type SetRow, type Suggestion } from "@/lib/competitive";
import type { Brand, Competitor } from "@/lib/types";
import { Media } from "./ui";
import { Help, Placeholder } from "./analytics";
import { PlatformIcon } from "./platform-icon";

const pc = (x: number, d = 0) => `${(x * 100).toLocaleString("pt-PT", { maximumFractionDigits: d })}%`;
const rate = (x: number | null) => (x == null ? "–" : `${x.toLocaleString("pt-PT", { maximumFractionDigits: x < 10 ? 2 : 1 })}%`);
const n1 = (n: number) => n.toLocaleString("pt-PT", { maximumFractionDigits: 1 });
const DAY = 86400000;
const ago = (iso: string | null) => { if (!iso) return "–"; const d = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / DAY)); return d === 0 ? "hoje" : d === 1 ? "ontem" : `há ${d} dias`; };

const HELP = {
  ritmo: "Publicações por semana no período, em todas as redes recolhidas.",
  taxa: "Interações (gostos, comentários e partilhas) a dividir pelos seguidores da rede, por publicação. Sem acesso às contas, é a medida usada pelas ferramentas de benchmark.",
  porPub: "Mediana das interações por publicação.",
  quota: "Parte das interações de todo o conjunto (marca e concorrentes) que coube a cada conta no período.",
};

function Kpi({ label, help, value, note }: { label: string; help: string; value: string; note: string }) {
  return (
    <div className="card ao-tile">
      <span className="ao-label">{label}<Help label={label} text={help} /></span>
      <strong className="ao-big">{value}</strong>
      <span className="ao-foot"><span className="tiny muted">{note}</span></span>
    </div>
  );
}

/** Quatro indicadores: a marca face à mediana dos concorrentes. */
export function CompetitiveSummary({ rows, brand }: { rows: SetRow[]; brand: Brand }) {
  const self = rows.find((r) => r.self && r.n > 0);
  const m = setMedians(rows);
  const rivals = rows.filter((r) => !r.self && r.n > 0).length;
  if (!rivals) return null;
  const v = (x: number | null | undefined, f: (n: number) => string) => (x == null ? "–" : f(x));
  return (
    <div className="ao-tiles cp-tiles">
      <Kpi label="Publicações por semana" help={HELP.ritmo} value={v(self?.perWeek, n1)} note={`${brand.name} · concorrentes ${v(m.perWeek, n1)}`} />
      <Kpi label="Taxa de interação" help={HELP.taxa} value={rate(self?.rate ?? null)} note={`${brand.name} · concorrentes ${rate(m.rate)}`} />
      <Kpi label="Interações por publicação" help={HELP.porPub} value={v(self?.perPost, (n) => fmt(Math.round(n)))} note={`${brand.name} · concorrentes ${v(m.perPost, (n) => fmt(Math.round(n)))}`} />
      <Kpi label="Quota de interações" help={HELP.quota} value={v(self?.share, (n) => pc(n))} note={`${brand.name} · ${rivals} ${rivals === 1 ? "concorrente" : "concorrentes"}`} />
    </div>
  );
}

/** Tabela única: cada conta no período, a marca em primeiro como referência. */
export function Comparison({ rows, brand, onOpen, onPost, showProduct }: { rows: SetRow[]; brand: Brand; onOpen: (id: string) => void; onPost: (id: string) => void; showProduct: boolean }) {
  const shown = rows.filter((r) => r.n > 0 || !r.self);
  const maxShare = Math.max(0.01, ...shown.map((r) => r.share));
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <div className="section-title"><h2>Comparação</h2><span className="tiny muted">mesmo período, só publicações públicas recolhidas</span></div>
      <div className="pa-table-wrap">
        <table className="pa-table cp-table">
          <thead>
            <tr>
              <th>Conta</th><th>Publicações por semana</th><th>Taxa de interação</th><th>Interações por publicação</th><th>Quota de interações</th><th>Formato principal</th>
              {showProduct && <th>Fala do produto</th>}<th>Melhor publicação</th><th>Última publicação</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.c.id} className={r.self ? "me" : ""}>
                <th>
                  {r.self ? <span className="row" style={{ gap: 6 }}><b>{brand.name}</b><span className="chip t-sage">a marca</span></span>
                    : <button className="cp-name" onClick={() => onOpen(r.c.id)} aria-label={`Abrir a ficha de ${r.c.name}`}>{r.c.name}</button>}
                  <span className="cp-nets" aria-label={`Redes: ${r.nets.join(", ")}`}>{r.nets.map((n) => <PlatformIcon key={n} name={n} size={11} />)}</span>
                </th>
                <td>{r.n ? n1(r.perWeek) : "–"}</td>
                <td>{rate(r.rate)}</td>
                <td>{r.n ? fmt(Math.round(r.perPost)) : "–"}</td>
                <td><span className="cp-share"><span className="pa-track"><i style={{ width: `${(r.share / maxShare) * 100}%` }} /></span>{pc(r.share)}</span></td>
                <td>{r.format ? `${r.format.name} (${pc(r.format.pct)})` : "–"}</td>
                {showProduct && <td>{r.product == null ? "–" : pc(r.product)}</td>}
                <td>{r.best ? <button className="pa-best" onClick={() => onPost(r.best!.id)} aria-label={`Ver a melhor publicação de ${r.self ? brand.name : r.c.name}`}><Media url={r.best.media_url} seed={r.best.id} className="pa-thumb sm" /><span className="tiny">{fmt(r.best.likes ?? 0)} gostos</span></button> : "–"}</td>
                <td className={r.last && Date.now() - Date.parse(r.last) > 30 * DAY ? "cp-stale" : ""}>{ago(r.last)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Oportunidades calculadas: o que rende nos concorrentes e a marca não faz, temas, formatos, redes e ritmo. */
export function Opportunities({ list, brand, onPost, nameOf }: { list: Opportunity[]; brand: Brand; onPost: (id: string) => void; nameOf: (id: string) => string }) {
  const { upsert, toast } = useStore();
  const save = (o: Opportunity) => {
    upsert("ideas", { id: uid("i_"), brand_id: brand.id, title: o.idea?.title ?? o.title, source: "Concorrência", pillar: o.idea?.pillar ?? "", format: o.idea?.format ?? "", link: o.examples[0]?.post.url ?? "", notes: `${OPP_LABEL[o.kind]}. ${o.basis}`, used: false, created_at: new Date().toISOString() });
    toast("Guardada no banco de ideias do calendário.");
  };
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <div className="section-title"><h2>Oportunidades para a {brand.name}</h2><span className="tiny muted">o que rende nos concorrentes e a marca faz pouco, temas, formatos e redes por ocupar</span></div>
      {!list.length ? <Placeholder kind="tiles" note="Aparece quando houver publicações suficientes da marca e dos concorrentes no período" /> : (
        <div className="cp-opps">
          {list.map((o) => (
            <article key={o.kind + o.title} className={`cp-opp k-${o.kind}`}>
              <span className="tiny muted">{OPP_LABEL[o.kind]}</span>
              <b>{o.title}</b>
              <span className="small">{o.basis}</span>
              {o.examples.length > 0 && (
                <div className="pa-ex">
                  {o.examples.map((x) => (
                    <button key={x.post.id} onClick={() => onPost(x.post.id)} aria-label={`Ver a publicação de ${nameOf(x.post.competitor_id)}`}>
                      <Media url={x.post.media_url} seed={x.post.id} className="pa-thumb" />
                    </button>
                  ))}
                </div>
              )}
              {o.idea && <button className="btn sm cp-save" onClick={() => save(o)}><Lightbulb /> Guardar como ideia</button>}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

/** Contas ativas no nicho que ainda não são acompanhadas, com o sinal que as trouxe. A equipa decide. */
export function RivalSuggestions({ list, brand }: { list: Suggestion[]; brand: Brand }) {
  const { upsert, toast } = useStore();
  const [gone, setGone] = useState<string[]>([]);
  const left = list.filter((s) => !gone.includes(s.key));
  if (!left.length) return null;
  const track = (s: Suggestion) => {
    const ig = s.net === "Instagram" ? s.handle : "", tt = s.net === "TikTok" ? s.handle : "";
    upsert("competitors", {
      id: uid("c_"), brand_id: brand.id, kind: ig || tt ? "concorrente" : "pendente", name: s.name, instagram: ig, tiktok: tt, facebook: "", website: "",
      notes: `${MANUAL} Sugerido pelos dados do nicho.`, why: `Provas: ${s.proofs.join("; ")}.`, followers: null, tiktok_followers: null, media_count: null, synced_at: "", sync_error: "", created_at: new Date().toISOString(),
    } as Competitor);
    setGone((g) => [...g, s.key]);
    toast(ig || tt ? `${s.name} passa a ser acompanhado. As publicações chegam na próxima atualização.` : `${s.name} passa a ser acompanhado. As redes são procuradas na próxima atualização.`);
  };
  const ignore = (s: Suggestion) => {
    const st = stratOf(brand);
    upsert("brands", { ...brand, strat: { ...st, rivalsRemoved: [...(st.rivalsRemoved ?? []), s.handle] } });
    setGone((g) => [...g, s.key]);
  };
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <div className="section-title"><h2>Sugestões de concorrentes</h2><span className="tiny muted">contas ativas nas hashtags, vídeos e anúncios do nicho que ainda não são acompanhadas</span></div>
      <div className="cp-sugs">
        {left.map((s) => (
          <div key={s.key} className="cp-sug">
            <span className="row" style={{ gap: 6 }}><PlatformIcon name={s.net} size={13} /><b className="small">{s.net === "Facebook" ? s.name : `@${s.handle}`}</b></span>
            <ul className="rv-proofs" aria-label="Porque é sugerido">{s.proofs.slice(0, 3).map((p) => <li key={p}>{p}</li>)}</ul>
            <span className="row" style={{ gap: 6 }}>
              {s.net !== "Facebook" && <a className="btn sm ghost" href={s.net === "Instagram" ? `https://www.instagram.com/${s.handle}/` : `https://www.tiktok.com/@${s.handle}`} target="_blank" rel="noreferrer">Ver perfil</a>}
              <span className="spacer" />
              <button className="btn sm ghost icon-btn" onClick={() => ignore(s)} aria-label={`Não sugerir ${s.name} outra vez`}><X /></button>
              <button className="btn sm" onClick={() => track(s)}><Plus /> Acompanhar</button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
