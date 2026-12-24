"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { liveBackend, localBackend, TABLES, type Backend } from "./backend";
import { isLive, supabase } from "./supabase";
import type { Brand, DB, Post, Row, TableName } from "./types";
import { SEED } from "./seed";
import { uid } from "./format";
import { reopened } from "./idea-bank";

interface Toast {
  id: number;
  text: string;
  action?: ToastAction;
}
export interface ToastAction { label: string; href: string }

interface Store {
  db: DB;
  ready: boolean;
  mode: "demo" | "live";
  userEmail: string;
  /** Nome da pessoa: o que escreveu no painel, senão o da equipa (`team_members.name`). Vazio quando não se sabe. */
  userName: string;
  setUserName: (name: string) => Promise<boolean>;
  brandId: string; // "all" ou id da marca
  setBrandId: (id: string) => void;
  brand: Brand | null;
  brandOf: (id: string) => Brand | undefined;
  visiblePosts: Post[];
  upsert: <T extends TableName>(table: T, row: Row<T>) => Promise<void>;
  remove: (table: TableName, id: string) => Promise<void>;
  upload: (file: File, folder: string) => Promise<string>;
  toast: (text: string, action?: ToastAction) => void;
  toasts: Toast[];
  signOut: () => Promise<void>;
}

/** No painel a sério começa vazio: o exemplo da Damatta só existe no modo demonstração. */
const START: DB = isLive ? (Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as DB) : SEED;

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore fora do DataProvider");
  return s;
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const backend = useRef<Backend | null>(null);
  const [db, setDb] = useState<DB>(START);
  const [ready, setReady] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [userName, setName] = useState("");
  const [brandId, setBrandIdState] = useState("all");
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = useCallback((text: string, action?: ToastAction) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 6000 : 3200);
  }, []);

  const apply = useCallback((table: TableName, row: Record<string, unknown> | null, id: string) => {
    setDb((prev) => {
      const list = prev[table] as { id: string }[];
      const next = row
        ? list.some((r) => r.id === id)
          ? list.map((r) => (r.id === id ? (row as unknown as { id: string }) : r))
          : [...list, row as unknown as { id: string }]
        : list.filter((r) => r.id !== id);
      return { ...prev, [table]: next };
    });
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("smd-brand");
    if (saved) setBrandIdState(saved);
    let unsub = () => {};
    let cancelled = false;
    (async () => {
      if (isLive) {
        const sb = supabase()!;
        const { data } = await sb.auth.getSession();
        if (!data.session) {
          router.replace("/entrar");
          return;
        }
        const user = data.session.user, email = user.email ?? "";
        setUserEmail(email);
        const own = String(user.user_metadata?.name ?? "").trim();
        if (own) setName(own);
        else void sb.from("team_members").select("name").ilike("email", email.replace(/[\\%_]/g, "\\$&")).maybeSingle().then(({ data: row }) => { if (!cancelled && row?.name) setName(String(row.name).trim()); });
        backend.current = liveBackend();
      } else {
        backend.current = localBackend();
        setUserEmail("modo demonstração");
        setName(localStorage.getItem("smd-name") ?? "");
      }
      try {
        const loaded = await backend.current.load();
        if (cancelled) return;
        setDb(loaded);
      } catch (e) {
        console.error(e);
        toast("Não foi possível carregar os dados. Confirma o acesso ao Supabase.");
      }
      unsub = backend.current.subscribe(apply);
      setReady(true);
    })();
    return () => {
      cancelled = true;
      unsub();
    };
  }, [apply, router, toast]);

  const setBrandId = useCallback((id: string) => {
    setBrandIdState(id);
    localStorage.setItem("smd-brand", id);
  }, []);

  const dbRef = useRef(db);
  dbRef.current = db;
  const meRef = useRef("");
  meRef.current = userEmail && userEmail !== "modo demonstração" ? userEmail.split("@")[0] : "Equipa";

  /** Regista no "Registo diário" o que mudou e quem mudou. */
  const describe = (table: TableName, r: Record<string, unknown>): { text: string; brand: string; post: string } | null => {
    const cur = dbRef.current;
    if (table === "posts") {
      const prev = cur.posts.find((p) => p.id === r.id);
      if (!prev) return { text: `Criou a publicação “${r.title}”`, brand: String(r.brand_id), post: String(r.id) };
      if (prev.status !== r.status) return { text: `“${r.title}” passou de ${prev.status} para ${r.status}`, brand: String(r.brand_id), post: String(r.id) };
      return null;
    }
    if (table === "versions" && !cur.versions.some((v) => v.id === r.id)) {
      const post = cur.posts.find((p) => p.id === r.post_id);
      return { text: `Carregou a V${r.n} de “${post?.title ?? ""}”`, brand: post?.brand_id ?? "", post: String(r.post_id) };
    }
    const created = (list: { id: string }[]) => !list.some((x) => x.id === r.id);
    if (table === "ideas" && created(cur.ideas)) return { text: `Nova ideia: “${r.title}”`, brand: String(r.brand_id), post: "" };
    if (table === "projects" && created(cur.projects)) return { text: `Novo projeto: “${r.name}”`, brand: String(r.brand_id), post: "" };
    if (table === "goals" && created(cur.goals)) return { text: `Novo objetivo: “${r.name}”`, brand: String(r.brand_id), post: "" };
    if (table === "brands" && created(cur.brands)) return { text: `Criou a marca ${r.name}`, brand: String(r.id), post: "" };
    if (table === "share_links" && created(cur.share_links)) return { text: `Criou o link “${r.label}”`, brand: String(r.brand_id), post: "" };
    return null;
  };

  const upsert = useCallback(
    async <T extends TableName>(table: T, row: Row<T>) => {
      const r = row as unknown as Record<string, unknown> & { id: string };
      if (table === "posts") r.updated_at = new Date().toISOString();
      const entry = table === "log" ? null : describe(table, r);
      apply(table, r, r.id);
      if (entry) {
        const l = { id: uid("l_"), brand_id: entry.brand, post_id: entry.post, text: entry.text, by: meRef.current, created_at: new Date().toISOString() };
        apply("log", l, l.id);
        backend.current?.upsert("log", l).catch(() => {});
      }
      try {
        await backend.current?.upsert(table, r);
      } catch (e) {
        console.error(e);
        toast("Não foi possível guardar. Tenta outra vez.");
      }
    },
    [apply, toast],
  );

  const remove = useCallback(
    async (table: TableName, id: string) => {
      if (table === "posts") {
        const p = dbRef.current.posts.find((x) => x.id === id);
        if (p) {
          const l = { id: uid("l_"), brand_id: p.brand_id, post_id: "", text: `Apagou “${p.title}”`, by: meRef.current, created_at: new Date().toISOString() };
          apply("log", l, l.id);
          backend.current?.upsert("log", l).catch(() => {});
        }
        // A ideia que deu origem à publicação volta a ficar por usar.
        for (const i of dbRef.current.ideas.filter((x) => x.score?.post === id)) {
          const back = reopened(i);
          apply("ideas", back as unknown as Record<string, unknown>, back.id);
          backend.current?.upsert("ideas", back as unknown as { id: string }).catch(() => {});
        }
      }
      apply(table, null, id);
      try {
        await backend.current?.remove(table, id);
      } catch (e) {
        console.error(e);
        toast("Não foi possível apagar.");
      }
    },
    [apply, toast],
  );

  const upload = useCallback(async (file: File, folder: string) => {
    if (!backend.current) throw new Error("sem backend");
    try { return await backend.current.upload(file, folder); }
    catch (e) {
      console.error(e);
      toast(`Não foi possível carregar “${file.name}”. Confirme o tamanho do ficheiro e tente outra vez.`);
      throw e;
    }
  }, [toast]);

  /** Guarda o nome na conta da pessoa (Supabase Auth), para aparecer em qualquer computador. */
  const setUserName = useCallback(async (name: string) => {
    const v = name.trim().slice(0, 40);
    if (isLive) {
      const { error } = await supabase()!.auth.updateUser({ data: { name: v } });
      if (error) { toast("Não foi possível guardar o nome. Tente outra vez."); return false; }
    } else localStorage.setItem("smd-name", v);
    setName(v);
    return true;
  }, [toast]);

  const signOut = useCallback(async () => {
    await supabase()?.auth.signOut();
    router.replace("/entrar");
  }, [router]);

  const value = useMemo<Store>(() => {
    const brandOf = (id: string) => db.brands.find((b) => b.id === id);
    const brand = brandId === "all" ? null : brandOf(brandId) ?? null;
    const visiblePosts = db.posts
      .filter((p) => brandId === "all" || p.brand_id === brandId)
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    return {
      db, ready, mode: isLive ? "live" : "demo", userEmail, userName, setUserName, brandId, setBrandId, brand, brandOf,
      visiblePosts, upsert, remove, upload, toast, toasts, signOut,
    };
  }, [db, ready, userEmail, userName, setUserName, brandId, setBrandId, upsert, remove, upload, toast, toasts, signOut]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
