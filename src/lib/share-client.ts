"use client";
import { localBackend, readLocal } from "./backend";
import { applyDecisionServer } from "./decide";
import { uid } from "./format";
import { buildPayload, linkValid, type ShareAction, type SharePayload } from "./share";
import { isLive, supabase } from "./supabase";
import type { Approval, Version } from "./types";

export interface ShareApi {
  load(): Promise<SharePayload | null>;
  decide(post_id: string, part: "visual" | "copy", value: Approval, name: string): Promise<void>;
  comment(post_id: string, text: string, name: string): Promise<void>;
  addVersion(post_id: string, file: File, note: string, name: string): Promise<void>;
}

const kindOf = (f: File): Version["kind"] => (f.type.startsWith("video") ? "video" : f.type.startsWith("image") ? "image" : "file");

export function shareApi(token: string): ShareApi {
  if (isLive) {
    const post = async (body: ShareAction) => {
      const r = await fetch(`/api/share/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Erro");
      return r.json();
    };
    return {
      async load() {
        const r = await fetch(`/api/share/${token}`, { cache: "no-store" });
        return r.ok ? r.json() : null;
      },
      decide: (post_id, part, value, name) => post({ action: "decide", post_id, part, value, name }),
      comment: (post_id, text, name) => post({ action: "comment", post_id, text, name }),
      async addVersion(post_id, file, note, name) {
        const { path, token: upToken } = await post({ action: "upload-url", post_id, filename: file.name });
        const { error } = await supabase()!.storage.from("media").uploadToSignedUrl(path, upToken, file, { contentType: file.type });
        if (error) throw error;
        await post({ action: "version", post_id, path, kind: kindOf(file), filename: file.name, note, name });
      },
    };
  }

  // Modo demonstração: os dados vivem no localStorage deste browser.
  const be = localBackend();
  const now = () => new Date().toISOString();
  return {
    async load() {
      const db = readLocal();
      const link = db.share_links.find((l) => l.id === token);
      if (!linkValid(link)) return null;
      return buildPayload(link, db.brands.find((b) => b.id === link.brand_id) ?? null, db.posts, db.versions, db.comments, db.reports);
    },
    async decide(post_id, part, value, name) {
      const db = readLocal();
      const p = db.posts.find((x) => x.id === post_id);
      if (!p) return;
      await be.upsert("posts", { ...applyDecisionServer(p, part, value), updated_at: now() });
      const what = value === "ok" ? `${name} aprovou ${part === "visual" ? "o visual" : "o texto"}.` : `${name} pediu alterações ${part === "visual" ? "ao visual" : "ao texto"}.`;
      await be.upsert("comments", { id: uid("c_"), post_id, author: "Sistema", role: "sistema", text: what, created_at: now() });
      await be.upsert("log", { id: uid("l_"), brand_id: p.brand_id, post_id, text: `${what.replace(/\.$/, "")} em “${p.title}” (cliente)`, by: name, created_at: now() });
    },
    async comment(post_id, text, name) {
      const db = readLocal();
      const link = db.share_links.find((l) => l.id === token)!;
      await be.upsert("comments", { id: uid("c_"), post_id, author: name, role: link.role, text, created_at: now() });
    },
    async addVersion(post_id, file, note, name) {
      const db = readLocal();
      const n = Math.max(0, ...db.versions.filter((v) => v.post_id === post_id).map((v) => v.n)) + 1;
      const url = await be.upload(file, "versions");
      await be.upsert("versions", { id: uid("v_"), post_id, url, kind: kindOf(file), name: file.name, n, note, final: false, by: name, created_at: now() });
      await be.upsert("comments", { id: uid("c_"), post_id, author: "Sistema", role: "sistema", text: `V${n} carregada por ${name}.`, created_at: now() });
      const p = db.posts.find((x) => x.id === post_id);
      await be.upsert("log", { id: uid("l_"), brand_id: p?.brand_id ?? "", post_id, text: `Carregou a V${n} de “${p?.title ?? ""}” (criativo)`, by: name, created_at: now() });
    },
  };
}
