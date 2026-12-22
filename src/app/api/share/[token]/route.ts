import { NextResponse } from "next/server";
import { admin, liveServer, SUPABASE_URL } from "@/lib/server";
import { applyDecisionServer, decisionLine } from "@/lib/decide";
import { buildPayload, linkValid, scopePosts, type ShareAction } from "@/lib/share";
import type { Brand, Comment, Post, ShareLink, Version } from "@/lib/types";
import { postSlack } from "@/lib/slack";

async function loadLink(token: string) {
  if (!/^[a-z0-9]{16,64}$/i.test(token)) return null;
  const { data } = await admin().from("share_links").select("*").eq("id", token).maybeSingle();
  return linkValid(data as ShareLink | null) ? (data as ShareLink) : null;
}

async function loadScope(link: ShareLink) {
  const sb = admin();
  const [{ data: brand }, { data: posts }] = await Promise.all([
    sb.from("brands").select("*").eq("id", link.brand_id).maybeSingle(),
    sb.from("posts").select("*").eq("brand_id", link.brand_id),
  ]);
  const scoped = scopePosts(link, (posts ?? []) as Post[]);
  const ids = scoped.map((p) => p.id);
  const [{ data: versions }, { data: comments }] = ids.length
    ? await Promise.all([sb.from("versions").select("*").in("post_id", ids), sb.from("comments").select("*").in("post_id", ids)])
    : [{ data: [] }, { data: [] }];
  return { brand: brand as Brand | null, posts: scoped, versions: (versions ?? []) as Version[], comments: (comments ?? []) as Comment[] };
}

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  if (!liveServer) return NextResponse.json({ error: "demo" }, { status: 404 });
  const { token } = await ctx.params;
  const link = await loadLink(token);
  if (!link) return NextResponse.json({ error: "Este link não existe ou já não está ativo." }, { status: 404 });
  const s = await loadScope(link);
  return NextResponse.json(buildPayload(link, s.brand, s.posts, s.versions, s.comments), { headers: { "Cache-Control": "no-store" } });
}

/** Nunca dizer "feito" ao cliente quando a base de dados não guardou. */
const failed = (e: { message: string }) => { console.error("link partilhado:", e.message); return NextResponse.json({ error: "Não foi possível guardar. Tente outra vez." }, { status: 500 }); };

const clean = (s: unknown, max = 2000) => String(s ?? "").trim().slice(0, max);

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  if (!liveServer) return NextResponse.json({ error: "demo" }, { status: 404 });
  const { token } = await ctx.params;
  const link = await loadLink(token);
  if (!link) return NextResponse.json({ error: "Link inativo." }, { status: 404 });
  const body = (await req.json().catch(() => null)) as ShareAction | null;
  if (!body) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const s = await loadScope(link);
  const post = s.posts.find((p) => p.id === body.post_id);
  if (!post) return NextResponse.json({ error: "Publicação fora deste link." }, { status: 403 });
  const sb = admin();
  const now = new Date().toISOString();
  const name = "name" in body ? clean(body.name, 60) || (link.role === "cliente" ? "Cliente" : "Criativo") : "";
  const brandName = s.brand?.name ?? "";

  if (body.action === "decide" && link.role === "cliente") {
    const part = body.part ?? "all";
    if (!["ok", "chg", "no"].includes(body.value) || !["visual", "copy", "all"].includes(part)) return NextResponse.json({ error: "Valor inválido." }, { status: 400 });
    const note = clean(body.text ?? "");
    if (body.value === "chg" && !note) return NextResponse.json({ error: "Diga que alterações quer." }, { status: 400 });
    if (post.status === "Publicado") return NextResponse.json({ error: "Esta publicação já foi publicada." }, { status: 409 });
    const next = applyDecisionServer(post, part, body.value);
    const { error } = await sb.from("posts").update({ status: next.status, apr_visual: next.apr_visual, apr_copy: next.apr_copy, approved_at: next.approved_at || null, updated_at: now }).eq("id", post.id);
    if (error) return failed(error);
    const text = decisionLine(name, body.value);
    await sb.from("comments").insert({ id: crypto.randomUUID(), post_id: post.id, author: "Sistema", role: "sistema", text, created_at: now });
    const noted = note ? await sb.from("comments").insert({ id: crypto.randomUUID(), post_id: post.id, author: name, role: "cliente", text: note, created_at: new Date(Date.now() + 1).toISOString() }) : null;
    if (noted?.error) return failed(noted.error);
    await sb.from("log").insert({ id: crypto.randomUUID(), brand_id: post.brand_id, post_id: post.id, text: `${text.replace(/\.$/, "")} “${post.title}” (cliente)`, by: name, created_at: now });
    await postSlack(`${body.value === "ok" ? "✅" : body.value === "chg" ? "✏️" : "⛔"} ${brandName}: ${text} (“${post.title}”)${note ? `\n> ${note.slice(0, 300)}` : ""}`);
    return NextResponse.json({ ok: true });
  }

  if (body.action === "comment") {
    const text = clean(body.text);
    if (!text) return NextResponse.json({ error: "Mensagem vazia." }, { status: 400 });
    const { error } = await sb.from("comments").insert({ id: crypto.randomUUID(), post_id: post.id, author: name, role: link.role, text, created_at: now });
    if (error) return failed(error);
    await sb.from("log").insert({ id: crypto.randomUUID(), brand_id: post.brand_id, post_id: post.id, text: `Comentou “${post.title}” (${link.role})`, by: name, created_at: now });
    await postSlack(`💬 ${brandName} · ${name} (${link.role}) comentou “${post.title}”: ${text.slice(0, 200)}`);
    return NextResponse.json({ ok: true });
  }

  if (body.action === "upload-url" && link.role === "criativo") {
    const ext = clean(body.filename, 120).split(".").pop()?.replace(/[^a-z0-9]/gi, "").slice(0, 8) || "bin";
    const path = `versions/${post.id}/${crypto.randomUUID()}.${ext}`;
    const { data, error } = await sb.storage.from("media").createSignedUploadUrl(path);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ path, token: data.token });
  }

  if (body.action === "version" && link.role === "criativo") {
    if (!body.path.startsWith(`versions/${post.id}/`)) return NextResponse.json({ error: "Caminho inválido." }, { status: 400 });
    const { data: last } = await sb.from("versions").select("n").eq("post_id", post.id).order("n", { ascending: false }).limit(1);
    const n = ((last?.[0]?.n as number) ?? 0) + 1;
    const url = `${SUPABASE_URL}/storage/v1/object/public/media/${body.path}`;
    const kind = ["image", "video", "file"].includes(body.kind) ? body.kind : "file";
    const { error } = await sb.from("versions").insert({ id: crypto.randomUUID(), post_id: post.id, url, kind, name: clean(body.filename, 120), n, note: clean(body.note, 500), final: false, platform: clean(body.platform ?? "", 30), by: name, created_at: now });
    if (error) return failed(error);
    await sb.from("comments").insert({ id: crypto.randomUUID(), post_id: post.id, author: "Sistema", role: "sistema", text: `V${n} carregada por ${name}.`, created_at: now });
    await sb.from("log").insert({ id: crypto.randomUUID(), brand_id: post.brand_id, post_id: post.id, text: `Carregou a V${n} de “${post.title}” (criativo)`, by: name, created_at: now });
    await postSlack(`🎨 ${brandName}: ${name} carregou a V${n} de “${post.title}”.`);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Ação não permitida para este link." }, { status: 403 });
}
