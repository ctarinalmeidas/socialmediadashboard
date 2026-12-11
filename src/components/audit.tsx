"use client";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { type Analysis, change, interactionsOf, DOW_LONG } from "@/lib/analytics";
import { fmt, num, pct } from "@/lib/metrics";
import { parseDate } from "@/lib/format";
import { Placeholder } from "./analytics";
import type { Brand, Post } from "@/lib/types";

const avg = (n: number, d: number) => (d ? n / d : null);
const sign = (v: number) => (v > 0 ? "+" : "");
const most = <T,>(list: T[]) => {
  const m = new Map<T, number>();
  for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0];
};

function Trend({ v, suffix = "%" }: { v: number | null; suffix?: string }) {
  if (v === null || !isFinite(v)) return <span className="tiny muted">–</span>;
  const Ic = v > 0.5 ? ArrowUpRight : v < -0.5 ? ArrowDownRight : Minus;
  return <span className={`trend ${v > 0.5 ? "up" : v < -0.5 ? "down" : ""}`}><Ic size={12} aria-hidden /> {sign(v)}{Math.round(v)}{suffix}</span>;
}

/**
 * Auditoria do perfil (método da skill profile-audit): uma frase com a direção e o tamanho da mudança,
 * os números lado a lado com o período anterior, o que resultou e porquê, a mistura de formatos e até 3 recomendações,
 * cada uma ligada a um número. Sem dados, mostra o lugar de cada parte.
 */
export function ProfileAudit({ a, days }: { a: Analysis; days: number }) {
  if (!a.hasData || a.cur.length === 0) {
    return (
      <div className="col" style={{ gap: 12 }}>
        <Placeholder kind="text" note="A frase-resumo aparece quando houver publicações com resultados" />
        <Placeholder kind="table" note="Números deste período e do anterior" />
      </div>
    );
  }
  const perNow = avg(a.now.interactions, a.now.posts), perBefore = avg(a.before.interactions, a.before.posts);
  const perChg = change(perNow, perBefore);
  const fStart = a.followers.growth !== null ? a.followers.now - a.followers.growth : null;

  const headline = [
    perChg === null ? `${fmt(Math.round(perNow ?? 0))} interações por publicação neste período` :
      `Interações por publicação ${perChg >= 0 ? "a subir" : "a descer"} ${Math.abs(Math.round(perChg))}% face aos ${days} dias anteriores`,
    a.followers.growth !== null ? `${a.followers.growth >= 0 ? "com" : "a perder"} ${fmt(Math.abs(a.followers.growth))} seguidores` : "",
    a.before.posts ? `e ${a.now.posts} publicações (antes ${a.before.posts})` : `com ${a.now.posts} publicações`,
  ].filter(Boolean).join(", ") + ".";

  // o que resultou: o que as 3 melhores têm em comum
  const top = a.top.slice(0, 3);
  const pattern = [
    most(top.map((p) => p.format)), most(top.map((p) => p.pillar).filter(Boolean)),
    most(top.filter((p) => p.date).map((p) => DOW_LONG[(parseDate(p.date).getDay() + 6) % 7])),
  ];
  const common = [
    pattern[0] && pattern[0][1] >= 2 ? `formato ${pattern[0][0]}` : "",
    pattern[1] && pattern[1][1] >= 2 ? `pilar ${pattern[1][0]}` : "",
    pattern[2] && pattern[2][1] >= 2 ? `publicadas à ${pattern[2][0]}` : "",
  ].filter(Boolean);

  // mistura de formatos: quanto se publica vs quanto rende
  const total = a.cur.reduce((s, p) => s + interactionsOf(p), 0);
  const formats = [...new Set(a.cur.map((p) => p.format))].map((f) => {
    const l = a.cur.filter((p) => p.format === f);
    return { f, posts: l.length / a.cur.length * 100, inter: total ? l.reduce((s, p) => s + interactionsOf(p), 0) / total * 100 : 0, per: avg(l.reduce((s, p) => s + interactionsOf(p), 0), l.length) ?? 0 };
  }).sort((x, y) => y.posts - x.posts);
  const under = formats.filter((x) => x.inter - x.posts >= 15).sort((x, y) => (y.inter - y.posts) - (x.inter - x.posts))[0];
  const over = formats.filter((x) => x.posts - x.inter >= 15).sort((x, y) => (y.posts - y.inter) - (x.posts - x.inter))[0];

  const recs: string[] = [];
  if (under) recs.push(`Mais ${under.f}: é ${Math.round(under.posts)}% das publicações e traz ${Math.round(under.inter)}% das interações.`);
  if (over) recs.push(`Rever ${over.f}: é ${Math.round(over.posts)}% das publicações mas só traz ${Math.round(over.inter)}% das interações.`);
  if (a.before.posts && a.now.posts < a.before.posts * 0.75) recs.push(`Voltar ao ritmo: ${a.now.posts} publicações contra ${a.before.posts} no período anterior.`);
  if (recs.length < 3 && common.length) recs.push(`Repetir o que as melhores têm em comum: ${common.join(", ")}.`);

  const rows: { k: string; now: string; before: string; chg: number | null; suffix?: string }[] = [
    { k: "Seguidores (fim)", now: a.followers.now ? fmt(a.followers.now) : "–", before: fStart ? fmt(fStart) : "–", chg: a.followers.growth !== null && fStart ? a.followers.growth / fStart * 100 : null },
    { k: "Publicações", now: String(a.now.posts), before: String(a.before.posts), chg: change(a.now.posts, a.before.posts) },
    { k: "Interações", now: fmt(a.now.interactions), before: a.before.posts ? fmt(a.before.interactions) : "–", chg: change(a.now.interactions, a.before.interactions) },
    { k: "Interações por publicação", now: perNow === null ? "–" : fmt(Math.round(perNow)), before: perBefore === null ? "–" : fmt(Math.round(perBefore)), chg: perChg },
    { k: "Taxa de interação", now: a.now.eng === null ? "–" : pct(a.now.eng), before: a.before.eng === null ? "–" : pct(a.before.eng), chg: a.now.eng !== null && a.before.eng !== null ? a.now.eng - a.before.eng : null, suffix: " pts" },
  ];

  return (
    <div className="audit col" style={{ gap: 16 }}>
      <p className="audit-head">{headline}</p>
      <div className="grid g2" style={{ alignItems: "start", gap: 16 }}>
        <div className="table-wrap">
          <table className="cmp-table">
            <caption className="sr-only">Números deste período e do anterior</caption>
            <thead><tr><th scope="col">Métrica</th><th scope="col">Agora</th><th scope="col">Antes</th><th scope="col">Variação</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.k}><th scope="row" style={{ fontWeight: 500 }}>{r.k}</th><td>{r.now}</td><td className="muted">{r.before}</td><td><Trend v={r.chg} suffix={r.suffix} /></td></tr>)}</tbody>
          </table>
        </div>
        <div className="col" style={{ gap: 10 }}>
          <span className="lbl">Formatos: quanto se publica e quanto rende</span>
          {formats.map((x) => (
            <div key={x.f} className="mix-row">
              <span className="small" style={{ width: 110 }}>{x.f}</span>
              <div className="mix-bars" aria-label={`${x.f}: ${Math.round(x.posts)}% das publicações, ${Math.round(x.inter)}% das interações`}>
                <span className="mb-posts" style={{ width: `${x.posts}%` }} />
                <span className="mb-inter" style={{ width: `${x.inter}%` }} />
              </div>
              <span className="tiny muted" style={{ width: 92, textAlign: "right" }}>{Math.round(x.posts)}% · {Math.round(x.inter)}%</span>
            </div>
          ))}
          <span className="tiny muted"><span className="key k1" /> publicações <span className="key k2" /> interações</span>
        </div>
      </div>
      <div className="grid g2" style={{ alignItems: "start", gap: 16 }}>
        <div className="col" style={{ gap: 6 }}>
          <span className="lbl">O que resultou</span>
          <ul className="done-list plain">
            {top.map((p: Post) => {
              const inner = <><span className="ellipsis" style={{ flex: 1 }}>{p.title || p.caption.slice(0, 60)}</span><span className="tiny muted">{fmt(interactionsOf(p))} interações · {p.format}</span></>;
              return <li key={p.id}>{p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="done-row">{inner}</a> : <Link href={`/publicacao/${p.id}`} className="done-row">{inner}</Link>}</li>;
            })}
          </ul>
          <span className="small muted">{common.length ? `Em comum: ${common.join(", ")}.` : "Sem um padrão claro entre as melhores."}</span>
        </div>
        <div className="col" style={{ gap: 6 }}>
          <span className="lbl">Recomendações</span>
          {recs.length ? <ol className="recs">{recs.slice(0, 3).map((r) => <li key={r}>{r}</li>)}</ol> : <span className="small muted">Sem desvios fortes neste período.</span>}
        </div>
      </div>
    </div>
  );
}

/**
 * Diagnóstico de crescimento no Instagram (método da skill instagram-growth): encontrar a fase que está a travar
 * (alcance, conversão em seguidores, envios e guardados, constância) em vez de dar conselhos soltos.
 * Só com dados públicos: o que não se vê de fora fica marcado como "só com acesso à conta".
 */
export function InstagramDiagnosis({ ig, brand, days }: { ig: Analysis; brand: Brand | null; days: number }) {
  if (!ig.hasData || ig.cur.length === 0) return <Placeholder kind="tiles" note="Aparece com publicações do Instagram com resultados" />;
  const f = ig.followers.now || null;
  const viewsPer = avg(ig.now.views, ig.now.posts), viewsPerB = avg(ig.before.views, ig.before.posts);
  const reach = f && viewsPer ? viewsPer / f * 100 : null;
  const reachB = f && viewsPerB ? viewsPerB / f * 100 : null;
  const conv = ig.followers.growth !== null && ig.now.views ? ig.followers.growth / ig.now.views * 1000 : null;
  const convB = ig.followers.prevGrowth !== null && ig.before.views ? ig.followers.prevGrowth / ig.before.views * 1000 : null;
  const sendsKnown = ig.cur.some((p) => p.shares !== null || p.saves !== null);
  const sends = sendsKnown && ig.now.views ? (num(ig.now.shares) + num(ig.now.saves)) / ig.now.views * 1000 : null;
  const plan = (brand?.channels ?? []).find((c) => c.platform === "Instagram")?.perWeek ?? null;
  const perWeek = ig.now.posts / (days / 7);

  const stages = [
    { k: "Alcance", q: "Chega a quem ainda não segue?", v: reach === null ? "–" : `${pct(reach)} dos seguidores`, sub: "visualizações por publicação", chg: reach !== null && reachB !== null ? reach - reachB : null, fix: "Reels com os primeiros 3 segundos a prender, originais, sem marca de água, num nicho claro.", suffix: " pts" },
    { k: "Conversão", q: "Quem vê, passa a seguir?", v: conv === null ? "–" : `${conv.toLocaleString("pt-PT", { maximumFractionDigits: 1 })} por mil`, sub: "novos seguidores por mil visualizações", chg: conv !== null && convB !== null ? change(conv, convB) : null, fix: "Muitas visualizações e poucos seguidores: o problema é o perfil (bio, destaques, publicações fixadas)." },
    { k: "Envios e guardados", q: "Vale a pena enviar a alguém?", v: sends === null ? "Só com acesso à conta" : `${sends.toLocaleString("pt-PT", { maximumFractionDigits: 1 })} por mil`, sub: "envios e guardados por mil visualizações", chg: null, fix: "Conteúdo útil ou com que as pessoas se identificam, que dá vontade de mandar por mensagem. Carrosséis para guardar." },
    { k: "Constância", q: "O ritmo aguenta?", v: `${perWeek.toLocaleString("pt-PT", { maximumFractionDigits: 1 })} por semana`, sub: plan ? `a estratégia prevê ${plan}` : "publicações no Instagram", chg: change(ig.now.posts, ig.before.posts), fix: "Um ritmo que a equipa aguenta todas as semanas vale mais do que picos. Ver o ritmo semanal na Marca." },
  ];
  const drops = stages.filter((s) => s.chg !== null && s.chg < 0).sort((x, y) => (x.chg ?? 0) - (y.chg ?? 0));
  const weak = plan && perWeek < plan * 0.75 ? "Constância" : drops[0]?.k ?? null;

  return (
    <div className="col" style={{ gap: 12 }}>
      <p className="small" style={{ margin: 0 }}>
        {weak ? <>A fase que mais travou neste período: <b>{weak}</b>.</> : "Nenhuma fase caiu face ao período anterior."} <span className="muted">Indicativo, com dados públicos. Alcance de não seguidores, tempo de visualização e envios só se veem nas estatísticas da conta.</span>
      </p>
      <ol className="stages">
        {stages.map((s) => (
          <li key={s.k} className={s.k === weak ? "weak" : ""}>
            <span className="lbl">{s.k}</span>
            <span className="small muted">{s.q}</span>
            <b className="st-v">{s.v}</b>
            <span className="tiny muted">{s.sub}</span>
            <Trend v={s.chg} suffix={s.suffix} />
            {s.k === weak && <span className="small">{s.fix}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
