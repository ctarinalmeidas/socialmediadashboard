"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Bookmark, ExternalLink, Lightbulb, Map as MapIcon, Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";
import { useTool } from "@/lib/use-tool";
import { isLive } from "@/lib/api-client";
import { uid } from "@/lib/format";
import { scorePosts } from "@/lib/outliers";
import { accountStats, rivalAverage, stratOf, themePoints, QUADRANT, type ThemePoint } from "@/lib/strategy";
import type { Hook, Stance, StratTheme, WhyItWorked } from "@/lib/types";
import { ToolStatus } from "../tool-ui";
import { SaveIdea } from "../save-idea";
import type { IdeaDraft } from "@/lib/idea-bank";
import { NeedData, VsBar, pc, n1, x1, saveStrat, verdict, type StepProps } from "./shared";

const clip = (s: string, n: number) => (s || "").replace(/\s+/g, " ").trim().slice(0, n);

/**
 * A marca ao lado dos concorrentes (Windsor: a mesma régua para todas as contas),
 * o mapa de oportunidades por tema e as publicações fora do normal com "porque funcionou" (Sandcastles).
 * Usado no passo Auditoria, depois da leitura do site e das redes.
 */
export function Competition({ brand, save }: StepProps) {
  const { db } = useStore();
  const stats = useMemo(() => accountStats(db, brand.id), [db, brand.id]);
  const own = stats.find((s) => s.kind === "marca") ?? null;
  const avg = rivalAverage(stats);
  const points = useMemo(() => themePoints(db, brand), [db, brand]);
  return (
    <>
      {stats.length > 1 && (
        <section className="strat-block">
          <div className="strat-block-h"><h3>Comparação com os concorrentes</h3><span className="tiny muted">Interações por mil seguidores permite comparar contas grandes e pequenas.</span></div>
          <div className="grid g2" style={{ gap: 14 }}>
            <VsBar label="Publicações por semana" me={own?.perWeek ?? null} them={avg.perWeek} note={verdict(own?.perWeek ?? null, avg.perWeek)} />
            <VsBar label="Vídeo no total" me={own?.video ?? null} them={avg.video} fmt={pc} note={verdict(own?.video ?? null, avg.video)} />
            <VsBar label="Interações por publicação (mediana)" me={own?.medianInter ?? null} them={avg.medianInter} note={verdict(own?.medianInter ?? null, avg.medianInter)} />
            <VsBar label="Interações por mil seguidores" me={own?.perThousand ?? null} them={avg.perThousand} note={verdict(own?.perThousand ?? null, avg.perThousand)} />
          </div>
          <AccountsTable stats={stats} />
        </section>
      )}
      <OpportunityMap brand={brand} save={save} points={points} />
      <Outliers brand={brand} save={save} />
    </>
  );
}

function AccountsTable({ stats }: { stats: ReturnType<typeof accountStats> }) {
  return (
    <div className="table-scroll">
      <table className="strat-table">
        <thead><tr><th>Conta</th><th>Publicações</th><th>Por semana</th><th>Vídeo</th><th>Mediana de interações</th><th>Por mil seguidores</th><th>Redes</th></tr></thead>
        <tbody>
          {stats.map((s) => (
            <tr key={s.id} className={s.kind === "marca" ? "me" : ""}>
              <td><b>{s.name}</b>{s.kind === "marca" && <span className="chip t-sage" style={{ marginLeft: 6 }}>marca</span>}</td>
              <td>{s.posts || "–"}</td><td>{n1(s.perWeek)}</td><td>{pc(s.video)}</td><td>{n1(s.medianInter)}</td><td>{n1(s.perThousand)}</td>
              <td className="small muted">{Object.entries(s.platforms).map(([k, v]) => `${k} ${v}`).join(" · ") || "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- Mapa de oportunidades ---------------- */

export function OpportunityMap({ brand, save, points, after }: StepProps & { points: ThemePoint[] }) {
  const { db, toast } = useStore();
  const [sel, setSel] = useState<string>("");
  const st = stratOf(brand);
  const accounts = db.competitors.filter((c) => c.brand_id === brand.id);
  const pub = db.competitor_posts.filter((p) => p.brand_id === brand.id);
  const body = () => {
    if (!pub.length) return null;
    const name = new Map(accounts.map((c) => [c.id, `${c.kind === "marca" ? "MARCA" : "concorrente"} ${c.name}`]));
    const posts = pub.slice().sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, 220).map((p) => `${p.id} · ${name.get(p.competitor_id) ?? "?"} · ${p.platform} ${p.media_type} · ${clip(p.caption, 220)}`).join("\n");
    const signals = (brand.signals ?? []).map((s) => `${s.id} · ${clip(s.text, 160)}`).join("\n");
    return { brand, posts, signals };
  };
  const t = useTool<{ themes: StratTheme[] }>("temas", { brandId: brand.id, auto: body, after });
  const apply = (themes: StratTheme[]) => {
    const ids = new Set(pub.map((p) => p.id)), sids = new Set((brand.signals ?? []).map((s) => s.id));
    const clean = themes.map((x) => ({ name: x.name, description: x.description, posts: x.posts.filter((i) => ids.has(i)), signals: (x.signals ?? []).filter((i) => sids.has(i)) })).filter((x) => x.posts.length || x.signals.length);
    saveStrat(brand, save, { themes: clean, themesAt: new Date().toISOString() });
    toast(`${clean.length} temas no mapa.`);
  };
  // Os temas são uma medição, não uma decisão: entram no mapa assim que chegam.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (t.data && (!st.themesAt || (t.at || new Date().toISOString()) > st.themesAt)) apply(t.data.themes); }, [t.data, t.at]);

  const stance = st.stance ?? {};
  const setStance = (name: string, v: Stance) => saveStrat(brand, save, { stance: { ...stance, [name]: stance[name] === v ? "" : v } });
  const maxRiv = Math.max(...points.map((p) => p.rivals), 0.0001);
  const maxMine = Math.max(...points.map((p) => p.mine), 0.0001);
  const yOf = (p: ThemePoint) => { const r = p.response ?? (p.demand ? 1 + Math.min(p.demand, 10) / 10 : 0.5); return Math.max(12, Math.min(84, 100 - (Math.min(r, 3) / 3) * 100)); };
  const cur = points.find((p) => p.theme.name === sel) ?? null;

  return (
    <section className="strat-block" aria-labelledby="mapa-h">
      <div className="strat-block-h">
        <h3 id="mapa-h"><MapIcon size={16} aria-hidden /> Temas: onde há espaço para a marca</h3>
        <span className="tiny muted">Cada círculo é um tema. Altura: resposta do público. Para a direita: quanto os concorrentes já fazem. Tamanho: quanto a marca já publicou.</span>
      </div>
      <ToolStatus t={t} busyText="A agrupar as publicações em temas." />
      {!points.length ? (
        t.busy ? null : <NeedData text={pub.length ? "Os temas aparecem aqui assim que a análise termina." : "Sem publicações públicas para agrupar."} href={pub.length ? undefined : "/concorrentes"} />
      ) : (
        <div className="opp-wrap">
          <div className="opp-map" role="group" aria-label="Mapa de oportunidades">
            <div className="q q1">Oportunidade</div><div className="q q2">Disputado</div><div className="q q3">Ignorar por agora</div><div className="q q4">Evitar</div>
            <span className="axis-x">Quanto os concorrentes já fazem →</span>
            <span className="axis-y">Resposta do público →</span>
            {points.map((p) => {
              const size = 26 + (p.mine / maxMine) * 44;
              const s = stance[p.theme.name];
              return (
                <button key={p.theme.name} className={`bubble ${s ? `st-${s}` : ""} ${sel === p.theme.name ? "on" : ""}`} aria-pressed={sel === p.theme.name}
                  style={{ left: `calc(${18 + (p.rivals / maxRiv) * 66}% - ${size / 2}px)`, top: `calc(${yOf(p)}% - ${size / 2}px)`, width: size, height: size }}
                  onClick={() => setSel(sel === p.theme.name ? "" : p.theme.name)}
                  aria-label={`${p.theme.name}: ${QUADRANT[p.quadrant].label}`}>
                  <span className="b-label">{p.theme.name}</span>
                </button>
              );
            })}
          </div>
          <aside className="opp-side">
            {cur ? (
              <div className="col" style={{ gap: 10 }}>
                <div className="row" style={{ gap: 8 }}><h4 style={{ margin: 0 }}>{cur.theme.name}</h4><span className={`chip ${QUADRANT[cur.quadrant].tone}`}>{QUADRANT[cur.quadrant].label}</span></div>
                <p className="small" style={{ margin: 0 }}>{cur.theme.description}</p>
                <p className="small muted" style={{ margin: 0 }}>{QUADRANT[cur.quadrant].advice}</p>
                <VsBar label="Peso no que se publica" me={cur.mine} them={cur.rivals} fmt={pc} />
                <VsBar label="Resposta (vezes a mediana da conta)" me={cur.mineResponse} them={cur.rivalsResponse} fmt={x1} />
                <div className="small">{cur.demand ? <><b>{cur.demand}</b> sinais do público pedem este tema.</> : <span className="muted">Sem sinais do público ligados.</span>}</div>
                <div className="small muted">{cur.count} publicações no tema.</div>
                <div className="seg-btns" role="group" aria-label="O que fazer com este tema">
                  {(["atacar", "defender", "evitar"] as Stance[]).map((v) => (
                    <button key={v} className={`btn sm ${stance[cur.theme.name] === v ? "primary" : ""}`} aria-pressed={stance[cur.theme.name] === v} onClick={() => setStance(cur.theme.name, v)}>
                      {v === "atacar" ? "Atacar" : v === "defender" ? "Defender" : "Evitar"}
                    </button>
                  ))}
                </div>
                <ThemeExamples ids={cur.theme.posts} />
              </div>
            ) : (
              <div className="col" style={{ gap: 8 }}>
                <span className="small muted">Clica num círculo para ver o tema, comparar a marca com os concorrentes e decidir: atacar, defender ou evitar.</span>
                {Object.entries(stance).filter(([, v]) => v).length > 0 && (
                  <div className="col" style={{ gap: 6 }}>
                    <b className="small">Decidido</b>
                    {Object.entries(stance).filter(([, v]) => v).map(([k, v]) => <span key={k} className={`chip ${v === "atacar" ? "t-sage" : v === "defender" ? "t-sky" : "t-rose"}`}>{v === "atacar" ? "Atacar" : v === "defender" ? "Defender" : "Evitar"}: {k}</span>)}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}

function ThemeExamples({ ids }: { ids: string[] }) {
  const { db } = useStore();
  const scored = useMemo(() => new Map(scorePosts(db.competitor_posts).map((s) => [s.post.id, s])), [db.competitor_posts]);
  const acc = new Map(db.competitors.map((c) => [c.id, c.name]));
  const list = ids.map((i) => scored.get(i)).filter(Boolean).sort((a, b) => b!.ratio - a!.ratio).slice(0, 3);
  if (!list.length) return null;
  return (
    <div className="col" style={{ gap: 6 }}>
      <b className="small">Melhores do tema</b>
      {list.map((s) => (
        <a key={s!.post.id} href={s!.post.url} target="_blank" rel="noreferrer" className="mini-post">
          <span className="tiny muted">{acc.get(s!.post.competitor_id)} · {s!.post.media_type} · {x1(s!.ratio || null)}</span>
          <span className="small">{clip(s!.post.caption, 90) || "(sem legenda)"}</span>
          <ExternalLink size={12} aria-hidden />
        </a>
      ))}
    </div>
  );
}

/* ---------------- Fora do normal: porque funcionou ---------------- */

function Outliers({ brand, save }: StepProps) {
  const { db, toast } = useStore();
  const t = useTool<{ items: (WhyItWorked & { id: string })[] }>("porque");
  const st = stratOf(brand);
  const why = st.why ?? {};
  const acc = new Map(db.competitors.filter((c) => c.brand_id === brand.id).map((c) => [c.id, c]));
  const [who, setWho] = useState<"todos" | "marca" | "concorrente">("todos");
  const list = useMemo(() => scorePosts(db.competitor_posts.filter((p) => p.brand_id === brand.id)).filter((s) => s.ratio >= 2.5).sort((a, b) => b.ratio - a.ratio), [db.competitor_posts, brand.id]);
  const shown = list.filter((s) => who === "todos" || acc.get(s.post.competitor_id)?.kind === who).slice(0, 9);
  const missing = shown.filter((s) => !why[s.post.id]);

  const explain = () => t.run({ brand, posts: missing.map((s) => `${s.post.id} · ${acc.get(s.post.competitor_id)?.name ?? "?"} · ${s.post.platform} ${s.post.media_type} · ${s.ratio.toFixed(1)}× · ${clip(s.post.caption, 600)}`).join("\n") });
  // Publicações novas fora do normal são explicadas sozinhas (uma vez por sessão para o mesmo conjunto).
  const missKey = missing.map((s) => s.post.id).join(",");
  useEffect(() => {
    if (!missKey || t.busy || !isLive) return;
    const flag = `smd-porque-${brand.id}-${missKey}`;
    if (sessionStorage.getItem(flag)) return;
    sessionStorage.setItem(flag, "1");
    explain();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missKey]);
  useEffect(() => {
    if (!t.data) return;
    const ok = new Set(list.map((s) => s.post.id));
    const next = { ...why };
    for (const i of t.data.items) if (ok.has(i.id)) next[i.id] = { hook: i.hook, pattern: i.pattern, tags: i.tags, replicate: i.replicate };
    saveStrat(brand, save, { why: next });
    t.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.data]);

  const keepHook = (postId: string, w: WhyItWorked, source: string) => {
    const hooks = st.hooks ?? [];
    if (hooks.some((h) => h.post_id === postId)) return toast("Esse gancho já está guardado.");
    const h: Hook = { id: uid("hk"), text: w.hook, pattern: w.pattern, source, post_id: postId, created_at: new Date().toISOString() };
    saveStrat(brand, save, { hooks: [h, ...hooks] });
    toast("Gancho guardado. Aparece no assistente de copy.");
  };
  const ideaOf = (s: (typeof list)[number], w?: WhyItWorked): IdeaDraft => {
    const c = acc.get(s.post.competitor_id);
    return {
      title: w?.replicate ? clip(w.replicate, 90) : `Versão própria: ${clip(s.post.caption, 70) || c?.name || "publicação"}`, page: "Estratégia", section: "Publicações muito acima do normal", href: "/estrategia?passo=auditoria",
      why: `${c?.name ?? "Publicação"}: ${x1(s.ratio)} a mediana da conta. ${w ? `Padrão: ${w.pattern}. Gancho original: "${w.hook}"` : clip(s.post.caption, 300)}`,
      url: s.post.url, format: /video|reel|clip/i.test(s.post.media_type) ? "Reel" : s.post.media_type === "Sidecar" ? "Carrossel" : "Post",
    };
  };

  return (
    <section className="strat-block" aria-labelledby="fora-h">
      <div className="strat-block-h">
        <h3 id="fora-h"><Lightbulb size={16} aria-hidden /> Publicações muito acima do normal, e porquê</h3>
        <span className="tiny muted">Publicações com pelo menos 2,5 vezes a mediana da própria conta.</span>
        <span className="spacer" />
        <div className="seg-btns" role="group" aria-label="Filtrar contas">
          {(["todos", "marca", "concorrente"] as const).map((v) => <button key={v} className={`btn sm ${who === v ? "primary" : ""}`} aria-pressed={who === v} onClick={() => setWho(v)}>{v === "todos" ? "Todas" : v === "marca" ? "Marca" : "Concorrentes"}</button>)}
        </div>
      </div>
      <ToolStatus t={t} busyText="A ler as publicações." />
      {!shown.length ? <NeedData text="Ainda não há publicações fora do normal. Aparecem quando houver pelo menos 6 publicações recolhidas por conta." /> : (
        <div className="outlier-grid">
          {shown.map((s) => {
            const c = acc.get(s.post.competitor_id);
            const w = why[s.post.id];
            const saved = (st.hooks ?? []).some((h) => h.post_id === s.post.id);
            return (
              <article key={s.post.id} className="outlier">
                <div className="row" style={{ gap: 6 }}><b className="small">{c?.name}</b><span className="tiny muted">{s.post.platform} · {s.post.media_type} · {s.post.posted_at.slice(0, 10)}</span><span className="spacer" /><span className="chip t-peach">{x1(s.ratio)}</span></div>
                <p className="small" style={{ margin: 0 }}>{w ? <>&ldquo;{w.hook}&rdquo;</> : clip(s.post.caption, 140) || "(sem legenda)"}</p>
                {w && (
                  <>
                    <div className="row wrap" style={{ gap: 4 }}><span className="chip t-sky">{w.pattern}</span>{w.tags.map((g) => <span key={g} className="chip">{g}</span>)}</div>
                    <p className="tiny" style={{ margin: 0 }}><b>Para a marca:</b> {w.replicate}</p>
                  </>
                )}
                <div className="row wrap" style={{ gap: 6, marginTop: "auto" }}>
                  
                  {w && <button className="btn sm" onClick={() => keepHook(s.post.id, w, c?.name ?? "")} disabled={saved}><Bookmark /> {saved ? "Guardado" : "Guardar gancho"}</button>}
                  {s.post.url && <a className="btn ghost sm icon-btn" href={s.post.url} target="_blank" rel="noreferrer" aria-label="Abrir a publicação"><ExternalLink /></a>}
                  <span className="spacer" />
                  <SaveIdea brand={brand} draft={ideaOf(s, w)} />
                </div>
              </article>
            );
          })}
        </div>
      )}
      {(st.hooks ?? []).length > 0 && <p className="tiny muted" style={{ margin: 0 }}>{(st.hooks ?? []).length} {(st.hooks ?? []).length === 1 ? "gancho guardado" : "ganchos guardados"}. <Link href="/calendario" className="linklike">Usá-los numa legenda</Link></p>}
    </section>
  );
}
