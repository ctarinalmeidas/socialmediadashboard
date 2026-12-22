"use client";
import { localBackend, readLocal } from "./backend";
import { applyDecisionServer, decisionLine } from "./decide";
import { uid } from "./format";
import { buildPayload, linkValid, type ShareAction, type SharePayload } from "./share";
import { isLive, supabase } from "./supabase";
import type { Approval, Version } from "./types";

export interface ShareApi {
  load(): Promise<SharePayload | null>;
  decide(post_id: string, value: Approval, text: string, name: string): Promise<void>;
  comment(post_id: string, text: string, name: string): Promise<void>;
  addVersion(post_id: string, file: File, note: string, name: string, platform?: string): Promise<void>;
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
        if (r.status === 404) return null;
        if (!r.ok) throw new Error("Sem resposta do servidor.");
        return r.json();
      },
      decide: (post_id, value, text, name) => post({ action: "decide", post_id, part: "all", value, text, name }),
      comment: (post_id, text, name) => post({ action: "comment", post_id, text, name }),
      async addVersion(post_id, file, note, name, platform = "") {
        const { path, token: upToken } = await post({ action: "upload-url", post_id, filename: file.name });
        const { error } = await supabase()!.storage.from("media").uploadToSignedUrl(path, upToken, file, { contentType: file.type });
        if (error) throw error;
        await post({ action: "version", post_id, path, kind: kindOf(file), filename: file.name, note, name, platform });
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
      return buildPayload(link, db.brands.find((b) => b.id === link.brand_id) ?? null, db.posts, db.versions, db.comments);
    },
    async decide(post_id, value, text, name) {
      const db = readLocal();
      const p = db.posts.find((x) => x.id === post_id);
      if (!p) return;
      await be.upsert("posts", { ...applyDecisionServer(p, "all", value), updated_at: now() });
      const what = decisionLine(name, value);
      await be.upsert("comments", { id: uid("c_"), post_id, author: "Sistema", role: "sistema", text: what, created_at: now() });
      if (text) await be.upsert("comments", { id: uid("c_"), post_id, author: name, role: "cliente", text, created_at: new Date(Date.now() + 1).toISOString() });
      await be.upsert("log", { id: uid("l_"), brand_id: p.brand_id, post_id, text: `${what.replace(/\.$/, "")} “${p.title}” (cliente)`, by: name, created_at: now() });
    },
    async comment(post_id, text, name) {
      const db = readLocal();
      const link = db.share_links.find((l) => l.id === token)!;
      await be.upsert("comments", { id: uid("c_"), post_id, author: name, role: link.role, text, created_at: now() });
    },
    async addVersion(post_id, file, note, name, platform = "") {
      const db = readLocal();
      const n = Math.max(0, ...db.versions.filter((v) => v.post_id === post_id).map((v) => v.n)) + 1;
      const url = await be.upload(file, "versions");
      await be.upsert("versions", { id: uid("v_"), post_id, url, kind: kindOf(file), name: file.name, n, note, final: false, platform, by: name, created_at: now() });
      await be.upsert("comments", { id: uid("c_"), post_id, author: "Sistema", role: "sistema", text: `V${n} carregada por ${name}.`, created_at: now() });
      const p = db.posts.find((x) => x.id === post_id);
      await be.upsert("log", { id: uid("l_"), brand_id: p?.brand_id ?? "", post_id, text: `Carregou a V${n} de “${p?.title ?? ""}” (criativo)`, by: name, created_at: now() });
    },
  };
}
