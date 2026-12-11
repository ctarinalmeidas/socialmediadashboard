const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export function parseDate(d: string): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, (m || 1) - 1, day || 1);
}

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function today(): string {
  return toISODate(new Date());
}

export function addDays(d: string, n: number): string {
  const x = parseDate(d);
  x.setDate(x.getDate() + n);
  return toISODate(x);
}

export function weekday(d: string): string {
  return WEEKDAYS[parseDate(d).getDay()];
}

export function monthName(m: number): string {
  return MONTHS[m];
}

export function dayMonth(d: string): string {
  if (!d) return "";
  const x = parseDate(d);
  return `${x.getDate()} de ${MONTHS[x.getMonth()]}`;
}

export function longDate(d: string): string {
  if (!d) return "Sem data";
  const x = parseDate(d);
  return `${WEEKDAYS[x.getDay()]}, ${x.getDate()} de ${MONTHS[x.getMonth()]}`;
}

/** Segunda-feira da semana de uma data. */
export function weekStart(d: string): string {
  const x = parseDate(d);
  const dow = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - dow);
  return toISODate(x);
}

export function weekLabel(start: string): string {
  const a = parseDate(start);
  const b = parseDate(addDays(start, 6));
  const sameMonth = a.getMonth() === b.getMonth();
  return sameMonth
    ? `Semana de ${a.getDate()} a ${b.getDate()} de ${MONTHS[b.getMonth()]} de ${b.getFullYear()}`
    : `Semana de ${a.getDate()} de ${MONTHS[a.getMonth()]} a ${b.getDate()} de ${MONTHS[b.getMonth()]} de ${b.getFullYear()}`;
}

export function daysUntil(d: string): number {
  if (!d) return Infinity;
  const ms = parseDate(d).getTime() - parseDate(today()).getTime();
  return Math.round(ms / 86400000);
}

export function relTime(iso: string): string {
  if (!iso) return "";
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "agora";
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  const days = Math.floor(diff / 86400);
  return days === 1 ? "ontem" : `há ${days} dias`;
}

export function uid(prefix = ""): string {
  const rnd =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "")
      : Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  return prefix + rnd.slice(0, 20);
}

export function token(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 28);
}

export function safeUrl(u: string): string | null {
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" || url.protocol === "data:" || url.protocol === "blob:"
      ? u
      : null;
  } catch {
    return u.startsWith("/") ? u : null;
  }
}
