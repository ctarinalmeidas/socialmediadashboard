"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays, ChevronsUpDown, Check, Columns3, Home, Link2, LogOut, Menu, Plus, Search, Sparkles,
  BookOpen, ThumbsUp, BarChart3, LayoutGrid, Users, Compass, Lightbulb, Megaphone, Newspaper, StickyNote, TrendingUp } from "lucide-react";
import { BrandPicker } from "./brand-picker";
import { NewBrand } from "./new-brand";
import { useStore } from "@/lib/store";
import { isBlank, notesOf } from "@/lib/notes";
import { BrandAvatar } from "./ui";
import { emptyPost } from "@/lib/seed";
import { today, uid } from "@/lib/format";

function BrandSwitcher({ onAll }: { onAll: () => void }) {
  const { db, brandId, setBrandId, brand } = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fn = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", fn);
    return () => document.removeEventListener("mousedown", fn);
  }, []);
  return (
    <div className="brand-switch" ref={ref}>
      <button className="brand-btn" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        <BrandAvatar brand={brand} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <small>Marca</small>
          <strong>{brand?.name ?? "Escolher marca"}</strong>
        </span>
        <ChevronsUpDown size={15} className="muted" />
      </button>
      {open && (
        <div className="brand-menu" role="listbox">
          {db.brands.map((b) => (
            <button key={b.id} role="option" aria-selected={brandId === b.id} onClick={() => { setBrandId(b.id); setOpen(false); }}>
              <BrandAvatar brand={b} />
              <span style={{ flex: 1 }}>
                {b.name}
                {b.placeholder && <span className="faint tiny"> · exemplo</span>}
              </span>
              {brandId === b.id && <Check size={15} />}
            </button>
          ))}
          <div style={{ borderTop: "1px solid var(--line)", margin: "6px 0 2px" }} />
          <button onClick={() => { setOpen(false); onAll(); }} className="small" style={{ color: "var(--muted)" }}>
            <LayoutGrid size={15} /> Ver todas as marcas
          </button>
        </div>
      )}
    </div>
  );
}

function GlobalSearch() {
  const { db, brandOf } = useStore();
  const [q, setQ] = useState("");
  const router = useRouter();
  const hits = useMemo(() => {
    if (q.trim().length < 2) return [];
    const s = q.toLowerCase();
    return db.posts.filter((p) => (p.title + " " + p.caption + " " + p.concept).toLowerCase().includes(s)).slice(0, 7);
  }, [q, db.posts]);
  return (
    <div style={{ position: "relative", flex: "0 1 320px", minWidth: 0 }}>
      <label className="search" style={{ width: "100%" }}>
        <Search />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar publicações" aria-label="Pesquisar" />
      </label>
      {hits.length > 0 && (
        <div className="brand-menu" style={{ minWidth: 320 }}>
          {hits.map((p) => (
            <button key={p.id} onClick={() => { setQ(""); router.push(`/publicacao/${p.id}`); }}>
              <span className="dot" style={{ background: brandOf(p.brand_id)?.color }} />
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.title || "Sem título"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { mode, ready, toasts, userEmail, signOut, db, brandId, upsert } = useStore();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [path]);
  const { setBrandId, brand } = useStore();
  // Em cada sessão, a primeira coisa é escolher a marca.
  const [picked, setPickedState] = useState<boolean | null>(null);
  useEffect(() => { setPickedState(sessionStorage.getItem("smd-picked") === "1"); }, []);
  const [creatingBrand, setCreatingBrand] = useState(false);
  const setPicked = (v: boolean) => { if (v) sessionStorage.setItem("smd-picked", "1"); else sessionStorage.removeItem("smd-picked"); setPickedState(v); };

  const waiting = db.posts.filter((p) => (brandId === "all" || p.brand_id === brandId) && p.status === "Para aprovação").length;
  const inProd = db.posts.filter((p) => (brandId === "all" || p.brand_id === brandId) && (p.status === "Briefing" || p.status === "Em produção")).length;

  const openNotes = brandId === "all" ? 0 : notesOf(db.insights, brandId).filter((n) => !isBlank(n) && (n.status === "fazer" || n.status === "curso")).length;

  const nav = [
    [
      { href: "/", icon: Home, text: "Visão geral", also: ["/registo"] },
      { href: "/estrategia", icon: Compass, text: "Estratégia" },
      { href: "/brainstorm", icon: Lightbulb, text: "Brainstorm de Ideias" },
      { href: "/calendario", icon: CalendarDays, text: "Calendário", also: ["/publicacao"], count: waiting },
      { href: "/notas", icon: StickyNote, text: "Notas", count: openNotes },
      { href: "/criacao", icon: Columns3, text: "Criação", count: inProd },
      { href: "/campanhas", icon: Megaphone, text: "Campanhas" },
    ],
    [
      { href: "/analitica", icon: BarChart3, text: "Analítica", also: ["/relatorios"] },
      { href: "/concorrentes", icon: Users, text: "Concorrentes" },
      { href: "/tendencias", icon: TrendingUp, text: "Tendências" },
      { href: "/blogs", icon: Newspaper, text: "Blogs" },
      { href: "/marca", icon: BookOpen, text: "Marca" },
    ],
  ];

  const isActive = (i: { href: string; also?: string[] }) =>
    (i.href === "/" ? path === "/" : path === i.href) || (i.also ?? []).some((a) => path === a || path.startsWith(a + "/"));

  const newPost = () => {
    const b = brandId !== "all" ? brandId : db.brands[0]?.id;
    if (!b) return router.push("/marca?nova=1");
    const p = { ...emptyPost(uid("p_"), b, today()), title: "Nova publicação" };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}?editar=1`);
  };

  if (!ready || picked === null) return <div className="window"><div /><main className="main"><div className="content"><div className="empty">A carregar…</div></div></main></div>;
  // links diretos (ex.: /publicacao/…) entram logo, com a marca da publicação
  if (!picked || !brand) {
    return (
      <>
        <BrandPicker
          onPick={(id) => { setBrandId(id); setPicked(true); if (path !== "/" && !brand) router.push("/"); }}
          onNew={() => setCreatingBrand(true)}
        />
        {creatingBrand && <NewBrand onClose={() => setCreatingBrand(false)} onCreated={() => { setPicked(true); router.push("/estrategia?passo=auditoria&auto=1"); }} />}
        <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className="toast">{t.text}</div>)}</div>
      </>
    );
  }

  return (
    <div className="window enter">
      <a className="skip-link" href="#conteudo">Saltar para o conteúdo</a>
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="logo">
          <span className="logo-mark" /> Digital Connection
        </div>
        <BrandSwitcher onAll={() => setPicked(false)} />
        {nav.map((g, gi) => (
          <div key={gi} className={gi ? "nav-sep" : ""}>
            <nav className="nav" aria-label={gi ? "Análise" : "Trabalho"}>
              {g.map((i) => (
                <Link key={i.href} href={i.href} className={isActive(i) ? "active" : ""} aria-current={isActive(i) ? "page" : undefined}>
                  <i.icon /> {i.text}
                  {"count" in i && i.count ? <span className="count" aria-label={`${i.count} pendentes`}>{i.count}</span> : null}
                </Link>
              ))}
            </nav>
          </div>
        ))}
        <div className="sidebar-foot">
          {mode === "demo" ? (
            <div className="mode-card">
              <b>Modo demonstração</b>
              Os dados ficam só neste browser. Liga o Supabase para trabalhar em equipa e em tempo real.
            </div>
          ) : (
            <div className="row small muted" style={{ padding: "0 8px" }}>
              <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{userEmail}</span>
              <button className="btn ghost sm icon-btn" onClick={signOut} aria-label="Terminar sessão" title="Terminar sessão">
                <LogOut />
              </button>
            </div>
          )}
        </div>
      </aside>
      {open && <div className="scrim only-mobile" onClick={() => setOpen(false)} />}
      <main className="main" id="conteudo" tabIndex={-1}>
        <div className="topbar">
          <button className="btn ghost icon-btn only-mobile" onClick={() => setOpen(true)} aria-label="Abrir menu" aria-expanded={open}>
            <Menu />
          </button>
          <GlobalSearch />
          <span className="spacer" />
          <span className={`live-pill ${mode === "demo" ? "demo" : ""}`} title={mode === "demo" ? "Sem servidor: dados locais" : "Sincronizado em tempo real"}>
            <span className="dot" /> <span className="hide-sm">{mode === "demo" ? "Local" : "Live"}</span>
          </span>
          <button className="btn primary" onClick={newPost}>
            <Plus /> <span className="hide-sm">Nova publicação</span>
          </button>
        </div>
        <div className="content page" key={path}>{children}</div>
      </main>
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">{t.text}{t.action && <Link href={t.action.href}>{t.action.label}</Link>}</div>
        ))}
      </div>
    </div>
  );
}

