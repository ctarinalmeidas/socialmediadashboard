/**
 * De que país é uma conta? Sinais medidos, sem modelo: país de "Sobre esta conta", domínio do site, indicativo
 * do telefone, cidades, nome do país, moeda e língua das legendas (português de Portugal, do Brasil, espanhol).
 * Partilhado entre a procura de concorrentes e a confirmação das redes de concorrentes só com nome.
 */

export interface CountryInput {
  country?: string; city?: string; website?: string; bio?: string; name?: string;
  captions?: string[]; locations?: string[]; category?: string;
}

export interface CountryVerdict {
  /** "sim" = é do país da marca; "nao" = há sinais claros de outro país; "incerto" = sem sinais suficientes. */
  verdict: "sim" | "nao" | "incerto";
  /** País de "Sobre esta conta" bate com o da marca. */
  confirmed: boolean;
  /** Provas por ordem de força, em frases curtas. */
  reasons: string[];
  /** País estrangeiro detetado, quando há. */
  other: string;
}

const NAMES: Record<string, { pt: string; local: string[]; en: string; tld: string; phone: string; cities: string[] }> = {
  PT: {
    pt: "Portugal", local: ["portugal"], en: "portugal", tld: "pt", phone: "351",
    cities: ["lisboa", "porto", "braga", "coimbra", "aveiro", "faro", "funchal", "madeira", "acores", "açores", "setubal", "setúbal", "leiria", "viseu", "guimaraes", "guimarães", "famalicao", "famalicão", "matosinhos", "gaia", "maia", "cascais", "sintra", "oeiras", "almada", "amadora", "evora", "évora", "santarem", "santarém", "viana do castelo", "barcelos", "povoa de varzim", "póvoa de varzim", "loule", "loulé", "portimao", "portimão", "albufeira", "castelo branco", "covilha", "covilhã", "guarda", "braganca", "bragança", "vila real", "chaves", "beja", "portalegre", "torres vedras", "caldas da rainha", "alcobaca", "alcobaça", "figueira da foz", "ovar", "espinho", "paredes", "penafiel", "felgueiras", "fafe", "santo tirso", "trofa", "valongo", "gondomar", "odivelas", "loures", "seixal", "barreiro", "montijo", "palmela", "algarve", "alentejo", "minho", "douro", "tras-os-montes", "trás-os-montes", "ribatejo"],
  },
  ES: { pt: "Espanha", local: ["españa", "espana", "spain"], en: "spain", tld: "es", phone: "34", cities: ["madrid", "barcelona", "valencia", "sevilla", "zaragoza", "malaga", "málaga", "bilbao", "murcia", "salamanca", "valladolid", "galicia", "vigo", "a coruña", "coruña", "asturias", "andalucia", "andalucía", "cataluña", "catalunya", "extremadura", "castilla"] },
  BR: { pt: "Brasil", local: ["brasil", "brazil"], en: "brazil", tld: "br", phone: "55", cities: ["são paulo", "sao paulo", "rio de janeiro", "belo horizonte", "curitiba", "salvador", "fortaleza", "recife", "brasilia", "brasília", "goiania", "goiânia", "manaus", "campinas", "florianopolis", "florianópolis"] },
  FR: { pt: "França", local: ["france", "frança"], en: "france", tld: "fr", phone: "33", cities: ["paris", "lyon", "marseille", "toulouse", "bordeaux", "lille", "nantes"] },
  GB: { pt: "Reino Unido", local: ["united kingdom", "uk", "england"], en: "united kingdom", tld: "uk", phone: "44", cities: ["london", "manchester", "birmingham", "liverpool", "edinburgh"] },
  US: { pt: "Estados Unidos", local: ["united states"], en: "united states", tld: "us", phone: "1", cities: ["new york", "los angeles", "miami", "chicago", "texas", "california"] },
};
const OTHER_TLD: Record<string, string> = { br: "Brasil", ar: "Argentina", cl: "Chile", co: "Colômbia", mx: "México", pe: "Peru", uy: "Uruguai", ve: "Venezuela", es: "Espanha", fr: "França", it: "Itália", de: "Alemanha", uk: "Reino Unido", us: "Estados Unidos", ru: "Rússia", ua: "Ucrânia", pl: "Polónia", pt: "Portugal", ao: "Angola", mz: "Moçambique", nl: "Países Baixos", be: "Bélgica", ch: "Suíça", ie: "Irlanda" };

export const countryName = (cc: string) => NAMES[(cc || "PT").toUpperCase()]?.pt ?? cc;

const words = (t: string, re: RegExp) => (t.match(re) ?? []).length;

/** Língua das legendas e da bio: devolve o país mais provável pela escrita (só PT, BR e ES), ou "". */
function languageOf(text: string): { lang: "PT" | "BR" | "ES" | ""; why: string } {
  const t = ` ${text.toLowerCase()} `;
  const es = words(t, /\s(y|el|los|las|del|una|nuestro|nuestra|nuestros|tienda|envío|envios|envíos|gracias|también|aquí|ahora|hoy|muy|está|están|pedido|hacer|para tu|con tu)\s/g) + words(t, /[ñ¿¡]/g) * 2;
  const pt = words(t, /\s(e|o|os|as|do|da|dos|das|uma|não|nosso|nossa|loja|encomenda|obrigad[oa]|também|aqui|agora|hoje|muito|está|estão|fazer|para o|com o)\s/g) + words(t, /ção|ções|ões|ã|õ/g);
  const br = words(t, /\s(você|vocês|a gente|pra|ônibus|celular|bacana|gostoso|delícia|r\$|cnpj|frete grátis|whats)\s/g) + words(t, /r\$\s?\d/g) * 2;
  const ptpt = words(t, /\s(connosco|telemóvel|pequeno-almoço|contacto|facto|estás|tens|queres|podes|fixe|giro|miúdos|autocarro|loja online|portes grátis|portes)\s/g) + words(t, /\d\s?€|€\s?\d/g);
  if (es >= 3 && es > pt) return { lang: "ES", why: "Legendas em espanhol" };
  if (pt >= 3) {
    if (br >= 2 && br > ptpt) return { lang: "BR", why: "Legendas em português do Brasil" };
    if (ptpt >= 1) return { lang: "PT", why: "Legendas em português de Portugal" };
    return { lang: "PT", why: "Legendas em português" };
  }
  return { lang: "", why: "" };
}

/** Veredicto do país de uma conta face ao país da marca (`cc`). */
export function countryOf(p: CountryInput, cc = "PT"): CountryVerdict {
  const code = (cc || "PT").toUpperCase();
  const me = NAMES[code];
  const reasons: string[] = [];
  let local = 0, foreign = 0, other = "";
  const flag = (name: string) => { if (!other) other = name; };

  // 1. "Sobre esta conta" (o Instagram diz onde a conta está sediada): manda sobre tudo o resto
  const shown = (p.country || "").toLowerCase().trim();
  if (shown) {
    const mine = me && (shown === code.toLowerCase() || shown.includes(me.en) || me.local.some((x) => shown.includes(x)) || shown.includes(me.pt.toLowerCase()));
    if (mine) return { verdict: "sim", confirmed: true, reasons: [`Conta sediada em ${me?.pt ?? code} (indicado pelo Instagram)`], other: "" };
    const found = Object.values(NAMES).find((n) => shown.includes(n.en) || n.local.some((x) => shown.includes(x)));
    return { verdict: "nao", confirmed: false, reasons: [`Conta sediada em ${found?.pt ?? p.country} (indicado pelo Instagram)`], other: found?.pt ?? p.country ?? "" };
  }

  // 2. Domínio do site
  const host = (p.website || "").toLowerCase().replace(/^https?:\/\//, "").split(/[/?#]/)[0];
  const tld = host.split(".").pop() ?? "";
  if (me && tld === me.tld) { local += 3; reasons.push(`Site .${tld}`); }
  else if (OTHER_TLD[tld] && tld !== me?.tld) { foreign += 3; flag(OTHER_TLD[tld]); }

  const text = `${p.name ?? ""} ${p.bio ?? ""} ${p.city ?? ""} ${(p.locations ?? []).join(" ")}`.toLowerCase();
  // 3. Indicativo do telefone
  if (me && new RegExp(`\\+\\s?${me.phone}[\\s\\d]`).test(text)) { local += 3; reasons.push(`Telefone +${me.phone}`); }
  for (const [k, n] of Object.entries(NAMES)) if (k !== code && new RegExp(`\\+\\s?${n.phone}[\\s\\d]{6}`).test(text) && n.phone !== "1") { foreign += 3; flag(n.pt); }

  // 4. Cidades, regiões e nome do país (bio, morada e locais das publicações)
  if (me) {
    const city = me.cities.find((c) => new RegExp(`(^|[^a-zà-ú])${c}([^a-zà-ú]|$)`).test(text));
    if (city) { local += 2; reasons.push(`Localização em ${city.charAt(0).toUpperCase() + city.slice(1)}`); }
    else if (me.local.some((x) => new RegExp(`(^|[^a-z])${x}([^a-z]|$)`).test(text))) { local += 2; reasons.push(`Refere ${me.pt}`); }
  }
  for (const [k, n] of Object.entries(NAMES)) {
    if (k === code) continue;
    if (n.local.some((x) => x.length > 2 && new RegExp(`(^|[^a-z])${x}([^a-z]|$)`).test(text)) || n.cities.some((c) => new RegExp(`(^|[^a-zà-ú])${c}([^a-zà-ú]|$)`).test(text))) { foreign += 2; flag(n.pt); }
  }
  if (/[Ѐ-ӿ֐-ۿ぀-ヿ一-鿿]/.test(text)) { foreign += 3; flag("outro país"); }
  if (code === "PT" && /\b(CRN|CRM|CREF|CNPJ)[-\s]?\d/i.test(`${p.bio ?? ""}`)) { foreign += 3; flag("Brasil"); }

  // 5. Língua (só distingue Portugal, Brasil e Espanha)
  const lang = languageOf(`${p.bio ?? ""} ${(p.captions ?? []).join(" ")}`);
  if (lang.lang) {
    if (lang.lang === code) { local += lang.why.includes("de Portugal") ? 2 : 1; reasons.push(lang.why); }
    else if (code === "PT" || code === "BR" || code === "ES") { foreign += 2; flag(NAMES[lang.lang].pt); }
  }

  if (foreign >= 3 || (foreign >= 2 && local < 2)) return { verdict: "nao", confirmed: false, reasons, other };
  if (local >= 2 && foreign === 0) return { verdict: "sim", confirmed: false, reasons, other: "" };
  return { verdict: "incerto", confirmed: false, reasons, other };
}
