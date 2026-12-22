"use client";
import { SEED } from "./seed";
import { supabase } from "./supabase";
import type { DB, TableName } from "./types";

export type ChangeHandler = (table: TableName, row: Record<string, unknown> | null, id: string) => void;

export interface Backend {
  mode: "demo" | "live";
  load(): Promise<DB>;
  upsert(table: TableName, row: { id: string; [k: string]: unknown }): Promise<void>;
  remove(table: TableName, id: string): Promise<void>;
  subscribe(cb: ChangeHandler): () => void;
  upload(file: File, folder: string): Promise<string>;
}

export const TABLES: TableName[] = [
  "brands",
  "posts",
  "versions",
  "comments",
  "share_links",
  "brand_intel",
  "strategy_messages",
  "stats",
  "ideas",
  "trends",
  "projects",
  "goals",
  "log",
  "competitors",
  "competitor_posts",
  "insights",
];

/* ---------------- Modo demonstração: localStorage + BroadcastChannel ---------------- */

// v4: sem dados inventados (só a Damatta, a partir do material da cat)
const KEY = "smd-db-v4";

export function readLocal(): DB {
  if (typeof window === "undefined") return structuredClone(SEED);
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(SEED);
    const parsed = JSON.parse(raw) as Partial<DB>;
    const db = structuredClone(SEED);
    for (const t of TABLES) if (Array.isArray(parsed[t])) (db[t] as unknown[]) = parsed[t] as unknown[];
    return db;
  } catch {
    return structuredClone(SEED);
  }
}

function writeLocal(db: DB) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    alertQuota();
  }
}

let warned = false;
function alertQuota() {
  if (warned) return;
  warned = true;
  console.warn("O armazenamento local está cheio. Liga o Supabase para guardar ficheiros grandes.");
}

export function resizeImage(file: File, max = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = reject;
    img.src = url;
  });
}

export function localBackend(): Backend {
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("smd") : null;
  return {
    mode: "demo",
    async load() {
      return readLocal();
    },
    async upsert(table, row) {
      const db = readLocal();
      const list = db[table] as { id: string }[];
      const i = list.findIndex((r) => r.id === row.id);
      if (i >= 0) list[i] = row;
      else list.push(row);
      writeLocal(db);
      channel?.postMessage({ table, row, id: row.id });
    },
    async remove(table, id) {
      const db = readLocal();
      (db[table] as { id: string }[]) = (db[table] as { id: string }[]).filter((r) => r.id !== id);
      writeLocal(db);
      channel?.postMessage({ table, row: null, id });
    },
    subscribe(cb) {
      if (!channel) return () => {};
      const fn = (e: MessageEvent) => cb(e.data.table, e.data.row, e.data.id);
      channel.addEventListener("message", fn);
      return () => channel.removeEventListener("message", fn);
    },
    async upload(file) {
      if (file.type.startsWith("image/")) return resizeImage(file);
      // Em modo demonstração os vídeos só ficam visíveis nesta sessão.
      return URL.createObjectURL(file);
    },
  };
}

/* ---------------- Modo live: Supabase (Postgres + Realtime + Storage) ---------------- */

export function liveBackend(): Backend {
  const sb = supabase()!;
  return {
    mode: "live",
    async load() {
      // O Supabase devolve no máximo 1000 linhas por pedido: as tabelas maiores leem-se por páginas, senão faltavam dados sem aviso.
      const PAGE = 1000;
      const all = async (t: TableName) => {
        const rows: unknown[] = [];
        for (let from = 0; ; from += PAGE) {
          const { data, error } = await sb.from(t).select("*").order("id").range(from, from + PAGE - 1);
          if (error) throw error;
          rows.push(...(data ?? []));
          if ((data?.length ?? 0) < PAGE) return rows;
        }
      };
      const recentLog = async () => {
        const { data, error } = await sb.from("log").select("*").order("created_at", { ascending: false }).limit(600);
        if (error) throw error;
        return (data ?? []) as unknown[];
      };
      const results = await Promise.all(TABLES.map((t) => (t === "log" ? recentLog() : all(t))));
      const db = {} as DB;
      TABLES.forEach((t, i) => { (db[t] as unknown[]) = results[i]; });
      return db;
    },
    async upsert(table, row) {
      const { error } = await sb.from(table).upsert(row);
      if (error) throw error;
    },
    async remove(table, id) {
      const { error } = await sb.from(table).delete().eq("id", id);
      if (error) throw error;
    },
    subscribe(cb) {
      const ch = sb.channel("db");
      ch.on("postgres_changes", { event: "*", schema: "public" }, (payload) => {
        const table = payload.table as TableName;
        if (!TABLES.includes(table)) return;
        if (payload.eventType === "DELETE") cb(table, null, (payload.old as { id: string }).id);
        else cb(table, payload.new as Record<string, unknown>, (payload.new as { id: string }).id);
      }).subscribe();
      return () => {
        sb.removeChannel(ch);
      };
    },
    async upload(file, folder) {
      const ext = file.name.split(".").pop() || "bin";
      const path = `${folder}/${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from("media").upload(path, file, { contentType: file.type });
      if (error) throw error;
      return sb.storage.from("media").getPublicUrl(path).data.publicUrl;
    },
  };
}
