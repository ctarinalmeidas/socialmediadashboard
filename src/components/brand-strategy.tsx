"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, Heart, MessageCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { AutoText } from "./brief";
import { ConfirmButton, Media } from "./ui";
import { PlatformIcon } from "./platform-icon";
import { fmt } from "@/lib/metrics";
import { relTime, uid } from "@/lib/format";
import { isLive, authHeader } from "@/lib/supabase";
import { emptyJourney } from "@/lib/seed";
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
              <div className="row"><input className="inline-input trait-name" defaultValue={t.trait} key={t.id + t.trait} placeholder="Traço" onBlur={(e) => e.target.value !== t.trait && patch(t.id, { trait: e.target.value })} /><ConfirmButton className="btn ghost sm icon-btn" confirmLabel="Apagar?" onConfirm={() => set(traits.filter((x) => x.id !== t.id))}><Trash2 /></ConfirmButton></div>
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
                <ConfirmButton className="btn ghost sm icon-btn" confirmLabel="Apagar?" onConfirm={() => save({ ...brand, pillars: brand.pillars.filter((x) => x !== name), pillar_details: details.filter((x) => x.name !== name) })}><Trash2 /></ConfirmButton>
              </div>
              <T value={d.description} placeholder="O que entra neste pilar e porquê" onCommit={(description) => patch(name, { description })} />
              <span className="tiny muted">Exemplos</span>
              <T value={d.examples} placeholder="Ideias e formatos" onCommit={(examples) => patch(name, { examples })} />
            </div>
          );
        })}
        <form className="card pad col" style={{ gap: 8, justifyContent: "center", borderStyle: "dashed" }} onSubmit={(e) => { e.preventDefault(); if (n.trim() && !brand.pillars.includes(n.trim())) { save({ ...brand, pillars: [...brand.pillars, n.trim()] }); setN(""); } }}>
          <input className="input" value={n} onChange={(e) => setN(e.target.value)} placeholder="Novo pilar" />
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
      <div className="section-title" style={{ marginBottom: -8 }}><h2>Personas</h2><span className="spacer" /><button className="btn sm" onClick={() => set([...list, { id: uid("pe"), name: "", age: "", description: "", needs: "", pains: "", channels: "" }])}><Plus /> Persona</button></div>
      {list.length === 0 && <div className="card empty"><p>Cria uma ou duas personas: quem são, o que procuram, o que as incomoda e onde estão.</p></div>}
      <div className="grid g2">
        {list.map((x) => (
          <div key={x.id} className="card pad col" style={{ gap: 10 }}>
            <div className="row" style={{ gap: 12 }}>
              <span className="persona-av">{(x.name || "?").slice(0, 1).toUpperCase()}</span>
              <div className="col" style={{ flex: 1, gap: 0 }}>
                <input className="inline-input trait-name" defaultValue={x.name} key={x.id + x.name} placeholder="Nome da persona" onBlur={(e) => e.target.value !== x.name && patch(x.id, { name: e.target.value })} />
                <input className="inline-input small muted" defaultValue={x.age} key={x.id + x.age} placeholder="Idade" onBlur={(e) => e.target.value !== x.age && patch(x.id, { age: e.target.value })} />
              </div>
              <ConfirmButton className="btn ghost sm icon-btn" confirmLabel="Apagar?" onConfirm={() => set(list.filter((y) => y.id !== x.id))}><Trash2 /></ConfirmButton>
            </div>
            <T value={x.description} placeholder="Quem é" onCommit={(description) => patch(x.id, { description })} />
            <div className="kv2">
              <span>Procura</span><T value={x.needs} placeholder="Necessidades" onCommit={(needs) => patch(x.id, { needs })} />
              <span>Incomoda</span><T value={x.pains} placeholder="Dores e objeções" onCommit={(pains) => patch(x.id, { pains })} />
              <span>Onde está</span><T value={x.channels} placeholder="Redes e canais" onCommit={(channels) => patch(x.id, { channels })} />
            </div>
          </div>
        ))}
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
export function CompetitorsSection({ brand }: { brand: Brand }) {
  const { db, upsert, remove, toast } = useStore();
  const list = db.competitors.filter((c) => c.brand_id === brand.id);
  const [filter, setFilter] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ name: "", instagram: "" });
  const posts = useMemo(() => db.competitor_posts.filter((p) => p.brand_id === brand.id && (!filter || p.competitor_id === filter)).sort((a, b) => b.posted_at.localeCompare(a.posted_at)).slice(0, 24), [db.competitor_posts, brand.id, filter]);
  const lastSync = list.map((c) => c.synced_at).filter(Boolean).sort().at(-1) ?? "";

  const sync = useCallback(async (quiet = false) => {
    if (!isLive) { if (!quiet) toast("Em modo demonstração não há ligação à Meta. Liga o Supabase e a Meta para atualizar."); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/competitors/sync", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ brand_id: brand.id }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      if (!quiet) toast(`Atualizado: ${j.ok} de ${j.total} concorrentes.`);
    } catch (e) { if (!quiet) toast(e instanceof Error ? e.message : "Não foi possível atualizar."); }
    finally { setBusy(false); }
  }, [brand.id, toast]);

  // enquanto a página está aberta: atualiza ao abrir (se tiver mais de 30 min) e a cada 15 min.
  // As novas publicações chegam a toda a equipa pelo Realtime do Supabase.
  useEffect(() => {
    if (!isLive || !list.some((c) => c.instagram)) return;
    if (!lastSync || Date.now() - new Date(lastSync).getTime() > 30 * 60 * 1000) sync(true);
    const t = setInterval(() => sync(true), 15 * 60 * 1000);
    return () => clearInterval(t);
  }, [brand.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const ig = f.instagram.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "");
    if (!f.name.trim() && !ig) return;
    const c: Competitor = { id: uid("c_"), brand_id: brand.id, name: f.name.trim() || ig, instagram: ig, tiktok: "", website: "", notes: "", followers: null, media_count: null, synced_at: "", sync_error: "", created_at: new Date().toISOString() };
    upsert("competitors", c);
    setF({ name: "", instagram: "" });
  };

  return (
    <>
      <div className="row wrap">
        <span className="small muted">{lastSync ? `Atualizado ${relTime(lastSync)}` : "Ainda não atualizado"} · atualiza sozinho com a página aberta e todos os dias de manhã.</span>
        <span className="spacer" />
        <button className="btn sm" onClick={() => sync()} disabled={busy}><RefreshCw className={busy ? "spin" : ""} /> Atualizar agora</button>
      </div>
      <div className="grid comp-grid">
        <div className="col" style={{ gap: 12 }}>
          {list.map((c) => (
            <div key={c.id} role="button" tabIndex={0} aria-pressed={filter === c.id} className={`card comp ${filter === c.id ? "on" : ""}`} onClick={() => setFilter(filter === c.id ? "" : c.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFilter(filter === c.id ? "" : c.id); } }}>
              <div className="row" style={{ gap: 10 }}>
                <span className="persona-av">{c.name.slice(0, 1).toUpperCase()}</span>
                <div className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
                  <b className="ellipsis">{c.name}</b>
                  {c.instagram && <span className="tiny muted row" style={{ gap: 4 }}><PlatformIcon name="Instagram" size={11} />@{c.instagram}</span>}
                </div>
                <div className="col" style={{ gap: 0, alignItems: "flex-end" }}><b>{c.followers === null ? "–" : fmt(c.followers)}</b><span className="tiny muted">seguidores</span></div>
              </div>
              {c.sync_error && <span className="tiny" style={{ color: "var(--rose-ink)" }}>{c.sync_error}</span>}
              <div className="row" style={{ justifyContent: "space-between" }}>
                <span className="tiny muted">{db.competitor_posts.filter((p) => p.competitor_id === c.id).length} publicações</span>
                <span onClick={(e) => e.stopPropagation()}><ConfirmButton className="btn ghost sm icon-btn" confirmLabel="Remover?" onConfirm={() => { db.competitor_posts.filter((p) => p.competitor_id === c.id).forEach((p) => remove("competitor_posts", p.id)); remove("competitors", c.id); }}><Trash2 /></ConfirmButton></span>
              </div>
            </div>
          ))}
          <form className="card pad col" style={{ gap: 8 }} onSubmit={add}>
            <b className="small">Acompanhar concorrente</b>
            <input className="input" placeholder="Nome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <input className="input" placeholder="@instagram" value={f.instagram} onChange={(e) => setF({ ...f, instagram: e.target.value })} />
            <button className="btn sm" type="submit"><Plus /> Acrescentar</button>
            <span className="tiny muted">Só contas profissionais (empresa ou criador) aparecem pela Meta.</span>
          </form>
        </div>
        <div className="card pad">
          <div className="section-title"><h2>Últimas publicações</h2>{filter && <button className="btn ghost sm" onClick={() => setFilter("")}>Ver todas</button>}</div>
          {posts.length === 0 ? <p className="small muted">{list.length ? "Ainda sem publicações. Carrega em “Atualizar agora” depois de ligares a Meta." : "Acrescenta concorrentes para ver aqui o que publicam."}</p> : (
            <div className="cfeed">
              {posts.map((p) => {
                const c = list.find((x) => x.id === p.competitor_id);
                return (
                  <div key={p.id} className="cpost">
                    <Media url={p.media_url || undefined} kind="image" seed={p.id} className="cp-media" />
                    <div className="cp-body">
                      <div className="row tiny muted" style={{ gap: 6 }}><b style={{ color: "var(--ink)" }}>{c?.name}</b><span>· {relTime(p.posted_at)}</span><span className="spacer" />{p.url && <a href={p.url} target="_blank" rel="noreferrer" aria-label="Abrir no Instagram"><ExternalLink size={13} /></a>}</div>
                      <p className="small cp-cap">{p.caption || "Sem legenda"}</p>
                      <div className="row tiny muted" style={{ gap: 12 }}>
                        <span className="row" style={{ gap: 4 }}><Heart size={12} />{p.likes === null ? "–" : fmt(p.likes)}</span>
                        <span className="row" style={{ gap: 4 }}><MessageCircle size={12} />{p.comments === null ? "–" : fmt(p.comments)}</span>
                        <span>{p.media_type === "CAROUSEL_ALBUM" ? "Carrossel" : p.media_type === "VIDEO" ? "Vídeo" : p.media_type === "IMAGE" ? "Imagem" : p.media_type}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
