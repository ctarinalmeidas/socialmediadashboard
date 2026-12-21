"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, Eye, Heart, MessageCircle, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { AutoText } from "./brief";
import { ConfirmButton, Media } from "./ui";
import { PlatformIcon } from "./platform-icon";
import { fmt } from "@/lib/metrics";
import { relTime, uid } from "@/lib/format";
import { isLive, LIVE_HINT, postApi } from "@/lib/api-client";
import { fbUrl, igHandle, isRival, MANUAL, ttHandle } from "@/lib/handles";
import { scorePosts } from "@/lib/outliers";
import { emptyJourney } from "@/lib/seed";
import { stratOf } from "@/lib/strategy";
import { discoverRivals, whyWithEvidence } from "@/lib/rivals-client";
import type { Brand, Competitor, JourneyStage, Persona, PillarDetail, VoiceTrait } from "@/lib/types";

type P = { brand: Brand; save: (b: Brand) => void };
const T = (p: { value: string; placeholder: string; onCommit: (v: string) => void; className?: string }) => <AutoText editable {...p} />;

/* ---------------- Brand voice ---------------- */
export function VoiceSection({ brand, save }: P) {
  const traits = brand.voice_traits ?? [];
  const set = (list: VoiceTrait[]) => save({ ...brand, voice_traits: list });
  const patch = (id: string, p: Partial<VoiceTrait>) => set(traits.map((t) => (t.id === id ? { ...t, ...p } : t)));
  return (
    <>
      <div className="card pad">
        <div className="section-title"><h2>Em resumo</h2></div>
        <T value={brand.tone} placeholder="Como a marca fala, numa ou duas frases." onCommit={(tone) => save({ ...brand, tone })} className="lead-text" />
      </div>
      <div className="section-title" style={{ marginBottom: -8 }}><h2>Traços da voz</h2><span className="spacer" /><button className="btn sm" onClick={() => set([...traits, { id: uid("vt"), trait: "", description: "", example: "" }])}><Plus /> Traço</button></div>
      {traits.length === 0 ? <div className="card empty"><p>Define 3 a 4 traços (ex.: caloroso, direto) com o que significam e um exemplo de frase.</p></div> : (
        <div className="grid g3">
          {traits.map((t) => (
            <div key={t.id} className="card pad col" style={{ gap: 8 }}>
              <div className="row"><input className="inline-input trait-name" defaultValue={t.trait} key={t.id + t.trait} placeholder="Traço" aria-label="Traço" onBlur={(e) => e.target.value !== t.trait && patch(t.id, { trait: e.target.value })} /><ConfirmButton className="btn ghost sm icon-btn" label="Apagar" confirmLabel="Apagar?" onConfirm={() => set(traits.filter((x) => x.id !== t.id))}><Trash2 /></ConfirmButton></div>
              <T value={t.description} placeholder="O que significa na prática" onCommit={(description) => patch(t.id, { description })} />
              <div className="quote"><T value={t.example} placeholder="Exemplo de frase" onCommit={(example) => patch(t.id, { example })} /></div>
            </div>
          ))}
        </div>
      )}
      <div className="grid g2">
        <div className="card pad"><div className="section-title"><h2>Palavras a usar</h2></div><T value={brand.words_use ?? ""} placeholder="separadas por vírgula" onCommit={(words_use) => save({ ...brand, words_use })} /></div>
        <div className="card pad"><div className="section-title"><h2>Palavras a evitar</h2></div><T value={brand.words_avoid ?? ""} placeholder="separadas por vírgula" onCommit={(words_avoid) => save({ ...brand, words_avoid })} /></div>
      </div>
      <div className="grid g2">
        <div className="card pad"><div className="section-title"><h2>Fazer</h2></div><T value={brand.dos} placeholder="O que a marca faz sempre" onCommit={(dos) => save({ ...brand, dos })} /></div>
        <div className="card pad"><div className="section-title"><h2>Evitar</h2></div><T value={brand.donts} placeholder="O que a marca nunca faz" onCommit={(donts) => save({ ...brand, donts })} /></div>
      </div>
    </>
  );
}

/* ---------------- Pilares ---------------- */
export function PillarsSection({ brand, save }: P) {
  const { db } = useStore();
  const details = brand.pillar_details ?? [];
  const get = (name: string): PillarDetail => details.find((d) => d.name === name) ?? { name, description: "", share: null, examples: "" };
  const patch = (name: string, p: Partial<PillarDetail>) => save({ ...brand, pillar_details: [...details.filter((d) => d.name !== name), { ...get(name), ...p }] });
  const rename = (old: string, name: string) => {
    if (!name.trim() || name === old) return;
    save({ ...brand, pillars: brand.pillars.map((x) => (x === old ? name.trim() : x)), pillar_details: details.map((d) => (d.name === old ? { ...d, name: name.trim() } : d)) });
  };
  const [n, setN] = useState("");
  const posts = db.posts.filter((p) => p.brand_id === brand.id);
  const planned = brand.pillars.map((x) => get(x).share ?? 0).reduce((a, b) => a + b, 0);
  return (
    <>
      <div className="card pad">
        <div className="section-title"><h2>Distribuição</h2><span className="tiny muted">planeado vs. o que está no calendário</span></div>
        {brand.pillars.length === 0 ? <p className="muted small">Sem pilares.</p> : (
          <div className="col" style={{ gap: 12 }}>
            {brand.pillars.map((name) => {
              const real = posts.length ? Math.round((posts.filter((p) => p.pillar === name).length / posts.length) * 100) : 0;
              const plan = get(name).share;
              return (
                <div key={name} className="pdist">
                  <b>{name}</b>
                  <div className="col" style={{ gap: 4, flex: 1 }}>
                    <div className="row tiny muted"><span style={{ width: 70 }}>Planeado</span><div className="bar-h" style={{ flex: 1 }}><i style={{ width: `${plan ?? 0}%`, background: "#c7c7cc" }} /></div><span className="num">{plan === null ? "–" : `${plan}%`}</span></div>
                    <div className="row tiny muted"><span style={{ width: 70 }}>Calendário</span><div className="bar-h" style={{ flex: 1 }}><i style={{ width: `${real}%` }} /></div><span className="num">{real}%</span></div>
                  </div>
                </div>
              );
            })}
            {planned > 0 && planned !== 100 && <p className="tiny muted">As percentagens planeadas somam {planned}%.</p>}
          </div>
        )}
      </div>
      <div className="grid g3">
        {brand.pillars.map((name) => {
          const d = get(name);
          return (
            <div key={name} className="card pad col" style={{ gap: 8 }}>
              <div className="row"><input className="inline-input trait-name" defaultValue={name} key={name} onBlur={(e) => rename(name, e.target.value)} aria-label="Nome do pilar" />
                <label className="row tiny muted" style={{ gap: 4 }}><input className="input share" inputMode="numeric" defaultValue={d.share ?? ""} key={name + d.share} onBlur={(e) => patch(name, { share: e.target.value === "" ? null : Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />%</label>
                <ConfirmButton className="btn ghost sm icon-btn" label="Apagar" confirmLabel="Apagar?" onConfirm={() => save({ ...brand, pillars: brand.pillars.filter((x) => x !== name), pillar_details: details.filter((x) => x.name !== name) })}><Trash2 /></ConfirmButton>
              </div>
              <T value={d.description} placeholder="O que entra neste pilar e porquê" onCommit={(description) => patch(name, { description })} />
              <span className="tiny muted">Exemplos</span>
              <T value={d.examples} placeholder="Ideias e formatos" onCommit={(examples) => patch(name, { examples })} />
            </div>
          );
        })}
        <form className="card pad col" style={{ gap: 8, justifyContent: "center", borderStyle: "dashed" }} onSubmit={(e) => { e.preventDefault(); if (n.trim() && !brand.pillars.includes(n.trim())) { save({ ...brand, pillars: [...brand.pillars, n.trim()] }); setN(""); } }}>
          <input className="input" value={n} onChange={(e) => setN(e.target.value)} placeholder="Novo pilar" aria-label="Novo pilar" />
          <button className="btn sm" type="submit"><Plus /> Acrescentar</button>
        </form>
      </div>
    </>
  );
}

/* ---------------- Público-alvo ---------------- */
export function AudienceSection({ brand, save }: P) {
  const list = brand.personas ?? [];
  const set = (personas: Persona[]) => save({ ...brand, personas });
  const patch = (id: string, p: Partial<Persona>) => set(list.map((x) => (x.id === id ? { ...x, ...p } : x)));
  return (
    <>
      <div className="card pad">
        <div className="section-title"><h2>Em resumo</h2></div>
        <T value={brand.audience} placeholder="A quem a marca fala." onCommit={(audience) => save({ ...brand, audience })} className="lead-text" />
      </div>
      <div className="section-title" style={{ marginBottom: -8 }}>
        <h2>Segmentos do público</h2>
        <span className="tiny muted">1 a 3, pelo que querem conseguir e não pela idade</span>
        <span className="spacer" />
        <button className="btn sm" onClick={() => set([...list, { id: uid("pe"), name: "", age: "", description: "", needs: "", pains: "", channels: "", role: "", job: "", objections: "", beliefs: "", level: "", language: "", source: "", evidence: "" }])} disabled={list.length >= 3}><Plus /> Segmento</button>
      </div>
      {list.length === 0 && <div className="card empty"><p>Começa pelo segmento que mais conta para a marca agora. O que tenta conseguir, o que o impede e as palavras que usa valem mais do que idade e localização.</p></div>}
      <div className="grid g2">
        {list.map((x) => {
          const confirmed = x.evidence === "confirmado";
          return (
            <div key={x.id} className="card pad col persona" style={{ gap: 12 }}>
              <div className="row" style={{ gap: 12 }}>
                <span className="persona-av" aria-hidden>{(x.name || "?").slice(0, 1).toUpperCase()}</span>
                <div className="col" style={{ flex: 1, gap: 0 }}>
                  <label className="sr-only" htmlFor={`pn-${x.id}`}>Nome do segmento</label>
                  <input id={`pn-${x.id}`} className="inline-input trait-name" defaultValue={x.name} key={x.id + x.name} aria-label="Nome do segmento" placeholder="Nome do segmento, ex.: Quem recebe a família ao domingo" onBlur={(e) => e.target.value !== x.name && patch(x.id, { name: e.target.value })} />
                  <label className="sr-only" htmlFor={`pa-${x.id}`}>Quem são</label>
                  <input id={`pa-${x.id}`} className="inline-input small muted" defaultValue={x.age} key={x.id + x.age} aria-label="Quem são" placeholder="Quem são, em poucas palavras (só o que muda o conteúdo)" onBlur={(e) => e.target.value !== x.age && patch(x.id, { age: e.target.value })} />
                </div>
                <ConfirmButton className="btn ghost sm icon-btn" label="Apagar segmento" confirmLabel="Apagar?" onConfirm={() => set(list.filter((y) => y.id !== x.id))}><Trash2 /></ConfirmButton>
              </div>
              <div className="row wrap" style={{ gap: 8 }}>
                <label className="row tiny" style={{ gap: 6 }}><span className="muted">Papel</span>
                  <select className="input sm" style={{ width: "auto" }} value={x.role ?? ""} onChange={(e) => patch(x.id, { role: e.target.value as Persona["role"] })}>
                    <option value="">Por definir</option><option value="segue">Segue e partilha</option><option value="decide">Decide a compra</option><option value="ambos">Os dois</option>
                  </select>
                </label>
                <label className="row tiny" style={{ gap: 6 }}><span className="muted">Nível</span>
                  <select className="input sm" style={{ width: "auto" }} value={x.level ?? ""} onChange={(e) => patch(x.id, { level: e.target.value as Persona["level"] })}>
                    <option value="">Por definir</option><option value="iniciante">Iniciante</option><option value="intermédio">Intermédio</option><option value="especialista">Especialista</option>
                  </select>
                </label>
                <span className="spacer" />
                <button className={`chip ${confirmed ? "t-sage" : "t-sand"}`} onClick={() => patch(x.id, { evidence: confirmed ? "" : "confirmado" })} aria-pressed={confirmed} title="Muda entre hipótese e confirmado">
                  {confirmed ? "Confirmado com fontes" : "Hipótese por validar"}
                </button>
              </div>
              <div className="kv2">
                <span>Quer conseguir</span><T value={x.job ?? ""} placeholder="O trabalho a fazer: o que tenta resolver (prático e emocional)" onCommit={(job) => patch(x.id, { job })} />
                <span>O que impede</span><T value={x.pains} placeholder="Dores, o que bloqueia" onCommit={(pains) => patch(x.id, { pains })} />
                <span>O que deseja</span><T value={x.needs} placeholder="O resultado que quer ter" onCommit={(needs) => patch(x.id, { needs })} />
                <span>Porque hesita</span><T value={x.objections ?? ""} placeholder="Objeções que o conteúdo deve responder" onCommit={(objections) => patch(x.id, { objections })} />
                <span>O que já acredita</span><T value={x.beliefs ?? ""} placeholder="Ideias feitas que o conteúdo pode confirmar ou desafiar" onCommit={(beliefs) => patch(x.id, { beliefs })} />
                <span>Onde está</span><T value={x.channels} placeholder="Redes e em que modo (inspirar-se, aprender, comprar)" onCommit={(channels) => patch(x.id, { channels })} />
                <span>Quem é</span><T value={x.description} placeholder="Notas que mudam a forma de escrever" onCommit={(description) => patch(x.id, { description })} />
              </div>
              <div className="col lang-bank" style={{ gap: 6 }}>
                <span className="lbl">Nas palavras deles</span>
                <T value={x.language ?? ""} placeholder="Frases reais, tal e qual, uma por linha (comentários, avaliações, mensagens, reuniões)" onCommit={(language) => patch(x.id, { language })} />
                <T value={x.source ?? ""} placeholder="De onde vêm estas frases" onCommit={(source) => patch(x.id, { source })} />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ---------------- Customer journey ---------------- */
const ROWS: { k: keyof JourneyStage; label: string }[] = [
  { k: "goal", label: "Objetivo" }, { k: "content", label: "Conteúdo" }, { k: "channels", label: "Canais" }, { k: "kpi", label: "Como medir" },
];
export function JourneySection({ brand, save }: P) {
  const stages = brand.journey?.length ? brand.journey : emptyJourney();
  const patch = (i: number, p: Partial<JourneyStage>) => save({ ...brand, journey: stages.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  return (
    <div className="card journey-wrap">
      <div className="journey" style={{ gridTemplateColumns: `110px repeat(${stages.length}, minmax(170px, 1fr))` }}>
        <span />
        {stages.map((s, i) => <div key={s.stage} className="j-head"><span className="j-n">{i + 1}</span>{s.stage}</div>)}
        {ROWS.map((r) => (
          <div key={r.k} style={{ display: "contents" }}>
            <span className="j-label">{r.label}</span>
            {stages.map((s, i) => <div key={s.stage + r.k} className="j-cell"><T value={s[r.k]} placeholder="—" onCommit={(v) => patch(i, { [r.k]: v })} /></div>)}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Concorrentes ---------------- */
type Proposed = { name: string; instagram: string; tiktok: string; facebook: string; website: string; why: string; source: string; followers?: number | null; picture?: string; evidence?: string[] };

/** `feed = false` (página Concorrentes): sem "Últimas publicações", que já estão no separador Publicações. */
export function CompetitorsSection({ brand, feed = true }: { brand: Brand; feed?: boolean }) {
  const { db, upsert, remove, toast } = useStore();
  const list = db.competitors.filter((c) => c.brand_id === brand.id && isRival(c));
  const pending = db.competitors.filter((c) => c.brand_id === brand.id && c.kind !== "marca" && !isRival(c) && c.kind !== "excluido");
  // Retirados pela regra de mercado e conteúdo (ou de país): a equipa pode repô-los, e aí ficam como escolha da equipa.
  const dropped = db.competitors.filter((c) => c.brand_id === brand.id && c.kind === "excluido" && (c.sync_error ?? "").startsWith("Retirado automaticamente"));
  const [filter, setFilter] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [finding, setFinding] = useState(false);
  const [found, setFound] = useState<Proposed[] | null>(null);
  const [pick, setPick] = useState<Set<number>>(new Set());
  const [f, setF] = useState({ name: "", instagram: "", tiktok: "", facebook: "" });
  const ids = new Set(list.map((c) => c.id));
  const all = db.competitor_posts.filter((p) => ids.has(p.competitor_id));
  const scored = useMemo(() => new Map(scorePosts(all).map((x) => [x.post.id, x])), [all]);
  const posts = all.filter((p) => !filter || p.competitor_id === filter).sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, 24);
  const lastSync = list.map((c) => c.synced_at).filter(Boolean).sort().at(-1) ?? "";

  const sync = useCallback(async (quiet = false) => {
    if (!isLive) { if (!quiet) toast(LIVE_HINT); return; }
    setBusy(true);
    try {
      const j = await postApi<{ posts: number; errors: string[] }>("/api/competitors/sync", { brand_id: brand.id });
      if (!quiet) toast(j.errors.length ? `Atualizado com avisos: ${j.errors[0]}` : `Atualizado: ${j.posts} publicações.`);
    } catch (e) { if (!quiet) toast(e instanceof Error ? e.message : "Não foi possível atualizar."); }
    finally { setBusy(false); }
  }, [brand.id, toast]);

  useEffect(() => {
    if (!isLive || !list.length) return;
    if (!lastSync || Date.now() - new Date(lastSync).getTime() > 60 * 60 * 1000) sync(true);
  }, [brand.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (x: { name: string; instagram: string; tiktok: string; facebook: string; website?: string; why?: string }) => {
    const c: Competitor = {
      id: uid("c_"), brand_id: brand.id, kind: "concorrente", name: x.name.trim() || igHandle(x.instagram) || ttHandle(x.tiktok),
      instagram: igHandle(x.instagram), tiktok: ttHandle(x.tiktok), facebook: x.facebook ? fbUrl(x.facebook) : "", website: x.website ?? "",
      notes: "evidence" in x ? "" : MANUAL, why: "evidence" in x ? whyWithEvidence(x as Proposed) : x.why ?? "", followers: null, tiktok_followers: null, media_count: null, synced_at: "", sync_error: "", created_at: new Date().toISOString(),
    };
    upsert("competitors", c);
  };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.name.trim() && !f.instagram.trim() && !f.tiktok.trim()) return;
    save(f);
    setF({ name: "", instagram: "", tiktok: "", facebook: "" });
    setTimeout(() => sync(true), 300);
  };
  const discover = async () => {
    if (!isLive) { toast(LIVE_HINT); return; }
    setFinding(true);
    try {
      const all = db.competitors.filter((c) => c.brand_id === brand.id && c.kind !== "marca");
      const rivals = await discoverRivals(brand, [...all.map((c) => c.name.toLowerCase()), ...all.map((c) => c.instagram).filter(Boolean)]) as Proposed[];
      setFound(rivals);
      setPick(new Set(rivals.map((_, i) => i)));
    } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível pesquisar."); }
    finally { setFinding(false); }
  };

  return (
    <>
      <div className="row wrap">
        <span className="small muted">{lastSync ? `Atualizado ${relTime(lastSync)}` : "Ainda não atualizado"} · dados públicos, sem entrar nas contas. Atualiza ao abrir (se tiver mais de 1 hora) e todas as manhãs.</span>
        <span className="spacer" />
        <button className="btn sm" onClick={discover} disabled={finding}><Sparkles className={finding ? "spin" : ""} /> {finding ? "A procurar…" : "Encontrar concorrentes"}</button>
        <button className="btn sm" onClick={() => sync()} disabled={busy}><RefreshCw className={busy ? "spin" : ""} /> Atualizar agora</button>
      </div>

      {found && (
        <div className="card pad col rise" style={{ gap: 10 }}>
          <div className="section-title"><h2>{found.length} concorrentes propostos em {brand.country || "PT"}</h2><span className="spacer" /><button className="btn ghost sm" onClick={() => setFound(null)}>Fechar</button></div>
          {found.length === 0 && <p className="small muted">A pesquisa não encontrou marcas do mesmo setor com contas públicas. Pode acrescentá-las à mão.</p>}
          {found.map((x, i) => (
            <label key={i} className="proposal">
              <input type="checkbox" checked={pick.has(i)} onChange={() => { const n = new Set(pick); if (n.has(i)) n.delete(i); else n.add(i); setPick(n); }} />
              {x.picture ? <img src={x.picture} alt="" className="persona-av" style={{ objectFit: "cover" }} referrerPolicy="no-referrer" /> : <span className="persona-av">{x.name.slice(0, 1).toUpperCase()}</span>}
              <div className="col" style={{ gap: 2, flex: 1 }}>
                <b>{x.name}{typeof x.followers === "number" && <span className="small muted" style={{ fontWeight: 400 }}> · {fmt(x.followers)} seguidores</span>}</b>
                <span className="small muted">{x.why}</span>
                {x.evidence?.length ? <span className="tiny muted">{x.evidence.join(" · ")}</span> : null}
                <span className="tiny muted row wrap" style={{ gap: 10 }}>
                  {x.instagram && <span className="row" style={{ gap: 3 }}><PlatformIcon name="Instagram" size={11} />@{x.instagram}</span>}
                  {x.tiktok && <span className="row" style={{ gap: 3 }}><PlatformIcon name="TikTok" size={11} />@{x.tiktok}</span>}
                  {x.facebook && <span className="row" style={{ gap: 3 }}><PlatformIcon name="Facebook" size={11} />Facebook</span>}
                  {x.source && <a href={x.source} target="_blank" rel="noreferrer">fonte</a>}
                </span>
              </div>
            </label>
          ))}
          {found.length > 0 && (
            <div className="row"><span className="spacer" />
              <button className="btn primary" onClick={() => { found.forEach((x, i) => pick.has(i) && save(x)); setFound(null); toast(`${pick.size} concorrentes acrescentados.`); setTimeout(() => sync(true), 300); }}>Acompanhar {pick.size}</button>
            </div>
          )}
        </div>
      )}

      {pending.length > 0 && <p className="tiny muted" style={{ margin: 0 }}>{pending.length === 1 ? `${pending[0].name} não aparece` : `${pending.length} concorrentes não aparecem`} enquanto não houver redes confirmadas no país da marca. A procura repete-se sozinha.</p>}
      <div className={`grid comp-grid ${feed ? "" : "solo"}`}>
        <div className={feed ? "col" : "comp-solo"} style={{ gap: 12 }}>
          {list.map((c) => (
            <div key={c.id} role="button" tabIndex={0} aria-pressed={filter === c.id} className={`card comp ${filter === c.id ? "on" : ""}`} onClick={() => setFilter(filter === c.id ? "" : c.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFilter(filter === c.id ? "" : c.id); } }}>
              <div className="row" style={{ gap: 10 }}>
                <span className="persona-av">{c.name.slice(0, 1).toUpperCase()}</span>
                <div className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
                  <b className="ellipsis">{c.name}</b>
                  <span className="tiny muted row wrap" style={{ gap: 8 }}>
                    {c.instagram && <span className="row" style={{ gap: 3 }}><PlatformIcon name="Instagram" size={11} />{c.followers === null ? `@${c.instagram}` : fmt(c.followers)}</span>}
                    {c.tiktok && <span className="row" style={{ gap: 3 }}><PlatformIcon name="TikTok" size={11} />{c.tiktok_followers === null ? `@${c.tiktok}` : fmt(c.tiktok_followers)}</span>}
                    {c.facebook && <PlatformIcon name="Facebook" size={11} />}
                  </span>
                </div>
              </div>
              {c.why && (() => {
                const [text, proofs] = c.why.split(" Provas: ");
                return (
                  <>
                    <span className="tiny muted">{text}</span>
                    {proofs && <ul className="rv-proofs" aria-label="Porque foi escolhido">{proofs.replace(/\.$/, "").split("; ").map((p) => <li key={p}>{p}</li>)}</ul>}
                  </>
                );
              })()}
              {c.sync_error && <span className="tiny" style={{ color: "var(--rose-ink)" }}>{c.sync_error}</span>}
              <div className="row" style={{ justifyContent: "space-between" }}>
                <span className="tiny muted">{db.competitor_posts.filter((p) => p.competitor_id === c.id).length} publicações</span>
                <span onClick={(e) => e.stopPropagation()}><ConfirmButton className="btn ghost sm icon-btn" label="Remover" confirmLabel="Remover?" onConfirm={() => { db.competitor_posts.filter((p) => p.competitor_id === c.id).forEach((p) => remove("competitor_posts", p.id)); remove("competitors", c.id); const st = stratOf(brand); upsert("brands", { ...brand, strat: { ...st, rivalsRemoved: [...(st.rivalsRemoved ?? []), c.name, c.instagram].filter(Boolean) } }); }}><Trash2 /></ConfirmButton></span>
              </div>
            </div>
          ))}
          {dropped.length > 0 && (
            <div className="card pad col" style={{ gap: 8 }}>
              <b className="small">Retirados automaticamente</b>
              {dropped.map((c) => (
                <div key={c.id} className="col" style={{ gap: 4 }}>
                  <span className="small">{c.name}</span>
                  <span className="tiny muted">{c.sync_error.replace(/^Retirado automaticamente:\s*/, "")}</span>
                  <button className="btn sm" style={{ alignSelf: "flex-start" }} aria-label={`Repor ${c.name} como concorrente`} onClick={() => upsert("competitors", { ...c, kind: "concorrente", sync_error: "", notes: `${MANUAL} ${c.notes ?? ""}`.trim() })}>Repor</button>
                </div>
              ))}
            </div>
          )}
          <form className="card pad col" style={{ gap: 8 }} onSubmit={add}>
            <b className="small">Acompanhar concorrente</b>
            <input className="input" placeholder="Nome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <input className="input" placeholder="@instagram ou link" value={f.instagram} onChange={(e) => setF({ ...f, instagram: e.target.value })} />
            <input className="input" placeholder="@tiktok ou link" value={f.tiktok} onChange={(e) => setF({ ...f, tiktok: e.target.value })} />
            <input className="input" placeholder="Página de Facebook (link)" value={f.facebook} onChange={(e) => setF({ ...f, facebook: e.target.value })} />
            <button className="btn sm" type="submit"><Plus /> Acrescentar</button>
          </form>
        </div>
        {feed && <div className="card pad">
          <div className="section-title"><h2>Últimas publicações</h2>{filter && <button className="btn ghost sm" onClick={() => setFilter("")}>Ver todas</button>}</div>
          {posts.length === 0 ? <p className="small muted">{list.length ? "Ainda sem publicações. Carrega em “Atualizar agora”." : "Acrescenta concorrentes, ou carrega em “Encontrar concorrentes”, para ver aqui o que publicam."}</p> : (
            <div className="cfeed">
              {posts.map((p) => {
                const c = list.find((x) => x.id === p.competitor_id);
                const sc = scored.get(p.id);
                return (
                  <div key={p.id} className="cpost">
                    <Media url={p.media_url || undefined} kind="image" seed={p.id} className="cp-media" />
                    <div className="cp-body">
                      <div className="row tiny muted" style={{ gap: 6 }}><PlatformIcon name={p.platform} size={11} /><b style={{ color: "var(--ink)" }}>{c?.name}</b><span>· {relTime(p.posted_at)}</span><span className="spacer" />{p.url && <a href={p.url} target="_blank" rel="noreferrer" aria-label="Abrir publicação"><ExternalLink size={13} /></a>}</div>
                      {sc && sc.ratio >= 2.5 && <span className="chip t-peach tiny" style={{ alignSelf: "flex-start" }}>Fora do normal · {sc.ratio.toFixed(1)}× o habitual</span>}
                      <p className="small cp-cap">{p.caption || "Sem legenda"}</p>
                      <div className="row tiny muted" style={{ gap: 12 }}>
                        <span className="row" style={{ gap: 4 }}><Heart size={12} />{p.likes === null ? "–" : fmt(p.likes)}</span>
                        <span className="row" style={{ gap: 4 }}><MessageCircle size={12} />{p.comments === null ? "–" : fmt(p.comments)}</span>
                        {p.views !== null && <span className="row" style={{ gap: 4 }}><Eye size={12} />{fmt(p.views)}</span>}
                        <span>{p.media_type}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>}
      </div>
    </>
  );
}
