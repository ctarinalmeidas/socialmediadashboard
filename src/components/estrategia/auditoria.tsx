"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ExternalLink, Globe, Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";
import { savedTool, useTool } from "@/lib/use-tool";
import { isLive, LIVE_HINT, postApi } from "@/lib/api-client";
import { findAndTrackRivals, RIVALS_RULE } from "@/lib/rivals-client";
import { uid } from "@/lib/format";
import { scorePosts } from "@/lib/outliers";
import { accountStats, stratOf } from "@/lib/strategy";
import { COUNTRIES } from "@/lib/constants";
import type { Audit, AuditAreaId, AuditChange, BrandLinks, StrategyState } from "@/lib/types";
import { PlatformIcon } from "../platform-icon";
import { ToolStatus } from "../tool-ui";
import { Competition, OpportunityMap } from "./diagnostico";
import { Publico } from "./publico";
import { Voz } from "./voz";
import { Pilares } from "./pilares";
import { isRival } from "@/lib/handles";
import { fetchBrandAssets } from "../brand-assets";
import { refreshKeywords } from "@/lib/use-keywords";
import { refreshProducts } from "@/lib/use-products";
import Link from "next/link";
import { NeedData, Quote, Score, found, sourceLabel, n1, saveStrat, x1, type StepId, type StepProps } from "./shared";

const clip = (s: string, n: number) => (s || "").replace(/\s+/g, " ").trim().slice(0, n);

const LINKS: { key: keyof BrandLinks; label: string; icon: string }[] = [
  { key: "site", label: "Site", icon: "" },
  { key: "instagram", label: "Instagram", icon: "Instagram" },
  { key: "tiktok", label: "TikTok", icon: "TikTok" },
  { key: "facebook", label: "Facebook", icon: "Facebook" },
  { key: "x", label: "X (Twitter)", icon: "X" },
  { key: "linkedin", label: "LinkedIn", icon: "LinkedIn" },
  { key: "youtube", label: "YouTube", icon: "YouTube" },
];

export const AREAS: Record<AuditAreaId, { label: string; step: StepId; stepLabel: string }> = {
  perfil: { label: "Perfil e biografia", step: "objetivos", stepLabel: "Objetivos e metas" },
  voz: { label: "Tom de voz", step: "voz", stepLabel: "Tom de voz" },
  publico: { label: "Público-alvo", step: "publico", stepLabel: "Público-alvo" },
  pilares: { label: "Pilares de conteúdo", step: "pilares", stepLabel: "Pilares de conteúdo" },
  formatos: { label: "Formatos e canais", step: "pilares", stepLabel: "Pilares de conteúdo" },
  conversao: { label: "Conversão", step: "objetivos", stepLabel: "Objetivos e metas" },
};
const LEVEL = { baixo: 1, medio: 2, alto: 3 } as const;
const quadrant = (c: AuditChange) => (LEVEL[c.impact] >= 2 && LEVEL[c.effort] <= 1 ? "Ganho rápido" : LEVEL[c.impact] >= 2 ? "Projeto" : LEVEL[c.effort] <= 1 ? "Se houver tempo" : "Não compensa");

type Out = Omit<Audit, "changes"> & { changes: Omit<AuditChange, "id">[]; _site?: string; _sources?: NonNullable<StrategyState["readLog"]> };

/**
 * 1 Auditoria: colam-se os links (site e redes), o painel recolhe as publicações públicas
 * e o Claude lê o site. Sai uma nota por área com o que funciona e o que não funciona,
 * as citações reais que o mostram e as mudanças a fazer, que se aceitam uma a uma.
 */
export function Auditoria({ brand, save, go }: StepProps) {
  const { db, upsert, toast } = useStore();
  const st = stratOf(brand);
  const audit = st.audit;
  const t = useTool<Out>("auditoria");
  const [area, setArea] = useState<AuditAreaId | "">("");

  const own = db.competitors.find((c) => c.brand_id === brand.id && c.kind === "marca");
  const rivals = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c));
  const scored = useMemo(() => scorePosts(db.competitor_posts.filter((p) => p.brand_id === brand.id)), [db.competitor_posts, brand.id]);
  const mine = scored.filter((s) => s.post.competitor_id === own?.id);
  const byNet = mine.reduce<Record<string, number>>((a, s) => ({ ...a, [s.post.platform]: (a[s.post.platform] ?? 0) + 1 }), {});
  const intel = db.brand_intel.filter((i) => i.brand_id === brand.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const links = LINKS.map((l) => brand.links[l.key]).filter(Boolean) as string[];
  const hay = useMemo(() => mine.map((s) => s.post.caption).join("\n") + "\n" + (intel?.summary ?? ""), [mine, intel]);

  const setLink = (k: keyof BrandLinks, v: string) => { if (v !== (brand.links[k] ?? "")) save({ ...brand, links: { ...brand.links, [k]: v || undefined } }); };



  const personas = (brand.personas ?? []).filter((p) => p.name);
  const goals = db.goals.filter((g) => g.brand_id === brand.id);
  const existing = [
    brand.pillars.length >= 2 && `Pilares: ${brand.pillars.join(", ")}`,
    personas.length > 0 && `Público: ${personas.map((p) => p.name).join(", ")}`,
    ((st.traits ?? []).length > 0 || (brand.voice_traits ?? []).length > 0) && `Voz: ${(st.traits ?? brand.voice_traits ?? []).map((x) => x.trait).join(", ")}`,
    (brand.channels ?? []).some((c) => c.role === "foco") && `Redes: ${(brand.channels ?? []).filter((c) => c.role !== "fora").map((c) => `${c.platform} ${c.role}`).join(", ")}`,
    goals.length > 0 && `Objetivos: ${goals.map((g) => g.name).join(", ")}`,
  ].filter(Boolean) as string[];

  const run = () => {
    const stats = accountStats(db, brand.id);
    return t.run({
      brand,
      current: existing.join("\n"),
      links: LINKS.filter((l) => brand.links[l.key]).map((l) => `${l.label}: ${brand.links[l.key]}`).join("\n"),
      site: intel?.summary ?? "",
      accounts: stats.map((s) => `${s.kind === "marca" ? "MARCA" : "concorrente"} ${s.name}: ${s.followers ?? "?"} seguidores · ${n1(s.perWeek)} por semana · ${Math.round((s.video ?? 0) * 100)}% vídeo · mediana ${n1(s.medianInter)} interações · ${n1(s.perThousand)} por mil seguidores`).join("\n"),
      posts: mine.slice().sort((a, b) => b.post.posted_at.localeCompare(a.post.posted_at)).slice(0, 60)
        .map((s) => `${s.post.id} · ${s.post.posted_at.slice(0, 10)} · ${s.post.platform} ${s.post.media_type} · ${s.total} · ${s.ratio ? s.ratio.toFixed(1) + "×" : "?"} · ${clip(s.post.caption, 260)}`).join("\n"),
      signals: (brand.signals ?? []).slice(0, 40).map((s) => `- ${s.kind}: "${clip(s.text, 160)}" (${s.source})`).join("\n"),
    });
  };

  useEffect(() => {
    if (!t.data) return;
    const d = t.data;
    const ids = new Set(mine.map((s) => s.post.id));
    const clean: Audit = {
      ...d,
      areas: (d.areas ?? []).map((a) => ({ ...a, score: Math.max(1, Math.min(5, Math.round(a.score))) })),
      voiceSite: (d.voiceSite ?? []).length === 4 ? d.voiceSite : [],
      voicePosts: (d.voicePosts ?? []).length === 4 ? d.voicePosts : [],
      pillars: (d.pillars ?? []).map((p) => ({ ...p, posts: p.posts.filter((i) => ids.has(i)) })),
      changes: (d.changes ?? []).map((c) => ({ ...c, id: uid("ch") })),
    };
    delete (clean as Partial<Out>)._site;
    delete (clean as Partial<Out>)._sources;
    const history = st.audit && st.auditAt ? [{ at: st.auditAt, scores: st.audit.areas.map((x) => ({ area: x.area, score: x.score })) }, ...(st.auditHistory ?? [])].slice(0, 24) : st.auditHistory;
    saveStrat(brand, save, { audit: clean, auditAt: new Date().toISOString(), changes: {}, auditSkip: false, auditHistory: history, ...(d._sources ? { readLog: d._sources.slice(0, 40) } : {}) });
    if (d._site) upsert("brand_intel", { id: uid("i_"), brand_id: brand.id, sources: d.sources ?? [], summary: d._site, proposal: {}, created_at: new Date().toISOString() });
    t.reset();
    toast("Auditoria pronta.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.data]);

  // Auditoria completa: corre sozinha quando a marca é criada (?auto=1) e reúne tudo de uma vez:
  // concorrentes, publicações (marca e concorrentes), imagens, comentários, diagnóstico, temas,
  // público, tom de voz, pilares, tendências e a ficha proposta. Cada etapa da Estratégia abre já com o resultado.
  type AutoStep = "produtos" | "palavras" | "concorrentes" | "posts" | "imagens" | "comentarios" | "auditoria" | "ficha" | "temas" | "publico" | "voz" | "pilares" | "tendencias";
  const AUTO_STEPS: [AutoStep, string][] = [
    ["produtos", "Produtos e serviços, com a página de cada um"],
    ["palavras", "Site completo (sobre, história, produtos) e palavras-chave do nicho"],
    ["concorrentes", "Concorrentes diretos no mesmo país, com as palavras-chave em comum"],
    ["posts", "Publicações públicas da marca e dos concorrentes (Instagram e Facebook)"],
    ["imagens", "Logótipo, ícone, favicon e imagens"],
    ["comentarios", "Comentários das últimas publicações"],
    ["auditoria", "Diagnóstico por área"],
    ["ficha", "Ficha da marca proposta"],
    ["temas", "Temas e espaço livre face aos concorrentes"],
    ["publico", "Público-alvo"],
    ["voz", "Tom de voz"],
    ["pilares", "Pilares de conteúdo"],
    ["tendencias", "Tendências e perguntas do público"],
  ];
  const TOOL_PHASES: AutoStep[] = ["temas", "publico", "voz", "pilares"];
  const [deep, setDeep] = useState<{ start: string; phase: AutoStep | "" } | null>(null);
  const [prog, setProg] = useState<Partial<Record<AutoStep, "on" | "ok" | "erro">>>({});
  const mark = (k: AutoStep, v: "on" | "ok" | "erro") => setProg((p) => ({ ...p, [k]: v }));
  // A recolha dos produtos demora minutos: guarda-se sempre sobre a marca mais recente.
  const latest = useRef(brand);
  latest.current = brand;
  const startDeep = async () => {
    if (!isLive) { toast(LIVE_HINT); return; }
    const start = new Date().toISOString();
    setProg({});
    setDeep({ start, phase: "produtos" });
    // 0. Produtos e serviços: a base das palavras-chave e de tudo o que se propõe a seguir.
    mark("produtos", "on");
    let brandP = brand;
    if (brand.links.site) brandP = await refreshProducts(() => latest.current, save, "tudo").then((r) => { mark("produtos", "ok"); return r.brand; }, () => { mark("produtos", "erro"); return brand; });
    else mark("produtos", "ok");
    setDeep({ start, phase: "palavras" });
    // Palavras-chave específicas do nicho (site e redes da marca + procura no Google): base dos concorrentes e das tendências.
    mark("palavras", "on");
    const brandK = await refreshKeywords(brandP, save).then((b) => { mark("palavras", "ok"); return b; }, () => { mark("palavras", "erro"); return brandP; });
    setDeep({ start, phase: "concorrentes" });
    // 1. Concorrentes (quando ainda não há nenhum com redes para comparar): os propostos passam a ser acompanhados e podem ser retirados em Concorrentes.
    // Os que já existem ficam; só se juntam contas novas.
    mark("concorrentes", "on");
    // Procura nas redes: sugeridas pelo Instagram, pesquisa do Instagram, Google e Meta Ad Library, cada conta confirmada.
    // Acrescenta até haver 6 concorrentes com redes; os retirados pela equipa não voltam.
    // Auditoria repetida (por exemplo em testes): com 3 ou mais concorrentes com redes encontrados há menos de 3 dias,
    // não se volta a procurar, para poupar o crédito do Apify (a procura é a recolha mais cara, cerca de 0,60 USD).
    const recent = !!st.rivalsAt && Date.now() - Date.parse(st.rivalsAt) < 3 * 86400000
      && (st.rivalsRule ?? 0) >= RIVALS_RULE && db.competitors.filter((c) => c.brand_id === brand.id && isRival(c)).length >= 3;
    try {
      if (!recent) {
        await findAndTrackRivals(brandK, db.competitors, upsert, st.rivalsRemoved ?? []);
        saveStrat(brandK, save, { rivalsAt: new Date().toISOString(), rivalsRule: RIVALS_RULE });
      }
      mark("concorrentes", "ok");
    } catch { mark("concorrentes", "erro"); }
    // 2. Publicações em profundidade (até 50 por conta no Instagram, 30 no Facebook da marca).
    mark("posts", "on");
    try { await postApi("/api/competitors/sync", { brand_id: brand.id, deep: true }); mark("posts", "ok"); } catch { mark("posts", "erro"); }
    // 3. Imagens e comentários em paralelo.
    mark("imagens", "on"); mark("comentarios", "on");
    await Promise.all([
      fetchBrandAssets(brand, upsert).then(() => mark("imagens", "ok"), () => mark("imagens", "erro")),
      postApi<{ comments: unknown[] }>("/api/comments", { brand_id: brand.id }).then((r) => {
        upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "comments", data: r as unknown as never, sources: [], created_at: new Date().toISOString() });
        mark("comentarios", "ok");
      }, () => mark("comentarios", "erro")),
    ]);
    setDeep({ start, phase: "auditoria" });
  };
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get("auto") === "1") { const u = new URL(location.href); u.searchParams.delete("auto"); history.replaceState(null, "", u); }
    if (audit || st.auditSkip || !links.length || !isLive) return;
    // marca com estratégia já feita: a pessoa escolhe entre auditar contra ela ou dispensar
    if (q.get("auto") !== "1" && existing.length > 0) return;
    // sem auditoria ainda: corre sozinha (uma vez por sessão, para não repetir se falhar a meio)
    const k = `deep-auto-${brand.id}`;
    if (q.get("auto") !== "1" && sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    void startDeep();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 4. Diagnóstico e 5. ficha proposta (depois do diagnóstico, que guarda a leitura do site).
  useEffect(() => {
    if (deep?.phase !== "auditoria" || prog.auditoria) return;
    mark("auditoria", "on");
    void run().then((r) => {
      mark("auditoria", r ? "ok" : "erro");
      mark("ficha", "on");
      return postApi<{ summary: string; proposal: Record<string, string>; sources: string[] }>("/api/intel", { brand, urls: links })
        .then((d) => { upsert("brand_intel", { id: uid("i_"), brand_id: brand.id, sources: d.sources, summary: d.summary, proposal: d.proposal, created_at: new Date().toISOString() }); mark("ficha", "ok"); }, () => mark("ficha", "erro"));
    }).finally(() => setDeep((x) => (x ? { ...x, phase: "temas" } : x)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deep?.phase]);
  // 6. Temas, público, voz e pilares: cada um corre escondido, um de cada vez, e fica guardado.
  const TOOL_NAME: Partial<Record<AutoStep, string>> = { temas: "temas", publico: "publico", voz: "voz", pilares: "pilares" };
  const phaseTool = deep && TOOL_NAME[deep.phase as AutoStep];
  const phaseDone = phaseTool ? (savedTool(db.insights, brand.id, phaseTool)?.at ?? "") > deep!.start : false;
  const nextPhase = (k: AutoStep) => { const i = AUTO_STEPS.findIndex(([x]) => x === k); return AUTO_STEPS[i + 1]?.[0] ?? ""; };
  useEffect(() => {
    if (!deep || !TOOL_PHASES.includes(deep.phase as AutoStep)) return;
    const k = deep.phase as AutoStep;
    if (phaseDone) { mark(k, "ok"); setDeep({ ...deep, phase: nextPhase(k) }); return; }
    mark(k, "on");
    const timer = setTimeout(() => { mark(k, "erro"); setDeep((x) => (x && x.phase === k ? { ...x, phase: nextPhase(k) } : x)); }, 200000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deep?.phase, phaseDone]);
  // 7. Tendências do Google e perguntas do público.
  useEffect(() => {
    if (deep?.phase !== "tendencias") return;
    mark("tendencias", "on");
    postApi("/api/trends", { brand })
      .then((r) => { upsert("insights", { id: uid("in_"), brand_id: brand.id, kind: "trends", data: r as never, sources: [], created_at: new Date().toISOString() }); mark("tendencias", "ok"); }, () => mark("tendencias", "erro"))
      .finally(() => setDeep((x) => (x ? { ...x, phase: "" } : x)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deep?.phase]);
  const autoOn = Object.keys(prog).length > 0 && AUTO_STEPS.some(([k]) => prog[k] !== "ok" && prog[k] !== "erro");
  const doneN = AUTO_STEPS.filter(([k]) => prog[k] === "ok" || prog[k] === "erro").length;

  const decide = (id: string, v: "aceite" | "depois" | "feito") => {
    const cur = st.changes ?? {};
    saveStrat(brand, save, { changes: { ...cur, [id]: cur[id] === v ? undefined! : v } });
  };

  // O que funciona e o que não funciona, só com os números reais da conta.
  const ranked = mine.filter((s) => s.ratio > 0).sort((a, b) => b.ratio - a.ratio);
  const top = ranked.slice(0, 3), bottom = ranked.length >= 6 ? ranked.slice(-3).reverse() : [];
  const sel = audit?.areas.find((a) => a.area === area);

  return (
    <div className="col" style={{ gap: 18 }}>
      {Object.keys(prog).length > 0 && (
        <section className="strat-block auto-audit" role="status" aria-live="polite">
          <div className="strat-block-h"><h3>{autoOn ? "Auditoria completa em curso" : "Auditoria completa concluída"}</h3><span className="tiny muted">{doneN} de {AUTO_STEPS.length}{autoOn ? ". Demora alguns minutos; pode continuar noutra página desde que este separador fique aberto." : ""}</span><span className="spacer" />{prog.ficha === "ok" && <Link className="btn sm" href="/marca#proposta">Rever a ficha proposta</Link>}</div>
          <div className="deep-bar" aria-hidden><i style={{ width: `${(doneN / AUTO_STEPS.length) * 100}%` }} /></div>
          <ol className="auto-steps">
            {AUTO_STEPS.map(([k, label]) => <li key={k} className={prog[k] === "ok" ? "ok" : prog[k] === "on" ? "on" : prog[k] === "erro" ? "err" : ""}>{label}{prog[k] === "erro" ? ": não foi possível concluir" : ""}</li>)}
          </ol>
          {deep && TOOL_PHASES.includes(deep.phase as AutoStep) && (
            <div hidden>
              {deep.phase === "temas" && <OpportunityMap brand={brand} save={save} points={[]} after={deep.start} />}
              {deep.phase === "publico" && <Publico brand={brand} save={save} after={deep.start} />}
              {deep.phase === "voz" && <Voz brand={brand} save={save} after={deep.start} />}
              {deep.phase === "pilares" && <Pilares brand={brand} save={save} after={deep.start} />}
            </div>
          )}
        </section>
      )}
      {!audit && !st.auditSkip && existing.length > 0 && (
        <section className="strat-block has-strat">
          <div className="strat-block-h"><h3>Esta marca já tem estratégia</h3><span className="tiny muted">A auditoria é opcional. Feita agora, compara o que já está decidido com o que a marca realmente publica.</span></div>
          <ul className="exists">{existing.map((e) => <li key={e} className="small">{e}</li>)}</ul>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn primary" onClick={() => void startDeep()} disabled={autoOn || !links.length}><Sparkles /> Auditar contra o que já existe</button>
            <button className="btn" onClick={() => { saveStrat(brand, save, { auditSkip: true }); go?.("publico"); }}>Dispensar a auditoria</button>
          </div>
          {!links.length && <span className="tiny muted">Para auditar, junta primeiro os links em baixo.</span>}
        </section>
      )}

      <details className="strat-block audit-in" open={!audit || undefined}>
        <summary className="strat-block-h"><h3>Links da marca</h3><span className="tiny muted">{audit ? `Auditoria de ${(st.auditAt ?? "").slice(0, 10)}. Abre para mudar os links ou refazer.` : "Só links públicos. Não é preciso entrar nas contas."}</span></summary>
        <div className="link-grid">
          {LINKS.map((l) => (
            <label key={l.key} className="link-field">
              <span className="link-ic">{l.icon ? <PlatformIcon name={l.icon} size={14} /> : <Globe size={14} />}</span>
              <input className="input" defaultValue={brand.links[l.key] ?? ""} key={brand.id + l.key} placeholder={`${l.label} (https://…)`} aria-label={l.label}
                onBlur={(e) => setLink(l.key, e.target.value.trim())} />
            </label>
          ))}
          <label className="link-field">
            <span className="link-ic tiny">País</span>
            <select className="input" value={brand.country || "PT"} onChange={(e) => save({ ...brand, country: e.target.value })} aria-label="País do mercado">
              {COUNTRIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
            </select>
          </label>
        </div>

        <ol className="audit-sources">
          <li className={intel ? "ok" : ""}>
            <span className="src-n">{intel ? <Check size={13} aria-hidden /> : 1}</span>
            <span className="col"><b className="small">Site e bio</b><span className="tiny muted">{intel ? `Lido a ${intel.created_at.slice(0, 10)}` : brand.links.site ? "Lido ao fazer a auditoria" : "Falta o link do site"}</span></span>
          </li>
          <li className={mine.length ? "ok" : ""}>
            <span className="src-n">{mine.length ? <Check size={13} aria-hidden /> : 2}</span>
            <span className="col"><b className="small">Publicações da marca</b><span className="tiny muted">{mine.length ? `${mine.length} recolhidas · ${Object.entries(byNet).map(([k, v]) => `${k} ${v}`).join(", ")} · atualizadas todas as manhãs` : "Recolhidas na auditoria completa"}</span></span>
          </li>
          <li className={rivals.length ? "ok" : ""}>
            <span className="src-n">{rivals.length ? <Check size={13} aria-hidden /> : 3}</span>
            <span className="col"><b className="small">Concorrentes</b><span className="tiny muted">{rivals.length ? `${rivals.length} ${rivals.length === 1 ? "conta" : "contas"}` : "Opcional: dá a comparação"}</span></span>
            <a className="btn ghost sm" href="/concorrentes">{rivals.length ? "Gerir concorrentes" : "Adicionar concorrentes"}</a>
          </li>
        </ol>
        <ReadLogList log={st.readLog} />
        <div className="row" style={{ gap: 10 }}>
          <span className="tiny muted">{st.auditAt ? `Auditoria completa feita a ${st.auditAt.slice(0, 10)}. Os dados atualizam-se todas as manhãs.` : links.length ? "A auditoria completa corre sozinha." : "Junte o site e as redes na ficha da marca para a auditoria correr."}</span>
        </div>
      </details>
      <ToolStatus t={t} busyText="A ler o site e as publicações. Demora um a dois minutos." />

      {!audit && !t.busy && !existing.length && <NeedData text="Sem auditoria. Com os links da marca, a auditoria dá uma nota por área (perfil, voz, público, pilares, formatos, conversão), com o que funciona, o que não funciona e o que mudar." />}

      {audit && st.auditAt && (() => {
        const newer = mine.filter((x) => x.post.posted_at > st.auditAt!).length;
        const prev = st.auditHistory?.[0];
        const avg = (l: { score: number }[]) => l.reduce((a, x) => a + x.score, 0) / Math.max(l.length, 1);
        return (
          <div className="freshness" role="status">
            <span>Auditoria de {new Date(st.auditAt).toLocaleDateString("pt-PT")}.{" "}
              {newer ? `Desde então entraram ${newer} ${newer === 1 ? "publicação nova" : "publicações novas"} (atualizadas todas as manhãs); os números abaixo já as incluem, as notas ainda não.` : "Sem publicações novas desde então."}
              {prev ? ` Média anterior (${new Date(prev.at).toLocaleDateString("pt-PT")}): ${avg(prev.scores).toFixed(1).replace(".", ",")}; agora: ${avg(audit.areas).toFixed(1).replace(".", ",")}.` : ""}
            </span>
            <span className="spacer" />
            
          </div>
        );
      })()}
      {audit && (
        <>
          <section className="strat-block">
            <div className="audit-head">
              <div className="col" style={{ gap: 6 }}>
                <span className="cmp-h">Como a marca se apresenta hoje</span>
                <p className="audit-one">{audit.oneLiner}</p>
                {audit.offer.length > 0 && <div className="row wrap" style={{ gap: 4 }}>{audit.offer.map((o) => <span key={o} className="chip">{o}</span>)}</div>}
              </div>
              <div className="audit-total" aria-label="Média das notas">
                <b>{(audit.areas.reduce((a, x) => a + x.score, 0) / Math.max(audit.areas.length, 1)).toFixed(1).replace(".", ",")}</b>
                <span className="tiny muted">média de 5</span>
              </div>
            </div>
            <div className="area-grid" role="group" aria-label="Áreas da auditoria">
              {audit.areas.map((a) => (
                <button key={a.area} className={`area-tile ${area === a.area ? "on" : ""} sc${a.score}`} aria-pressed={area === a.area} onClick={() => setArea(area === a.area ? "" : a.area)}>
                  <span className="row" style={{ gap: 8, width: "100%" }}><b>{AREAS[a.area]?.label ?? a.area}</b><span className="spacer" /><Score n={a.score} label={AREAS[a.area]?.label} /></span>
                  <span className="small">{a.verdict}</span>
                </button>
              ))}
            </div>
            {sel && (
              <div className="area-detail rise">
                <div className="grid g2" style={{ gap: 14 }}>
                  <div className="col" style={{ gap: 6 }}>
                    <span className="cmp-h ok-h">Funciona</span>
                    {sel.works.length ? <ul className="tight">{sel.works.map((w) => <li key={w} className="small">{w}</li>)}</ul> : <span className="tiny faint">Nada a apontar.</span>}
                  </div>
                  <div className="col" style={{ gap: 6 }}>
                    <span className="cmp-h bad-h">Não funciona</span>
                    {sel.fails.length ? <ul className="tight">{sel.fails.map((w) => <li key={w} className="small">{w}</li>)}</ul> : <span className="tiny faint">Nada a apontar.</span>}
                  </div>
                </div>
                {sel.evidence.length > 0 && <div className="col" style={{ gap: 6 }}>{sel.evidence.map((q) => <Quote key={q.text} text={q.text} source={sourceLabel(q.source, mine.map((x) => x.post))} ok={found(q.text, hay)} />)}</div>}
                {go && <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => go(AREAS[sel.area].step)}>Abrir a etapa {AREAS[sel.area].stepLabel} <ArrowRight /></button>}
              </div>
            )}
          </section>

          <section className="strat-block">
            <div className="strat-block-h"><h3>Publicações que resultaram, e as que não</h3><span className="tiny muted">Comparadas com a publicação típica da própria conta (1× = normal).</span></div>
            {!ranked.length ? <NeedData text="Sem publicações com números. Recolhe as publicações da marca." /> : (
              <div className="grid g2" style={{ gap: 14 }}>
                <div className="col" style={{ gap: 6 }}>
                  <span className="cmp-h ok-h">Acima da mediana</span>
                  {top.map((s) => <PostRow key={s.post.id} caption={s.post.caption} meta={`${s.post.platform} · ${s.post.media_type} · ${s.post.posted_at.slice(0, 10)}`} ratio={s.ratio} url={s.post.url} />)}
                </div>
                <div className="col" style={{ gap: 6 }}>
                  <span className="cmp-h bad-h">Abaixo da mediana</span>
                  {bottom.length ? bottom.map((s) => <PostRow key={s.post.id} caption={s.post.caption} meta={`${s.post.platform} · ${s.post.media_type} · ${s.post.posted_at.slice(0, 10)}`} ratio={s.ratio} url={s.post.url} />) : <span className="tiny faint">Precisa de pelo menos 6 publicações.</span>}
                </div>
              </div>
            )}
          </section>

          <ChangesBoard audit={audit} decisions={st.changes ?? {}} decide={decide} go={go} />
        </>
      )}

      {rivals.length > 0 && (
        <details className="strat-block compete">
          <summary className="strat-block-h"><h3>Concorrentes, temas e publicações fora do normal</h3><span className="tiny muted">A marca ao lado de {rivals.length} {rivals.length === 1 ? "concorrente" : "concorrentes"}, os temas onde há espaço e o que resultou muito acima do normal.</span></summary>
          <div className="col" style={{ gap: 6, marginTop: 8 }}><Competition brand={brand} save={save} /></div>
        </details>
      )}
    </div>
  );
}

function PostRow({ caption, meta, ratio, url }: { caption: string; meta: string; ratio: number; url: string }) {
  return (
    <a className="post-row" href={url || undefined} target="_blank" rel="noreferrer">
      <b className="post-ratio">{x1(ratio)}</b>
      <span className="col" style={{ gap: 2, minWidth: 0 }}><span className="small">{clip(caption, 110) || "(sem legenda)"}</span><span className="tiny muted">{meta}</span></span>
      {url && <ExternalLink size={12} aria-hidden />}
    </a>
  );
}

/** Mudanças propostas: impacto vs. esforço; cada uma aceita-se, adia-se ou marca-se como feita. */
function ChangesBoard({ audit, decisions, decide, go }: { audit: Audit; decisions: Record<string, string>; decide: (id: string, v: "aceite" | "depois" | "feito") => void; go?: (s: StepId) => void }) {
  const [only, setOnly] = useState<AuditAreaId | "">("");
  const list = audit.changes.filter((c) => !only || c.area === only)
    .sort((a, b) => LEVEL[b.impact] - LEVEL[a.impact] || LEVEL[a.effort] - LEVEL[b.effort]);
  const counts = { aceite: 0, feito: 0, depois: 0 } as Record<string, number>;
  for (const v of Object.values(decisions)) if (v) counts[v] = (counts[v] ?? 0) + 1;
  return (
    <section className="strat-block">
      <div className="strat-block-h">
        <h3>Mudanças recomendadas</h3>
        <span className="tiny muted">{counts.aceite} aceites · {counts.feito} feitas · {counts.depois} para depois</span>
        <span className="spacer" />
        <div className="seg-btns" role="group" aria-label="Filtrar por área">
          <button className={`btn sm ${!only ? "primary" : ""}`} aria-pressed={!only} onClick={() => setOnly("")}>Todas</button>
          {(Object.keys(AREAS) as AuditAreaId[]).filter((k) => audit.changes.some((c) => c.area === k)).map((k) => (
            <button key={k} className={`btn sm ${only === k ? "primary" : ""}`} aria-pressed={only === k} onClick={() => setOnly(k)}>{AREAS[k].label}</button>
          ))}
        </div>
      </div>
      <div className="change-list">
        {list.map((c) => {
          const d = decisions[c.id];
          return (
            <article key={c.id} className={`change ${d ? `is-${d}` : ""}`}>
              <div className="change-tag">
                <span className={`chip ${quadrant(c) === "Ganho rápido" ? "t-sage" : quadrant(c) === "Projeto" ? "t-sky" : "t-sand"}`}>{quadrant(c)}</span>
                <span className="tiny muted">impacto {c.impact === "medio" ? "médio" : c.impact} · esforço {c.effort === "medio" ? "médio" : c.effort}</span>
              </div>
              <div className="col" style={{ gap: 4, minWidth: 0 }}>
                <b className="small">{c.change}</b>
                <span className="small muted">{c.why}</span>
                <span className="small"><b>Primeiro passo:</b> {c.how}</span>
              </div>
              <div className="change-act">
                <span className="tiny muted">{AREAS[c.area]?.label}</span>
                <div className="seg-btns" role="group" aria-label="Decisão">
                  <button className={`btn sm ${d === "aceite" ? "primary" : ""}`} aria-pressed={d === "aceite"} onClick={() => decide(c.id, "aceite")}>Aceitar</button>
                  <button className={`btn sm ${d === "feito" ? "primary" : ""}`} aria-pressed={d === "feito"} onClick={() => decide(c.id, "feito")}>Feito</button>
                  <button className={`btn sm ${d === "depois" ? "primary" : ""}`} aria-pressed={d === "depois"} onClick={() => decide(c.id, "depois")}>Depois</button>
                </div>
                {d === "aceite" && go && <button className="btn ghost sm" onClick={() => go(AREAS[c.area].step)}>Abrir {AREAS[c.area].stepLabel} <ArrowRight /></button>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}


/* Páginas e pesquisas que a auditoria leu de facto (método do Agent Reach: um bloqueio ou uma página vazia não contam como fonte). */
const READ_LABEL: Record<NonNullable<StrategyState["readLog"]>[number]["status"], string> = {
  lida: "Lida", leitor: "Lida pelo leitor", bloqueada: "Bloqueada", vazia: "Página vazia", falhou: "Não abriu", apify: "Apify",
};
const READ_HELP: Record<string, string> = {
  leitor: "O site recusou a leitura direta; foi lido pelo Jina Reader, gratuito.",
  bloqueada: "Pediu verificação ou início de sessão. Não serviu de fonte.",
  vazia: "Só devolveu o esqueleto da página. Não serviu de fonte.",
  falhou: "Não respondeu. Não serviu de fonte.",
  apify: "Publicações, números e comentários recolhidos pelo Apify, sem login.",
};
function ReadLogList({ log }: { log?: StrategyState["readLog"] }) {
  if (!log?.length) return null;
  const pages = log.filter((l) => l.kind === "pagina");
  const found = log.filter((l) => l.kind === "pesquisa");
  const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, "") + new URL(u).pathname.replace(/\/$/, ""); } catch { return u; } };
  const used = log.filter((l) => l.status === "lida" || l.status === "leitor" || l.status === "apify").length;
  return (
    <div className="readlog">
      <div className="readlog-h"><b className="small">Fontes da última auditoria</b><span className="tiny muted">{used} de {log.length} serviram de fonte</span></div>
      <ul>
        {pages.map((l) => (
          <li key={l.url} className={`rl-${l.status}`}>
            <span className="rl-pill">{READ_LABEL[l.status]}</span>
            <a href={l.url} target="_blank" rel="noreferrer" className="rl-url">{host(l.url)}</a>
            {READ_HELP[l.status] && <span className="rl-why">{READ_HELP[l.status]}</span>}
          </li>
        ))}
        {found.length > 0 && (
          <li className="rl-search">
            <span className="rl-pill">Pesquisa</span>
            <span className="rl-url">{found.length} {found.length === 1 ? "resultado" : "resultados"} em {new Set(found.map((f) => f.query)).size} pesquisas</span>
            <span className="rl-why">{[...new Set(found.map((f) => { try { return new URL(f.url).hostname.replace(/^www\./, ""); } catch { return f.url; } }))].slice(0, 5).join(", ")}</span>
          </li>
        )}
      </ul>
    </div>
  );
}
