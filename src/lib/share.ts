import { CLIENT_STATUSES, CREATIVE_STATUSES } from "./constants";
import type { Approval, Brand, Comment, Post, Report, ShareLink, Version } from "./types";

export interface SharePayload {
  link: ShareLink;
  brand: Brand | null;
  posts: Post[];
  versions: Version[];
  comments: Comment[];
  /** só para o cliente: relatórios publicados da marca */
  reports: Report[];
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
    owner: "", due: "",
  };
}

export function clientVersions(posts: Post[], versions: Version[]): Version[] {
  const out: Version[] = [];
  for (const p of posts) {
    const list = versions.filter((v) => v.post_id === p.id).sort((a, b) => b.n - a.n);
    const v = list.find((x) => x.final) ?? list[0];
    if (v) out.push(v);
  }
  return out;
}

/** O cliente só vê relatórios publicados da sua marca. */
export function clientReports(link: ShareLink, reports: Report[]): Report[] {
  if (link.role !== "cliente") return [];
  return reports.filter((r) => r.brand_id === link.brand_id && r.published).sort((a, b) => b.period_to.localeCompare(a.period_to));
}

export function buildPayload(link: ShareLink, brand: Brand | null, posts: Post[], versions: Version[], comments: Comment[], reports: Report[] = []): SharePayload {
  const scoped = scopePosts(link, posts);
  const ids = new Set(scoped.map((p) => p.id));
  if (link.role === "cliente") {
    return {
      link, brand,
      posts: scoped.map(clientSafePost),
      versions: clientVersions(scoped, versions),
      // a conversa com o cliente; mensagens internas da equipa com criativos não aparecem
      comments: comments.filter((c) => ids.has(c.post_id) && c.role !== "criativo"),
      reports: clientReports(link, reports),
    };
  }
  return {
    link, brand, posts: scoped,
    versions: versions.filter((v) => ids.has(v.post_id)),
    comments: comments.filter((c) => ids.has(c.post_id) && c.role !== "cliente"),
    reports: [],
  };
}

export type ShareAction =
  | { action: "decide"; post_id: string; part: "visual" | "copy"; value: Approval; name: string }
  | { action: "comment"; post_id: string; text: string; name: string }
  | { action: "upload-url"; post_id: string; filename: string }
  | { action: "version"; post_id: string; path: string; kind: Version["kind"]; filename: string; note: string; name: string };
