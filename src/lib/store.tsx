"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { liveBackend, localBackend, type Backend } from "./backend";
import { isLive, supabase } from "./supabase";
import type { Brand, DB, Post, Row, TableName } from "./types";
import { SEED } from "./seed";

interface Toast {
  id: number;
  text: string;
}

interface Store {
  db: DB;
  ready: boolean;
  mode: "demo" | "live";
  userEmail: string;
  brandId: string; // "all" ou id da marca
  setBrandId: (id: string) => void;
  brand: Brand | null;
  brandOf: (id: string) => Brand | undefined;
  visiblePosts: Post[];
  upsert: <T extends TableName>(table: T, row: Row<T>) => Promise<void>;
  remove: (table: TableName, id: string) => Promise<void>;
  upload: (file: File, folder: string) => Promise<string>;
  toast: (text: string) => void;
  toasts: Toast[];
  signOut: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore fora do DataProvider");
  return s;
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const backend = useRef<Backend | null>(null);
  const [db, setDb] = useState<DB>(SEED);
  const [ready, setReady] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [brandId, setBrandIdState] = useState("all");
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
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
        setUserEmail(data.session.user.email ?? "");
        backend.current = liveBackend();
      } else {
        backend.current = localBackend();
        setUserEmail("modo demonstração");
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

  const upsert = useCallback(
    async <T extends TableName>(table: T, row: Row<T>) => {
      const r = row as unknown as Record<string, unknown> & { id: string };
      if (table === "posts") r.updated_at = new Date().toISOString();
      apply(table, r, r.id);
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
    return backend.current.upload(file, folder);
  }, []);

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
      db, ready, mode: isLive ? "live" : "demo", userEmail, brandId, setBrandId, brand, brandOf,
      visiblePosts, upsert, remove, upload, toast, toasts, signOut,
    };
  }, [db, ready, userEmail, brandId, setBrandId, upsert, remove, upload, toast, toasts, signOut]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
