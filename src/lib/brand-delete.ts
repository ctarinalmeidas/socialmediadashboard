import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Tabelas com `brand_id`. Todas, exceto `log`, apagam-se em cadeia com a marca. */
const BRAND_TABLES = [
  "posts", "share_links", "brand_intel", "strategy_messages", "metrics", "stats", "ideas", "trends",
  "projects", "goals", "competitors", "competitor_posts", "insights", "log",
] as const;
/** Tabelas ligadas às publicações. */
const POST_TABLES = ["versions", "comments"] as const;

const PUBLIC_MEDIA = /\/storage\/v1\/object\/(?:public|sign)\/media\/([^"?\s\\]+)/g;

export type BrandDeleteReport = {
  brand: string;
  rows: Record<string, number>;
  files: number;
  left: Record<string, number>;
};

/** O Supabase devolve no máximo 1000 linhas por pedido. */
const PAGE = 1000;

async function rowsOf(sb: SupabaseClient, table: string, col: string, ids: string[]): Promise<Record<string, unknown>[]> {
  if (!ids.length) return [];
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb.from(table).select("*").in(col, ids.slice(i, i + 200)).order("id").range(from, from + PAGE - 1);
      if (error) {
        // Tabela que ainda não existe nesta base (migração por correr): não há nada para apagar.
        if (/does not exist|schema cache/i.test(error.message)) return [];
        throw new Error(`${table}: ${error.message}`);
      }
      out.push(...((data ?? []) as Record<string, unknown>[]));
      if ((data?.length ?? 0) < PAGE) break;
    }
  }
  return out;
}

/** Lista recursiva dos ficheiros numa pasta do armazenamento `media`. */
async function listFolder(sb: SupabaseClient, prefix: string, depth = 0): Promise<string[]> {
  if (depth > 4) return [];
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb.storage.from("media").list(prefix, { limit: 1000, offset });
    if (error || !data?.length) break;
    for (const f of data) {
      const path = `${prefix}/${f.name}`;
      if (f.id) out.push(path);
      else out.push(...(await listFolder(sb, path, depth + 1)));
    }
    if (data.length < 1000) break;
  }
  return out;
}

const count = async (sb: SupabaseClient, table: string, col: string, ids: string[]) =>
  (await rowsOf(sb, table, col, ids)).length;

/**
 * Apaga uma marca e tudo o que está ligado a ela: linhas em todas as tabelas
 * (incluindo o registo de atividade, que não tem chave estrangeira) e os ficheiros
 * no armazenamento `media` usados por essas linhas ou guardados nas pastas da marca.
 */
export async function deleteBrandEverywhere(sb: SupabaseClient, brandId: string): Promise<BrandDeleteReport> {
  const { data: brand, error } = await sb.from("brands").select("*").eq("id", brandId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!brand) throw new Error("Esta marca já não existe.");

  const rows: Record<string, number> = { brands: 1 };
  const all: unknown[] = [brand];
  for (const t of BRAND_TABLES) {
    const r = await rowsOf(sb, t, "brand_id", [brandId]);
    rows[t] = r.length;
    all.push(...r);
  }
  const postIds = (await rowsOf(sb, "posts", "brand_id", [brandId])).map((p) => String(p.id));
  for (const t of POST_TABLES) {
    const r = await rowsOf(sb, t, "post_id", postIds);
    rows[t] = r.length;
    all.push(...r);
  }

  // Ficheiros: os endereços citados nas linhas da marca e as pastas próprias da marca.
  const paths = new Set<string>();
  const text = JSON.stringify(all);
  for (const m of text.matchAll(PUBLIC_MEDIA)) paths.add(decodeURIComponent(m[1]));
  for (const p of await listFolder(sb, `brands/${brandId}`)) paths.add(p);
  for (const p of await listFolder(sb, `radar/${brandId}`)) paths.add(p);
  for (const id of postIds) for (const p of await listFolder(sb, `versions/${id}`)) paths.add(p);
  // Um ficheiro copiado das redes pode servir também outra marca (o mesmo concorrente ou anúncio): esse fica.
  const shared = new Set<string>();
  {
    // Lê tudo por páginas e para se falhar: com uma lista incompleta apagavam-se imagens ainda usadas por outras marcas.
    const others = async (page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) => {
      for (let from = 0; ; from += PAGE) {
        const { data, error: e } = await page(from, from + PAGE - 1);
        if (e) throw new Error(`Ficheiros partilhados: ${e.message}`);
        for (const m of JSON.stringify(data ?? []).matchAll(PUBLIC_MEDIA)) shared.add(decodeURIComponent(m[1]));
        if ((data?.length ?? 0) < PAGE) return;
      }
    };
    await others((a, b) => sb.from("competitor_posts").select("media_url").neq("brand_id", brandId).order("id").range(a, b));
    await others((a, b) => sb.from("insights").select("data").in("kind", ["ads", "assets", "radar", "trends"]).neq("brand_id", brandId).order("id").range(a, b));
  }
  const files = [...paths].filter((p) => !shared.has(p) || p.startsWith(`brands/${brandId}/`) || p.startsWith(`radar/${brandId}/`));
  for (let i = 0; i < files.length; i += 100) {
    const { error: e } = await sb.storage.from("media").remove(files.slice(i, i + 100));
    if (e) throw new Error(`Ficheiros: ${e.message}`);
  }

  // Linhas: o registo de atividade à parte; o resto vai em cadeia com a marca.
  {
    const { error: e } = await sb.from("log").delete().eq("brand_id", brandId);
    if (e) throw new Error(`log: ${e.message}`);
  }
  if (postIds.length) {
    const { error: e } = await sb.from("log").delete().in("post_id", postIds);
    if (e) throw new Error(`log: ${e.message}`);
  }
  {
    const { error: e } = await sb.from("brands").delete().eq("id", brandId);
    if (e) throw new Error(`brands: ${e.message}`);
  }

  // Confirmação: nada pode ter ficado.
  const left: Record<string, number> = { brands: await count(sb, "brands", "id", [brandId]) };
  for (const t of BRAND_TABLES) left[t] = await count(sb, t, "brand_id", [brandId]);
  for (const t of POST_TABLES) left[t] = await count(sb, t, "post_id", postIds);
  left.files = (await listFolder(sb, `brands/${brandId}`)).length + (await listFolder(sb, `radar/${brandId}`)).length;

  return { brand: String((brand as { name?: string }).name ?? brandId), rows, files: files.length, left };
}
