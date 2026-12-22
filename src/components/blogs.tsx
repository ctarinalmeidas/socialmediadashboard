"use client";
/**
 * Blogs do setor (plano aprovado pela Cat a 22/12). Dois separadores: Artigos (lista por tipo e, ao lado, a adaptação
 * à marca, que se guarda no banco de ideias) e Fontes (os blogs que o painel encontrou, seguir ou não, acrescentar).
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ExternalLink, Plus, RefreshCw } from "lucide-react";
import { useStore } from "@/lib/store";
import { useBlogs } from "@/lib/use-blogs";
import { isLive } from "@/lib/api-client";
import { safeUrl, today } from "@/lib/format";
import { ARTICLE_TYPES, TYPE_PLURAL, blogPrefs, domainOf, shownArticles, timely, type ArticleType, type BlogArticle, type BlogPrefs, type BlogsData } from "@/lib/blogs-shared";
import type { IdeaDraft } from "@/lib/idea-bank";
import type { Brand } from "@/lib/types";
import { SaveIdea, useIdeaBank } from "./save-idea";

const PAGE = 12;
const dateOf = (d: string) => (d ? new Date(d).toLocaleDateString("pt-PT", { day: "numeric", month: "short", year: "numeric" }).replace(/\./g, "").replace(/ de /g, " ") : "");
const nameOf = (d: BlogsData | undefined, domain: string) => d?.sources.find((s) => s.domain === domain)?.name ?? domain;

function draftOf(a: BlogArticle, source: string): IdeaDraft {
  const x = a.adapt!;
  return {
    title: x.title, page: "Blogs", section: source, href: `/blogs?artigo=${a.id}`, url: a.url, pillar: x.pillar, format: x.format,
    why: [`Abertura: ${x.hook}`, `Estrutura: ${x.structure.join("; ")}`, `Imagem: ${x.visual}`, x.confirm.length ? `A confirmar com a marca: ${x.confirm.join("; ")}` : "", `Artigo: ${a.title}`].filter(Boolean).join("\n"),
  };
}

function Detail({ a, brand, source, onBack }: { a: BlogArticle; brand: Brand; source: string; onBack: () => void }) {
  const x = a.adapt!;
  const url = safeUrl(a.url);
  return (
    <section className="bl-det" aria-label="Adaptação à marca">
      <button type="button" className="btn ghost sm bl-back" onClick={onBack}><ChevronLeft aria-hidden /> Artigos</button>
      <div className="bl-det-h">
        <div>
          <span className="small muted">{["Adaptação à marca", x.format, x.pillar].filter(Boolean).join(" · ")}</span>
          <h2>{x.title}</h2>
        </div>
        <SaveIdea brand={brand} draft={draftOf(a, source)} />
      </div>
      <p className="bl-hook">{x.hook}</p>
      <div><h3>Estrutura</h3><ol>{x.structure.map((s, i) => <li key={i}>{s}</li>)}</ol></div>
      <div><h3>Imagem</h3><p>{x.visual}</p></div>
      {x.confirm.length > 0 && <div><h3>A confirmar com a marca</h3>{x.confirm.map((c, i) => <p key={i}>{c}</p>)}</div>}
      <div className="bl-src">
        <span className="small muted">Artigo de origem{a.k ? `, encontrado por “${a.k}”` : ""}</span>
        {url ? <a href={url} target="_blank" rel="noopener noreferrer">{source}: {a.title} <ExternalLink aria-hidden /></a> : <span>{source}: {a.title}</span>}
      </div>
    </section>
  );
}

function Articles({ brand, data, busy, hasKw }: { brand: Brand; data?: BlogsData; busy: boolean; hasKw: boolean }) {
  const wanted = useSearchParams().get("artigo") ?? "";
  const { savedAs } = useIdeaBank(brand);
  const now = today();
  const all = useMemo(() => shownArticles(data, blogPrefs(brand), now), [data, brand, now]);
  const [type, setType] = useState<ArticleType | "">("");
  const [sel, setSel] = useState(wanted);
  const [open, setOpen] = useState(!!wanted);
  const [n, setN] = useState(PAGE);
  const top = useRef<HTMLDivElement>(null);
  const types = ARTICLE_TYPES.filter((t) => all.some((a) => a.type === t));
  const list = type && types.includes(type) ? all.filter((a) => a.type === type) : all;
  const cur = list.find((a) => a.id === sel) ?? list[0];
  // No telemóvel a adaptação ocupa o lugar da lista: volta-se ao topo ao abrir e ao fechar.
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } if (window.matchMedia("(max-width: 900px)").matches) top.current?.scrollIntoView({ block: "start" }); }, [open]);

  if (!cur) {
    return (
      <div className="card empty">
        {!hasKw ? <><h3>Faltam as palavras-chave da marca</h3><p>Os blogs são encontrados a partir delas.</p><Link className="btn" href="/marca" style={{ marginTop: 12 }}>Abrir a Marca</Link></>
          : busy ? <><h3>A procurar blogs do setor</h3><p>Os primeiros artigos aparecem dentro de alguns minutos.</p></>
          : <><h3>Ainda sem artigos</h3><p>{isLive ? "“Atualizar artigos” procura blogs do setor a partir das palavras-chave da marca." : "Em modo demonstração não há recolha de blogs."}</p></>}
      </div>
    );
  }
  return (
    <>
      <div className="bl-types" role="group" aria-label="Tipo de artigo" ref={top}>
        <button type="button" aria-pressed={!type} onClick={() => { setType(""); setOpen(false); }}>Todos</button>
        {types.map((t) => <button type="button" key={t} aria-pressed={type === t} onClick={() => { setType(t); setN(PAGE); setOpen(false); }}>{TYPE_PLURAL[t]}</button>)}
      </div>
      <div className={`bl-grid${open ? " open" : ""}`}>
        <div className="bl-list">
          {list.slice(0, Math.max(n, list.indexOf(cur) + 1)).map((a) => {
            const soon = timely(a, now);
            return (
              <button type="button" key={a.id} className="bl-i" aria-pressed={a.id === cur.id} onClick={() => { setSel(a.id); setOpen(true); }}>
                <span className="small muted">{[a.type, nameOf(data, a.domain) + (a.lang ? `, em ${a.lang}` : ""), dateOf(a.date)].filter(Boolean).join(" · ")}</span>
                <b>{a.title}</b>
                {soon && <span className="bl-soon">{soon}</span>}
                {savedAs({ title: a.adapt!.title, page: "Blogs" }) && <span className="bl-saved">No banco de ideias</span>}
              </button>
            );
          })}
          {list.length > n && <button type="button" className="btn sm bl-more" onClick={() => setN(n + PAGE)}>Mostrar mais {Math.min(PAGE, list.length - n)}</button>}
        </div>
        <Detail key={cur.id} a={cur} brand={brand} source={nameOf(data, cur.domain)} onBack={() => setOpen(false)} />
      </div>
    </>
  );
}

function Sources({ brand, data, onAdd }: { brand: Brand; data?: BlogsData; onAdd: () => void }) {
  const { upsert } = useStore();
  const prefs = blogPrefs(brand);
  const off = new Set(prefs.off ?? []);
  const [v, setV] = useState("");
  const [msg, setMsg] = useState("");
  const have = data?.sources ?? [];
  const rows = [...have, ...(prefs.own ?? []).filter((d) => !have.some((s) => s.domain === d)).map((d) => ({ domain: d, name: d, k: [] as string[], own: true, feed: undefined }))];
  const count = (d: string) => (data?.articles ?? []).filter((a) => a.domain === d && a.adapt).length;
  const save = (p: BlogPrefs) => upsert("brands", { ...brand, strat: { ...brand.strat, blogs: { ...prefs, ...p } } });
  const flip = (d: string) => void save({ off: off.has(d) ? [...off].filter((x) => x !== d) : [...off, d] });
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const d = domainOf(v);
    if (!d) return setMsg("Este endereço não é válido.");
    if (rows.some((r) => r.domain === d)) {
      if (off.has(d)) flip(d);
      setV("");
      return setMsg("Este blog já está na lista.");
    }
    setMsg(""); setV("");
    await save({ own: [...(prefs.own ?? []), d], off: [...off].filter((x) => x !== d) });
    onAdd();
  };
  return (
    <div className="card pad bl-sources">
      {rows.length === 0 && <p className="muted">Ainda sem blogs encontrados.</p>}
      <ul>
        {rows.map((s) => {
          const on = !off.has(s.domain), n = count(s.domain);
          return (
            <li key={s.domain}>
              <div><b>{s.name}</b>{s.name !== s.domain && <span className="small muted">{s.domain}</span>}</div>
              <span className="small">{s.own ? "Acrescentada pela equipa" : s.k.length ? `Encontrada por ${s.k.join(", ")}` : ""}</span>
              <span className="small muted">{s.feed === undefined ? "Por verificar" : `${n} ${n === 1 ? "artigo" : "artigos"}`}</span>
              <button type="button" className={`btn sm bl-follow${on ? " on" : ""}`} aria-pressed={on} aria-label={`Seguir ${s.name}`} onClick={() => flip(s.domain)}>{on ? "A seguir" : "Seguir"}</button>
            </li>
          );
        })}
      </ul>
      <form className="bl-add" onSubmit={add}>
        <label htmlFor="bl-new">Acrescentar um blog</label>
        <input id="bl-new" className="input" value={v} onChange={(e) => { setV(e.target.value); setMsg(""); }} placeholder="Endereço do blog" inputMode="url" autoCapitalize="none" autoCorrect="off" />
        <button className="btn primary" disabled={!v.trim()}><Plus aria-hidden /> Acrescentar</button>
        {msg && <span className="small muted" role="status">{msg}</span>}
      </form>
    </div>
  );
}

export function BlogsPage({ brand }: { brand: Brand }) {
  const { toast } = useStore();
  const { data, busy, err, hasKw, run } = useBlogs(brand);
  const refresh = async () => {
    if (!isLive) return toast("Em modo demonstração não há recolha de blogs.");
    const n = await run("tudo");
    if (n !== null) toast(n ? `${n} ${n === 1 ? "artigo novo" : "artigos novos"}.` : "Sem artigos novos desta vez.");
  };
  const [tab, setTab] = useState<"artigos" | "fontes">("artigos");
  return (
    <>
      <div className="page-head">
        <div><h1>Blogs</h1></div>
        <span className="spacer" />
        <span className="small muted bl-at" role="status">{busy ? "Pode demorar alguns minutos" : data ? `Atualizado a ${new Date(data.at).toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short" })}` : ""}</span>
        {hasKw && <button type="button" className="btn primary" onClick={() => void refresh()} disabled={busy}><RefreshCw className={busy ? "spin" : ""} aria-hidden /> {busy ? "A atualizar" : "Atualizar artigos"}</button>}
        <div className="seg" role="group" aria-label="Vista">
          <button type="button" aria-pressed={tab === "artigos"} onClick={() => setTab("artigos")}>Artigos</button>
          <button type="button" aria-pressed={tab === "fontes"} onClick={() => setTab("fontes")}>Fontes</button>
        </div>
      </div>
      {err && <p className="small late-ink" role="alert">{err}</p>}
      {tab === "artigos" ? <Articles brand={brand} data={data} busy={busy} hasKw={hasKw} /> : <Sources brand={brand} data={data} onAdd={() => { if (isLive && !busy) void run("fontes"); }} />}
    </>
  );
}
