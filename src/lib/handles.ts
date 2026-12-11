/** Normaliza @, links e URLs de perfis para o nome de utilizador. Partilhado entre cliente e servidor. */
export function igHandle(v = ""): string {
  return v.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "").toLowerCase();
}
export function ttHandle(v = ""): string {
  return v.trim().replace(/^https?:\/\/(www\.)?tiktok\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "").toLowerCase();
}
export function fbUrl(v = ""): string {
  const t = v.trim();
  if (!t) return "";
  if (/^https?:\/\//i.test(t)) return t;
  return `https://www.facebook.com/${t.replace(/^@/, "")}`;
}
