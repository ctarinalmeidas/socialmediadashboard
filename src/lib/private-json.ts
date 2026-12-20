import "server-only";
import { admin, liveServer } from "./server";

/**
 * Ficheiros JSON no armazenamento privado `pesquisas` do Supabase (criado sozinho).
 * Serve de cache e de registo do estado das fontes gratuitas (pesquisa Google e recolha das redes).
 * Nunca lança erro: sem Supabase ou com falha, lê `null` e a escrita não faz nada (é só uma poupança).
 */
const BUCKET = "pesquisas";
let bucketOk = false;
async function bucket() {
  if (bucketOk) return;
  const sb = admin();
  const { data } = await sb.storage.getBucket(BUCKET);
  if (!data) await sb.storage.createBucket(BUCKET, { public: false }).catch(() => undefined);
  bucketOk = true;
}

export async function readJson<T>(path: string): Promise<T | null> {
  if (!liveServer) return null;
  try {
    const { data } = await admin().storage.from(BUCKET).download(path);
    return data ? (JSON.parse(await data.text()) as T) : null;
  } catch { return null; }
}

export async function writeJson(path: string, value: unknown) {
  if (!liveServer) return;
  try {
    await bucket();
    await admin().storage.from(BUCKET).upload(path, new Blob([JSON.stringify(value)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
  } catch { /* a cache é só uma poupança */ }
}
