/**
 * Datas-chave em Portugal para o calendário de conteúdo. São sugestões: a equipa decide se a marca entra em cada uma.
 * Feriados nacionais e datas comerciais com data certa; as móveis (Páscoa, Carnaval, Dia da Mãe, Black Friday) são calculadas.
 */
import { addDays, toISODate } from "./format";

export interface KeyDate { date: string; name: string; kind: "feriado" | "comercial" | "cultural" }

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
function easter(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return toISODate(new Date(y, month - 1, day));
}

/** n-ésimo dia da semana (0 = domingo) de um mês; n = -1 dá o último. */
function nth(y: number, month: number, dow: number, n: number): string {
  if (n > 0) {
    const first = new Date(y, month - 1, 1);
    const off = (dow - first.getDay() + 7) % 7;
    return toISODate(new Date(y, month - 1, 1 + off + (n - 1) * 7));
  }
  const last = new Date(y, month, 0);
  const off = (last.getDay() - dow + 7) % 7;
  return toISODate(new Date(y, month - 1, last.getDate() - off));
}

const fixed = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

export function keyDates(y: number): KeyDate[] {
  const e = easter(y);
  const thanksgiving = nth(y, 11, 4, 4);
  const list: KeyDate[] = [
    { date: fixed(y, 1, 1), name: "Ano Novo", kind: "feriado" },
    { date: fixed(y, 1, 6), name: "Dia de Reis", kind: "cultural" },
    { date: addDays(e, -47), name: "Carnaval", kind: "cultural" },
    { date: fixed(y, 2, 14), name: "Dia dos Namorados", kind: "comercial" },
    { date: fixed(y, 3, 8), name: "Dia da Mulher", kind: "cultural" },
    { date: fixed(y, 3, 19), name: "Dia do Pai", kind: "comercial" },
    { date: fixed(y, 3, 20), name: "Início da primavera", kind: "cultural" },
    { date: addDays(e, -2), name: "Sexta-feira Santa", kind: "feriado" },
    { date: e, name: "Páscoa", kind: "feriado" },
    { date: fixed(y, 4, 25), name: "Dia da Liberdade", kind: "feriado" },
    { date: fixed(y, 5, 1), name: "Dia do Trabalhador", kind: "feriado" },
    { date: nth(y, 5, 0, 1), name: "Dia da Mãe", kind: "comercial" },
    { date: addDays(e, 60), name: "Corpo de Deus", kind: "feriado" },
    { date: fixed(y, 6, 1), name: "Dia da Criança", kind: "comercial" },
    { date: fixed(y, 6, 10), name: "Dia de Portugal", kind: "feriado" },
    { date: fixed(y, 6, 13), name: "Santo António", kind: "cultural" },
    { date: fixed(y, 6, 24), name: "São João", kind: "cultural" },
    { date: fixed(y, 6, 29), name: "São Pedro", kind: "cultural" },
    { date: fixed(y, 7, 26), name: "Dia dos Avós", kind: "comercial" },
    { date: fixed(y, 8, 15), name: "Assunção de Nossa Senhora", kind: "feriado" },
    { date: fixed(y, 9, 1), name: "Regresso às aulas (aprox.)", kind: "comercial" },
    { date: fixed(y, 10, 5), name: "Implantação da República", kind: "feriado" },
    { date: fixed(y, 10, 31), name: "Halloween", kind: "comercial" },
    { date: fixed(y, 11, 1), name: "Dia de Todos os Santos", kind: "feriado" },
    { date: fixed(y, 11, 11), name: "São Martinho", kind: "cultural" },
    { date: addDays(thanksgiving, 1), name: "Black Friday", kind: "comercial" },
    { date: addDays(thanksgiving, 4), name: "Cyber Monday", kind: "comercial" },
    { date: fixed(y, 12, 1), name: "Restauração da Independência", kind: "feriado" },
    { date: fixed(y, 12, 8), name: "Imaculada Conceição", kind: "feriado" },
    { date: fixed(y, 12, 24), name: "Véspera de Natal", kind: "comercial" },
    { date: fixed(y, 12, 25), name: "Natal", kind: "feriado" },
    { date: fixed(y, 12, 31), name: "Passagem de ano", kind: "cultural" },
  ];
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

/** Datas-chave entre duas datas (inclusive), em todos os anos que o intervalo cobre. */
export function keyDatesBetween(from: string, to: string): KeyDate[] {
  const y0 = +from.slice(0, 4), y1 = +to.slice(0, 4);
  const out: KeyDate[] = [];
  for (let y = y0; y <= y1; y++) out.push(...keyDates(y).filter((k) => k.date >= from && k.date <= to));
  return out;
}
