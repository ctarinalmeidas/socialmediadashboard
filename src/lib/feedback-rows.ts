/** A resposta de `/api/comments` nas linhas de `insights` em que fica guardada: o que se recolheu e a avaliação de cada texto. */
import { FIT_ID, type FitData } from "./feedback-fit-shared";
import { COMMENTS_ID, type CommentsData } from "./feedback-shared";
import type { BrandLinks, Insight } from "./types";

export type FeedbackReply = CommentsData & { links?: BrandLinks; fit?: FitData };
export function feedbackRows(brandId: string, { links: _links, fit, ...r }: FeedbackReply): Insight[] {
  const row = (id: string, kind: Insight["kind"], data: unknown, at: string): Insight => ({ id, brand_id: brandId, kind, data: data as Insight["data"], sources: [], created_at: at });
  return [row(COMMENTS_ID(brandId), "comments", r, r.fetched_at), ...(fit ? [row(FIT_ID(brandId), "fit", fit, fit.at)] : [])];
}
