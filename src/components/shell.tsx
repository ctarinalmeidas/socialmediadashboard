"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays, ChevronsUpDown, Check, Columns3, Home, Link2, LogOut, Menu, Plug, Plus, Search, Sparkles,
  BookOpen, ThumbsUp, BarChart3, FileText, Lightbulb, TrendingUp, FolderKanban, Target, History,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { BrandAvatar } from "./ui";
import { emptyPost } from "@/lib/seed";
import { today, uid } from "@/lib/format";

function BrandSwitcher() {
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
          <strong>{brand?.name ?? "Todas as marcas"}</strong>
        </span>
        <ChevronsUpDown size={15} className="muted" />
      </button>
      {open && (
        <div className="brand-menu" role="listbox">
          <button role="option" aria-selected={brandId === "all"} onClick={() => { setBrandId("all"); setOpen(false); }}>
            <BrandAvatar brand={null} />
            <span style={{ flex: 1 }}>Todas as marcas</span>
            {brandId === "all" && <Check size={15} />}
          </button>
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
          <Link href="/marca?nova=1" onClick={() => setOpen(false)} className="row small" style={{ padding: "7px 9px", color: "var(--muted)" }}>
            <Plus size={15} /> Nova marca
          </Link>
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

  const waiting = db.posts.filter((p) => (brandId === "all" || p.brand_id === brandId) && p.status === "Para aprovação").length;
  const inProd = db.posts.filter((p) => (brandId === "all" || p.brand_id === brandId) && (p.status === "Briefing" || p.status === "Em produção")).length;

  const nav = [
    { label: "Planear", items: [
      { href: "/", icon: Home, text: "Visão geral" },
      { href: "/calendario", icon: CalendarDays, text: "Calendário" },
      { href: "/producao", icon: Columns3, text: "Produção", count: inProd },
      { href: "/aprovacoes", icon: ThumbsUp, text: "Aprovações", count: waiting },
      { href: "/registo", icon: History, text: "Registo diário" },
    ]},
    { label: "Analisar", items: [
      { href: "/desempenho", icon: BarChart3, text: "Desempenho" },
      { href: "/relatorios", icon: FileText, text: "Relatórios" },
    ]},
    { label: "Estratégia", items: [
      { href: "/ideias", icon: Lightbulb, text: "Banco de ideias" },
      { href: "/tendencias", icon: TrendingUp, text: "Tendências" },
      { href: "/projetos", icon: FolderKanban, text: "Projetos" },
      { href: "/objetivos", icon: Target, text: "Objetivos" },
    ]},
    { label: "Marca", items: [
      { href: "/marca", icon: BookOpen, text: "Ficha da marca" },
      { href: "/marca/inteligencia", icon: Sparkles, text: "Inteligência e estratégia" },
    ]},
    { label: "Partilhar", items: [
      { href: "/partilhar", icon: Link2, text: "Links partilhados" },
      { href: "/integracoes", icon: Plug, text: "Integrações" },
    ]},
  ];

  const isActive = (href: string) => (href === "/" ? path === "/" : path === href || (href !== "/marca" && path.startsWith(href + "/")) || (href === "/calendario" && path.startsWith("/publicacao")));

  const newPost = () => {
    const b = brandId !== "all" ? brandId : db.brands[0]?.id;
    if (!b) return router.push("/marca?nova=1");
    const p = { ...emptyPost(uid("p_"), b, today()), title: "Nova publicação" };
    upsert("posts", p);
    router.push(`/publicacao/${p.id}?editar=1`);
  };

  return (
    <div className="window">
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="logo">
          <span className="logo-mark" /> Digital Connection
        </div>
        <BrandSwitcher />
        {nav.map((g) => (
          <div key={g.label}>
            <div className="nav-label">{g.label}</div>
            <nav className="nav">
              {g.items.map((i) => (
                <Link key={i.href} href={i.href} className={isActive(i.href) ? "active" : ""}>
                  <i.icon /> {i.text}
                  {"count" in i && i.count ? <span className="count">{i.count}</span> : null}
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
      <main className="main">
        <div className="topbar">
          <button className="btn ghost icon-btn only-mobile" onClick={() => setOpen(true)} aria-label="Menu">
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
        <div className="content">{ready ? children : <div className="empty">A carregar…</div>}</div>
      </main>
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">{t.text}</div>
        ))}
      </div>
    </div>
  );
}

