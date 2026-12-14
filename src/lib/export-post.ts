"use client";
import { captionFor, slideCopy, variantOf } from "./posts";
import type { Post, Slide, Version } from "./types";

type Item = { key: string; version?: Version; slide?: Slide };

const W = 1080;
const FONT = `-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif`;

function sizeOf(ratio: string) {
  const [w, h] = ratio.split(":").map(Number);
  return { w: W, h: Math.round((W * (h || 1)) / (w || 1)) };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, bad) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => ok(img);
    img.onerror = () => bad(new Error("imagem"));
    img.src = url;
  });
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n/)) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const test = line ? line + " " + word : word;
      if (ctx.measureText(test).width > maxW && line) { out.push(line); line = word; } else line = test;
    }
    out.push(line);
  }
  return out;
}

function softBg(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#f6efe8";
  ctx.fillRect(0, 0, w, h);
  const blob = (x: number, y: number, r: number, c: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c);
    g.addColorStop(1, "rgba(246,239,232,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };
  blob(w * 0.3, h * 0.3, w * 0.7, "#ffd9bd");
  blob(w * 0.75, h * 0.8, w * 0.6, "#d6e8dc");
  blob(w * 0.85, h * 0.15, w * 0.45, "#f8d5dd");
}

/** Desenha uma peça: o ficheiro final quando existe, senão o texto do slide sobre o fundo da marca. */
async function drawItem(item: Item, ratio: string): Promise<HTMLCanvasElement> {
  const { w, h } = sizeOf(ratio);
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d")!;
  if (item.version && item.version.kind !== "video" && item.version.url) {
    try {
      const img = await loadImage(item.version.url);
      const s = Math.max(w / img.width, h / img.height);
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
      return cv;
    } catch { /* desenha o texto em vez da imagem */ }
  }
  softBg(ctx, w, h);
  const c = item.slide ? slideCopy(item.slide) : { title: item.version ? item.version.name : "", body: item.version?.kind === "video" ? "Vídeo" : "", sticker: "" };
  const pad = 90;
  ctx.fillStyle = "#1d1d1f";
  ctx.font = `700 72px ${FONT}`;
  const tl = c.title ? wrap(ctx, c.title, w - pad * 2) : [];
  ctx.font = `400 40px ${FONT}`;
  const bl = c.body ? wrap(ctx, c.body, w - pad * 2) : [];
  const sl = "sticker" in c && c.sticker ? [c.sticker] : [];
  let y = h - pad - bl.length * 54 - sl.length * 70 - (bl.length ? 20 : 0);
  y -= tl.length * 82;
  ctx.font = `700 72px ${FONT}`;
  for (const l of tl) { y += 82; ctx.fillText(l, pad, y); }
  if (bl.length) y += 20;
  ctx.font = `400 40px ${FONT}`;
  ctx.fillStyle = "#3a3a3c";
  for (const l of bl) { y += 54; ctx.fillText(l, pad, y); }
  if (sl.length) { ctx.font = `600 36px ${FONT}`; ctx.fillStyle = "#1d1d1f"; y += 70; ctx.fillText(sl[0], pad, y); }
  return cv;
}

/** Página final do PDF com a legenda e as hashtags da rede. */
function drawCaption(post: Post, platform: string, brand: string): HTMLCanvasElement | null {
  const { caption, hashtags } = captionFor(post, platform);
  if (!caption.trim() && !hashtags.trim()) return null;
  const w = W, h = 1350, pad = 90;
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#6e6e73"; ctx.font = `500 30px ${FONT}`;
  ctx.fillText(`Legenda · ${platform}`, pad, pad + 10);
  ctx.fillStyle = "#1d1d1f"; ctx.font = `700 44px ${FONT}`;
  let y = pad + 90;
  for (const l of wrap(ctx, post.title || brand, w - pad * 2)) { ctx.fillText(l, pad, y); y += 56; }
  y += 30;
  ctx.font = `400 34px ${FONT}`;
  for (const l of wrap(ctx, caption, w - pad * 2)) { if (y > h - 160) break; ctx.fillText(l, pad, y); y += 48; }
  if (hashtags.trim()) { y += 24; ctx.fillStyle = "#0058b0"; for (const l of wrap(ctx, hashtags, w - pad * 2)) { ctx.fillText(l, pad, y); y += 48; } }
  return cv;
}

const slug = (s: string) => (s || "publicacao").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 60);

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const toBlob = (cv: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((ok) => cv.toBlob((b) => ok(b!), type, q));

/** Um PNG por slide (num carrossel ou em stories, todos os slides). */
export async function exportPNG(post: Post, items: Item[], platform: string) {
  const ratio = variantOf(post, platform).ratio;
  const name = slug(post.title);
  for (let i = 0; i < items.length; i++) {
    const cv = await drawItem(items[i], ratio);
    save(await toBlob(cv, "image/png"), items.length > 1 ? `${name}-${i + 1}.png` : `${name}.png`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** Um PDF com uma página por slide e, no fim, a legenda e as hashtags. */
export async function exportPDF(post: Post, items: Item[], platform: string, brand: string) {
  const ratio = variantOf(post, platform).ratio;
  const pages: HTMLCanvasElement[] = [];
  for (const it of items) pages.push(await drawItem(it, ratio));
  const cap = drawCaption(post, platform, brand);
  if (cap) pages.push(cap);
  const jpgs = await Promise.all(pages.map(async (cv) => new Uint8Array(await (await toBlob(cv, "image/jpeg", 0.92)).arrayBuffer())));
  save(buildPdf(pages.map((cv, i) => ({ w: cv.width, h: cv.height, jpg: jpgs[i] }))), `${slug(post.title)}.pdf`);
}

/** PDF mínimo com uma imagem JPEG por página (sem bibliotecas). */
function buildPdf(pages: { w: number; h: number; jpg: Uint8Array }[]): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (p: Uint8Array | string) => { const b = typeof p === "string" ? enc.encode(p) : p; parts.push(b); len += b.length; };
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const n = pages.length;
  // 1 catálogo, 2 páginas, depois por página: página, conteúdo, imagem
  const pageId = (i: number) => 3 + i * 3;
  const obj = (id: number, body: () => void) => { offsets[id] = len; push(`${id} 0 obj\n`); body(); push("\nendobj\n"); };
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] /Count ${n} >>`));
  pages.forEach((p, i) => {
    const pw = Math.round(p.w * 0.5), ph = Math.round(p.h * 0.5);
    const id = pageId(i);
    obj(id, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im${i} ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`));
    const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im${i} Do Q`;
    obj(id + 1, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(id + 2, () => { push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`); push(p.jpg); push("\nendstream"); });
  });
  const total = 3 + n * 3;
  const xref = len;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let id = 1; id < total; id++) x += String(offsets[id]).padStart(10, "0") + " 00000 n \n";
  push(x);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}
