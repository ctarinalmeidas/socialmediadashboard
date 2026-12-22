import { CLIENT_STATUSES, CREATIVE_STATUSES } from "./constants";
import type { Approval, Brand, Comment, Post, ShareLink, Version } from "./types";

export interface SharePayload {
  link: ShareLink;
  brand: Brand | null;
  posts: Post[];
  versions: Version[];
  comments: Comment[];
}

export function linkValid(link: ShareLink | undefined | null): link is ShareLink {
  if (!link || link.revoked) return false;
  if (link.expires_at && new Date(link.expires_at + "T23:59:59") < new Date()) return false;
  return true;
}

/** Que publicações este link pode ver. */
export function scopePosts(link: ShareLink, posts: Post[]): Post[] {
  const statuses = link.role === "cliente" ? CLIENT_STATUSES : CREATIVE_STATUSES;
  return posts
    .filter((p) => p.brand_id === link.brand_id)
    .filter((p) => (link.post_ids && link.post_ids.length ? link.post_ids.includes(p.id) : true))
    .filter((p) => statuses.includes(p.status))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/** O cliente só vê a versão final (ou a mais recente) e nunca o brief. */
export function clientSafePost(p: Post): Post {
  return {
    ...p,
    concept: "", objective: "", kpi: "", spec: "", slides: [], script: "", refs: [], moodboard_note: "",
    variants: (p.variants ?? []).map((v) => ({ ...v, note: "" })),
    owner: "", due: "",
  };
}

export function clientVersions(posts: Post[], versions: Version[]): Version[] {
  const out: Version[] = [];
  for (const p of posts) {
    const list = versions.filter((v) => v.post_id === p.id).sort((a, b) => b.n - a.n);
    // uma versão por rede (a final ou a mais recente), mais a geral
    for (const pl of ["", ...p.platforms]) {
      const mine = list.filter((x) => (x.platform || "") === pl);
      const v = mine.find((x) => x.final) ?? mine[0];
      if (v && !out.includes(v)) out.push(v);
    }
    if (!list.some((x) => out.includes(x)) && list[0]) out.push(list[0]);
  }
  return out;
}

/** Da marca, os links partilhados só levam o que se vê: nunca a estratégia, as notas nem as análises. */
function publicBrand(b: Brand | null): Brand | null {
  if (!b) return null;
  const { id, name, color, handle, logo_url, sector } = b;
  return { id, name, color, handle, logo_url, sector } as Brand;
}

export function buildPayload(link: ShareLink, brand: Brand | null, posts: Post[], versions: Version[], comments: Comment[]): SharePayload {
  const scoped = scopePosts(link, posts);
  const ids = new Set(scoped.map((p) => p.id));
  if (link.role === "cliente") {
    return {
      link, brand: publicBrand(brand),
      posts: scoped.map(clientSafePost),
      versions: clientVersions(scoped, versions),
      // a conversa com o cliente; mensagens internas da equipa com criativos não aparecem
      comments: comments.filter((c) => ids.has(c.post_id) && c.role !== "criativo" && !c.internal),
    };
  }
  return {
    link, brand: publicBrand(brand), posts: scoped,
    versions: versions.filter((v) => ids.has(v.post_id)),
    comments: comments.filter((c) => ids.has(c.post_id) && c.role !== "cliente" && !c.internal),
  };
}

export type ShareAction =
  | { action: "decide"; post_id: string; part?: "visual" | "copy" | "all"; value: Approval; text?: string; name: string }
  | { action: "comment"; post_id: string; text: string; name: string }
  | { action: "upload-url"; post_id: string; filename: string }
  | { action: "version"; post_id: string; path: string; kind: Version["kind"]; filename: string; note: string; name: string; platform?: string };
