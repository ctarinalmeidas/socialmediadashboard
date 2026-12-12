"use client";
import { brandCheck, CAPTION_RULES, checkCaption, type BrandCheck } from "@/lib/caption-check";
import { useEffect, useRef, useState } from "react";
import { Bookmark, Heart, MessageCircle, Plus, Send, Trash2, Upload, Star } from "lucide-react";
import { Media, RichLine } from "./ui";
import { PlatformIcon, FormatIcon } from "./platform-icon";
import { isVideo, variantOf, withVariant } from "@/lib/posts";
import { RATIOS, defaultRatio } from "@/lib/constants";
import { monthName, parseDate, relTime, uid, weekday } from "@/lib/format";
import type { Brand, Comment, Post, Project, Variant, Version } from "@/lib/types";

/** Texto que se edita no sítio (como nas Notas), ou só se lê. */
export function AutoText({
  value, onCommit, editable, placeholder, className, style, rich, label,
}: {
  value: string; onCommit: (v: string) => void; editable: boolean; placeholder?: string;
  className?: string; style?: React.CSSProperties; rich?: boolean; label?: string;
}) {
  const [v, setV] = useState(value);
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { setV(value); }, [value]);
  useEffect(() => {
    const el = ref.current;
    if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; }
  }, [v, editable, editing]);
  useEffect(() => { if (editing) ref.current?.focus(); }, [editing]);
  if (editable && rich && !editing && value) {
    return (
      <span className={`pre inline-input ${className ?? ""}`} style={{ ...style, display: "block", cursor: "text" }} tabIndex={0} role="button" aria-label={`Editar: ${label ?? placeholder ?? ""}`}
        onClick={() => setEditing(true)} onFocus={() => setEditing(true)}>
        <RichLine text={value} />
      </span>
    );
  }
  if (!editable) {
    if (!value) return <span className="faint" style={style}>{placeholder ? "—" : ""}</span>;
    return <span className={`pre ${className ?? ""}`} style={style}>{rich ? <RichLine text={value} /> : value}</span>;
  }
  return (
    <textarea
      ref={ref}
      rows={1}
      className={`inline-input ${className ?? ""}`}
      style={style}
      value={v}
      placeholder={placeholder}
      aria-label={label ?? placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { setEditing(false); if (v !== value) onCommit(v); }}
    />
  );
}

export function DateChip({ post }: { post: Post }) {
  if (!post.date) return <span className="date-chip muted">Sem data</span>;
  const d = parseDate(post.date);
  return (
    <span className="date-chip">
      <span className="d">{d.getDate()}</span>
      <span className="col" style={{ gap: 0 }}>
        <b style={{ fontWeight: 600 }}>{weekday(post.date)}</b>
        <span className="muted small">{monthName(d.getMonth())} de {d.getFullYear()}</span>
      </span>
      {post.time && <><span className="sep" /><b style={{ fontSize: 17 }}>{post.time}</b></>}
    </span>
  );
}

const CAPTION_LIMIT: Record<string, number> = { Instagram: 2200, Facebook: 63206, TikTok: 4000, LinkedIn: 3000, YouTube: 5000, Pinterest: 500 };

/** Legenda da rede escolhida. Por defeito é a mesma em todas as redes; pode ter uma versão só para esta rede. */
export function CaptionEditor({ post, net, editable, onPatch, assist, rules }: { post: Post; net: string; editable: boolean; onPatch: (p: Partial<Post>) => void; rules?: BrandCheck; assist?: (current: string, apply: (caption: string, hashtags: string) => void) => React.ReactNode }) {
  const platforms = post.platforms.length ? post.platforms : [net];
  const v = variantOf(post, net);
  const own = v.own;
  const caption = own ? v.caption : post.caption;
  const hashtags = own ? v.hashtags : post.hashtags;
  const sharing = platforms.filter((x) => !variantOf(post, x).own);
  const setOwn = (patch: Partial<Variant>) => onPatch({ variants: withVariant(post, net, patch) });
  const limit = CAPTION_LIMIT[net];
  const len = (caption + (hashtags ? " " + hashtags : "")).length;
  const multi = platforms.length > 1;
  const checks = checkCaption(caption, hashtags, net, rules);
  const issues = checks.filter((c) => !c.ok);
  const apply = (c: string, h: string) => (own ? setOwn({ caption: c, hashtags: h }) : onPatch({ caption: c, hashtags: h }));
  return (
    <div className="cap-card">
      <div className="cap-head">
        <h3>Legenda</h3>
        {editable && assist?.(caption, apply)}
        <span className="spacer" />
        {multi && (
          <div className="cap-scope" role="radiogroup" aria-label="Que legenda usar">
            <button role="radio" aria-checked={!own} className={!own ? "on" : ""} disabled={!editable}
              onClick={() => own && setOwn({ caption: "", hashtags: "" })}>Igual em todas</button>
            <button role="radio" aria-checked={own} className={own ? "on" : ""} disabled={!editable}
              onClick={() => !own && setOwn({ caption: post.caption, hashtags: post.hashtags })}><PlatformIcon name={net} size={12} /> Só {net}</button>
          </div>
        )}
      </div>
      <div className="cap-body">
        <AutoText key={net + own} value={caption} editable={editable} placeholder="Escreve a legenda…"
          onCommit={(t) => (own ? setOwn({ caption: t }) : onPatch({ caption: t }))} />
        <div className="cap-tags">
          <AutoText key={net + own + "h"} value={hashtags} editable={editable} placeholder="#hashtags"
            onCommit={(t) => (own ? setOwn({ hashtags: t }) : onPatch({ hashtags: t }))} />
        </div>
      </div>
      <div className="cap-foot tiny muted">
        <span>{own ? `Esta legenda só aparece no ${net}.` : multi ? `Esta legenda aparece em: ${sharing.join(", ")}.` : ""}</span>
        <span className="spacer" />
        {limit ? <span>{len.toLocaleString("pt-PT")} / {limit.toLocaleString("pt-PT")}</span> : null}
      </div>
      {checks.length > 0 && (
        <details className="cap-check">
          <summary>{issues.length ? `${issues.length} ${issues.length === 1 ? "sugestão" : "sugestões"} para o ${net}` : `Legenda pronta para o ${net}`}</summary>
          <ul>{checks.map((c) => <li key={c.text} className={c.ok ? "ok" : "no"}><span aria-hidden>{c.ok ? "✓" : "•"}</span> {c.text}</li>)}</ul>
          <span className="tiny muted">{CAPTION_RULES[net]?.note}</span>
        </details>
      )}
    </div>
  );
}

/** Caixa com a proporção certa, para o designer ver o formato de relance. */
function RatioBox({ ratio, size = 26 }: { ratio: string; size?: number }) {
  const [w, h] = ratio.split(":").map(Number);
  const r = w / (h || 1);
  const bw = r >= 1 ? size : Math.round(size * r);
  const bh = r >= 1 ? Math.round(size / r) : size;
  return <span className="ratio-box" style={{ width: bw, height: bh }} aria-hidden />;
}

export function References({ post, editable, onPatch, upload }: { post: Post; editable: boolean; onPatch: (p: Partial<Post>) => void; upload?: (f: File) => Promise<string> }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const add = async (files: FileList | null) => {
    if (!files || !upload) return;
    setBusy(true);
    const added = [];
    for (const f of Array.from(files).slice(0, 9)) {
      try { added.push({ id: uid("r"), url: await upload(f), note: "" }); } catch { /* ignora */ }
    }
    setBusy(false);
    onPatch({ refs: [...post.refs, ...added] });
  };
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row">
        <h3>Referências visuais</h3>
        <span className="spacer" />
        {editable && (
          <>
            <button className="btn sm ghost" onClick={() => onPatch({ refs: [...post.refs, { id: uid("r"), url: "", note: "Descreve a referência" }] })}>
              <Plus /> Nota
            </button>
            <button className="btn sm" onClick={() => fileRef.current?.click()} disabled={busy}>
              <Upload /> {busy ? "A carregar…" : "Imagem"}
            </button>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
          </>
        )}
      </div>
      {post.refs.length === 0 ? (
        editable ? (
          <button type="button" className="dropzone" onClick={() => fileRef.current?.click()}>Carrega imagens de referência ou acrescenta notas para o moodboard.</button>
        ) : <div className="dropzone">Sem referências visuais.</div>
      ) : (
        <div className="refs">
          {post.refs.map((r, i) => (
            <Media key={r.id} url={r.url} seed={post.id + i} className="ref">
              {(r.note || editable) && (
                <div className="note">
                  <AutoText
                    value={r.note}
                    editable={editable}
                    placeholder="Nota"
                    onCommit={(note) => onPatch({ refs: post.refs.map((x) => (x.id === r.id ? { ...x, note } : x)) })}
                  />
                </div>
              )}
              {editable && (
                <button className="btn sm icon-btn x" aria-label="Remover referência" onClick={() => onPatch({ refs: post.refs.filter((x) => x.id !== r.id) })}>
                  <Trash2 />
                </button>
              )}
            </Media>
          ))}
        </div>
      )}
      {(post.moodboard_note || editable) && (
        <div className="small">
          <span className="muted">Moodboard · </span>
          <AutoText value={post.moodboard_note} editable={editable} placeholder="Ambiente, luz, cores, tipo de fotografia…" onCommit={(moodboard_note) => onPatch({ moodboard_note })} />
        </div>
      )}
    </div>
  );
}

/** O briefing completo. À esquerda o que inspira (referências e legenda), à direita o guia para o designer. */
export function Brief({ post, brand, editable, onPatch, upload, net, assist }: { post: Post; brand?: Brand; editable: boolean; onPatch: (p: Partial<Post>) => void; upload?: (f: File) => Promise<string>; net?: string; assist?: (net: string, current: string, apply: (caption: string, hashtags: string) => void) => React.ReactNode }) {
  const video = isVideo(post);
  const platforms = post.platforms.length ? post.platforms : [];
  const cur = net && platforms.includes(net) ? net : platforms[0] ?? "Instagram";
  const main = variantOf(post, cur).ratio || defaultRatio(cur, post.format);
  const [w, h] = main.split(":").map(Number);
  const setSlide = (id: string, text: string) => onPatch({ slides: post.slides.map((s) => (s.id === id ? { ...s, text } : s)) });
  return (
    <div className="card pad">
      <div className="brief-grid">
        <div className="col" style={{ gap: 18 }}>
          <References post={post} editable={editable} onPatch={onPatch} upload={upload} />
          <CaptionEditor post={post} net={cur} editable={editable} onPatch={onPatch} rules={brandCheck(brand)} assist={assist ? (c, a) => assist(cur, c, a) : undefined} />
        </div>
        <div className="col brief-guide">
          <section>
            <div className="guide-head"><span className="step">1</span><h2>A ideia</h2></div>
            <div className="idea">
              <AutoText value={post.concept} editable={editable} placeholder="O conceito em duas frases: o que se vê e porquê." onCommit={(concept) => onPatch({ concept })} className="idea-text" />
            </div>
            <div className="idea-meta">
              <div><span className="lbl">Objetivo</span><AutoText value={post.objective} editable={editable} placeholder="Para que serve esta publicação" onCommit={(objective) => onPatch({ objective })} /></div>
              <div><span className="lbl">Como medimos</span><AutoText value={post.kpi} editable={editable} placeholder="Guardados, partilhas, cliques…" onCommit={(kpi) => onPatch({ kpi })} /></div>
            </div>
          </section>

          <section>
            <div className="guide-head"><span className="step">2</span><h2>O que entregar</h2><span className="spacer" /><span className="small muted"><FormatIcon format={post.format} /> {post.format}</span></div>
            {platforms.length === 0 ? (
              <p className="small muted">Escolhe as redes no topo da página para ver os tamanhos a entregar.</p>
            ) : (
              <div className="deliver">
                {platforms.map((pl) => {
                  const v = variantOf(post, pl);
                  const size = RATIOS.find((r) => r.v === v.ratio)?.size ?? "";
                  return (
                    <div key={pl} className={`deliver-row ${pl === cur && platforms.length > 1 ? "cur" : ""}`}>
                      <span className="pl"><PlatformIcon name={pl} size={15} /> {pl}</span>
                      <span className="size">
                        <RatioBox ratio={v.ratio} />
                        {editable ? (
                          <select className="select sm-select" value={v.ratio} aria-label={`Tamanho para ${pl}`}
                            onChange={(e) => onPatch({ variants: withVariant(post, pl, { ratio: e.target.value }) })}>
                            {RATIOS.map((r) => <option key={r.v} value={r.v}>{r.label} · {r.size}</option>)}
                          </select>
                        ) : (
                          <b>{v.ratio} · {size}</b>
                        )}
                      </span>
                      <span className="copy-tag">{v.own ? `Legenda só ${pl}` : "Legenda igual"}</span>
                      <div className="note">
                        <AutoText value={v.note} editable={editable} placeholder="Notas só para esta rede (ex.: logótipo mais pequeno, sem texto no terço de cima)"
                          onCommit={(note) => onPatch({ variants: withVariant(post, pl, { note }) })} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section>
            <div className="guide-head">
              <span className="step">3</span><h2>{video ? "Guião e texto no ecrã" : "Imagem a imagem"}</h2>
              <span className="spacer" />
              {post.slides.length > 0 && <span className="small muted">{post.slides.length} {video ? "textos" : post.slides.length === 1 ? "imagem" : "imagens"}</span>}
            </div>
            {(video || post.script) && (
              <div className="spec" style={{ marginBottom: 12 }}>
                <span className="lbl">Guião</span>
                <AutoText value={post.script} editable={editable} placeholder="Planos, tempos e falas" onCommit={(script) => onPatch({ script })} />
              </div>
            )}
            <div className="story" style={{ ["--ar" as string]: `${w} / ${h}` }}>
              {post.slides.map((sl, i) => (
                <div key={sl.id} className="frame">
                  <div className="frame-box">
                    <span className="n">{i + 1}</span>
                    {editable && (
                      <button className="btn ghost sm icon-btn x" aria-label={`Remover ${video ? "texto" : "imagem"} ${i + 1}`} onClick={() => onPatch({ slides: post.slides.filter((x) => x.id !== sl.id) })}><Trash2 size={12} /></button>
                    )}
                    <AutoText rich value={sl.text} editable={editable} placeholder="Título e texto desta imagem" onCommit={(t) => setSlide(sl.id, t)} className="frame-text" />
                  </div>
                </div>
              ))}
              {editable && (
                <button className="frame add" onClick={() => onPatch({ slides: [...post.slides, { id: uid("s"), text: "" }] })}>
                  <span className="frame-box"><Plus /> {video ? "Texto no ecrã" : "Imagem"}</span>
                </button>
              )}
            </div>
            {post.slides.length === 0 && !editable && <p className="small muted">Sem textos definidos.</p>}
            {editable && <p className="tiny faint" style={{ marginTop: 8 }}>Cada cartão tem a proporção de {cur} ({main}). Escreve **assim** para pôr o título a negrito.</p>}
          </section>
          {brand && <BrandGuide brand={brand} pillar={post.pillar} />}
        </div>
      </div>
    </div>
  );
}

/** Propriedades da publicação (estado, data, formato…), só para a equipa. */
export function Properties({ post, onPatch, brands, projects = [] }: { post: Post; onPatch: (p: Partial<Post>) => void; brands: Brand[]; projects?: Project[] }) {
  return (
    <details className="card pad details">
      <summary><h2 style={{ display: "inline", fontSize: 15 }}>Mais detalhes</h2> <span className="muted small">responsável, prazos, projeto, marca</span></summary>
      <div className="grid g4" style={{ gap: 12, marginTop: 16 }}>
        <label className="field"><span>Marca</span>
          <select className="select" value={post.brand_id} onChange={(e) => onPatch({ brand_id: e.target.value })}>
            {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Responsável</span>
          <input className="input" list="owners" value={post.owner} placeholder="Design, Vídeo…" onChange={(e) => onPatch({ owner: e.target.value })} />
          <datalist id="owners"><option value="Design" /><option value="Vídeo" /><option value="Design / fotografia" /></datalist>
        </label>
        <label className="field"><span>Entrega dos criativos</span><input className="input" type="date" value={post.due} onChange={(e) => onPatch({ due: e.target.value })} /></label>
        <label className="field"><span>Cliente aprova até</span><input className="input" type="date" value={post.approve_by} onChange={(e) => onPatch({ approve_by: e.target.value })} /></label>
        <label className="field"><span>Projeto / campanha</span>
          <select className="select" value={post.project_id} onChange={(e) => onPatch({ project_id: e.target.value })}>
            <option value="">Nenhum</option>
            {projects.filter((p) => p.brand_id === post.brand_id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      </div>
    </details>
  );
}

export function VersionsPanel({
  versions, canUpload, onUpload, onToggleFinal, onRemove, onSetPlatform, seed, platform = "", multi = false, ratioOf,
}: {
  versions: Version[]; canUpload: boolean; onUpload?: (f: File, note: string, platform: string) => Promise<void>;
  onToggleFinal?: (v: Version) => void; onRemove?: (v: Version) => void; onSetPlatform?: (v: Version, platform: string) => void;
  seed: string; platform?: string; multi?: boolean; ratioOf?: (platform: string) => string;
}) {
  const [over, setOver] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [onlyHere, setOnlyHere] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const send = async (files: FileList | null) => {
    if (!files?.length || !onUpload) return;
    setBusy(true);
    for (const f of Array.from(files)) await onUpload(f, note, multi && onlyHere ? platform : "");
    setNote("");
    setBusy(false);
  };
  const ratio = (pl: string) => (ratioOf && pl ? ratioOf(pl) : "4:5").replace(":", " / ");
  const list = multi && platform ? versions.filter((v) => !v.platform || v.platform === platform) : versions;
  return (
    <div className="card pad col" style={{ gap: 14 }}>
      <div className="row">
        <h2>Ficheiros</h2>
        {multi && platform && <span className="small muted row" style={{ gap: 4 }}>para <PlatformIcon name={platform} size={13} /> {platform}</span>}
        <span className="spacer" /><span className="muted small">{list.length ? `${list.length} ${list.length === 1 ? "versão" : "versões"}` : ""}</span>
      </div>
      {canUpload && (
        <div
          className={`dropzone ${over ? "over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files); }}
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={18} /> <div>{busy ? "A carregar…" : "Arrasta o grafismo ou o vídeo para aqui, ou clica para escolher."}</div>
          <input ref={fileRef} type="file" accept="image/*,video/*,application/pdf" multiple hidden onChange={(e) => send(e.target.files)} />
        </div>
      )}
      {canUpload && (
        <div className="row wrap" style={{ gap: 8 }}>
          <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder="Nota para esta versão (opcional)" value={note} onChange={(e) => setNote(e.target.value)} />
          {multi && platform && (
            <label className="row small muted" style={{ gap: 6, cursor: "pointer" }}>
              <input type="checkbox" checked={onlyHere} onChange={(e) => setOnlyHere(e.target.checked)} /> Só para {platform}{ratioOf ? ` (${ratioOf(platform)})` : ""}
            </label>
          )}
        </div>
      )}
      {list.length === 0 ? (
        <p className="muted small">Ainda não há ficheiros carregados.</p>
      ) : (
        <div className="grid g3" style={{ gap: 12 }}>
          {list.map((v) => (
            <div key={v.id} className="col" style={{ gap: 6 }}>
              <a href={v.url} target="_blank" rel="noreferrer">
                <Media url={v.url} kind={v.kind} seed={seed + v.n} style={{ aspectRatio: ratio(v.platform || platform) }} controls />
              </a>
              <div className="row small" style={{ gap: 6 }}>
                <b>V{v.n}</b>
                {v.final && <span className="chip t-sage"><Star /> Final</span>}
                <span className="spacer" />
                <span className="faint tiny">{relTime(v.created_at)}</span>
              </div>
              {multi && (
                <span className="tiny muted">
                  {v.platform ? `Só ${v.platform}` : "Todas as redes"}
                  {onSetPlatform && platform && (
                    <> · <button className="linklike tiny" onClick={() => onSetPlatform(v, v.platform ? "" : platform)}>{v.platform ? "usar em todas" : `só ${platform}`}</button></>
                  )}
                </span>
              )}
              {v.note && <div className="small muted">{v.note}</div>}
              <div className="tiny faint">{v.by}</div>
              {(onToggleFinal || onRemove) && (
                <div className="row" style={{ gap: 4 }}>
                  {onToggleFinal && <button className="btn sm" onClick={() => onToggleFinal(v)}>{v.final ? "Tirar de final" : "Marcar como final"}</button>}
                  {onRemove && <button className="btn sm ghost icon-btn" aria-label="Apagar versão" onClick={() => onRemove(v)}><Trash2 /></button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const ROLE_NAME: Record<string, string> = { cliente: "cliente", criativo: "design e vídeo" };

export function Conversation({ comments, me, onSend, title = "Conversa", allowInternal = false }: { comments: Comment[]; me: Comment["role"]; onSend: (text: string, internal: boolean) => void; title?: string; allowInternal?: boolean }) {
  const [text, setText] = useState("");
  const [internal, setInternal] = useState(false);
  const list = [...comments].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <h2>{title}</h2>
      <div className="thread" role="log" aria-live="polite" aria-label={title}>
        {list.length === 0 && <p className="muted small">Ainda sem mensagens.</p>}
        {list.map((c) => (
          <div key={c.id} className={`msg ${c.role === "sistema" ? "sys" : c.role === me ? "mine" : ""} ${c.internal ? "internal" : ""}`}>
            {c.role !== "sistema" && <div className="who">{c.author}{ROLE_NAME[c.role] ? ` (${ROLE_NAME[c.role]})` : ""} · {relTime(c.created_at)}{c.internal && <span className="int-tag">Só equipa</span>}</div>}
            {c.text}
          </div>
        ))}
      </div>
      <form className="col" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onSend(text.trim(), allowInternal && internal); setText(""); } }}>
        <div className="row">
          <label className="sr-only" htmlFor={`msg-${me}`}>Mensagem</label>
          <input id={`msg-${me}`} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={internal ? "Nota só para a equipa" : "Escreve uma mensagem"} />
          <button className="btn primary" type="submit">Enviar</button>
        </div>
        {allowInternal && (
          <label className="row small muted" style={{ gap: 6, cursor: "pointer" }}>
            <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
            Nota interna: o cliente e os criativos não a veem
          </label>
        )}
      </form>
    </div>
  );
}

export function FormatLine({ post }: { post: Post }) {
  return (
    <span className="row small muted" style={{ gap: 6 }}>
      <FormatIcon format={post.format} /> {post.format}
      {post.platforms.map((p) => <PlatformIcon key={p} name={p} size={14} />)}
    </span>
  );
}


const TONE: [string, string][] = [["formal", "próxima"], ["séria", "divertida"], ["técnica", "simples"], ["contida", "entusiasta"]];
/** Guia da marca para quem cria: o pilar, o tom pretendido e as palavras, vindos da página Estratégia. */
function BrandGuide({ brand, pillar }: { brand: Brand; pillar: string }) {
  const d = brand.pillar_details.find((x) => x.name === pillar);
  const t = brand.strat?.voice?.target ?? [];
  const tone = t.length === 4 ? TONE.map(([a, b], i) => (t[i] >= 60 ? b : t[i] <= 40 ? a : "")).filter(Boolean) : [];
  const avoid = brand.words_avoid.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 8);
  if (!d?.description && !tone.length && !avoid.length) return null;
  return (
    <section>
      <div className="guide-head"><span className="step">4</span><h2>Tom e pilar</h2></div>
      <div className="col small" style={{ gap: 6 }}>
        {pillar && <span><b>{pillar}</b>{d?.share != null ? ` · ${d.share}% do calendário` : ""}{d?.description ? `: ${d.description}` : ""}</span>}
        {tone.length > 0 && <span><b>Tom:</b> {tone.join(", ")}.</span>}
        {brand.strat?.voice?.pick && <span className="muted">Exemplo da voz: “{brand.strat.voice.pick}”</span>}
        {avoid.length > 0 && <span><b>Evitar:</b> {avoid.join(", ")}.</span>}
      </div>
    </section>
  );
}
