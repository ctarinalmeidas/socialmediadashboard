"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { savedTool, useTool } from "@/lib/use-tool";
import { isLive, LIVE_HINT, postApi } from "@/lib/api-client";
import { findAndTrackRivals, RIVALS_RULE } from "@/lib/rivals-client";
import { uid } from "@/lib/format";
import { scorePosts } from "@/lib/outliers";
import { accountStats, stratOf } from "@/lib/strategy";
import type { Audit, AuditChange, Brand, BrandLinks, StrategyState } from "@/lib/types";
import { ToolStatus } from "./tool-ui";
import { OpportunityMap } from "./estrategia/diagnostico";
import { Publico } from "./estrategia/publico";
import { Voz } from "./estrategia/voz";
import { Pilares } from "./estrategia/pilares";
import { LINKS } from "./brand-links";
import { COMMENTS_ID, commentsOf, type CommentsData } from "@/lib/feedback-shared";
import { proposedAudience, readAudience } from "./audience-profile";
import { isRival } from "@/lib/handles";
import { fetchBrandAssets } from "./brand-assets";
import { refreshKeywords } from "@/lib/use-keywords";
import { refreshProducts } from "@/lib/use-products";
import Link from "next/link";
import { NeedData, n1, saveStrat } from "./estrategia/shared";

/** Lê e confirma todas as peças da amostra; o que não cabe num pedido segue no seguinte. */
async function readAll(brandId: string) {
  for (let i = 0; i < 4; i++) {
    const r = await postApi<{ left: number; added: number }>("/api/voice", { brand_id: brandId });
    if (!r.left || !r.added) return;
  }
}

const clip = (s: string, n: number) => (s || "").replace(/\s+/g, " ").trim().slice(0, n);

type Out = Omit<Audit, "changes"> & { changes: Omit<AuditChange, "id">[]; _site?: string; _sources?: NonNullable<StrategyState["readLog"]> };

/**
 * Auditoria da marca (na Marca desde 23/12): a partir dos links, recolhe as publicações públicas e lê o site. Este componente corre a
 * auditoria e mostra o andamento; o que ela apura lê-se na página (`brand-dossier.ts`) e as mudanças propostas tratam-se na Estratégia.
 */
export function BrandAudit({ brand, save, children }: { brand: Brand; save: (b: Brand) => void; children: (a: { redo: () => void; busy: boolean; ready: boolean; /** Andamento e avisos da auditoria. */ panel: React.ReactNode }) => React.ReactNode }) {
  const { db, upsert, toast } = useStore();
  const st = stratOf(brand);
  const audit = st.audit;
  const t = useTool<Out>("auditoria");

  const own = db.competitors.find((c) => c.brand_id === brand.id && c.kind === "marca");
  const scored = useMemo(() => scorePosts(db.competitor_posts.filter((p) => p.brand_id === brand.id)), [db.competitor_posts, brand.id]);
  const mine = scored.filter((s) => s.post.competitor_id === own?.id);
  const intel = db.brand_intel.filter((i) => i.brand_id === brand.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const links = LINKS.map((l) => brand.links[l.key]).filter(Boolean) as string[];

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
      // A auditoria anterior não entra no pedido, para não influenciar a nova leitura.
      brand: { ...brand, strat: { ...st, audit: undefined } },
      current: existing.join("\n"),
      links: LINKS.filter((l) => brand.links[l.key]).map((l) => `${l.label}: ${brand.links[l.key]}`).join("\n"),
      site: intel?.summary ?? "",
      accounts: stats.map((s) => `${s.kind === "marca" ? "MARCA" : "concorrente"} ${s.name}: ${s.followers ?? "?"} seguidores · ${n1(s.perWeek)} por semana · ${Math.round((s.video ?? 0) * 100)}% vídeo · mediana ${n1(s.medianInter)} interações · ${n1(s.perThousand)} por mil seguidores`).join("\n"),
      posts: mine.slice().sort((a, b) => b.post.posted_at.localeCompare(a.post.posted_at)).slice(0, 60)
        .map((s) => `${s.post.id} · ${s.post.posted_at.slice(0, 10)} · ${s.post.platform} ${s.post.media_type} · ${s.total} · ${s.ratio ? s.ratio.toFixed(1) + "×" : "?"} · ${clip(s.post.caption, 260)}`).join("\n"),
      signals: [
        ...(brand.signals ?? []).slice(0, 40).map((s) => `- ${s.kind}: "${clip(s.text, 160)}" (${s.source})`),
        ...(["Google", "Instagram", "Facebook"] as const).flatMap((n) => (commentsOf(db.insights, brand.id)?.comments ?? []).filter((c) => c.platform === n).slice(0, 20)).map((c) => `- ${c.platform === "Google" ? `avaliação do Google${c.stars ? `, ${c.stars} de 5` : ""}` : `comentário no ${c.platform}`}: "${clip(c.text, 160)}"`),
      ].join("\n"),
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
  type AutoStep = "produtos" | "palavras" | "concorrentes" | "posts" | "tom" | "imagens" | "comentarios" | "auditoria" | "ficha" | "temas" | "publico" | "voz" | "pilares" | "tendencias" | "descricao";
  const AUTO_STEPS: [AutoStep, string][] = [
    ["produtos", "Produtos e serviços, com a página de cada um"],
    ["palavras", "Site completo (sobre, história, produtos) e palavras-chave do nicho"],
    ["concorrentes", "Concorrentes diretos no mesmo país, com as palavras-chave em comum"],
    ["posts", "Publicações da marca e dos concorrentes"],
    ["tom", "Texto das publicações da marca, com cada peça lida duas vezes"],
    ["imagens", "Logótipo, ícone, favicon e imagens"],
    ["comentarios", "Comentários das redes, ficha do Google Maps e avaliações"],
    ["auditoria", "Diagnóstico por área"],
    ["ficha", "Ficha da marca proposta"],
    ["temas", "Temas e espaço livre face aos concorrentes"],
    ["publico", "Público-alvo"],
    ["voz", "Tom de voz"],
    ["pilares", "Pilares de conteúdo"],
    ["tendencias", "Tendências e perguntas do público"],
    ["descricao", "Descrição do público, com todas as fontes"],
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
    // 3. Tom real (legendas completas e texto escrito nas peças), imagens e comentários em paralelo.
    mark("tom", "on"); mark("imagens", "on"); mark("comentarios", "on");
    await Promise.all([
      readAll(brand.id).then(() => mark("tom", "ok"), () => mark("tom", "erro")),
      fetchBrandAssets(brand, upsert).then(() => mark("imagens", "ok"), () => mark("imagens", "erro")),
      postApi<CommentsData & { links?: BrandLinks }>("/api/comments", { brand_id: brand.id }).then(({ links: maps, ...r }) => {
        if (maps) save({ ...latest.current, links: { ...latest.current.links, ...maps } });
        void upsert("insights", { id: COMMENTS_ID(brand.id), brand_id: brand.id, kind: "comments", data: r as unknown as never, sources: [], created_at: r.fetched_at });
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
      .finally(() => setDeep((x) => (x ? { ...x, phase: "descricao" } : x)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deep?.phase]);
  // 8. Descrição do público, no fim, para usar tudo o que as etapas anteriores recolheram.
  useEffect(() => {
    if (deep?.phase !== "descricao") return;
    mark("descricao", "on");
    readAudience(() => latest.current, save, upsert, proposedAudience(db.brand_intel, brand.id)).then(() => mark("descricao", "ok"), () => mark("descricao", "erro")).finally(() => setDeep((x) => (x ? { ...x, phase: "" } : x)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deep?.phase]);
  const autoOn = Object.keys(prog).length > 0 && AUTO_STEPS.some(([k]) => prog[k] !== "ok" && prog[k] !== "erro");
  const doneN = AUTO_STEPS.filter(([k]) => prog[k] === "ok" || prog[k] === "erro").length;

  const first = !audit && !st.auditSkip && existing.length > 0;
  const current = AUTO_STEPS.find(([k]) => prog[k] === "on")?.[1];
  const failed = AUTO_STEPS.filter(([k]) => prog[k] === "erro");
  const panel = (
    <>
      {Object.keys(prog).length > 0 && (
        <section className="mk-run" role="status" aria-live="polite">
          <div className="mk-run-h">
            <b>{autoOn ? "Auditoria em curso" : failed.length ? "Auditoria concluída, com etapas por repetir" : "Auditoria concluída"}</b>
            <span>{autoOn ? current ?? "A preparar" : failed.length ? failed.map(([, l]) => l).join("; ") : "Toda a informação está atualizada."}</span>
            <span className="mk-run-n">{doneN} de {AUTO_STEPS.length}</span>
          </div>
          <div className="mk-bar" aria-hidden><i style={{ width: `${(doneN / AUTO_STEPS.length) * 100}%` }} /></div>
          {autoOn && <p>Demora alguns minutos. É possível continuar noutra página da Marca, com este separador do navegador aberto.</p>}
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
      {first && !autoOn && (
        <section className="card pad has-strat">
          <div className="strat-block-h"><h3>Esta marca já tem estratégia</h3><span className="tiny muted">A auditoria é opcional. Compara o que já está decidido com o que a marca realmente publica.</span></div>
          <ul className="exists">{existing.map((e) => <li key={e} className="small">{e}</li>)}</ul>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn primary" onClick={() => void startDeep()} disabled={!links.length}>Auditar a marca</button>
            <button className="btn" onClick={() => saveStrat(brand, save, { auditSkip: true })}>Dispensar a auditoria</button>
          </div>
          {!links.length && <span className="tiny muted">Para auditar, faltam os links da marca, em Ligações.</span>}
        </section>
      )}
      <ToolStatus t={t} busyText="A ler o site e as publicações. Demora um a dois minutos." />
      {!audit && !t.busy && !autoOn && !first && <NeedData text={links.length ? "A auditoria desta marca ainda não foi concluída." : "Sem links da marca não há auditoria. O site e as redes indicam-se em Ligações."} />}
    </>
  );
  return <>{children({ redo: () => void startDeep(), busy: autoOn || t.busy, ready: links.length > 0, panel })}</>;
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
export function ReadLogList({ log }: { log?: StrategyState["readLog"] }) {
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
