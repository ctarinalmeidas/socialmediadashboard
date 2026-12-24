/** Comparação de textos, endereços e números, partilhada pelos produtos da marca (servidor e página). */

export const flat = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Domínio limpo a partir de um endereço escrito; "" se não for um site público. */
export function domainOf(input: string): string {
  try {
    const u = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
    const h = u.hostname.replace(/^www\./, "").toLowerCase();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) || /\.(local|internal|localhost|test)$/.test(h)) return "";
    return h;
  } catch { return ""; }
}

/** A mesma página com e sem www, barra final ou parâmetros é uma só. */
export function pageKey(url: string): string {
  try { const u = new URL(url); return `${u.hostname.replace(/^www\./, "").toLowerCase()}${decodeURIComponent(u.pathname).replace(/\/+$/, "")}`; } catch { return url; }
}

export const nums = (s: string) => s.replace(/(\d)[.\s\u00a0\u202f](\d{3})(?!\d)/g, "$1$2").match(/\d+(?:[.,]\d+)?/g)?.map((n) => n.replace(".", ",")) ?? [];
