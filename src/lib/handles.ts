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

/** Chave estável de uma página de Facebook: mantém o id das páginas sem nome (profile.php?id=…), que de outro modo ficavam todas iguais. */
export function fbKey(v = ""): string {
  const u = fbUrl(v).toLowerCase().replace(/^https?:\/\/(www\.|m\.|web\.)?/, "");
  const id = u.match(/^facebook\.com\/(?:profile\.php\?(?:.*&)?id=|people\/[^/]+\/)(\d+)/);
  if (id) return `facebook.com/profile.php?id=${id[1]}`;
  return u.replace(/[?#].*$/, "").replace(/\/$/, "");
}
