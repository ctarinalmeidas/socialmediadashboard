/**
 * Notas da marca (pedido da Cat a 22/12): apontamentos livres, em texto corrido ou checklist, com estado e, se fizer sentido, ligados a uma reunião.
 * Guardadas em `insights` (`kind = 'note'`, uma linha por nota), sem migração. Nunca saem nos links partilhados.
 */
import type { Insight } from "./types";

export interface NoteItem { id: string; text: string; done: boolean; quote?: string }
export interface Note {
  id: string;
  brand_id: string;
  created_at: string;
  title: string;
  body: string;
  items: NoteItem[];
  status: NoteStatus;
  /** Como se escreve a nota. O que já existe no outro formato continua à vista. */
  format: "texto" | "lista";
  meeting: { name: string; date: string } | null;
  transcript: string;
  updated_at: string;
}
/** `info` = nota só de informação, sem nada a fazer. */
export type NoteStatus = "fazer" | "curso" | "concluida" | "info";
export const STATUS_LABEL: Record<NoteStatus, string> = { fazer: "Por fazer", curso: "Em curso", concluida: "Concluída", info: "Sem estado" };

type Rows = Pick<Insight, "id" | "brand_id" | "kind" | "data" | "created_at">[];

export function notesOf(insights: Rows, brandId: string): Note[] {
  return insights
    .filter((i) => i.brand_id === brandId && i.kind === "note")
    .map((i) => {
      const d = i.data as unknown as Partial<Note>;
      return {
        id: i.id, brand_id: i.brand_id, created_at: i.created_at,
        title: d.title ?? "", body: d.body ?? "", items: d.items ?? [], status: d.status ?? "fazer", format: d.format ?? "texto",
        meeting: d.meeting ?? null, transcript: d.transcript ?? "", updated_at: d.updated_at ?? i.created_at,
      };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function noteRow(n: Note): Insight {
  const { id, brand_id, created_at, ...data } = n;
  return { id, brand_id, kind: "note", data: { ...data, updated_at: new Date().toISOString() } as unknown as Insight["data"], sources: [], created_at };
}

export const emptyNote = (id: string, brandId: string): Note => {
  const at = new Date().toISOString();
  return { id, brand_id: brandId, created_at: at, title: "", body: "", items: [], status: "fazer", format: "texto", meeting: null, transcript: "", updated_at: at };
};

export const pointsOf = (n: Note) => n.items.filter((i) => i.text.trim());
export const isBlank = (n: Note) => !n.title.trim() && !n.body.trim() && !pointsOf(n).length && !n.transcript.trim() && !n.meeting?.name;

/** Marcar pontos acerta o estado: todos marcados, concluída; alguns, em curso; nenhum, por fazer. O estado escolhido à mão mantém-se até ao próximo ponto marcado. */
export function withItems(n: Note, items: NoteItem[]): Note {
  const p = items.filter((i) => i.text.trim());
  if (!p.length) return { ...n, items };
  const done = p.filter((i) => i.done).length;
  return { ...n, items, status: done === p.length ? "concluida" : done ? "curso" : n.status === "concluida" ? "fazer" : n.status };
}

/** Escolher o estado à mão. Concluir a nota marca todos os pontos. */
export function setStatus(n: Note, status: NoteStatus): Note {
  return { ...n, status, items: status === "concluida" ? n.items.map((i) => ({ ...i, done: true })) : n.items };
}

export const noteTitle = (n: Note) => n.title.trim() || n.body.trim().split("\n")[0].slice(0, 80) || pointsOf(n)[0]?.text || "Nota sem título";

/** Tira os tempos e a numeração das transcrições .vtt e .srt; o resto fica tal e qual. */
export function cleanTranscript(raw: string): string {
  return raw.replace(/^\uFEFF/, "").split(/\r?\n/)
    .filter((l) => !/^WEBVTT/.test(l) && !/-->/.test(l) && !/^\d+$/.test(l.trim()))
    .map((l) => l.replace(/<v ([^>]+)>/g, "$1: ").replace(/<\/?[a-z][^>]*>/gi, ""))
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const flat = (s: string) => s.toLowerCase().replace(/[“”«»"]/g, "").replace(/\s+/g, " ").trim();

/** Só ficam os pontos com uma frase que existe mesmo no texto e que ainda não estão na nota. */
export function checkPoints(points: { text: string; quote: string }[], transcript: string, have: NoteItem[]): { text: string; quote: string }[] {
  const t = flat(transcript);
  const seen = new Set(have.map((i) => flat(i.text)));
  return points.filter((p) => {
    const q = flat(p.quote ?? ""), k = flat(p.text ?? "");
    if (!k || q.length < 8 || !t.includes(q) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
