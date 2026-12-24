"use client";
/** O texto de uma peça ou de uma recomendação, igual em todas as páginas: a frase principal e, por baixo e mais leve, a que a acompanha. */
import { useCallback, useMemo } from "react";
import { useStore } from "@/lib/store";
import { pieceText, type PieceText } from "@/lib/piece-text";
import { namesOf } from "@/lib/voice-shared";
import type { Brand, CompetitorPost } from "@/lib/types";

// Os nomes próprios tiram-se das legendas uma vez por recolha, e não uma vez por cartão.
const cache = new WeakMap<CompetitorPost[], Map<string, Map<string, string>>>();
function namesFor(brand: Pick<Brand, "id" | "name">, posts: CompetitorPost[]) {
  const by = cache.get(posts) ?? new Map<string, Map<string, string>>(), k = `${brand.id}|${brand.name}`;
  if (!by.has(k)) by.set(k, namesOf(brand.name, posts.filter((p) => p.competitor_id === `self-${brand.id}`)));
  cache.set(posts, by);
  return by.get(k)!;
}

export function usePiece(brand: Pick<Brand, "id" | "name">): (text: string, sub?: string) => PieceText {
  const { db } = useStore();
  const { id, name } = brand;
  const names = useMemo(() => namesFor({ id, name }, db.competitor_posts), [id, name, db.competitor_posts]);
  return useCallback((text, sub) => pieceText(text, names, sub), [names]);
}

export function PieceCopy({ brand, text, sub }: { brand: Pick<Brand, "id" | "name">; text: string; sub?: string }) {
  const p = usePiece(brand)(text, sub);
  return <span className="pc"><b>{p.head}</b>{p.sub && <span>{p.sub}</span>}</span>;
}
