"use client";
/**
 * Produtos e serviços (Marca, separador próprio; pedido e plano aprovados pela Cat a 22/12). Tudo o que a marca vende, por
 * gama, com a ficha lida na página de cada produto. Recolhe sozinho; a equipa só atualiza, acrescenta por link ou retira.
 * O que o site não diz aparece como "Não indicado no site". Regras em `products-shared.ts`.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Plus, RefreshCw, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { isLive } from "@/lib/api-client";
import { stratOf } from "@/lib/strategy";
import { useProducts } from "@/lib/use-products";
import { articleKey, domainOf, flat } from "@/lib/blogs-shared";
import { fmt } from "@/lib/metrics";
import { dayMonth, safeUrl, today } from "@/lib/format";
import { buildCatalog, currentPrice, mentions, money, onSale, pendingProducts, productPrefs, shownProducts, type Product, type ProductPrefs } from "@/lib/products-shared";
import type { Brand } from "@/lib/types";
import { Media } from "./ui";

const ALL = "Todos";
const groupOf = (p: Product) => p.group || (p.kind === "servico" ? "Serviços" : "Outros");

export function BrandProducts({ brand }: { brand: Brand }) {
  const { upsert, toast } = useStore();
  const { data, busy, err, hasSite, run } = useProducts(brand);
  const prefs = productPrefs(brand);
  const [group, setGroup] = useState(ALL);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState("");
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState("");
  const [undo, setUndo] = useState<string | null>(null);
  const detRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setSel(new URLSearchParams(location.search).get("produto") ?? ""); }, []);

  const items = useMemo(() => shownProducts(data, prefs), [data, prefs.off]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => [...items.reduce((m, p) => m.set(groupOf(p), (m.get(groupOf(p)) ?? 0) + 1), new Map<string, number>())], [items]);
  const active = groups.some(([g]) => g === group) ? group : ALL;
  const list = items.filter((p) => (active === ALL || groupOf(p) === active) && flat(p.name).includes(flat(q)));
  const open = items.find((p) => p.id === sel) ?? list[0];
  const left = pendingProducts(data, prefs).length;

  /** As escolhas mudam logo o resumo que o modelo recebe: um produto retirado deixa de entrar em propostas. */
  const savePrefs = (next: ProductPrefs) =>
    upsert("brands", { ...brand, strat: { ...stratOf(brand), products: next, ...(data ? { catalog: buildCatalog(data, next) } : {}) } });

  const remove = (p: Product) => {
    void savePrefs({ off: [...new Set([...(prefs.off ?? []), p.id])], own: (prefs.own ?? []).filter((u) => articleKey(u) !== articleKey(p.url)) });
    if (sel === p.id) setSel("");
    setUndo(p.id);
  };
  const restore = () => {
    const p = data?.items.find((x) => x.id === undo);
    void savePrefs({ off: (prefs.off ?? []).filter((id) => id !== undo), own: p?.own ? [...(prefs.own ?? []), p.url] : prefs.own });
    setUndo(null);
  };
  const update = async () => {
    if (!isLive) { toast("Os produtos são recolhidos na versão ligada."); return; }
    const added = await run("tudo");
    if (added !== null) toast(added ? `${added} ${added === 1 ? "produto novo" : "produtos novos"}.` : "Produtos atualizados.");
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = link.trim();
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    if (!domainOf(url)) { toast("O link não é válido."); return; }
    if (!isLive) { toast("Os produtos são recolhidos na versão ligada."); return; }
    const known = data?.items.find((p) => articleKey(p.url) === articleKey(url) && p.from !== "pagina");
    await savePrefs({ off: (prefs.off ?? []).filter((id) => id !== known?.id), own: [...(prefs.own ?? []).filter((u) => articleKey(u) !== articleKey(url)), url] });
    setLink(""); setAdding(false);
    if (known) setSel(known.id);
    if ((await run("links")) !== null) toast("Página lida.");
  };
  const pick = (id: string) => {
    setSel(id);
    if (window.matchMedia("(max-width: 900px)").matches) requestAnimationFrame(() => detRef.current?.scrollIntoView({ block: "start" }));
  };

  return (
    <div className="card pd">
      <div className="pd-h">
        <div>
          <h2>Produtos e serviços</h2>
          <span className="small muted" aria-live="polite">
            {busy ? (left && data ? `A ler as páginas: ${left} por ler` : "A ler o site da marca") : data ? `Preços lidos a ${dayMonth(data.at.slice(0, 10))}` : ""}
          </span>
        </div>
        <span className="spacer" />
        <button className="btn" aria-expanded={adding} onClick={() => setAdding(!adding)}><Plus /> Acrescentar</button>
        <button className="btn primary" disabled={busy || !hasSite} onClick={() => void update()}><RefreshCw className={busy ? "spin" : ""} /> {busy ? "A atualizar" : "Atualizar produtos"}</button>
      </div>
      {adding && (
        <form className="pd-add" onSubmit={(e) => void add(e)}>
          <input className="input" autoFocus value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link da página do produto ou serviço" aria-label="Link da página do produto ou serviço" />
          <button className="btn primary" disabled={busy || !link.trim()}>Ler página</button>
        </form>
      )}
      {undo && (
        <div className="pd-un" role="status">
          <span>Produto retirado. Não volta na próxima atualização.</span>
          <button onClick={restore}>Repor</button>
        </div>
      )}
      {err && <p className="pd-err" role="alert">{err}</p>}

      {!items.length ? (
        <p className="pd-none muted">
          {busy ? "Os produtos aparecem aqui à medida que as páginas são lidas."
            : !hasSite ? "Falta o link do site na Ficha da marca. Os produtos e serviços são recolhidos a partir dele."
            : "Ainda não há produtos nem serviços recolhidos."}
        </p>
      ) : (
        <>
          <div className="pd-f">
            <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar" aria-label="Procurar produto ou serviço" />
            <div className="pd-ch" role="group" aria-label="Gama">
              {[[ALL, items.length] as [string, number], ...groups].map(([g, n]) => <button key={g} aria-pressed={active === g} onClick={() => setGroup(g)}>{g} <span>{n}</span></button>)}
            </div>
          </div>
          <div className="pd-w">
            <div className="pd-l">
              {!list.length && <p className="muted">Nenhum resultado para esta pesquisa.</p>}
              {groups.filter(([g]) => list.some((p) => groupOf(p) === g)).map(([g]) => (
                <section key={g} aria-label={g}>
                  <h3>{g}</h3>
                  {list.filter((p) => groupOf(p) === g).map((p) => (
                    <div className="pd-r" key={p.id}>
                      <button className="pd-o" aria-pressed={open?.id === p.id} onClick={() => pick(p.id)}>
                        <Media url={p.images[0]} seed={p.id} className="pd-im" />
                        <span className="pd-n">{p.name}{p.gone && <small>Descontinuado</small>}</span>
                        <Price p={p} at={data!.at} />
                      </button>
                      <button className="pd-x" aria-label={`Retirar ${p.name}`} onClick={() => remove(p)}><X /></button>
                    </div>
                  ))}
                </section>
              ))}
            </div>
            <div className="pd-d" ref={detRef}>{open && <Detail key={open.id} p={open} brand={brand} at={data!.at} />}</div>
          </div>
        </>
      )}
    </div>
  );
}

function Price({ p, at }: { p: Product; at: string }) {
  const now = currentPrice(p, at, today());
  if (now === null) return <span className="pd-p">{p.priceText ?? ""}</span>;
  return <span className="pd-p">{onSale(p, at, today()) && <s>{money(p.regular!, p.currency)}</s>}<span>{money(now, p.currency)}</span></span>;
}

const NONE = <span className="muted">Não indicado no site</span>;
function Detail({ p, brand, at }: { p: Product; brand: Brand; at: string }) {
  const { db } = useStore();
  const [img, setImg] = useState(0);
  const d = p.detail;
  const sale = onSale(p, at, today());
  const posts = useMemo(() => db.competitor_posts
    .filter((x) => x.competitor_id === `self-${brand.id}` && mentions(p.name, x.caption, brand.name))
    .sort((a, b) => b.posted_at.localeCompare(a.posted_at)), [db.competitor_posts, brand, p.name]);
  const link = safeUrl(p.url);
  return (
    <article aria-label={p.name}>
      <Media url={p.images[img]} seed={p.id} className="pd-hero" />
      {p.images.length > 1 && (
        <div className="pd-th" role="group" aria-label="Imagens">
          {p.images.map((u, i) => <button key={u} aria-label={`Imagem ${i + 1}`} aria-pressed={i === img} onClick={() => setImg(i)}><Media url={u} seed={u} className="pd-im" /></button>)}
        </div>
      )}
      <h2>{p.name}</h2>
      <p className="pd-dp">
        <Price p={p} at={at} />
        {sale && <span className="muted">Em promoção{p.until ? ` até ${dayMonth(p.until)}` : ""}</span>}
        <span className="muted">{groupOf(p)}</span>
        {p.gone && <span className="muted">Já não aparece no site</span>}
      </p>
      <dl>
        <Row k="Descrição">{p.text || d?.description || p.short ? <span className="pd-text">{p.text || d?.description || p.short}</span> : NONE}</Row>
        <Row k="Argumentos">{d?.args.length ? <ul>{d.args.map((a) => <li key={a}>{a}</li>)}</ul> : NONE}</Row>
        <Row k={d?.composition ? d.label : "Composição"}>{d?.composition || NONE}</Row>
        <Row k="Utilização">{d?.use || NONE}</Row>
        {d?.audience && <Row k="Para quem">{d.audience}</Row>}
        {p.options.map((o) => <Row key={o.k} k={o.k}>{o.v}</Row>)}
        {d?.features.map((f, i) => <Row key={i} k={f.k}>{f.v}</Row>)}
        {p.sku && <Row k="Referência">{p.sku}</Row>}
        <Row k="Publicações">
          {posts.length ? (
            <ul className="pd-posts">
              {posts.slice(0, 3).map((x) => {
                const n = (x.likes ?? 0) + (x.comments ?? 0) + (x.shares ?? 0);
                const u = safeUrl(x.url);
                const t = `${dayMonth(x.posted_at.slice(0, 10))}, ${x.platform}`;
                return <li key={x.id}>{u ? <a href={u} target="_blank" rel="noreferrer">{t}</a> : t}<span className="muted">{x.likes === null && x.comments === null ? "Sem números" : `${fmt(n)} ${n === 1 ? "interação" : "interações"}`}</span></li>;
              })}
              {posts.length > 3 && <li className="muted">Mais {posts.length - 3} com o nome deste produto</li>}
            </ul>
          ) : <span className="muted">Nenhuma publicação recolhida refere este nome</span>}
        </Row>
      </dl>
      {!p.read_at && !p.gone && <p className="small muted">{(p.tries ?? 0) >= 2 ? "Não foi possível ler esta página. Ficam os dados do catálogo." : "Página por ler."}</p>}
      {link && <a className="btn sm" href={link} target="_blank" rel="noreferrer"><ExternalLink /> Ver no site</a>}
    </article>
  );
}
const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div><dt>{k}</dt><dd>{children}</dd></div>;
