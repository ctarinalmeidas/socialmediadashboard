import "server-only";
/**
 * Instagram oficial da Meta (Business Discovery): dados públicos de contas profissionais (Empresa ou Criador) de outras marcas,
 * lidos com a conta profissional da agência. Grátis, cerca de 200 pedidos por hora. Não serve contas pessoais nem o Facebook.
 * Precisa de META_IG_TOKEN (token de longa duração de um utilizador com acesso à Página ligada ao Instagram)
 * e META_IG_USER_ID (o ID da conta de Instagram profissional). Sem eles, nada corre e fica o Apify.
 */
import type { CompetitorPost } from "./types";
import type { Profile } from "./apify";

export const metaIgReady = Boolean(process.env.META_IG_TOKEN && process.env.META_IG_USER_ID);

const VERSION = process.env.META_GRAPH_VERSION || "v27.0";
type Post = Omit<CompetitorPost, "competitor_id" | "brand_id" | "fetched_at">;
type Media = {
  id: string; caption?: string; media_type?: string; media_product_type?: string; media_url?: string; thumbnail_url?: string;
  permalink?: string; timestamp?: string; like_count?: number; comments_count?: number; children?: { data?: { media_url?: string; thumbnail_url?: string }[] };
};
type Found = { username?: string; name?: string; biography?: string; followers_count?: number; media_count?: number; media?: { data?: Media[] } };

const kind = (m: Media) => {
  if (m.media_type === "CAROUSEL_ALBUM") return "Carrossel";
  if (m.media_type === "VIDEO" || m.media_product_type === "REELS") return "Reel";
  return "Imagem";
};

/** Uma conta: perfil e as últimas `limit` publicações (máximo 50). Devolve null para contas pessoais ou que não existem. */
async function one(handle: string, limit: number): Promise<Found | null> {
  const media = `media.limit(${Math.min(50, Math.max(1, limit))}){id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,children{media_url,thumbnail_url}}`;
  const fields = `business_discovery.username(${handle}){username,name,biography,followers_count,media_count,${media}}`;
  const url = `https://graph.facebook.com/${VERSION}/${process.env.META_IG_USER_ID}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(process.env.META_IG_TOKEN ?? "")}`;
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20000) });
  const j = (await r.json().catch(() => ({}))) as { business_discovery?: Found; error?: { code?: number; message?: string; error_subcode?: number } };
  if (j.error) {
    // 102 e 190 = token inválido ou expirado; 4, 17, 32 e 613 = limite de pedidos. Os outros (conta pessoal, inexistente) só saltam a conta.
    if (j.error.code === 190 || j.error.code === 102) throw new Error("Instagram oficial: o token da Meta expirou ou foi revogado.");
    if ([4, 17, 32, 613].includes(j.error.code ?? 0)) throw new Error("Instagram oficial: limite de pedidos da Meta atingido; continua na próxima hora.");
    return null;
  }
  return j.business_discovery ?? null;
}

/** Instagram pela API oficial. As contas que falham (pessoais, inexistentes) ficam em `missing` para o Apify. */
export async function metaInstagram(handles: string[], perAccount = 12): Promise<{ profiles: Profile[]; posts: Post[]; missing: string[] }> {
  if (!metaIgReady || !handles.length) return { profiles: [], posts: [], missing: handles };
  const profiles: Profile[] = [], posts: Post[] = [], missing: string[] = [];
  let fatal: Error | null = null;
  // Poucas de cada vez, para não bater no limite por hora.
  for (let i = 0; i < handles.length; i += 4) {
    const chunk = handles.slice(i, i + 4);
    if (fatal) { missing.push(...chunk); continue; }
    const res = await Promise.allSettled(chunk.map((h) => one(h, perAccount)));
    res.forEach((r, k) => {
      const h = chunk[k];
      if (r.status === "rejected") { fatal = r.reason instanceof Error ? r.reason : new Error("Instagram oficial falhou"); missing.push(h); return; }
      const f = r.value;
      if (!f) { missing.push(h); return; }
      const handle = (f.username || h).toLowerCase();
      profiles.push({ handle, followers: f.followers_count ?? null, posts: f.media_count ?? null, bio: f.biography ?? "", name: f.name ?? "" });
      for (const m of f.media?.data ?? []) {
        const child = m.children?.data?.[0];
        posts.push({
          id: `ig_${m.id}`, platform: "Instagram", handle, url: m.permalink ?? "", caption: m.caption ?? "",
          media_type: kind(m), media_url: m.thumbnail_url || m.media_url || child?.thumbnail_url || child?.media_url || "",
          posted_at: m.timestamp ?? "", likes: typeof m.like_count === "number" ? m.like_count : null,
          comments: typeof m.comments_count === "number" ? m.comments_count : null, views: null, shares: null,
        });
      }
    });
  }
  if (fatal && !profiles.length) throw fatal;
  return { profiles, posts, missing };
}

/** Verificação rápida para a página de Ligações: a própria conta responde? */
export async function metaIgCheck(): Promise<{ ok: boolean; username?: string; error?: string }> {
  if (!metaIgReady) return { ok: false, error: "Por configurar" };
  const r = await fetch(`https://graph.facebook.com/${VERSION}/${process.env.META_IG_USER_ID}?fields=username&access_token=${encodeURIComponent(process.env.META_IG_TOKEN ?? "")}`, { cache: "no-store" }).catch(() => null);
  const j = (await r?.json().catch(() => ({}))) as { username?: string; error?: { message?: string } } | undefined;
  return j?.username ? { ok: true, username: j.username } : { ok: false, error: j?.error?.message ?? "Sem resposta" };
}
