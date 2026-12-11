/**
 * DADOS FICTÍCIOS. Só para as marcas de exemplo (Atelier Sal e Lume Café),
 * para mostrar como o painel de Desempenho funciona com números.
 * Nunca usar para marcas reais. Os ids começam por "demo-".
 */
import type { Post, Stat } from "./types";

export const DEMO_BRANDS = ["atelier-sal", "lume"];
export const isDemoId = (id: string) => id.startsWith("demo-");

// gerador pseudo-aleatório determinístico (mesmos números em cada navegador)
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

type Spec = { title: string; format: string; pillar: string; platforms: string[]; caption: string; boost: number };

const ATELIER: Spec[] = [
  { title: "Da roda ao forno: uma taça em 40 segundos", format: "Reel", pillar: "Processo", platforms: ["Instagram", "TikTok"], caption: "Do barro à taça, sem cortes.", boost: 2.4 },
  { title: "Nova coleção Maré", format: "Carrossel", pillar: "Produto", platforms: ["Instagram"], caption: "Seis peças, uma cor de mar.", boost: 1.3 },
  { title: "Mesa de domingo com peças Sal", format: "Imagem única", pillar: "Casa", platforms: ["Instagram", "Pinterest"], caption: "A mesa que pede mais tempo.", boost: 0.9 },
  { title: "Porque é que cada peça é diferente", format: "Carrossel", pillar: "Processo", platforms: ["Instagram"], caption: "Nenhuma é igual. É de propósito.", boost: 1.6 },
  { title: "Vidrados: antes e depois do forno", format: "Reel", pillar: "Processo", platforms: ["Instagram", "TikTok"], caption: "A cor só se revela no fim.", boost: 2.0 },
  { title: "Como cuidar da cerâmica artesanal", format: "Carrossel", pillar: "Casa", platforms: ["Instagram", "Pinterest"], caption: "Quatro cuidados simples.", boost: 1.4 },
  { title: "Peça da semana: jarra Duna", format: "Imagem única", pillar: "Produto", platforms: ["Instagram"], caption: "Feita para uma flor só.", boost: 0.7 },
  { title: "Um dia no atelier", format: "Stories", pillar: "Processo", platforms: ["Instagram"], caption: "Bastidores de terça-feira.", boost: 0.8 },
  { title: "Embalar uma encomenda", format: "Reel", pillar: "Produto", platforms: ["Instagram", "TikTok"], caption: "Papel, palha e um bilhete à mão.", boost: 1.8 },
  { title: "Paletas de cor para a mesa de inverno", format: "Carrossel", pillar: "Casa", platforms: ["Instagram", "Pinterest"], caption: "Tons quentes para dias frios.", boost: 1.1 },
  { title: "Falhas que guardamos", format: "Imagem única", pillar: "Processo", platforms: ["Instagram"], caption: "Nem tudo sai como planeado.", boost: 1.0 },
  { title: "Oficina aberta: inscrições", format: "Carrossel", pillar: "Casa", platforms: ["Instagram", "Facebook"], caption: "Dois sábados por mês, oito lugares.", boost: 1.2 },
];

const LUME: Spec[] = [
  { title: "Do grão à chávena: Etiópia Guji", format: "Reel", pillar: "Origem", platforms: ["Instagram", "TikTok"], caption: "Notas de pêssego e jasmim.", boost: 2.1 },
  { title: "Três métodos, o mesmo café", format: "Carrossel", pillar: "Ritual", platforms: ["Instagram"], caption: "V60, Aeropress ou prensa?", boost: 1.7 },
  { title: "Manhãs de sábado no Lume", format: "Imagem única", pillar: "Comunidade", platforms: ["Instagram", "Facebook"], caption: "A mesa grande está sempre cheia.", boost: 0.9 },
  { title: "Quem torra o nosso café", format: "Reel", pillar: "Origem", platforms: ["Instagram", "TikTok"], caption: "Conheçam o Rui.", boost: 2.6 },
  { title: "Guia rápido de moagem", format: "Carrossel", pillar: "Ritual", platforms: ["Instagram"], caption: "Fino, médio, grosso: quando usar.", boost: 1.9 },
  { title: "Novo croissant de amêndoa", format: "Imagem única", pillar: "Comunidade", platforms: ["Instagram"], caption: "Sai às 9h, acaba às 11h.", boost: 1.0 },
  { title: "Latte art em câmara lenta", format: "Reel", pillar: "Ritual", platforms: ["Instagram", "TikTok"], caption: "Respira fundo.", boost: 2.2 },
  { title: "Prova de cafés: quinta às 19h", format: "Stories", pillar: "Comunidade", platforms: ["Instagram"], caption: "Inscrições na loja.", boost: 0.6 },
  { title: "Colômbia Huila chegou", format: "Carrossel", pillar: "Origem", platforms: ["Instagram", "Facebook"], caption: "Caramelo, maçã e cacau.", boost: 1.3 },
  { title: "O nosso espresso em números", format: "Imagem única", pillar: "Ritual", platforms: ["Instagram"], caption: "18 g, 36 g, 28 segundos.", boost: 0.8 },
  { title: "Clientes da casa: a Joana", format: "Reel", pillar: "Comunidade", platforms: ["Instagram"], caption: "Há seis anos, todas as manhãs.", boost: 1.5 },
  { title: "Porque é que o café tem estações", format: "Carrossel", pillar: "Origem", platforms: ["Instagram"], caption: "Café também é fruta.", boost: 1.4 },
];

function postsFor(brand: string, specs: Spec[], base: number, seed: number, make: (id: string, b: string, d: string) => Post, ref: Date): Post[] {
  const r = rng(seed);
  const out: Post[] = [];
  // 2 a 3 publicações por semana nos últimos ~90 dias
  let day = 88;
  let i = 0;
  while (day > 0) {
    const spec = specs[i % specs.length];
    const d = new Date(ref); d.setDate(d.getDate() - day);
    const video = ["Reel", "TikTok", "Vídeo"].includes(spec.format);
    const growth = 1 + (88 - day) / 160; // crescimento ligeiro ao longo do tempo
    const reach = Math.round(base * spec.boost * growth * (0.7 + r() * 0.6));
    const views = Math.round(reach * (video ? 1.8 + r() : 1.2 + r() * 0.3));
    const likes = Math.round(reach * (0.035 + r() * 0.03));
    const comments = Math.round(likes * (0.03 + r() * 0.05));
    const saves = Math.round(reach * (spec.format === "Carrossel" ? 0.02 + r() * 0.02 : 0.004 + r() * 0.008));
    const shares = Math.round(reach * (video ? 0.008 + r() * 0.01 : 0.002 + r() * 0.004));
    const clicks = Math.round(reach * (0.002 + r() * 0.006));
    const p = make(`demo-${brand}-${i}`, brand, iso(d));
    out.push({
      ...p,
      title: spec.title,
      time: ["09:30", "12:30", "18:00", "20:00"][Math.floor(r() * 4)],
      status: "Publicado",
      format: spec.format as Post["format"],
      platforms: spec.platforms,
      pillar: spec.pillar,
      caption: spec.caption,
      views, reach, likes, comments, saves, shares, clicks,
      created_at: d.toISOString(), updated_at: d.toISOString(),
    });
    day -= 2 + Math.floor(r() * 3);
    i++;
  }
  return out;
}

function statsFor(brand: string, series: { platform: string; start: number; perWeek: number }[], seed: number, ref: Date): Stat[] {
  const r = rng(seed);
  const out: Stat[] = [];
  for (const s of series) {
    let v = s.start;
    for (let w = 13; w >= 0; w--) {
      const d = new Date(ref); d.setDate(d.getDate() - w * 7);
      v += Math.round(s.perWeek * (0.5 + r()));
      out.push({ id: `demo-${brand}-${s.platform}-${w}`, brand_id: brand, platform: s.platform, date: iso(d), followers: v, created_at: d.toISOString() });
    }
  }
  return out;
}

export function demoData(make: (id: string, b: string, d: string) => Post, ref = new Date()) {
  return {
    posts: [
      ...postsFor("atelier-sal", ATELIER, 2600, 11, make, ref),
      ...postsFor("lume", LUME, 4200, 23, make, ref),
    ],
    stats: [
      ...statsFor("atelier-sal", [{ platform: "Instagram", start: 8400, perWeek: 120 }, { platform: "TikTok", start: 1900, perWeek: 90 }, { platform: "Pinterest", start: 650, perWeek: 15 }], 5, ref),
      ...statsFor("lume", [{ platform: "Instagram", start: 14800, perWeek: 160 }, { platform: "TikTok", start: 5200, perWeek: 210 }, { platform: "Facebook", start: 3100, perWeek: 10 }], 7, ref),
    ],
  };
}

/** Público FICTÍCIO das marcas de exemplo. Nas marcas reais vem da ligação à Meta. */
export const DEMO_AUDIENCE: Record<string, { age: [string, number][]; gender: [string, number][]; cities: [string, number][] }> = {
  "atelier-sal": {
    age: [["18–24", 9], ["25–34", 34], ["35–44", 31], ["45–54", 17], ["55+", 9]],
    gender: [["Mulheres", 72], ["Homens", 27], ["Outro", 1]],
    cities: [["Lisboa", 38], ["Porto", 21], ["Braga", 7], ["Coimbra", 6], ["Faro", 4]],
  },
  lume: {
    age: [["18–24", 22], ["25–34", 41], ["35–44", 21], ["45–54", 10], ["55+", 6]],
    gender: [["Mulheres", 54], ["Homens", 45], ["Outro", 1]],
    cities: [["Porto", 46], ["Vila Nova de Gaia", 12], ["Matosinhos", 9], ["Lisboa", 8], ["Braga", 5]],
  },
};
