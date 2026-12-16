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

/** Página de empresa no LinkedIn (aceita o nome curto ou o link). Perfis pessoais (/in/) ficam como vieram. */
export function liUrl(v = ""): string {
  const t = v.trim().replace(/[?#].*$/, "").replace(/\/$/, "");
  if (!t) return "";
  if (/^https?:\/\//i.test(t)) return t.replace(/^http:/i, "https:");
  if (/linkedin\.com\//i.test(t)) return `https://${t.replace(/^\/+/, "")}`;
  return `https://www.linkedin.com/company/${t.replace(/^@/, "")}`;
}
export const liKey = (v = "") => liUrl(v).toLowerCase().replace(/^https?:\/\/([a-z]{2,3}\.)?(www\.)?/, "").replace(/\/(posts|about|mycompany)(\/.*)?$/, "");
/** Nome de utilizador no X (aceita @, x.com e twitter.com). */
export function xHandle(v = ""): string {
  return v.trim().replace(/^https?:\/\/(www\.|mobile\.)?(x|twitter)\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "").toLowerCase();
}

/** Chave estável de uma página de Facebook: mantém o id das páginas sem nome (profile.php?id=…), que de outro modo ficavam todas iguais. */
export function fbKey(v = ""): string {
  const u = fbUrl(v).toLowerCase().replace(/^https?:\/\/(www\.|m\.|web\.)?/, "");
  const id = u.match(/^facebook\.com\/(?:profile\.php\?(?:.*&)?id=|people\/[^/]+\/)(\d+)/);
  if (id) return `facebook.com/profile.php?id=${id[1]}`;
  return u.replace(/[?#].*$/, "").replace(/\/$/, "");
}

/** Concorrente que conta: acompanhado e com pelo menos uma rede confirmada (pendentes e de outro país não aparecem). */
export const isRival = (c: { kind: string; instagram?: string; facebook?: string; tiktok?: string }) => c.kind === "concorrente" && Boolean(c.instagram || c.facebook || c.tiktok);
/** Conta acompanhada que aparece no painel: a própria marca ou um concorrente com redes. */
export const isShown = (c: { kind: string; instagram?: string; facebook?: string; tiktok?: string }) => c.kind === "marca" || isRival(c);

/** Concorrente acrescentado à mão pela equipa: a escolha da pessoa manda, não é retirado pela verificação automática de país. */
export const MANUAL = "Acrescentado pela equipa.";
export const isManual = (c: { notes?: string | null }) => (c.notes ?? "").startsWith(MANUAL);
